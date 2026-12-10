// 1.10.0: tela própria de Serviços e vínculo nos dois sentidos (RN-47, RN-66, RN-67, RN-77).
// Rodar: node --test 05-testes/unit/servicos-v1100.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { prontoComoAdmin, entrarComo } from './apoio.mjs';
import { filtrarServicos, agruparPorCategoria, rotuloDuracao, rotuloExecutores } from '../../04-pwa/js/domain/servicos-lista.js';

const DIA = '2026-10-22';
const renata = (m) => m.app.clientes().find((c) => c.nome === 'Renata Oliveira');
const novo = { nome: 'Spa dos pés', categoria: 'Estética', duracao: 45, preco: 9000, profs: [] };

// ---------- Domínio: lista ----------
test('busca acha por nome e por categoria, sem acento e sem caixa; vazio devolve tudo', () => {
  const l = [{ nome: 'Escova', categoria: 'Cabelos' }, { nome: 'Spa dos pés', categoria: 'Estética' }, { nome: 'Cílios fio a fio', categoria: 'Cílios' }];
  assert.deepEqual(filtrarServicos(l, 'ESCOVA').map((s) => s.nome), ['Escova']);
  assert.deepEqual(filtrarServicos(l, 'pes').map((s) => s.nome), ['Spa dos pés']);
  assert.deepEqual(filtrarServicos(l, 'cilios').map((s) => s.nome), ['Cílios fio a fio']);
  assert.deepEqual(filtrarServicos(l, 'estetica').map((s) => s.nome), ['Spa dos pés']);
  assert.equal(filtrarServicos(l, '  ').length, 3);
  assert.deepEqual(filtrarServicos(l, 'zzz'), []);
});

test('agrupa por categoria em ordem alfabética sem acento; sem categoria cai em Geral', () => {
  const g = agruparPorCategoria([{ nome: 'B', categoria: 'Unhas' }, { nome: 'A', categoria: 'Ácidos' }, { nome: 'Z', categoria: '' }, { nome: 'C', categoria: 'Unhas' }, { nome: 'A2', categoria: 'Unhas' }]);
  assert.deepEqual(g.map((x) => x.categoria), ['Ácidos', 'Geral', 'Unhas']);
  assert.deepEqual(g[2].servicos.map((s) => s.nome), ['A2', 'B', 'C']);
});

test('rótulos de duração e de executores', () => {
  assert.deepEqual([5, 45, 60, 90, 720].map(rotuloDuracao), ['5 min', '45 min', '1h', '1h 30m', '12h']);
  const of = new Set(['a', 'b']);
  assert.equal(rotuloExecutores({ profs: [] }, of), 'Ninguém executa');
  assert.equal(rotuloExecutores({ profs: ['a', 'inativo'] }, of), '1 profissional');
  assert.equal(rotuloExecutores({ profs: ['a', 'b'] }, of), '2 profissionais');
});

// ---------- Caso de uso: criar, editar, excluir ----------
test('criar, editar e excluir um serviço sem histórico; cada passo vai à auditoria', async () => {
  const m = await prontoComoAdmin();
  const camila = m.byNome('Camila Rocha');
  const s = await m.app.salvarServico({ ...novo, profs: [camila.id] });
  assert.deepEqual(m.app.servico(s.id).profs, [camila.id]);
  await m.app.salvarServico({ ...s, preco: 9500, duracao: 50 });
  assert.equal(m.app.servico(s.id).preco, 9500);
  await m.app.excluirServico(s.id);
  assert.ok(!m.app.servico(s.id));
  const acoes = m.app.auditoria().filter((a) => a.alvo === novo.nome).map((a) => a.acao);
  assert.ok(['Criou serviço', 'Editou serviço', 'Excluiu serviço'].every((a) => acoes.includes(a)), acoes.join(','));
});

test('serviço com agendamento não é excluído e pode ser inativado; some da agenda mas fica no histórico', async () => {
  const m = await prontoComoAdmin();
  const camila = m.byNome('Camila Rocha');
  const srv = m.app.servicos().find((s) => s.profs.includes(camila.id));
  await m.app.agendar({ cliId: renata(m).id, data: DIA, hora: '09:00', profId: camila.id, srvId: srv.id });
  assert.ok(m.app.usoDe('srv', srv.id).total > 0);
  await assert.rejects(m.app.excluirServico(srv.id), /histórico.*Inative/);
  await m.app.salvarServico({ ...srv, ativo: false });
  assert.equal(m.app.servico(srv.id).ativo, false);
  assert.ok(!m.app.servicos().some((s) => s.id === srv.id), 'inativo não aparece para agendar');
  assert.ok(m.app.servicos(true).some((s) => s.id === srv.id), 'mas continua na lista de gestão');
});

// ---------- Vínculo pelo lado do profissional ----------
test('vincularServicosDoProfissional grava em srv.profs e o serviço reflete na hora (profissional -> serviço)', async () => {
  const m = await prontoComoAdmin();
  const camila = m.byNome('Camila Rocha'), bianca = m.byNome('Bianca Lopes');
  const daBianca = m.app.servicos().filter((s) => s.profs.includes(bianca.id) && !s.profs.includes(camila.id));
  const alvo = daBianca[0];
  const antes = m.app.servicos().filter((s) => s.profs.includes(camila.id)).map((s) => s.id);
  const r = await m.app.vincularServicosDoProfissional(camila.id, [...antes, alvo.id]);
  assert.deepEqual(r, { adicionados: 1, removidos: 0 });
  assert.ok(m.app.servico(alvo.id).profs.includes(camila.id));
  assert.ok(m.app.servico(alvo.id).profs.includes(bianca.id), 'quem já fazia continua');
  // E agora dá para agendar com o vínculo novo.
  const it = await m.app.agendar({ cliId: renata(m).id, data: DIA, hora: '10:00', profId: camila.id, srvId: alvo.id });
  assert.equal(it.srvId, alvo.id);
});

test('"nenhum" tira só o vínculo dele, sem mexer nos demais profissionais nem no resto do cadastro', async () => {
  const m = await prontoComoAdmin();
  const camila = m.byNome('Camila Rocha'), bianca = m.byNome('Bianca Lopes');
  const compartilhado = await m.app.salvarServico({ ...novo, nome: 'Compartilhado', profs: [camila.id, bianca.id] });
  const r = await m.app.vincularServicosDoProfissional(camila.id, []);
  assert.ok(r.removidos >= 1 && r.adicionados === 0);
  assert.ok(m.app.servicos().every((s) => !s.profs.includes(camila.id)));
  assert.deepEqual(m.app.servico(compartilhado.id).profs, [bianca.id]);
  assert.equal(m.app.servico(compartilhado.id).preco, novo.preco);
  assert.equal(m.app.prof(camila.id).comissao, camila.comissao);
});

test('"marcar todos" liga o profissional a todos os serviços; repetir não grava nem audita de novo', async () => {
  const m = await prontoComoAdmin();
  const camila = m.byNome('Camila Rocha');
  const todos = m.app.servicos().map((s) => s.id);
  await m.app.vincularServicosDoProfissional(camila.id, todos);
  assert.ok(m.app.servicos().every((s) => s.profs.includes(camila.id)));
  const n = m.app.auditoria().length;
  assert.deepEqual(await m.app.vincularServicosDoProfissional(camila.id, todos), { adicionados: 0, removidos: 0 });
  assert.equal(m.app.auditoria().length, n);
});

test('serviço inativo em que ele está continua vinculado; id desconhecido é ignorado; a regra de comissão do serviço retirado some', async () => {
  const m = await prontoComoAdmin();
  const camila = m.byNome('Camila Rocha');
  const [a, b] = m.app.servicos().filter((s) => s.profs.includes(camila.id));
  await m.app.salvarProfissional({ ...m.app.prof(camila.id), comissaoServico: { [a.id]: '50', [b.id]: '30' } });
  await m.app.salvarServico({ ...b, ativo: false });
  await m.app.vincularServicosDoProfissional(camila.id, ['id-que-nao-existe']);
  assert.ok(m.app.servico(b.id).profs.includes(camila.id), 'inativo preservado');
  assert.ok(!m.app.servico(a.id).profs.includes(camila.id));
  assert.deepEqual(Object.keys(m.app.prof(camila.id).comissaoServico), [b.id], 'a regra do serviço retirado sai; a do inativo fica');
});

test('exige a permissão dos itens; profissional inexistente e lista inválida são recusados; nada é gravado', async () => {
  const m = await prontoComoAdmin();
  const camila = m.byNome('Camila Rocha');
  await assert.rejects(m.app.vincularServicosDoProfissional('nao-existe', []), /não encontrado/);
  await assert.rejects(m.app.vincularServicosDoProfissional(camila.id, 'x'), /inválida/);
  const ger = await m.app.salvarProfissional({ nome: 'Sem Itens', comissao: 0, servIds: [] });
  await m.app.salvarPermissoes(ger.id, { ...m.app.prof(ger.id).perm, gestao_equipe: 1, gestao_itens: 0 });
  await m.app.definirPin(ger.id, '135790');
  await entrarComo(m, ger.id, '135790');
  const antes = JSON.stringify(m.app.servicos(true));
  await assert.rejects(m.app.vincularServicosDoProfissional(camila.id, []), /permissão/);
  assert.equal(JSON.stringify(m.app.servicos(true)), antes);
  // Sem a permissão, também não cria, edita nem exclui serviço.
  await assert.rejects(m.app.salvarServico(novo), /permissão/);
  await assert.rejects(m.app.excluirServico(m.app.servicos()[0].id), /permissão/);
  // Mas a lista continua legível (modo leitura na tela).
  assert.ok(m.app.servicos(true).length > 0);
});

// ---------- Vínculo pelo lado do serviço ----------
test('serviço -> profissional: marcar quem executa aparece na ficha do profissional (mesma fonte)', async () => {
  const m = await prontoComoAdmin();
  const camila = m.byNome('Camila Rocha');
  const s = await m.app.salvarServico({ ...novo, profs: [] });
  assert.ok(!m.app.servicos().filter((x) => x.profs.includes(camila.id)).some((x) => x.id === s.id));
  await m.app.salvarServico({ ...s, profs: [camila.id] });
  assert.ok(m.app.servicos().filter((x) => x.profs.includes(camila.id)).some((x) => x.id === s.id));
  await assert.rejects(m.app.agendar({ cliId: renata(m).id, data: DIA, hora: '09:00', profId: m.byNome('Bianca Lopes').id, srvId: s.id }), /não executa/);
  await m.app.agendar({ cliId: renata(m).id, data: DIA, hora: '09:00', profId: camila.id, srvId: s.id });
});
