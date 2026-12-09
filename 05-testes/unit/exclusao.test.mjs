// 1.9.0: exclusão de cliente, serviço, profissional e produto só sem histórico (RN-65). Rodar: node --test 05-testes/unit/exclusao.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { prontoComoAdmin, entrarComo, PIN_ADMIN } from './apoio.mjs';

const DIA = '2026-10-22';
const cel = (n) => `11 9${String(n).padStart(4, '0')}-${String(n).padStart(4, '0')}`;
const auditoria = (m, acao) => m.app.auditoria().filter((a) => a.acao === acao);

async function cenario() {
  const m = await prontoComoAdmin();
  const camila = m.byNome('Camila Rocha');
  const srv = m.app.servicos().find((s) => s.profs.includes(camila.id));
  return { m, camila, srv };
}

test('cliente sem histórico é excluído de vez e a exclusão vai para a auditoria', async () => {
  const { m } = await cenario();
  const c = await m.app.salvarCliente({ nome: 'Para Excluir', cel: cel(1) });
  assert.deepEqual(m.app.usoDe('cli', c.id).total, 0);
  await m.app.excluirCliente(c.id);
  assert.equal(m.app.cliente(c.id), null);
  assert.equal(auditoria(m, 'Excluiu cliente')[0].alvo, 'Para Excluir');
  await assert.rejects(m.app.excluirCliente(c.id), /não encontrado/);
});

test('cliente com agendamento, comanda, fechamento ou lançamento não é excluído; a mensagem diz o motivo e manda inativar', async () => {
  const { m, camila, srv } = await cenario();
  const comAgenda = await m.app.salvarCliente({ nome: 'Com Agenda', cel: cel(2) });
  await m.app.agendar({ cliId: comAgenda.id, data: DIA, hora: '09:00', profId: camila.id, srvId: srv.id });
  await assert.rejects(m.app.excluirCliente(comAgenda.id), /tem histórico \(1 agendamento ou item de comanda, 1 comanda\).*Inative/);
  assert.ok(m.app.cliente(comAgenda.id));
  // Só lançamento na conta (sem agendamento).
  const comConta = await m.app.salvarCliente({ nome: 'Com Conta', cel: cel(3) });
  await m.app.lancarCliente(comConta.id, { tipo: 'debito', valor: 1000, desc: 'ajuste' });
  assert.equal(m.app.usoDe('cli', comConta.id).lancamentos, 1);
  await assert.rejects(m.app.excluirCliente(comConta.id), /1 lançamento/);
  // Com fechamento.
  const comFech = await m.app.salvarCliente({ nome: 'Com Fech', cel: cel(4) });
  const it = await m.app.agendar({ cliId: comFech.id, data: DIA, hora: '11:00', profId: camila.id, srvId: srv.id });
  await m.app.abrirCaixa(DIA, 0);
  await m.app.fechar(it.comandaId, { linhas: m.app.previaFechamento(it.comandaId), data: DIA, pagamentos: [{ forma: 'pix', valor: it.preco }] });
  await assert.rejects(m.app.excluirCliente(comFech.id), /fechamento/);
  // Inativar continua possível e é o caminho indicado.
  await m.app.inativarCliente(comFech.id);
  assert.equal(m.app.cliente(comFech.id).ativo, false);
});

test('cliente que só teve o agendamento excluído (sem fechar) volta a ser excluível', async () => {
  const { m, camila, srv } = await cenario();
  const c = await m.app.salvarCliente({ nome: 'Desistiu', cel: cel(5) });
  const it = await m.app.agendar({ cliId: c.id, data: DIA, hora: '09:00', profId: camila.id, srvId: srv.id });
  await assert.rejects(m.app.excluirCliente(c.id), /histórico/);
  await m.app.removerItem(it.id);
  await m.app.excluirCliente(c.id);
  assert.equal(m.app.cliente(c.id), null);
});

test('serviço nunca usado é excluído e leva junto as regras de comissão por serviço; serviço usado só inativa', async () => {
  const { m, camila, srv } = await cenario();
  const novo = await m.app.salvarServico({ nome: 'Serviço Novo', categoria: 'Teste', duracao: 30, preco: 5000, profs: [camila.id] });
  await m.app.salvarProfissional({ ...camila, comissaoServico: { [novo.id]: 55 } });
  assert.equal(m.app.prof(camila.id).comissaoServico[novo.id], 55);
  await m.app.excluirServico(novo.id);
  assert.equal(m.app.servico(novo.id), null);
  assert.deepEqual(m.app.prof(camila.id).comissaoServico, {});
  assert.equal(auditoria(m, 'Excluiu serviço').length, 1);
  // Usado.
  const renata = m.app.clientes().find((c) => c.nome === 'Renata Oliveira');
  await m.app.agendar({ cliId: renata.id, data: DIA, hora: '09:00', profId: camila.id, srvId: srv.id });
  await assert.rejects(m.app.excluirServico(srv.id), /tem histórico \(1 item de comanda\)/);
  assert.ok(m.app.servico(srv.id));
});

test('produto nunca vendido é excluído; vendido (item de comanda) só inativa', async () => {
  const { m, camila } = await cenario();
  const livre = await m.app.salvarProduto({ nome: 'Produto Livre', venda: { ativo: true, preco: 1000 } });
  await m.app.excluirProduto(livre.id);
  assert.equal(m.app.produto(livre.id), null);
  const vendido = m.app.produtosAVenda()[0];
  const renata = m.app.clientes().find((c) => c.nome === 'Renata Oliveira');
  await m.app.venderProduto({ prodId: vendido.id, qtd: 1, profId: camila.id, cliId: renata.id, data: DIA });
  await assert.rejects(m.app.excluirProduto(vendido.id), /histórico/);
  await m.app.alternarProduto(vendido.id);
  assert.equal(m.app.produto(vendido.id).ativo, false);
});

test('profissional sem histórico é excluído e solta vínculos, comissão de venda, favoritos, bloqueios e o acesso por PIN', async () => {
  const { m, camila } = await cenario();
  const p = await m.app.salvarProfissional({ nome: 'Provisória', comissao: 10, servIds: [m.app.servicos()[0].id] });
  await m.app.definirPin(p.id, '246813');
  await m.app.salvarBloqueio({ profId: p.id, data: DIA, inicio: '10:00', fim: '11:00', motivo: 'x' });
  const prod = m.app.produtos()[0];
  await m.app.salvarComissaoProduto(prod.id, p.id, 5);
  const renata = m.app.clientes().find((c) => c.nome === 'Renata Oliveira');
  await m.app.alternarFavorito(renata.id, p.id);
  assert.equal((await m.app.acessos()).some((l) => l.id === p.id), true);
  await m.app.excluirProfissional(p.id);
  assert.equal(m.app.prof(p.id), null);
  assert.ok(m.app.servicos(true).every((s) => !s.profs.includes(p.id)));
  assert.equal(m.app.produto(prod.id).comissoes[p.id], undefined);
  assert.deepEqual(m.app.cliente(renata.id).favoritos, []);
  assert.deepEqual(m.app.bloqueiosDoDia(DIA).filter((b) => b.profId === p.id), []);
  assert.equal((await m.app.acessos()).some((l) => l.id === p.id), false);
  assert.ok(m.app.prof(camila.id)); // os outros ficam intactos
  assert.equal(auditoria(m, 'Excluiu profissional')[0].alvo, 'Provisória');
});

test('profissional com agendamento, fechamento (inclusive como autor) ou conta não é excluído', async () => {
  const { m, camila, srv } = await cenario();
  const renata = m.app.clientes().find((c) => c.nome === 'Renata Oliveira');
  await m.app.agendar({ cliId: renata.id, data: DIA, hora: '09:00', profId: camila.id, srvId: srv.id });
  await assert.rejects(m.app.excluirProfissional(camila.id), /histórico/);
  const conta = await m.app.salvarProfissional({ nome: 'Com Conta', comissao: 0 });
  await m.app.salvarPermissoes(conta.id, { ...m.app.prof(conta.id).perm, caixa: 2, caixa_abrir: true });
  await m.app.lancarProfissional(conta.id, { tipo: 'debito', valor: 500, desc: 'x' });
  await assert.rejects(m.app.excluirProfissional(conta.id), /1 lançamento/);
  // Quem lançou no caixa tem o nome gravado (autor): também é histórico.
  const caixa = await m.app.salvarProfissional({ nome: 'Caixa Do Dia', comissao: 0 });
  await m.app.salvarPermissoes(caixa.id, { ...m.app.prof(caixa.id).perm, caixa: 2, caixa_abrir: true });
  await m.app.definirPin(caixa.id, '246813');
  await entrarComo(m, caixa.id, '246813');
  await m.app.abrirCaixa(DIA, 0);
  await m.app.lancarCaixa({ data: DIA, tipo: 'entrada', valor: 1000, forma: 'dinheiro', desc: 'troco' });
  await entrarComo(m, m.adminId, PIN_ADMIN);
  await assert.rejects(m.app.excluirProfissional(caixa.id), /histórico/);
});

test('profissional não exclui a si mesmo; com dois gestores um pode excluir o outro, sobrando sempre um gestor', async () => {
  const { m } = await cenario();
  await assert.rejects(m.app.excluirProfissional(m.adminId), /a si mesmo/);
  const g2 = await m.app.salvarProfissional({ nome: 'Segundo Gestor', comissao: 0 });
  await m.app.salvarPermissoes(g2.id, { ...m.app.prof(m.adminId).perm });
  await m.app.definirPin(g2.id, '246813');
  await entrarComo(m, g2.id, '246813');
  await m.app.excluirProfissional(m.adminId); // o administrador original não tem histórico: a configuração inicial só consta da auditoria
  assert.equal(m.app.prof(m.adminId), null);
  await assert.rejects(m.app.excluirProfissional(g2.id), /a si mesmo/); // sobrou um gestor: o próprio g2
});

test('o último gestor de permissões não pode ser excluído por outra pessoa com acesso à equipe', async () => {
  const { m } = await cenario();
  const aux = await m.app.salvarProfissional({ nome: 'Auxiliar Equipe', comissao: 0 });
  await m.app.salvarPermissoes(aux.id, { ...m.app.prof(aux.id).perm, gestao_equipe: 1, gestao_perm: false });
  await m.app.definirPin(aux.id, '246813');
  await entrarComo(m, aux.id, '246813');
  // O administrador é o único gestor de permissões; o auxiliar tem gestão da equipe, mas não gere permissões (e ele tem menos acesso).
  await assert.rejects(m.app.excluirProfissional(m.adminId), /mais acesso|último gestor|histórico/);
  assert.ok(m.app.prof(m.adminId));
});

test('permissão: excluir serviço e produto exige gestão dos itens; excluir cliente exige poder editá-lo', async () => {
  const { m } = await cenario();
  const c = await m.app.salvarCliente({ nome: 'Intocável', cel: cel(9) });
  const novo = await m.app.salvarServico({ nome: 'Só Gestor', categoria: 'Teste', duracao: 30, preco: 100, profs: [] });
  const semAcesso = await m.app.salvarProfissional({ nome: 'Sem Acesso', comissao: 0 });
  await m.app.definirPin(semAcesso.id, '246813');
  await entrarComo(m, semAcesso.id, '246813');
  await assert.rejects(m.app.excluirServico(novo.id), /permissão/);
  await assert.rejects(m.app.excluirProduto(m.app.produtos()[0].id), /permissão/);
  await assert.rejects(m.app.excluirProfissional(m.adminId), /permissão/);
  await assert.rejects(m.app.excluirCliente(c.id), /permissão/); // agenda 2 só edita cliente "dele"
  assert.ok(m.app.cliente(c.id));
});
