// 1.9.0: cliente no modelo do ZION (RN-62). Rodar: node --test 05-testes/unit/cadastro-cliente.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { prontoComoAdmin } from './apoio.mjs';
import { aniversarioNormalizado, celularObrigatorioProblem, ehCelularBR, celularDigitos } from '../../04-pwa/js/domain/cadastros.js';
import { mascaraCelular } from '../../04-pwa/js/shared/texto.js';

const DIA = '2026-10-22';
const ok = { nome: 'Ana Souza', cel: '(11) 91234-5678' };

test('RN-62: nome de 3 a 120 caracteres', async () => {
  const m = await prontoComoAdmin();
  await assert.rejects(m.app.salvarCliente({ ...ok, nome: 'Al' }), /de 3 a 120/);
  await assert.rejects(m.app.salvarCliente({ ...ok, nome: '   ' }), /Informe o nome/);
  await assert.rejects(m.app.salvarCliente({ ...ok, nome: 'x'.repeat(121) }), /de 3 a 120/);
  assert.equal((await m.app.salvarCliente({ ...ok, nome: 'Ana' })).nome, 'Ana');
  assert.equal((await m.app.salvarCliente({ nome: 'y'.repeat(120), cel: '11 90000-0001' })).nome.length, 120);
});

test('RN-62: celular obrigatório no formato (DDD) 9XXXX-XXXX, guardado só com dígitos e sem DDI; único entre os ativos', async () => {
  const m = await prontoComoAdmin();
  const a = await m.app.salvarCliente(ok);
  assert.equal(a.cel, '11912345678');
  await assert.rejects(m.app.salvarCliente({ nome: 'Outra Pessoa', cel: '+55 11 91234-5678' }), /Já existe um cliente com este celular/); // o +55 é o mesmo aparelho
  await assert.rejects(m.app.salvarCliente({ nome: 'Outra Pessoa', cel: '' }), /Informe o celular/);
  await assert.rejects(m.app.salvarCliente({ nome: 'Outra Pessoa', cel: '(11) 1234-5678' }), /Celular inválido/); // fixo
  await assert.rejects(m.app.salvarCliente({ nome: 'Outra Pessoa', cel: '(11) 81234-5678' }), /Celular inválido/); // terceiro dígito não é 9
  await assert.rejects(m.app.salvarCliente({ nome: 'Outra Pessoa', cel: '(01) 91234-5678' }), /Celular inválido/); // DDD 01 não existe
  // Editar o próprio cliente mantendo o celular é aceito; inativo libera o celular.
  assert.equal((await m.app.salvarCliente({ ...a, nome: 'Ana Souza Lima' })).cel, '11912345678');
  await m.app.inativarCliente(a.id);
  assert.ok((await m.app.salvarCliente({ nome: 'Outra Pessoa', cel: '11912345678' })).id);
});

test('RN-62: cliente antigo sem celular continua válido na leitura e em agendamentos; o celular só é exigido ao editar', async () => {
  const m = await prontoComoAdmin();
  const camila = m.byNome('Camila Rocha');
  const srv = m.app.servicos().find((s) => s.profs.includes(camila.id));
  await m.cofre.commit([{ put: 'cli', obj: { id: 'antigo', nome: 'Cliente Antigo', cel: '', email: '', obs: '', ativo: true, criadoEm: '2026-01-01T00:00:00.000Z', favoritos: [] } }]);
  assert.equal(m.app.cliente('antigo').nome, 'Cliente Antigo');
  assert.ok(m.app.buscarClientes('Antigo').length);
  const it = await m.app.agendar({ cliId: 'antigo', data: DIA, hora: '09:00', profId: camila.id, srvId: srv.id });
  assert.equal(it.cliId, 'antigo');
  await m.app.inativarCliente('antigo');
  await m.app.reativarCliente('antigo'); // reativar não exige celular (a edição é que exige)
  await assert.rejects(m.app.salvarCliente({ id: 'antigo', nome: 'Cliente Antigo', cel: '' }), /Informe o celular/);
  const ed = await m.app.salvarCliente({ id: 'antigo', nome: 'Cliente Antigo', cel: '11 95555-0001' });
  assert.equal(ed.cel, '11955550001');
});

test('RN-62: aniversário dd/mm ou dd/mm/aaaa, opcional; 29/02 sem ano vale; ano futuro e datas que não existem são recusados', async () => {
  const m = await prontoComoAdmin();
  assert.equal((await m.app.salvarCliente({ ...ok, aniversario: '15/03' })).aniversario, '15/03');
  const c2 = await m.app.salvarCliente({ nome: 'Bia Dois', cel: '11 90000-0002', aniversario: '5/3/1990' });
  assert.equal(c2.aniversario, '05/03/1990');
  assert.equal((await m.app.salvarCliente({ nome: 'Bia Tres', cel: '11 90000-0003', aniversario: '' })).aniversario, '');
  assert.equal((await m.app.salvarCliente({ nome: 'Bia Quatro', cel: '11 90000-0004', aniversario: '29/02' })).aniversario, '29/02');
  for (const ruim of ['31/04', '32/01', '00/01', '10/13', '29/02/2023', '01/01/3000', '01/01/1800', 'abc', '1503']) {
    await assert.rejects(m.app.salvarCliente({ nome: 'Bia Cinco', cel: '11 90000-0005', aniversario: ruim }), /Aniversário inválido/, ruim);
  }
  assert.equal(aniversarioNormalizado('2000-02-29'), '29/02/2000');
  assert.equal(aniversarioNormalizado('29/02/2000'), '29/02/2000');
  // Editar sem mexer no aniversário mantém o que já estava.
  const c = m.app.clientes().find((x) => x.nome === 'Ana Souza');
  assert.equal((await m.app.salvarCliente({ id: c.id, nome: 'Ana Souza', cel: '11912345678' })).aniversario, '15/03');
});

test('RN-62: observações até 5.000 caracteres', async () => {
  const m = await prontoComoAdmin();
  const c = await m.app.salvarCliente({ ...ok, obs: 'x'.repeat(5000) });
  assert.equal(c.obs.length, 5000);
  await assert.rejects(m.app.salvarCliente({ ...ok, nome: 'Bia Dois', cel: '11 90000-0002', obs: 'x'.repeat(5001) }), /5000/);
});

test('RN-62: o que só a genérica tem continua: e-mail opcional validado, favoritos, inativar e reativar, cliente avulso', async () => {
  const m = await prontoComoAdmin();
  const camila = m.byNome('Camila Rocha');
  const srv = m.app.servicos().find((s) => s.profs.includes(camila.id));
  const c = await m.app.salvarCliente({ ...ok, email: 'ana@exemplo.com' });
  assert.equal(c.email, 'ana@exemplo.com');
  await assert.rejects(m.app.salvarCliente({ ...c, email: 'lixo' }), /E-mail inválido/);
  await m.app.alternarFavorito(c.id, camila.id);
  assert.deepEqual(m.app.cliente(c.id).favoritos, [camila.id]);
  assert.deepEqual((await m.app.salvarCliente({ ...m.app.cliente(c.id), nome: 'Ana Souza Lima' })).favoritos, [camila.id]); // editar não perde favoritos
  const avulso = await m.app.agendar({ avulso: 'Visitante', data: DIA, hora: '09:00', profId: camila.id, srvId: srv.id });
  assert.equal(avulso.avulso, 'Visitante');
  assert.equal(avulso.cliId, null);
  await m.app.inativarCliente(c.id);
  assert.equal(m.app.cliente(c.id).ativo, false);
  await m.app.reativarCliente(c.id);
  assert.equal(m.app.cliente(c.id).ativo, true);
});

test('RN-62: cliente novo criado dentro do agendamento segue a mesma regra (nome 3+, celular obrigatório)', async () => {
  const m = await prontoComoAdmin();
  const camila = m.byNome('Camila Rocha');
  const srv = m.app.servicos().find((s) => s.profs.includes(camila.id));
  const base = { data: DIA, hora: '09:00', profId: camila.id, srvId: srv.id };
  await assert.rejects(m.app.agendar({ ...base, novoNome: 'Novo Nome', novoCel: '' }), /Informe o celular/);
  await assert.rejects(m.app.agendar({ ...base, novoNome: 'No', novoCel: '11 91111-0001' }), /de 3 a 120/);
  await assert.rejects(m.app.agendar({ ...base, novoNome: 'Novo Nome', novoCel: '11 3111-0001' }), /Celular inválido/);
  const it = await m.app.agendar({ ...base, novoNome: 'Novo Nome', novoCel: '(11) 91111-0001' });
  assert.equal(m.app.cliente(it.cliId).cel, '11911110001');
  // Nada é gravado quando o agendamento falha (cliente + item na mesma transação).
  const antes = m.app.clientes().length;
  await assert.rejects(m.app.agendar({ ...base, hora: '09:10', novoNome: 'Outro Nome', novoCel: '(11) 91111-0002' }), /atendimento/);
  assert.equal(m.app.clientes().length, antes);
});

test('RN-62: o gestor sem permissão de contatos edita o cliente sem mexer no celular guardado', async () => {
  const m = await prontoComoAdmin();
  const c = await m.app.salvarCliente(ok);
  const ger = await m.app.salvarProfissional({ nome: 'Atendente', comissao: 0 });
  await m.app.salvarPermissoes(ger.id, { ...m.app.prof(ger.id).perm, agenda: 3, cli_contatos: 0 });
  await m.app.definirPin(ger.id, '135790');
  m.app.bloquear(); await m.app.entrar(ger.id, '135790');
  const ed = await m.app.salvarCliente({ id: c.id, nome: 'Ana Souza Nova', cel: 'ignorado', obs: 'nota' });
  assert.equal(ed.cel, '11912345678');
  assert.equal(ed.nome, 'Ana Souza Nova');
});

test('máscara e validação do celular: (DD) 9XXXX-XXXX, +55 colado, 11 dígitos', () => {
  assert.equal(mascaraCelular('11912345678'), '(11) 91234-5678');
  assert.equal(mascaraCelular('+55 11 91234-5678'), '(11) 91234-5678');
  assert.equal(mascaraCelular('1191'), '(11) 91');
  assert.equal(mascaraCelular(''), '');
  assert.equal(ehCelularBR('11912345678'), true);
  assert.equal(ehCelularBR('1191234567'), false);
  assert.equal(celularDigitos('+55 (11) 91234-5678'), '11912345678');
  assert.equal(celularObrigatorioProblem('(11) 91234-5678'), null);
});
