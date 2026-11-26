// Backup protegido por senha própria (formato v2), compatibilidade com o formato antigo e proteções de "Esqueci o PIN".
// Rodar: node --test 05-testes/unit/
import test from 'node:test';
import assert from 'node:assert/strict';
import { prontoComoAdmin, montar, PIN_ADMIN, backupFormatoAntigo } from './apoio.mjs';
import { senhaBackupProblem } from '../../04-pwa/js/domain/senha-backup.js';
import { FRASE_APAGAR } from '../../04-pwa/js/application/casos/sessao.js';

const SENHA = 'cafe com leite na varanda 2026';

test('senha do backup: exige frase longa, recusa números, repetição e senhas comuns', () => {
  assert.equal(senhaBackupProblem(SENHA), null);
  assert.match(senhaBackupProblem('curta123'), /pelo menos 12/);
  assert.match(senhaBackupProblem('123456789012345'), /só números/);
  assert.match(senhaBackupProblem('aaaaaaaaaaaaaaaa'), /poucos caracteres/);
  assert.match(senhaBackupProblem('minha studioagenda 1'), /comum/);
  assert.match(senhaBackupProblem('x'.repeat(201)), /no máximo/);
  assert.match(senhaBackupProblem(undefined), /pelo menos 12/);
});

test('exportar: valida a senha, exige as duas iguais e o arquivo sai todo cifrado (nada de PIN, nomes ou tipos em claro)', async () => {
  const m = await prontoComoAdmin();
  await assert.rejects(m.app.exportarBackup('curta', 'curta'), /pelo menos 12/);
  await assert.rejects(m.app.exportarBackup(SENHA, SENHA + 'x'), /não são iguais/);
  const texto = await m.app.exportarBackup(SENHA, SENHA);
  const arq = JSON.parse(texto);
  assert.deepEqual(Object.keys(arq).sort(), ['cifra', 'ct', 'formato', 'geradoEm', 'kdf', 'v']);
  assert.equal(arq.v, 2);
  assert.equal(arq.kdf.alg, 'PBKDF2-SHA256');
  assert.ok(arq.kdf.iter >= 1000000, 'custo do KDF do backup');
  assert.equal(Buffer.from(arq.kdf.salt, 'base64').length, 16);
  assert.equal(arq.cifra.alg, 'AES-256-GCM');
  for (const claro of ['Studio Teste', 'Patrícia', 'Camila', 'cli:', 'prof:', 'wrapped']) assert.ok(!texto.includes(claro), `"${claro}" não pode aparecer em claro`);
  assert.equal(m.app.tipoBackup(texto), 2);
  // Dois backups da mesma base não repetem sal nem IV.
  const outro = JSON.parse(await m.app.exportarBackup(SENHA, SENHA));
  assert.notEqual(outro.kdf.salt, arq.kdf.salt);
  assert.notEqual(outro.cifra.iv, arq.cifra.iv);
});

test('ida e volta: restaura com a senha, em um cofre novo, e os PINs da equipe continuam valendo', async () => {
  const m = await prontoComoAdmin();
  const camila = m.byNome('Camila Rocha');
  await m.app.definirPin(camila.id, '135790');
  const texto = await m.app.exportarBackup(SENHA, SENHA);
  const nClientes = m.app.clientes().length;
  // Aparelho "novo": cofre vazio, tela de bloqueio, restaurar só com a senha do backup (sem PIN).
  const novo = montar();
  assert.equal(await novo.app.estaConfigurado(), false);
  await novo.app.restaurarBackup(texto, SENHA);
  assert.equal(await novo.app.estaConfigurado(), true);
  await novo.app.entrar(m.adminId, PIN_ADMIN);
  assert.equal(novo.app.clientes().length, nClientes);
  assert.equal(novo.app.integridade(), 0);
  novo.app.bloquear();
  await novo.app.entrar(camila.id, '135790');
  assert.equal(novo.app.me().nome, 'Camila Rocha');
});

test('senha errada, vazia ou o PIN no lugar da senha: recusa e não altera os dados atuais', async () => {
  const m = await prontoComoAdmin();
  const texto = await m.app.exportarBackup(SENHA, SENHA);
  await m.app.salvarServico({ nome: 'Serviço novo', categoria: 'X', duracao: 30, preco: 1000 });
  for (const errada of ['outra senha qualquer', SENHA.toUpperCase(), PIN_ADMIN, '']) {
    await assert.rejects(m.app.restaurarBackup(texto, errada, PIN_ADMIN), /Informe a senha|não abre este backup/);
  }
  assert.ok(m.app.servicos().some((s) => s.nome === 'Serviço novo'), 'os dados atuais continuam');
  // Com a sessão aberta, a restauração também exige o PIN de quem está logado.
  await assert.rejects(m.app.restaurarBackup(texto, SENHA, '000000'), /PIN incorreto/);
  assert.ok(m.app.servicos().some((s) => s.nome === 'Serviço novo'));
  await m.app.restaurarBackup(texto, SENHA, PIN_ADMIN);
  await m.app.entrar(m.adminId, PIN_ADMIN);
  assert.ok(!m.app.servicos().some((s) => s.nome === 'Serviço novo'));
});

test('arquivo v2 alterado (ct, sal, iv, iter) ou com custo fora da faixa não abre', async () => {
  const m = await prontoComoAdmin();
  const arq = JSON.parse(await m.app.exportarBackup(SENHA, SENHA));
  const flip = (b64) => { const u = Buffer.from(b64, 'base64'); u[0] ^= 1; return u.toString('base64'); };
  const variantes = {
    ct: { ...arq, ct: flip(arq.ct) },
    sal: { ...arq, kdf: { ...arq.kdf, salt: flip(arq.kdf.salt) } },
    iv: { ...arq, cifra: { ...arq.cifra, iv: flip(arq.cifra.iv) } },
    iter: { ...arq, kdf: { ...arq.kdf, iter: arq.kdf.iter + 1 } },
  };
  for (const [nome, v] of Object.entries(variantes)) await assert.rejects(m.app.restaurarBackup(JSON.stringify(v), SENHA, PIN_ADMIN), /não abre este backup/, nome);
  // Custo absurdo ou baixo demais: recusado sem gastar CPU no KDF (S-12). Sem relógio (flaky sob carga): espiona o
  // deriveKey e exige que nenhuma derivação use o custo do arquivo adulterado (só a do PIN de quem restaura é permitida).
  const derivadas = [];
  const original = crypto.subtle.deriveKey.bind(crypto.subtle);
  crypto.subtle.deriveKey = (alg, ...resto) => { derivadas.push(alg.iterations); return original(alg, ...resto); };
  try {
    for (const iter of [10_000_000, 1000, -5, 'x']) {
      derivadas.length = 0;
      await assert.rejects(m.app.restaurarBackup(JSON.stringify({ ...arq, kdf: { ...arq.kdf, iter } }), SENHA, PIN_ADMIN), /parâmetros não aceitos/);
      assert.ok(!derivadas.includes(iter), `recusa antes de derivar a chave com iter=${iter} (derivou: ${derivadas})`);
      assert.equal(derivadas.length, 1, `só a verificação do PIN atual deve derivar (prova que o espião funciona); derivou ${derivadas}`);
    }
  } finally { delete crypto.subtle.deriveKey; }
  await assert.rejects(m.app.restaurarBackup(JSON.stringify({ ...arq, v: 3 }), SENHA, PIN_ADMIN), /não suportada/);
  await assert.rejects(m.app.restaurarBackup('{"não":"é backup"}', SENHA, PIN_ADMIN), /não é um backup/);
});

test('formato antigo: ainda restaura, mas pede o PIN (6 números) e não a senha', async () => {
  const m = await prontoComoAdmin();
  const antigo = await backupFormatoAntigo(m);
  assert.equal(m.app.tipoBackup(antigo), 1);
  await assert.rejects(m.app.restaurarBackup(antigo, SENHA, PIN_ADMIN), /formato antigo/);
  await assert.rejects(m.app.restaurarBackup(antigo, '000000', PIN_ADMIN), /não abre o backup/);
  // v1 com custo de KDF fora da faixa é ignorado (S-12).
  const forjado = JSON.parse(antigo); forjado.keys.forEach((k) => { k.iter = 900_000_000; });
  await assert.rejects(m.app.restaurarBackup(JSON.stringify(forjado), PIN_ADMIN, PIN_ADMIN), /não abre o backup/);
  await m.app.restaurarBackup(antigo, PIN_ADMIN, PIN_ADMIN);
  await m.app.entrar(m.adminId, PIN_ADMIN);
  assert.ok(m.app.clientes().length > 0);
});

test('"Esqueci o PIN": apagar exige a frase inteira; com a sessão aberta exige também o PIN; restaurar na tela de bloqueio exige a senha', async () => {
  const m = await prontoComoAdmin();
  const texto = await m.app.exportarBackup(SENHA, SENHA);
  m.app.bloquear();
  // Tela de bloqueio: sem a senha do backup não há restauração, e "APAGAR" sozinho não apaga.
  await assert.rejects(m.app.restaurarBackup(texto, 'chute chute chute'), /não abre este backup/);
  await assert.rejects(m.app.restaurarBackup(texto, ''), /Informe a senha/);
  await assert.rejects(m.app.apagarTudo('APAGAR'), /APAGAR TUDO/);
  await assert.rejects(m.app.apagarTudo(''), /APAGAR TUDO/);
  assert.equal(await m.app.estaConfigurado(), true, 'nada foi apagado');
  // Sessão aberta: a frase certa sem o PIN também não apaga.
  await m.app.entrar(m.adminId, PIN_ADMIN);
  await assert.rejects(m.app.apagarTudo(FRASE_APAGAR, '000000'), /PIN incorreto/);
  await assert.rejects(m.app.apagarTudo(FRASE_APAGAR), /PIN incorreto|Aguarde|bloqueado/);
  assert.equal(await m.app.estaConfigurado(), true);
  await m.app.apagarTudo(FRASE_APAGAR.toLowerCase(), PIN_ADMIN);
  assert.equal(await m.app.estaConfigurado(), false);
});

test('o banco não guarda mais datas de PIN nem de criação do cofre em claro', async () => {
  const m = await prontoComoAdmin();
  for (const k of m.db.stores.keys.values()) assert.ok(!('pinEm' in k));
  assert.ok(!('criadoEm' in m.db.stores.meta.get('vault')));
});
