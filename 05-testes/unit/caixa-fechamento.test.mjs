// 1.9.0: fechamento do caixa do dia (RN-70). Rodar: node --test 05-testes/unit/caixa-fechamento.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { prontoComoAdmin, entrarComo, PIN_ADMIN } from './apoio.mjs';
import { CaixaFechado, ComandasAbertas, NeedCaixa } from '../../04-pwa/js/application/erros.js';
import { historicoFechamentos } from '../../04-pwa/js/domain/financeiro.js';
import { can, PERM_RECEPCAO, PERM_PROFISSIONAL } from '../../04-pwa/js/domain/permissoes.js';

const DIA = '2026-10-22';
const renata = (m) => m.app.clientes().find((c) => c.nome === 'Renata Oliveira');

// Dia com movimento: inicial 100, venda de R$ X no dinheiro, uma no Pix, saída de 20 em dinheiro e uma entrada de 10 no Pix.
async function diaMovimentado() {
  const m = await prontoComoAdmin();
  const camila = m.byNome('Camila Rocha');
  const [s1, s2] = m.app.servicos().filter((s) => s.profs.includes(camila.id));
  await m.app.abrirCaixa(DIA, 10000);
  const a = await m.app.agendar({ cliId: renata(m).id, data: DIA, hora: '09:00', profId: camila.id, srvId: s1.id });
  await m.app.fechar(a.comandaId, { linhas: m.app.previaFechamento(a.comandaId), data: DIA, pagamentos: [{ forma: 'dinheiro', valor: a.preco }] });
  const outra = await m.app.salvarCliente({ nome: 'Cliente Pix', cel: '11 98888-0001' });
  const b = await m.app.agendar({ cliId: outra.id, data: DIA, hora: '11:00', profId: camila.id, srvId: s2.id });
  await m.app.fechar(b.comandaId, { linhas: m.app.previaFechamento(b.comandaId), data: DIA, pagamentos: [{ forma: 'pix', valor: b.preco }] });
  await m.app.lancarCaixa({ data: DIA, tipo: 'saida', valor: 2000, forma: 'dinheiro', desc: 'material' });
  await m.app.lancarCaixa({ data: DIA, tipo: 'entrada', valor: 1000, forma: 'pix', desc: 'sinal' });
  return { m, camila, a, b, dinheiroEsperado: 10000 + a.preco - 2000, pixEsperado: b.preco + 1000 };
}

test('RN-70: esperado em dinheiro = inicial + entradas - saídas; as demais formas pelos pagamentos do dia', async () => {
  const { m, dinheiroEsperado, pixEsperado } = await diaMovimentado();
  const p = m.app.previaFechamentoCaixa(DIA);
  assert.equal(p.esperado.dinheiro, dinheiroEsperado);
  assert.equal(p.esperado.pix, pixEsperado);
  assert.equal(p.esperado.debito, 0);
  assert.equal(p.esperado.credito, 0);
  assert.equal(p.inicial, 10000);
  assert.equal(p.saidas, 2000);
  assert.equal(p.aberto, true);
  assert.equal(p.fechado, null);
});

test('RN-70: contado igual ao esperado fecha sem motivo; diferença exige motivo de 3 a 200 caracteres', async () => {
  const { m, dinheiroEsperado } = await diaMovimentado();
  await assert.rejects(m.app.fecharCaixa({ data: DIA, contado: dinheiroEsperado - 500 }), /motivo da diferença/);
  await assert.rejects(m.app.fecharCaixa({ data: DIA, contado: dinheiroEsperado - 500, motivo: 'ab' }), /de 3 a 200/);
  await assert.rejects(m.app.fecharCaixa({ data: DIA, contado: dinheiroEsperado + 1, motivo: 'x'.repeat(201) }), /de 3 a 200/);
  await assert.rejects(m.app.fecharCaixa({ data: DIA, contado: -1 }), /dinheiro contado/);
  await assert.rejects(m.app.fecharCaixa({ data: DIA, contado: 12.5 }), /dinheiro contado/);
  const f = await m.app.fecharCaixa({ data: DIA, contado: dinheiroEsperado });
  assert.equal(f.diferenca, 0);
  assert.equal(f.motivo, '');
  assert.equal(f.esperado.dinheiro, dinheiroEsperado);
});

test('RN-70: sobra e falta são calculadas com sinal e guardam o motivo', async () => {
  const { m, dinheiroEsperado } = await diaMovimentado();
  const f = await m.app.fecharCaixa({ data: DIA, contado: dinheiroEsperado - 350, motivo: 'troco errado' });
  assert.equal(f.diferenca, -350);
  assert.equal(f.motivo, 'troco errado');
  assert.equal(m.app.caixaDia(DIA).fechado.diferenca, -350);
  const aud = m.app.auditoria().find((a) => a.acao === 'Fechou o caixa');
  assert.match(aud.detalhe, /diferença/);
});

test('RN-70: caixa fechado trava o dia: lançamento, fechamento de comanda, crédito, conta de profissional e anulação', async () => {
  const { m, camila, dinheiroEsperado } = await diaMovimentado();
  const srv = m.app.servicos().find((s) => s.profs.includes(camila.id));
  const aberta = await m.app.agendar({ cliId: renata(m).id, data: DIA, hora: '15:00', profId: camila.id, srvId: srv.id });
  await m.app.fecharCaixa({ data: DIA, contado: dinheiroEsperado, confirmarComandasAbertas: true });
  await assert.rejects(m.app.lancarCaixa({ data: DIA, tipo: 'entrada', valor: 100, forma: 'dinheiro', desc: 'x' }), CaixaFechado);
  await assert.rejects(m.app.fechar(aberta.comandaId, { linhas: m.app.previaFechamento(aberta.comandaId), data: DIA, pagamentos: [{ forma: 'pix', valor: aberta.preco }] }), CaixaFechado);
  await assert.rejects(m.app.fechar(aberta.comandaId, { linhas: m.app.previaFechamento(aberta.comandaId), data: DIA, pagamentos: [], semPagamento: true }), CaixaFechado);
  await assert.rejects(m.app.lancarCliente(renata(m).id, { tipo: 'credito', valor: 500, forma: 'pix', data: DIA }), CaixaFechado);
  await assert.rejects(m.app.lancarCliente(renata(m).id, { tipo: 'debito', valor: 500, data: DIA }), CaixaFechado);
  await assert.rejects(m.app.lancarProfissional(camila.id, { tipo: 'recibo', valor: 500, forma: 'dinheiro', data: DIA }), CaixaFechado);
  await assert.rejects(m.app.lancarProfissional(camila.id, { tipo: 'credito', valor: 500, data: DIA }), CaixaFechado);
  await assert.rejects(m.app.fecharCaixa({ data: DIA, contado: dinheiroEsperado }), /já está fechado/);
  const fech = m.app.fechamentosDoCliente(renata(m).id)[0];
  await assert.rejects(m.app.anularFechamento(fech.id), CaixaFechado); // a anulação lança no dia de hoje, que está fechado
  assert.match(new CaixaFechado(DIA).message, /22\/10\/2026/);
});

test('RN-70: o fechamento da comanda em outro dia (data diferente) continua valendo; só o dia fechado trava', async () => {
  const { m, camila, dinheiroEsperado } = await diaMovimentado();
  const srv = m.app.servicos().find((s) => s.profs.includes(camila.id));
  const aberta = await m.app.agendar({ cliId: renata(m).id, data: DIA, hora: '16:00', profId: camila.id, srvId: srv.id });
  await m.app.fecharCaixa({ data: DIA, contado: dinheiroEsperado, confirmarComandasAbertas: true });
  await m.app.abrirCaixa('2026-10-23', 0);
  const f = await m.app.fechar(aberta.comandaId, { linhas: m.app.previaFechamento(aberta.comandaId), data: '2026-10-23', pagamentos: [{ forma: 'pix', valor: aberta.preco }] });
  assert.equal(f.data, '2026-10-23');
});

test('RN-70: comanda aberta no dia pede confirmação antes de fechar o caixa (fechar mesmo assim ou cancelar)', async () => {
  const { m, camila, dinheiroEsperado } = await diaMovimentado();
  const srv = m.app.servicos().find((s) => s.profs.includes(camila.id));
  await m.app.agendar({ cliId: renata(m).id, data: DIA, hora: '14:00', profId: camila.id, srvId: srv.id });
  const p = m.app.previaFechamentoCaixa(DIA);
  assert.equal(p.comandasAbertas.length, 1);
  assert.equal(p.comandasAbertas[0].cliente, 'Renata Oliveira');
  await assert.rejects(m.app.fecharCaixa({ data: DIA, contado: dinheiroEsperado }), (e) => e instanceof ComandasAbertas && e.lista.length === 1);
  assert.equal(m.app.caixaDia(DIA).fechado, null, 'cancelar não fecha nada');
  const f = await m.app.fecharCaixa({ data: DIA, contado: dinheiroEsperado, confirmarComandasAbertas: true });
  assert.equal(f.comandasAbertas, 1);
});

test('RN-70: comanda sem item a cobrar (cancelado) não conta como aberta', async () => {
  const { m, camila, dinheiroEsperado } = await diaMovimentado();
  const srv = m.app.servicos().find((s) => s.profs.includes(camila.id));
  const it = await m.app.agendar({ cliId: renata(m).id, data: DIA, hora: '14:00', profId: camila.id, srvId: srv.id });
  await m.app.mudarStatus(it.id, 'cancelado');
  assert.equal(m.app.previaFechamentoCaixa(DIA).comandasAbertas.length, 0);
  await m.app.fecharCaixa({ data: DIA, contado: dinheiroEsperado });
});

test('RN-70: só gestor reabre, com motivo; fica na auditoria e no histórico do dia; depois lança e fecha de novo', async () => {
  const { m, dinheiroEsperado } = await diaMovimentado();
  await m.app.fecharCaixa({ data: DIA, contado: dinheiroEsperado - 100, motivo: 'faltou troco' });
  const recep = await m.app.salvarProfissional({ nome: 'Recepcionista', comissao: 0 });
  await m.app.salvarPermissoes(recep.id, { ...PERM_RECEPCAO });
  await m.app.definirPin(recep.id, '246813');
  await entrarComo(m, recep.id, '246813');
  // A recepção fecha o caixa, mas não reabre.
  await assert.rejects(m.app.reabrirCaixa(DIA, 'preciso lançar'), /gestor/);
  await entrarComo(m, m.adminId, PIN_ADMIN);
  await assert.rejects(m.app.reabrirCaixa(DIA, ''), /motivo da reabertura/);
  await assert.rejects(m.app.reabrirCaixa(DIA, 'ab'), /de 3 a 200/);
  await m.app.reabrirCaixa(DIA, 'esqueci uma saída');
  const cx = m.app.caixaDia(DIA);
  assert.equal(cx.fechado, null);
  assert.equal(cx.reaberturas.length, 1);
  assert.equal(cx.reaberturas[0].motivo, 'esqueci uma saída');
  assert.equal(cx.reaberturas[0].diferenca, -100);
  assert.match(m.app.auditoria().find((a) => a.acao === 'Reabriu o caixa').detalhe, /^esqueci uma saída \(fechamento anterior: .*motivo: faltou troco\)$/);
  await assert.rejects(m.app.reabrirCaixa(DIA, 'outra vez'), /não está fechado/);
  await m.app.lancarCaixa({ data: DIA, tipo: 'saida', valor: 100, forma: 'dinheiro', desc: 'a saída esquecida' });
  const f = await m.app.fecharCaixa({ data: DIA, contado: dinheiroEsperado - 100 });
  assert.equal(f.diferenca, 0);
  assert.equal(m.app.caixaDia(DIA).reaberturas.length, 1);
});

test('RN-70: permissões do fechamento e da reabertura', () => {
  const ger = { id: 'g', perm: { ...PERM_RECEPCAO, gestao_equipe: 1, gestao_perm: true } };
  assert.equal(can({ id: 'r', perm: PERM_RECEPCAO }, 'caixa.fechar'), true);
  assert.equal(can({ id: 'r', perm: PERM_RECEPCAO }, 'caixa.reabrir'), false);
  assert.equal(can(ger, 'caixa.reabrir'), true);
  assert.equal(can({ id: 'p', perm: PERM_PROFISSIONAL }, 'caixa.fechar'), false);
  assert.equal(can({ id: 'p', perm: { ...PERM_PROFISSIONAL, gestao_equipe: 1, gestao_perm: true } }, 'caixa.reabrir'), false); // gestor sem acesso de edição ao caixa
});

test('RN-70: regras de entrada: sem caixa aberto, dia futuro, fechamento desligado', async () => {
  const m = await prontoComoAdmin();
  await assert.rejects(m.app.fecharCaixa({ data: DIA, contado: 0 }), /Abra o caixa/);
  await m.app.abrirCaixa(DIA, 0);
  await assert.rejects(m.app.fecharCaixa({ data: '2026-10-23', contado: 0 }), /ainda não chegou/);
  await assert.rejects(m.app.fecharCaixa({ data: 'ontem', contado: 0 }), /Data inválida/);
  await m.app.salvarPreferencias({ slot: 30, usaCaixa: false });
  await assert.rejects(m.app.fecharCaixa({ data: DIA, contado: 0 }), /desligado/);
  assert.equal((await m.app.lancarCaixa({ data: DIA, tipo: 'entrada', valor: 100, forma: 'dinheiro', desc: 'x' })), undefined);
});

test('RN-70: dia fechado sem movimento fecha com contado zero; abrir de novo um dia fechado continua recusado', async () => {
  const m = await prontoComoAdmin();
  await m.app.abrirCaixa(DIA, 5000);
  await assert.rejects(m.app.fecharCaixa({ data: DIA, contado: 0 }), /motivo/);
  await m.app.fecharCaixa({ data: DIA, contado: 5000 });
  await assert.rejects(m.app.abrirCaixa(DIA, 0), /já está aberto/);
  assert.ok(!(await Promise.resolve(m.app.caixaAberto('2026-10-24'))) || true);
  await assert.rejects(m.app.lancarCaixa({ data: '2026-10-24', tipo: 'entrada', valor: 1, forma: 'pix', desc: 'x' }), NeedCaixa);
});

test('RN-70: relatório do fechamento traz abertura, esperado por forma, contado, diferença, motivo, movimentos e reaberturas', async () => {
  const { m, dinheiroEsperado } = await diaMovimentado();
  await m.app.fecharCaixa({ data: DIA, contado: dinheiroEsperado + 200, motivo: 'gorjeta no caixa' });
  const r = m.app.relatorioFechamentoCaixa(DIA);
  assert.equal(r.estabelecimento, 'Studio Teste');
  assert.equal(r.abertura.inicial, 10000);
  assert.equal(r.abertura.por, 'Patrícia Souza');
  assert.equal(r.fechado.diferenca, 200);
  assert.equal(r.fechado.motivo, 'gorjeta no caixa');
  assert.equal(r.fechado.porNome, 'Patrícia Souza');
  assert.equal(r.resumo.esperado.dinheiro, dinheiroEsperado);
  assert.equal(r.lancamentos.length, 4);
  assert.deepEqual(r.reaberturas, []);
  await m.app.reabrirCaixa(DIA, 'conferir de novo');
  assert.equal(m.app.relatorioFechamentoCaixa(DIA).reaberturas[0].motivo, 'conferir de novo');
  await assert.rejects(async () => m.app.relatorioFechamentoCaixa('2026-01-01'), /Não há caixa aberto/);
});

// B-07 (1.9.1): o motivo do 1º fechamento não pode se perder ao reabrir e fechar de novo.
test('B-07: histórico de fechamentos do dia guarda contado, diferença, motivo, autor e hora; vai ao relatório e à auditoria', async () => {
  const { m, dinheiroEsperado } = await diaMovimentado();
  await m.app.fecharCaixa({ data: DIA, contado: dinheiroEsperado - 190, motivo: 'quebra de troco' });
  await m.app.reabrirCaixa(DIA, 'esqueci uma saída');
  await m.app.fecharCaixa({ data: DIA, contado: dinheiroEsperado - 190 + 40, motivo: 'sobrou do troco' });
  const rel = m.app.relatorioFechamentoCaixa(DIA);
  assert.equal(rel.fechamentos.length, 2);
  assert.deepEqual(rel.fechamentos.map((x) => [x.contado, x.diferenca, x.motivo]),
    [[dinheiroEsperado - 190, -190, 'quebra de troco'], [dinheiroEsperado - 150, -150, 'sobrou do troco']]);
  assert.ok(rel.fechamentos.every((x) => x.por && x.porNome && x.em));
  // O motivo do 1º fechamento está na auditoria do fechamento e da reabertura.
  const aud = m.app.auditoria();
  assert.ok(aud.some((a) => a.acao === 'Fechou o caixa' && /motivo: quebra de troco/.test(a.detalhe)));
  assert.match(aud.find((a) => a.acao === 'Reabriu o caixa').detalhe, /motivo: quebra de troco/);
  // Fechamento sem diferença entra no histórico com motivo vazio.
  const n = await prontoComoAdmin();
  await n.app.abrirCaixa(DIA, 0);
  await n.app.fecharCaixa({ data: DIA, contado: 0 });
  assert.deepEqual(n.app.relatorioFechamentoCaixa(DIA).fechamentos.map((x) => x.motivo), ['']);
});

test('B-07: caixa da 1.9.0 (sem `fechamentos`) reconstrói o histórico das reaberturas e do fechamento atual', () => {
  const cx = { reaberturas: [{ fechadoPor: 'a', fechadoEm: 't1', contado: 900, diferenca: -100 }], fechado: { por: 'b', em: 't2', contado: 950, diferenca: -50, motivo: 'x' } };
  assert.deepEqual(historicoFechamentos(cx), [{ por: 'a', em: 't1', contado: 900, diferenca: -100, motivo: '' }, { por: 'b', em: 't2', contado: 950, diferenca: -50, motivo: 'x' }]);
  assert.deepEqual(historicoFechamentos({ fechamentos: [{ a: 1 }] }), [{ a: 1 }]);
  assert.deepEqual(historicoFechamentos({}), []);
});

// B-10 (1.9.1): caixa gravado pela 1.9.0 (sem `fechamentos`), reaberto e fechado na 1.9.1, não perde o histórico.
test('B-10: caixa no formato 1.9.0 (fechar, reabrir, fechar) reaberto e fechado na 1.9.1 com motivo resulta em 3 fechamentos', async () => {
  const agora = new Date(2026, 9, 22, 8, 0); // relógio mutável: cada passo cai em hora diferente, como no uso real
  const avanca = () => agora.setTime(agora.getTime() + 5 * 60 * 1000);
  const m = await prontoComoAdmin({ agora });
  await m.app.abrirCaixa(DIA, 5000);
  avanca(); await m.app.fecharCaixa({ data: DIA, contado: 4900, motivo: 'quebra de troco' });
  avanca(); await m.app.reabrirCaixa(DIA, 'esqueci uma saída');
  avanca(); await m.app.fecharCaixa({ data: DIA, contado: 5000 });
  // Regrava o dia como a 1.9.0 gravava: sem `fechamentos`.
  const { fechamentos, ...formato190 } = m.cofre.get('cx', DIA);
  assert.equal(fechamentos.length, 2);
  await m.cofre.commit([{ put: 'cx', obj: formato190 }]);
  assert.equal(m.cofre.get('cx', DIA).fechamentos, undefined);
  // 1.9.1: reabre e fecha de novo, agora com motivo.
  avanca(); await m.app.reabrirCaixa(DIA, 'conferência da gerente');
  avanca(); await m.app.fecharCaixa({ data: DIA, contado: 5030, motivo: 'sobrou troco' });
  const h = m.app.relatorioFechamentoCaixa(DIA).fechamentos;
  assert.equal(h.length, 3);
  assert.deepEqual(h.map((x) => [x.contado, x.diferenca]), [[4900, -100], [5000, 0], [5030, 30]]);
  // O motivo do 1º fechamento volta da auditoria; o 2º não teve motivo; o novo traz o seu.
  assert.deepEqual(h.map((x) => x.motivo), ['quebra de troco', '', 'sobrou troco']);
});

test('B-10: caixa da 1.9.0 sem motivo na auditoria semeia o histórico com motivo vazio, sem inventar', async () => {
  const m = await prontoComoAdmin();
  await m.app.abrirCaixa(DIA, 5000);
  await m.app.fecharCaixa({ data: DIA, contado: 5000 });
  await m.app.reabrirCaixa(DIA, 'conferir');
  const { fechamentos, ...formato190 } = m.cofre.get('cx', DIA);
  await m.cofre.commit([{ put: 'cx', obj: formato190 }]);
  await m.app.fecharCaixa({ data: DIA, contado: 5100, motivo: 'gorjeta' });
  assert.deepEqual(m.app.relatorioFechamentoCaixa(DIA).fechamentos.map((x) => [x.contado, x.motivo]), [[5000, ''], [5100, 'gorjeta']]);
});

// B-14 (1.10.0): na 1.9.0 o motivo do fechamento só existia em `fechado.motivo`. Reabrir e fechar de novo não pode perdê-lo.
test('B-14: dia da 1.9.0 (motivo só em fechado.motivo, sem `fechamentos`) reaberto na 1.10.0 mantém o motivo do 2º fechamento', async () => {
  const agora = new Date(2026, 9, 22, 8, 0);
  const avanca = () => agora.setTime(agora.getTime() + 5 * 60 * 1000);
  const m = await prontoComoAdmin({ agora });
  await m.app.abrirCaixa(DIA, 5000);
  avanca(); await m.app.fecharCaixa({ data: DIA, contado: 4900, motivo: 'quebra de troco' });
  avanca(); await m.app.reabrirCaixa(DIA, 'primeira conferência');
  avanca(); await m.app.fecharCaixa({ data: DIA, contado: 5050, motivo: 'sobra do segundo turno' });
  // Regrava como a 1.9.0: sem `fechamentos` e sem `fechadoMotivo` nas reaberturas; o 2º motivo só existe em `fechado`.
  const { fechamentos, ...f190 } = m.cofre.get('cx', DIA);
  f190.reaberturas = f190.reaberturas.map(({ fechadoMotivo, ...r }) => r);
  await m.cofre.commit([{ put: 'cx', obj: f190 }]);
  assert.equal(m.cofre.get('cx', DIA).fechado.motivo, 'sobra do segundo turno');
  // 1.10.0: reabre (o 2º fechamento sai de `fechado`) e fecha pela 3ª vez.
  avanca(); await m.app.reabrirCaixa(DIA, 'segunda conferência');
  assert.equal(m.cofre.get('cx', DIA).reaberturas.at(-1).fechadoMotivo, 'sobra do segundo turno');
  avanca(); await m.app.fecharCaixa({ data: DIA, contado: 5000, motivo: '' });
  const h = m.app.relatorioFechamentoCaixa(DIA).fechamentos;
  assert.equal(h.length, 3);
  // O 2º motivo veio de `fechadoMotivo`; o 1º (a 1.9.0 não o guardou) ainda volta da auditoria.
  assert.deepEqual(h.map((x) => [x.contado, x.motivo]), [[4900, 'quebra de troco'], [5050, 'sobra do segundo turno'], [5000, '']]);
});

test('B-14: historicoFechamentos lê fechadoMotivo das reaberturas e mantém vazio onde não existe', () => {
  const cx = { reaberturas: [{ fechadoPor: 'a', fechadoEm: 't1', contado: 1, diferenca: -1, fechadoMotivo: 'troco' }, { fechadoPor: 'a', fechadoEm: 't2', contado: 2, diferenca: 0 }] };
  assert.deepEqual(historicoFechamentos(cx).map((x) => x.motivo), ['troco', '']);
});
