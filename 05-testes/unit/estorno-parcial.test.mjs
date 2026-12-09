// 1.9.0: estorno parcial (RN-71), junto da anulação total que já existia (RN-36). Rodar: node --test 05-testes/unit/estorno-parcial.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { prontoComoAdmin, entrarComo, PIN_ADMIN } from './apoio.mjs';
import { CaixaFechado, NeedCaixa } from '../../04-pwa/js/application/erros.js';
import { planejarEstorno, saldoEstornavel, situacaoEstorno } from '../../04-pwa/js/domain/estorno.js';

const DIA = '2026-10-22';
const HOJE = DIA; // o relógio fixo de apoio.mjs é o dia do fechamento: o estorno cai no mesmo dia, salvo quando o teste muda o relógio

// Comanda com 2 serviços de profissionais diferentes (Camila 40%, Bianca 40% -> ajustados), paga no Pix.
async function fechada({ pag = 'pix', desconto = 0 } = {}) {
  const m = await prontoComoAdmin();
  const camila = m.byNome('Camila Rocha'), bianca = m.byNome('Bianca Lopes');
  await m.app.salvarProfissional({ ...camila, comissao: 40 });
  await m.app.salvarProfissional({ ...bianca, comissao: 50 });
  const sc = m.app.servicos().find((s) => s.profs.includes(camila.id)), sb = m.app.servicos().find((s) => s.profs.includes(bianca.id));
  const renata = m.app.clientes().find((c) => c.nome === 'Renata Oliveira');
  await m.app.abrirCaixa(DIA, 0);
  const a = await m.app.agendar({ cliId: renata.id, data: DIA, hora: '09:00', profId: camila.id, srvId: sc.id });
  const b = await m.app.agendar({ cliId: renata.id, data: DIA, hora: '12:00', profId: bianca.id, srvId: sb.id });
  const linhas = m.app.previaFechamento(a.comandaId).map((l) => (l.itemId === a.id ? { ...l, desconto } : l));
  const total = linhas.reduce((s, l) => s + l.preco - l.desconto, 0);
  const f = await m.app.fechar(a.comandaId, { linhas, data: DIA, pagamentos: [{ forma: pag, valor: total }] });
  return { m, camila, bianca, renata, a, b, f, total };
}
const contaProf = (m, p) => m.app.saldo('prof:' + p.id);

test('estorno por valor: motivo obrigatório, valor entre R$ 0,01 e o saldo, sai no caixa do dia do estorno pela forma escolhida', async () => {
  const { m, f, total } = await fechada();
  const base = { modo: 'valor', forma: 'pix', comissao: 'nenhuma' };
  await assert.rejects(m.app.estornarFechamento(f.id, { ...base, valor: 1000 }), /motivo do estorno/);
  await assert.rejects(m.app.estornarFechamento(f.id, { ...base, valor: 1000, motivo: 'ab' }), /de 3 a 200/);
  await assert.rejects(m.app.estornarFechamento(f.id, { ...base, valor: 0, motivo: 'cliente desistiu' }), /maior que zero/);
  await assert.rejects(m.app.estornarFechamento(f.id, { ...base, valor: total + 1, motivo: 'cliente desistiu' }), /passa do máximo/);
  await assert.rejects(m.app.estornarFechamento(f.id, { ...base, valor: 1000.5, motivo: 'cliente desistiu' }), /maior que zero/);
  await assert.rejects(m.app.estornarFechamento(f.id, { ...base, forma: 'bitcoin', valor: 1000, motivo: 'cliente desistiu' }), /Escolha como/);
  const caixaAntes = m.app.saldoCaixa(HOJE);
  const e = await m.app.estornarFechamento(f.id, { ...base, valor: 1000, motivo: 'cliente desistiu' });
  assert.equal(e.valor, 1000);
  assert.equal(m.app.saldoCaixa(HOJE), caixaAntes - 1000);
  const l = m.app.lancsCaixaDia(HOJE).find((x) => x.cat === 'Estorno');
  assert.equal(l.valor, -1000);
  assert.equal(l.forma, 'pix');
  assert.equal(l.origem, f.id);
  assert.match(l.desc, /Estorno do fechamento nº 000001.*cliente desistiu/);
  assert.equal(saldoEstornavel(m.app.fechamento(f.id)), total - 1000);
  assert.equal(situacaoEstorno(m.app.fechamento(f.id)), 'parcial');
  assert.ok(m.app.auditoria().find((a) => a.acao === 'Estornou fechamento'));
});

test('vários estornos parciais até zerar; depois de zerado, nada mais; os itens mantêm o status pago e a comanda segue fechada', async () => {
  const { m, f, total, a } = await fechada();
  const b = { modo: 'valor', forma: 'dinheiro', comissao: 'nenhuma' };
  await m.app.estornarFechamento(f.id, { ...b, valor: 1000, motivo: 'parte um' });
  await m.app.estornarFechamento(f.id, { ...b, valor: total - 1000, motivo: 'parte dois' });
  assert.equal(situacaoEstorno(m.app.fechamento(f.id)), 'estornado');
  await assert.rejects(m.app.estornarFechamento(f.id, { ...b, valor: 1, motivo: 'mais um' }), /já foi estornado por inteiro/);
  assert.equal(m.app.fechamento(f.id).estornos.length, 2);
  assert.equal(m.app.item(a.id).status, 'pago');
  assert.equal(m.app.comanda(a.comandaId).status, 'fechada');
  assert.equal(m.app.saldoCaixa(HOJE), 0); // entrou o total e saiu o total
});

test('estorno por item: devolve o líquido dos itens escolhidos; item já estornado não repete; soma acima do saldo é recusada', async () => {
  const { m, f, a, b } = await fechada({ desconto: 500 });
  const liquidoA = f.linhas.find((l) => l.itemId === a.id).preco - 500;
  const e = await m.app.estornarFechamento(f.id, { modo: 'itens', itens: [a.id], forma: 'pix', comissao: 'nenhuma', motivo: 'serviço mal feito' });
  assert.equal(e.valor, liquidoA);
  assert.deepEqual(e.itens, [a.id]);
  await assert.rejects(m.app.estornarFechamento(f.id, { modo: 'itens', itens: [a.id], forma: 'pix', comissao: 'nenhuma', motivo: 'de novo' }), /já foi estornado|não está neste/);
  await assert.rejects(m.app.estornarFechamento(f.id, { modo: 'itens', itens: [], forma: 'pix', comissao: 'nenhuma', motivo: 'vazio' }), /ao menos um item/);
  await assert.rejects(m.app.estornarFechamento(f.id, { modo: 'itens', itens: ['nao-existe'], forma: 'pix', comissao: 'nenhuma', motivo: 'xx x' }), /não está neste/);
  const e2 = await m.app.estornarFechamento(f.id, { modo: 'itens', itens: [b.id], forma: 'pix', comissao: 'nenhuma', motivo: 'o outro também' });
  assert.equal(e2.valor, f.linhas.find((l) => l.itemId === b.id).preco);
  assert.equal(situacaoEstorno(m.app.fechamento(f.id)), 'estornado');
});

test('comissão no estorno por item: integral e proporcional (fechamento totalmente pago) devolvem a comissão do item; nenhuma não devolve', async () => {
  const { m, f, a, camila, bianca } = await fechada();
  const comA = f.linhas.find((l) => l.itemId === a.id).comissao;
  const antes = contaProf(m, camila), antesB = contaProf(m, bianca);
  const e = await m.app.estornarFechamento(f.id, { modo: 'itens', itens: [a.id], forma: 'pix', comissao: 'integral', motivo: 'devolver tudo' });
  assert.deepEqual(e.comissoes, [{ profId: camila.id, valor: comA }]);
  assert.equal(contaProf(m, camila), antes - comA);
  assert.equal(contaProf(m, bianca), antesB); // quem não fez o item não é mexido
  const l = m.app.lancs('prof:' + camila.id).find((x) => x.cat === 'Estorno de comissão');
  assert.equal(l.valor, -comA);
  // Nenhuma: nada devolvido.
  const outra = await fechada();
  const e2 = await outra.m.app.estornarFechamento(outra.f.id, { modo: 'itens', itens: [outra.a.id], forma: 'pix', comissao: 'nenhuma', motivo: 'sem tocar na comissão' });
  assert.deepEqual(e2.comissoes, []);
  assert.equal(outra.m.app.lancs('prof:' + outra.camila.id).filter((x) => x.cat === 'Estorno de comissão').length, 0);
});

test('comissão no estorno por valor: proporcional = comissão x estornado/pago, com arredondamento acumulado; zerar devolve o que falta', async () => {
  const { m, f, camila, bianca } = await fechada();
  const comTotal = f.linhas.reduce((s, l) => s + l.comissao, 0);
  const total = f.total;
  const metade = Math.floor(total / 2);
  const e1 = await m.app.estornarFechamento(f.id, { modo: 'valor', valor: metade, forma: 'pix', comissao: 'proporcional', motivo: 'metade' });
  const dev1 = e1.comissoes.reduce((s, c) => s + c.valor, 0);
  const esperado1 = f.linhas.reduce((s, l) => s + Math.round(l.comissao * metade / total), 0);
  assert.ok(Math.abs(dev1 - esperado1) <= 1, `devolvido ${dev1} esperado ~${esperado1}`);
  const e2 = await m.app.estornarFechamento(f.id, { modo: 'valor', valor: total - metade, forma: 'pix', comissao: 'proporcional', motivo: 'o resto' });
  const dev2 = e2.comissoes.reduce((s, c) => s + c.valor, 0);
  assert.equal(dev1 + dev2, comTotal, 'ao zerar o fechamento a comissão devolvida soma a comissão lançada');
  assert.equal(contaProf(m, camila), 0);
  assert.equal(contaProf(m, bianca), 0);
});

test('comissão integral no estorno por valor devolve toda a comissão ainda não devolvida, e nunca passa dela', async () => {
  const { m, f, camila } = await fechada();
  const comTotal = f.linhas.reduce((s, l) => s + l.comissao, 0);
  const e = await m.app.estornarFechamento(f.id, { modo: 'valor', valor: 100, forma: 'pix', comissao: 'integral', motivo: 'o gestor decidiu' });
  assert.equal(e.comissoes.reduce((s, c) => s + c.valor, 0), comTotal);
  const e2 = await m.app.estornarFechamento(f.id, { modo: 'valor', valor: 100, forma: 'pix', comissao: 'integral', motivo: 'segundo estorno' });
  assert.deepEqual(e2.comissoes, []); // já devolveu tudo
  assert.equal(contaProf(m, camila), 0);
  await assert.rejects(m.app.estornarFechamento(f.id, { modo: 'valor', valor: 100, forma: 'pix', comissao: 'talvez', motivo: 'forma errada' }), /integral, proporcional ou nenhuma/);
});

test('comissão já paga: o estorno deixa o saldo do profissional negativo (será descontado depois)', async () => {
  const { m, f, a, camila } = await fechada();
  const comA = f.linhas.find((l) => l.itemId === a.id).comissao;
  await m.app.lancarProfissional(camila.id, { tipo: 'recibo', valor: comA, forma: 'dinheiro' });
  assert.equal(contaProf(m, camila), 0);
  await m.app.estornarFechamento(f.id, { modo: 'itens', itens: [a.id], forma: 'pix', comissao: 'integral', motivo: 'já tinha pago a comissão' });
  assert.equal(contaProf(m, camila), -comA);
});

test('forma de devolução: crédito do cliente não mexe no caixa e credita a conta dele; cliente avulso não recebe crédito', async () => {
  const { m, f, renata } = await fechada();
  const caixaAntes = m.app.saldoCaixa(HOJE);
  const saldoAntes = m.app.saldo('cli:' + renata.id);
  await m.app.estornarFechamento(f.id, { modo: 'valor', valor: 2500, forma: 'credito_cliente', comissao: 'nenhuma', motivo: 'vale para a próxima' });
  assert.equal(m.app.saldoCaixa(HOJE), caixaAntes);
  assert.equal(m.app.saldo('cli:' + renata.id), saldoAntes + 2500);
  // Avulso.
  const camila = m.byNome('Camila Rocha');
  const srv = m.app.servicos().find((s) => s.profs.includes(camila.id));
  const it = await m.app.agendar({ avulso: 'Visitante', data: DIA, hora: '16:00', profId: camila.id, srvId: srv.id });
  const fa = await m.app.fechar(it.comandaId, { linhas: m.app.previaFechamento(it.comandaId), data: DIA, pagamentos: [{ forma: 'dinheiro', valor: it.preco }] });
  await assert.rejects(m.app.estornarFechamento(fa.id, { modo: 'valor', valor: 100, forma: 'credito_cliente', comissao: 'nenhuma', motivo: 'sem conta' }), /Cliente avulso/);
});

test('fechamento pendente (sem valor pago) não tem estorno', async () => {
  const { m, f } = await fechada();
  // Relógio de outro dia, com o caixa de hoje ainda não aberto.
  const amanha = await prontoComoAdmin({ agora: new Date(2026, 9, 23, 9, 0) });
  const camila = amanha.byNome('Camila Rocha');
  const srv = amanha.app.servicos().find((s) => s.profs.includes(camila.id));
  const renata = amanha.app.clientes().find((c) => c.nome === 'Renata Oliveira');
  await amanha.app.abrirCaixa('2026-10-23', 0);
  const it = await amanha.app.agendar({ cliId: renata.id, data: '2026-10-23', hora: '10:00', profId: camila.id, srvId: srv.id });
  const pend = await amanha.app.fechar(it.comandaId, { linhas: amanha.app.previaFechamento(it.comandaId), data: '2026-10-23', pagamentos: [], semPagamento: true });
  await assert.rejects(amanha.app.estornarFechamento(pend.id, { modo: 'valor', valor: 100, forma: 'pix', comissao: 'nenhuma', motivo: 'sem pagamento' }), /não teve valor pago/);
  assert.ok(f);
});

test('estorno em fechamento parcialmente pago: o saldo estornável é só o que foi pago; item acima do saldo manda usar o valor', async () => {
  const m = await prontoComoAdmin();
  const camila = m.byNome('Camila Rocha');
  const srv = m.app.servicos().find((s) => s.profs.includes(camila.id));
  const renata = m.app.clientes().find((c) => c.nome === 'Renata Oliveira');
  await m.app.abrirCaixa(DIA, 0);
  const it = await m.app.agendar({ cliId: renata.id, data: DIA, hora: '09:00', profId: camila.id, srvId: srv.id });
  const f = await m.app.fechar(it.comandaId, { linhas: m.app.previaFechamento(it.comandaId), data: DIA, pagamentos: [{ forma: 'pix', valor: 3000 }], semPagamento: true });
  assert.equal(saldoEstornavel(f), 3000);
  await assert.rejects(m.app.estornarFechamento(f.id, { modo: 'itens', itens: [it.id], forma: 'pix', comissao: 'nenhuma', motivo: 'tudo' }), /estorno por valor/);
  await assert.rejects(m.app.estornarFechamento(f.id, { modo: 'valor', valor: 3001, forma: 'pix', comissao: 'nenhuma', motivo: 'tudo' }), /passa do máximo/);
  const e = await m.app.estornarFechamento(f.id, { modo: 'valor', valor: 3000, forma: 'pix', comissao: 'proporcional', motivo: 'devolver o pago' });
  assert.equal(e.valor, 3000);
  assert.equal(m.app.saldo('cli:' + renata.id), -(it.preco - 3000)); // a dívida pendente do cliente não muda
  // Comissão proporcional ao pago: item inteiro de 100% de comissão acumulada, 3000 de pago.
  const comTotal = f.linhas[0].comissao;
  assert.equal(e.comissoes[0].valor, comTotal); // zerou o estornável: devolve tudo o que falta
});

test('bloqueado se o dia do estorno (hoje) está com o caixa fechado; reabrir libera', async () => {
  const { m, f, total } = await fechada();
  await m.app.fecharCaixa({ data: HOJE, contado: m.app.previaFechamentoCaixa(HOJE).esperado.dinheiro });
  await assert.rejects(m.app.estornarFechamento(f.id, { modo: 'valor', valor: 100, forma: 'credito_cliente', comissao: 'nenhuma', motivo: 'dia fechado' }), CaixaFechado);
  await assert.rejects(m.app.estornarFechamento(f.id, { modo: 'valor', valor: 100, forma: 'pix', comissao: 'nenhuma', motivo: 'dia fechado' }), CaixaFechado);
  assert.equal(m.app.fechamento(f.id).estornos, undefined);
  await m.app.reabrirCaixa(HOJE, 'estorno urgente');
  await m.app.estornarFechamento(f.id, { modo: 'valor', valor: 100, forma: 'pix', comissao: 'nenhuma', motivo: 'agora vai' });
  assert.equal(saldoEstornavel(m.app.fechamento(f.id)), total - 100);
});

test('estorno de um fechamento de dia passado sai no caixa de HOJE, com referência ao original', async () => {
  const m = await prontoComoAdmin({ agora: new Date(2026, 9, 22, 8, 0) });
  const camila = m.byNome('Camila Rocha');
  const srv = m.app.servicos().find((s) => s.profs.includes(camila.id));
  const renata = m.app.clientes().find((c) => c.nome === 'Renata Oliveira');
  await m.app.abrirCaixa('2026-10-21', 0);
  const it = await m.app.agendar({ cliId: renata.id, data: '2026-10-21', hora: '09:00', profId: camila.id, srvId: srv.id, confirmarPassado: true });
  const f = await m.app.fechar(it.comandaId, { linhas: m.app.previaFechamento(it.comandaId), data: '2026-10-21', pagamentos: [{ forma: 'dinheiro', valor: it.preco }] });
  await assert.rejects(m.app.estornarFechamento(f.id, { modo: 'valor', valor: 500, forma: 'dinheiro', comissao: 'nenhuma', motivo: 'dia anterior' }), NeedCaixa); // hoje ainda sem caixa
  await m.app.abrirCaixa('2026-10-22', 0);
  const e = await m.app.estornarFechamento(f.id, { modo: 'valor', valor: 500, forma: 'dinheiro', comissao: 'nenhuma', motivo: 'dia anterior' });
  assert.equal(e.data, '2026-10-22');
  assert.equal(m.app.lancsCaixaDia('2026-10-22').find((l) => l.cat === 'Estorno').valor, -500);
  assert.equal(m.app.lancsCaixaDia('2026-10-21').filter((l) => l.cat === 'Estorno').length, 0);
});

test('anulação total continua: reabre a comanda; mas não depois de estorno parcial e não em fechamento anulado', async () => {
  const { m, f, a } = await fechada();
  await m.app.estornarFechamento(f.id, { modo: 'valor', valor: 100, forma: 'pix', comissao: 'nenhuma', motivo: 'primeiro parcial' });
  await assert.rejects(m.app.anularFechamento(f.id), /estorno parcial/);
  const g = await fechada();
  await g.m.app.anularFechamento(g.f.id);
  assert.equal(g.m.app.comanda(g.a.comandaId).status, 'aberta');
  await assert.rejects(g.m.app.estornarFechamento(g.f.id, { modo: 'valor', valor: 100, forma: 'pix', comissao: 'nenhuma', motivo: 'depois da anulação' }), /anulado/);
  assert.equal(g.m.app.saldoCaixa(HOJE), 0);
  assert.ok(a);
});

test('permissão: só quem anula fechamentos (agenda total com fechar/anular) estorna', async () => {
  const { m, f } = await fechada();
  const prof = await m.app.salvarProfissional({ nome: 'Só Atende', comissao: 0 });
  await m.app.definirPin(prof.id, '246813');
  await entrarComo(m, prof.id, '246813');
  await assert.rejects(m.app.estornarFechamento(f.id, { modo: 'valor', valor: 100, forma: 'pix', comissao: 'nenhuma', motivo: 'sem permissão' }), /permissão/);
  await assert.rejects(async () => m.app.previaEstorno(f.id, { modo: 'valor', valor: 100 }), /permissão/);
  await entrarComo(m, m.adminId, PIN_ADMIN);
  assert.equal(m.app.previaEstorno(f.id, { modo: 'valor', valor: 100, comissao: 'integral' }).valor, 100);
});

test('relatório mensal abate os estornos do faturamento e a comissão devolvida da comissão', async () => {
  const { m, f, total } = await fechada();
  const antes = m.app.relatorioMes('2026-10');
  assert.equal(antes.fat, total);
  const e = await m.app.estornarFechamento(f.id, { modo: 'valor', valor: 3000, forma: 'pix', comissao: 'proporcional', motivo: 'abater' });
  const depois = m.app.relatorioMes('2026-10');
  assert.equal(depois.fat, total - 3000);
  assert.equal(depois.estornado, 3000);
  assert.equal(depois.com, antes.com - e.comissoes.reduce((s, c) => s + c.valor, 0));
});

test('domínio puro: planejarEstorno recusa fechamento anulado, modo desconhecido e itens fora do fechamento', () => {
  const f = { id: 'f', numero: 1, total: 10000, pendente: 0, linhas: [{ itemId: 'i1', profId: 'p1', preco: 10000, desconto: 0, comissao: 4000 }], estornos: [] };
  assert.throws(() => planejarEstorno({ ...f, anulado: { por: 'x' } }, { modo: 'valor', valor: 1 }), /anulado/);
  assert.throws(() => planejarEstorno(f, { modo: 'tanto-faz' }), /por item ou por valor/);
  assert.throws(() => planejarEstorno(f, { modo: 'itens', itens: ['x'] }), /não está neste/);
  const p = planejarEstorno(f, { modo: 'valor', valor: 2500, comissao: 'proporcional' });
  assert.deepEqual(p.comissoes, [{ profId: 'p1', valor: 1000 }]);
  assert.equal(p.saldoDepois, 7500);
});
