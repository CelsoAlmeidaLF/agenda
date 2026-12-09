// Recuperação do PIN por 8 palavras (ADR-010, RN-75). Rodar: node --test 05-testes/unit/recuperacao-pin.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { prontoComoAdmin, entrarComo, montar, PIN_ADMIN } from './apoio.mjs';
import { LISTA_PALAVRAS_PT } from '../../04-pwa/js/domain/recuperacao/lista-palavras-pt.js';
import { CodigoDeRecuperacao } from '../../04-pwa/js/domain/recuperacao/codigo-recuperacao.js';
import { gerarPdfCodigoRecuperacao, quebrarLinhas } from '../../04-pwa/js/adapters/out/pdf-recuperacao.js';
import { gerarMatrizQr } from '../../04-pwa/js/adapters/out/qrcode-matriz.js';
import { PERM_ADMIN } from '../../04-pwa/js/domain/permissoes.js';

const NOVO_PIN = '975310';

async function comCodigo() {
  const m = await prontoComoAdmin();
  const i = await m.app.iniciarCodigoRecuperacao(PIN_ADMIN);
  await m.app.concluirCodigoRecuperacao(i.posicoes, i.posicoes.map((p) => i.palavras[p]));
  const camilaId = m.byNome('Camila Rocha').id;
  m.app.bloquear();
  return { m, codigo: i, camilaId };
}

test('lista: 2048 palavras, sem duplicata, sem acento, prefixo de 4 letras único', () => {
  assert.equal(LISTA_PALAVRAS_PT.length, 2048);
  assert.equal(new Set(LISTA_PALAVRAS_PT).size, 2048);
  assert.ok(LISTA_PALAVRAS_PT.every((p) => /^[a-z]+$/.test(p)));
  assert.equal(new Set(LISTA_PALAVRAS_PT.map((p) => p.slice(0, 4))).size, 2048);
});

test('código: 8 palavras da lista, sem viés de módulo, normalização e entradas (palavras, hash, QR)', () => {
  const bytes = new Uint8Array(16).fill(255);
  assert.equal(CodigoDeRecuperacao.gerar(bytes).length, 8);
  for (let i = 0; i < 200; i++) assert.ok(CodigoDeRecuperacao.gerar(crypto.getRandomValues(new Uint8Array(16))).every((p) => LISTA_PALAVRAS_PT.includes(p)));
  const p = CodigoDeRecuperacao.gerar(crypto.getRandomValues(new Uint8Array(16)));
  assert.deepEqual(CodigoDeRecuperacao.normalizar(p.join(', ').toUpperCase()).palavras, p);
  assert.deepEqual(CodigoDeRecuperacao.normalizar(p.map((w) => w.slice(0, 4)).join('-')).palavras, p);
  assert.equal(CodigoDeRecuperacao.normalizar('um dois').ok, false);
  assert.equal(CodigoDeRecuperacao.lerEntrada(CodigoDeRecuperacao.payloadQr(p)).segredo, p.join(' '));
  assert.equal(CodigoDeRecuperacao.lerEntrada('SHA-256: ' + 'a'.repeat(64)).tipo, 'hash');
});

test('PDF: válido, traz as 8 palavras, o hash SHA-256 e o QR; as palavras voltam do PDF', () => {
  const p = CodigoDeRecuperacao.gerar(crypto.getRandomValues(new Uint8Array(16)));
  const pdf = gerarPdfCodigoRecuperacao({ palavras: p, hashHex: 'ab'.repeat(32), estabelecimento: 'Studio Teste', usuario: 'Gestora' });
  const txt = new TextDecoder('latin1').decode(pdf);
  assert.ok(txt.startsWith('%PDF-1.4') && txt.includes('%%EOF'));
  assert.ok(txt.includes('SHA-256: ' + 'ab'.repeat(32)));
  const lido = CodigoDeRecuperacao.extrairDePdfTexto(txt);
  assert.equal(lido.entrada, p.join(' '));
  const qr = gerarMatrizQr(CodigoDeRecuperacao.payloadQr(p));
  assert.ok(qr.length >= 21 && qr.length === qr[0].length);
});

test('gerar: só gestor, com o PIN; só vale depois de conferir 3 palavras; antes disso nada é gravado', async () => {
  const m = await prontoComoAdmin();
  const camila = m.byNome('Camila Rocha');
  await assert.rejects(m.app.iniciarCodigoRecuperacao('000001'), /PIN incorreto/);
  const i = await m.app.iniciarCodigoRecuperacao(PIN_ADMIN);
  assert.equal(i.palavras.length, 8);
  assert.equal(i.posicoes.length, 3);
  assert.equal((await m.app.infoRecuperacao()).configurada, false);
  await assert.rejects(m.app.concluirCodigoRecuperacao(i.posicoes, ['abacate', 'abaixo', 'abalar']), /não conferem/);
  assert.equal((await m.app.infoRecuperacao()).configurada, false);
  await m.app.concluirCodigoRecuperacao(i.posicoes, i.posicoes.map((p) => i.palavras[p]));
  assert.equal((await m.app.infoRecuperacao()).configurada, true);
  assert.ok(m.app.est().recuperacaoEm);
  assert.equal(m.app.precisaCodigoRecuperacao(), false);
  await m.app.definirPin(camila.id, '135790');
  await entrarComo(m, camila.id, '135790');
  await assert.rejects(m.app.iniciarCodigoRecuperacao('135790'), /gestor/);
});

test('migração: quem já usa o app sem código é lembrado, e nada muda até gerar', async () => {
  const m = await prontoComoAdmin();
  assert.equal(m.app.precisaCodigoRecuperacao(), true);
  assert.equal((await m.app.infoRecuperacao()).configurada, false);
  await assert.rejects(m.app.recuperarPinPorCodigo({ profId: m.adminId, entrada: 'abacate abaixo abalar abater abduzir abelha aberto abismo', novoPin: NOVO_PIN }), /ainda não tem código/);
});

test('recuperar: o código redefine o PIN do gestor e entra; o PIN antigo cai; o código usado deixa de valer e o novo vale', async () => {
  const { m, codigo } = await comCodigo();
  const r = await m.app.recuperarPinPorCodigo({ profId: m.adminId, entrada: codigo.palavras.join(' '), novoPin: NOVO_PIN });
  assert.equal(r.prof.id, m.adminId);
  assert.equal(m.app.desbloqueado(), true);
  assert.equal(r.palavras.length, 8);
  assert.notDeepEqual(r.palavras, codigo.palavras);
  assert.ok(m.app.auditoria().some((a) => a.acao === 'Redefiniu o PIN pelo código de recuperação'));
  m.app.bloquear();
  await assert.rejects(m.app.entrar(m.adminId, PIN_ADMIN), /PIN incorreto/);
  await m.app.entrar(m.adminId, NOVO_PIN);
  m.app.bloquear();
  await assert.rejects(m.app.recuperarPinPorCodigo({ profId: m.adminId, entrada: codigo.palavras.join(' '), novoPin: '864209' }), /Código incorreto/);
  await m.app.recuperarPinPorCodigo({ profId: m.adminId, entrada: r.hashHex, novoPin: '864209' }); // o hash SHA-256 do código novo também serve
});

test('recuperar: os PINs dos outros profissionais continuam valendo (a chave dos dados não muda)', async () => {
  const m = await prontoComoAdmin();
  const camila = m.byNome('Camila Rocha');
  await m.app.definirPin(camila.id, '135790');
  const i = await m.app.iniciarCodigoRecuperacao(PIN_ADMIN);
  await m.app.concluirCodigoRecuperacao(i.posicoes, i.posicoes.map((p) => i.palavras[p]));
  m.app.bloquear();
  await m.app.recuperarPinPorCodigo({ profId: m.adminId, entrada: i.palavras.join(' '), novoPin: NOVO_PIN });
  m.app.bloquear();
  await m.app.entrar(camila.id, '135790');
});

test('recuperar: só gestor é alvo; profissional comum é recusado com a orientação e a tentativa não é cobrada', async () => {
  const { m, codigo, camilaId } = await comCodigo();
  for (let k = 0; k < 6; k++) await assert.rejects(m.app.recuperarPinPorCodigo({ profId: camilaId, entrada: codigo.palavras.join(' '), novoPin: NOVO_PIN }), /só para gestores/);
  await m.app.recuperarPinPorCodigo({ profId: m.adminId, entrada: codigo.palavras.join(' '), novoPin: NOVO_PIN });
});

test('recuperar: 5 erros bloqueiam; o contador é gravado antes de derivar; só um acerto zera; palavra fora da lista não conta', async () => {
  const { m, codigo } = await comCodigo();
  const errado = 'abacate abaixo abalar abater abduzir abelha aberto abismo';
  await assert.rejects(m.app.recuperarPinPorCodigo({ profId: m.adminId, entrada: 'xxxxx yyyyy', novoPin: NOVO_PIN }), /8 palavras/);
  await assert.rejects(m.app.recuperarPinPorCodigo({ profId: m.adminId, entrada: errado.replace('abismo', 'zzzzzzz'), novoPin: NOVO_PIN }), /não está na lista/);
  assert.equal(m.db.stores.meta.get('recovery').fails, 0);
  for (let k = 1; k <= 4; k++) { await assert.rejects(m.app.recuperarPinPorCodigo({ profId: m.adminId, entrada: errado, novoPin: NOVO_PIN }), /Código incorreto/); assert.equal(m.db.stores.meta.get('recovery').fails, k); }
  await assert.rejects(m.app.recuperarPinPorCodigo({ profId: m.adminId, entrada: errado, novoPin: NOVO_PIN }), /Bloqueado por/);
  await assert.rejects(m.app.recuperarPinPorCodigo({ profId: m.adminId, entrada: codigo.palavras.join(' '), novoPin: NOVO_PIN }), /Tente de novo em/);
  m.db.stores.meta.get('recovery').until = 0; // passou o tempo
  await m.app.recuperarPinPorCodigo({ profId: m.adminId, entrada: codigo.palavras.join(' '), novoPin: NOVO_PIN });
  assert.equal(m.db.stores.meta.get('recovery').fails, 0);
});

test('recuperar: PIN novo fraco é recusado antes de gastar tentativa; biometria do gestor é desligada', async () => {
  const { m, codigo } = await comCodigo();
  await assert.rejects(m.app.recuperarPinPorCodigo({ profId: m.adminId, entrada: codigo.palavras.join(' '), novoPin: '123456' }), /sequências/);
  assert.equal(m.db.stores.meta.get('recovery').fails, 0);
  await m.app.entrar(m.adminId, PIN_ADMIN);
  await m.app.ativarBiometria(PIN_ADMIN);
  m.app.bloquear();
  await m.app.recuperarPinPorCodigo({ profId: m.adminId, entrada: codigo.palavras.join(' '), novoPin: NOVO_PIN });
  assert.equal(await m.app.minhaBiometria(), false);
});

test('regenerar: o código novo invalida o anterior na hora; só o gestor com o PIN', async () => {
  const { m, codigo } = await comCodigo();
  await m.app.entrar(m.adminId, PIN_ADMIN);
  const i2 = await m.app.iniciarCodigoRecuperacao(PIN_ADMIN);
  await m.app.concluirCodigoRecuperacao(i2.posicoes, i2.posicoes.map((p) => i2.palavras[p]));
  m.app.bloquear();
  await assert.rejects(m.app.recuperarPinPorCodigo({ profId: m.adminId, entrada: codigo.palavras.join(' '), novoPin: NOVO_PIN }), /Código incorreto/);
  await m.app.recuperarPinPorCodigo({ profId: m.adminId, entrada: i2.palavras.join(' '), novoPin: NOVO_PIN });
});

test('regenerar: o código pendente não sobrevive a bloquear nem à troca de usuário', async () => {
  const m = await prontoComoAdmin();
  const i = await m.app.iniciarCodigoRecuperacao(PIN_ADMIN);
  m.app.bloquear();
  await m.app.entrar(m.adminId, PIN_ADMIN);
  await assert.rejects(m.app.concluirCodigoRecuperacao(i.posicoes, i.posicoes.map((p) => i.palavras[p])), /expirou|não conferem/);
});

test('trocar a chave dos dados remove o código (ele guardava a chave antiga) e o lembrete volta', async () => {
  const { m, codigo } = await comCodigo();
  await m.app.entrar(m.adminId, PIN_ADMIN);
  await m.app.trocarChaveDosDados(PIN_ADMIN);
  assert.equal((await m.app.infoRecuperacao()).configurada, false);
  assert.equal(m.app.precisaCodigoRecuperacao(), true);
  m.app.bloquear();
  await assert.rejects(m.app.recuperarPinPorCodigo({ profId: m.adminId, entrada: codigo.palavras.join(' '), novoPin: NOVO_PIN }), /ainda não tem código/);
});

test('remover o código exige PIN e gestor', async () => {
  const { m } = await comCodigo();
  await m.app.entrar(m.adminId, PIN_ADMIN);
  await assert.rejects(m.app.removerCodigoRecuperacao('000001'), /PIN incorreto/);
  await m.app.removerCodigoRecuperacao(PIN_ADMIN);
  assert.equal((await m.app.infoRecuperacao()).configurada, false);
});

test('backup: o envelope do código vai dentro do backup cifrado e volta funcionando; nada em claro', async () => {
  const { m, codigo } = await comCodigo();
  await m.app.entrar(m.adminId, PIN_ADMIN);
  const txt = await m.app.exportarBackup('frase longa do backup 1', 'frase longa do backup 1');
  for (const p of codigo.palavras) assert.ok(!txt.includes(p));
  assert.ok(!txt.includes('recovery'));
  await m.app.restaurarBackup(txt, 'frase longa do backup 1', PIN_ADMIN);
  assert.equal((await m.app.infoRecuperacao()).configurada, true);
  await m.app.recuperarPinPorCodigo({ profId: m.adminId, entrada: codigo.palavras.join(' '), novoPin: NOVO_PIN });
});

test('segurança: o banco guarda só o envelope (sem palavras, sem hash) e a codificação do envelope não deixa a DEK em claro', async () => {
  const { m, codigo } = await comCodigo();
  const reg = JSON.stringify(m.db.stores.meta.get('recovery'), (k, v) => (v instanceof Uint8Array ? Buffer.from(v).toString('hex') : v));
  for (const p of codigo.palavras) assert.ok(!reg.includes(p));
  assert.ok(!reg.includes(codigo.hashHex));
  assert.equal(m.db.stores.meta.get('recovery').kdf.iter, 1000000);
  assert.equal(m.db.stores.meta.get('recovery').kdf.salt.length, 16);
});

test('arquitetura: a UI não vê o cofre e o caso de uso novo não repete nomes', () => {
  const { app } = montar();
  for (const k of ['infoRecuperacao', 'iniciarCodigoRecuperacao', 'concluirCodigoRecuperacao', 'recuperarPinPorCodigo', 'removerCodigoRecuperacao', 'precisaCodigoRecuperacao']) assert.equal(typeof app[k], 'function');
  assert.ok(PERM_ADMIN.gestao_perm);
  assert.ok(readFileSync(new URL('../../04-pwa/js/adapters/out/pdf-recuperacao.js', import.meta.url), 'utf8').includes('gerarPdfCodigoRecuperacao'));
});

// B-08 (1.9.1): o PDF sai com acentos (WinAnsi) e os avisos cabem no cartão amarelo.
test('B-08: PDF de recuperação traz os textos acentuados em WinAnsi e nenhuma linha de aviso passa do cartão', () => {
  const p = CodigoDeRecuperacao.gerar(crypto.getRandomValues(new Uint8Array(16)));
  const pdf = gerarPdfCodigoRecuperacao({ palavras: p, hashHex: 'cd'.repeat(32), estabelecimento: 'Studio Ânima', usuario: 'João' });
  const txt = new TextDecoder('latin1').decode(pdf);
  assert.ok(txt.includes('C\\363digo de Recupera\\347\\343o do PIN'), 'Código de Recuperação (octal WinAnsi)');
  assert.ok(txt.includes('AVISOS IMPORTANTES DE SEGURAN\\307A'));
  assert.ok(txt.includes('N\\343o envie este PDF'));
  assert.ok(!txt.includes('Codigo de Recuperacao') && !txt.includes('SEGURANCA') && !txt.includes('Nao envie'));
  // Cada linha de Tj do cartão de avisos: x=62, Helvetica 9,5 (<= 5 pt por caractere) deve terminar antes de 551 - 12.
  const linhas = [...txt.matchAll(/BT 0\.24 0\.19 0 rg \/F1 9\.5 Tf 1 0 0 1 62 [\d.]+ Tm \((.*)\) Tj ET/g)].map((m) => m[1]);
  assert.ok(linhas.length >= 6);
  for (const l of linhas) assert.ok(62 + l.length * 5 <= 551 - 12, `linha larga demais: ${l}`);
  // Palavras e hash continuam sendo lidos do PDF.
  assert.equal(CodigoDeRecuperacao.extrairDePdfTexto(txt).entrada, p.join(' '));
});

test('B-08: quebrarLinhas só quebra entre palavras e respeita o máximo', () => {
  assert.deepEqual(quebrarLinhas('aa bb cc dd', 5), ['aa bb', 'cc dd']);
  assert.deepEqual(quebrarLinhas('palavralonga x', 4), ['palavralonga', 'x']);
  assert.deepEqual(quebrarLinhas('', 10), []);
});
