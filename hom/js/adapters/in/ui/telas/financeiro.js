// Financeiro: caixa do dia e relatórios.
import { h, icon, money, parseMoney, today, addDays, fmtDate } from '../base.js';
import { can } from '../../../../domain/permissoes.js';
import { FORMAS, FORMAS_CAIXA } from '../../../../domain/financeiro.js';
import { NeedCaixa, ComandasAbertas } from '../../../../application/erros.js';
import { route, go, sheet, closeSheet, toast, field, input, select, emptyState, navRow, rerender, avatar } from '../kit.js';
import { movRow } from './clientes.js';
import { abrirCaixaSheet } from './comanda.js';
import { dayTitle } from './agenda.js';

const dataBR = (iso) => String(iso || '').slice(0, 10).split('-').reverse().join('/');
const horaBR = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const sinal = (c) => (c > 0 ? '+' : c < 0 ? '-' : '') + money(Math.abs(c));

let S; // aplicação (casos de uso), injetada pela raiz de composição

export function registerFinanceiro(app) {
  S = app;
  route('financeiro', () => {
    const me = S.me();
    return { title: 'Financeiro', body: h('div', { class: 'card' },
      can(me, 'caixa.ver') ? navRow('Caixa', () => go('caixa')) : null,
      can(me, 'relatorios') ? navRow('Relatórios', () => go('relatorios')) : null,
      can(me, 'equipe.ver', { profId: me.id }) ? navRow('Minha conta corrente', () => go('profissional', { id: me.id })) : null) };
  });

  route('caixa', ({ d = today() }) => {
    const me = S.me();
    if (!can(me, 'caixa.ver')) return { title: 'Caixa', back: 'financeiro', body: emptyState('lock', 'Sem acesso ao caixa', '') };
    const e = S.est();
    const cx = S.caixaDia(d);
    const ls = S.lancsCaixaDia(d);
    const ent = ls.filter((l) => l.valor > 0), sai = ls.filter((l) => l.valor < 0);
    const porForma = new Map();
    for (const l of ls) porForma.set(l.forma || 'outro', (porForma.get(l.forma || 'outro') || 0) + l.valor);
    const cats = h('div', { class: 'card pad stack-s', hidden: true }, [...porForma].map(([f, v]) => h('div', { class: 'kv' }, h('span', null, FORMAS[f] || 'Outros'), h('b', null, money(v)))));
    const resumo = h('div', { class: 'card pad' },
      h('div', { class: 'row2 sep' },
        h('div', null, h('small', { class: 'lbl' }, 'Saldo final'), h('b', { class: 'big ok-t' }, money(S.saldoCaixa(d)))),
        h('div', null, h('small', { class: 'lbl' }, 'Valor inicial'), h('div', { class: 'acts-row' }, h('b', { class: 'big' }, cx ? money(cx.inicial) : e.usaCaixa ? 'Caixa fechado' : '—'),
          e.usaCaixa && !cx && can(me, 'caixa.abrir') ? h('button', { class: 'btn sm', onclick: () => abrirCaixaSheet(d, rerender) }, 'Abrir') : null))),
      h('div', { class: 'row2' },
        h('div', null, h('small', { class: 'in-t' }, `Entradas | ${ent.length}`), h('div', null, money(ent.reduce((a, l) => a + l.valor, 0)))),
        h('div', null, h('small', { class: 'out-t' }, `Saídas | ${sai.length}`), h('div', null, money(sai.reduce((a, l) => a + l.valor, 0))))),
      // O saldo final soma todas as formas; para conferir a gaveta vale só o dinheiro.
      h('div', { class: 'kv gaveta' }, h('span', null, 'Dinheiro na gaveta'), h('b', null, money((cx?.inicial || 0) + ls.filter((l) => l.forma === 'dinheiro').reduce((a, l) => a + l.valor, 0)))));
    // RN-70: fechamento do dia. Aberto e com permissão: botão Fechar; fechado: resumo, relatório e (só gestor) reabrir.
    const fe = cx?.fechado;
    const faixa = fe ? h('div', { class: 'note span-2', id: 'caixa-fechado', role: 'status' }, h('b', null, `Caixa fechado em ${dataBR(fe.em)} às ${horaBR(fe.em)}`), ` por ${S.nomeProf(fe.por)}. Contado ${money(fe.contado)}, diferença ${sinal(fe.diferenca)}${fe.motivo ? ` (${fe.motivo})` : ''}. O dia está travado: sem lançamentos, pagamentos nem fechamento de comandas.`,
      h('div', { class: 'acts-row' }, h('button', { class: 'btn sm', type: 'button', id: 'ver-relatorio', onclick: () => go('fechamento-caixa', { d }) }, 'Ver relatório'),
        can(me, 'caixa.reabrir') ? h('button', { class: 'btn sm', type: 'button', id: 'reabrir-caixa', onclick: () => reabrirSheet(d) }, 'Reabrir caixa') : null)) : null;
    const podeFechar = e.usaCaixa && cx && !fe && can(me, 'caixa.fechar') && d <= today();
    return {
      title: 'Caixa', sub: 'Financeiro', back: 'financeiro', layout: 'largo',
      // Tela larga: resumo à esquerda e lançamentos do dia à direita.
      body: h('div', { class: 'duo' },
        h('div', { class: 'datebar span-2' }, h('button', { class: 'hbtn', 'aria-label': 'Dia anterior', onclick: () => go('caixa', { d: addDays(d, -1) }) }, icon('left', 22)),
          h('b', { class: 'grow center' }, dayTitle(d)), h('button', { class: 'hbtn', 'aria-label': 'Próximo dia', disabled: d >= today(), onclick: () => go('caixa', { d: addDays(d, 1) }) }, icon('right', 22))),
        faixa,
        h('div', { class: 'stack' }, resumo,
          podeFechar ? h('button', { class: 'btn pri block', type: 'button', id: 'fechar-caixa', onclick: () => fecharSheet(d) }, 'Fechar o caixa do dia') : null,
          h('button', { class: 'link center block muted', onclick: (ev) => { cats.hidden = !cats.hidden; ev.currentTarget.textContent = cats.hidden ? 'Mostrar categorias de pagamento' : 'Ocultar categorias de pagamento'; } }, 'Mostrar categorias de pagamento'),
          cats),
        ls.length ? h('div', { class: 'card' }, ls.map((l) => movRow(l))) : emptyState('money', 'Nenhum lançamento neste dia', '')),
      fab: can(me, 'caixa.lancar') && !fe ? { label: 'Lançar entrada ou saída', onclick: () => lancarCaixa(d) } : null,
    };
  });

  // Relatório do fechamento: na tela, para imprimir ou salvar em PDF pelo navegador (RN-70).
  route('fechamento-caixa', ({ d = today() }) => {
    const me = S.me();
    if (!can(me, 'caixa.ver')) return { title: 'Relatório do caixa', back: 'financeiro', body: emptyState('lock', 'Sem acesso ao caixa', '') };
    let r; try { r = S.relatorioFechamentoCaixa(d); } catch (er) { return { title: 'Relatório do caixa', back: 'caixa', body: emptyState('money', er.message, '') }; }
    const kv = (t, v, cls) => h('div', { class: 'kv' }, h('span', null, t), h('b', { class: cls || '' }, v));
    const f = r.fechado;
    const doc = h('div', { class: 'relatorio-cx stack' },
      h('div', { class: 'card pad stack-s' }, h('h3', { class: 'ch' }, `Fechamento do caixa de ${dataBR(d)}`), h('p', { class: 'small' }, r.estabelecimento + (r.cnpj ? ` · CNPJ ${r.cnpj}` : '')),
        kv('Aberto por', `${r.abertura.por} às ${horaBR(r.abertura.em)}`), kv('Valor inicial', money(r.abertura.inicial)),
        f ? kv('Fechado por', `${f.porNome} em ${dataBR(f.em)} às ${horaBR(f.em)}`) : h('p', { class: 'note' }, 'Este caixa ainda está aberto: o relatório é parcial.')),
      h('div', { class: 'card pad stack-s' }, h('h3', { class: 'ch' }, 'Esperado por forma de pagamento'), ...FORMAS_CAIXA.map((k) => kv(FORMAS[k], money((f?.esperado || r.resumo.esperado)[k]))),
        kv('Entradas', money(r.resumo.entradas)), kv('Saídas', money(r.resumo.saidas))),
      f ? h('div', { class: 'card pad stack-s' }, h('h3', { class: 'ch' }, 'Conferência do dinheiro'), kv('Esperado em dinheiro', money(f.esperado.dinheiro)), kv('Contado', money(f.contado)), kv('Diferença', sinal(f.diferenca), f.diferenca < 0 ? 'neg' : ''),
        f.motivo ? kv('Motivo da diferença', f.motivo) : null, f.comandasAbertas ? kv('Comandas abertas no fechamento', String(f.comandasAbertas)) : null) : null,
      r.fechamentos.length > 1 ? h('div', { class: 'card pad stack-s', id: 'historico-fechamentos' }, h('h3', { class: 'ch' }, 'Histórico de fechamentos do dia'),
        r.fechamentos.map((x, i) => h('p', { class: 'small' }, `${i + 1}º · ${dataBR(x.em)} ${horaBR(x.em)} · ${x.porNome}: contado ${money(x.contado)}, diferença ${sinal(x.diferenca)}${x.motivo ? `, motivo: ${x.motivo}` : ''}`))) : null,
      r.reaberturas.length ? h('div', { class: 'card pad stack-s' }, h('h3', { class: 'ch' }, 'Reaberturas'), r.reaberturas.map((x) => h('p', { class: 'small' }, `${dataBR(x.em)} ${horaBR(x.em)} · ${x.porNome}: ${x.motivo}`))) : null,
      h('div', { class: 'card pad stack-s' }, h('h3', { class: 'ch' }, `Lançamentos (${r.lancamentos.length})`), r.lancamentos.length ? r.lancamentos.map((l) => h('div', { class: 'kv' }, h('span', null, `${horaBR(l.em)} · ${l.desc || l.cat || ''} · ${FORMAS[l.forma] || ''}`), h('b', { class: l.valor < 0 ? 'neg' : '' }, sinal(l.valor)))) : h('p', { class: 'muted' }, 'Sem lançamentos.')),
      h('p', { class: 'small muted' }, `Gerado em ${dataBR(r.geradoEm)} às ${horaBR(r.geradoEm)}.`));
    return { title: 'Relatório do caixa', sub: dataBR(d), back: () => go('caixa', { d }), body: h('div', { class: 'stack' }, doc, h('button', { class: 'btn pri block no-print', type: 'button', id: 'imprimir-relatorio', onclick: () => window.print() }, 'Imprimir ou salvar em PDF')) };
  });

  route('relatorios', ({ m }) => {
    const me = S.me();
    if (!can(me, 'relatorios')) return { title: 'Relatórios', back: 'financeiro', body: emptyState('lock', 'Sem acesso aos relatórios', '') };
    const ym = m || today().slice(0, 7);
    const r = S.relatorioMes(ym);
    const mi = input({ type: 'month', value: ym, 'aria-label': 'Mês', onchange: (e) => e.target.value && go('relatorios', { m: e.target.value }) });
    const max = Math.max(1, ...r.meses.map((x) => x.v));
    const maxS = Math.max(1, ...r.porSrv.map(([, v]) => v.n));
    const maxP = Math.max(1, ...r.porProd.map((v) => v.n));
    const kpi = (t, v) => h('div', { class: 'card pad kpi' }, h('small', null, t), h('b', null, v));
    return {
      title: 'Relatórios', back: 'financeiro', layout: 'largo',
      // Tela larga: indicadores numa linha e os quadros em duas colunas.
      body: h('div', { class: 'duo' }, h('div', { class: 'row-end span-2' }, mi),
        h('div', { class: 'kpis span-2' }, kpi('Faturamento', money(r.fat)), kpi('Atendimentos', String(r.n)), kpi('Ticket médio', money(r.ticket)), kpi('Comissões', money(r.com)), kpi('Produtos vendidos', `${r.nProd} · ${money(r.fatProd)}`)),
        h('div', { class: 'card pad' }, h('h3', { class: 'ch' }, 'Evolução do faturamento'),
          h('div', { class: 'bars', role: 'img', 'aria-label': 'Faturamento dos últimos 6 meses: ' + r.meses.map((x) => `${x.label} ${money(x.v)}`).join(', ') },
            r.meses.map((x) => h('div', { class: 'bar-c' + (x.key === ym ? ' cur' : '') }, h('small', null, x.v ? money(x.v).replace(',00', '') : '—'), h('i', { style: { height: Math.round((x.v / max) * 120) + 'px' } }), h('span', null, x.label))))),
        h('div', { class: 'card pad' }, h('h3', { class: 'ch' }, 'Comissão por profissional'),
          r.porProf.size ? [...r.porProf].map(([pid, v]) => h('div', { class: 'kv' }, h('span', { class: 'acts-row' }, avatar(S.prof(pid), 24), `${S.nomeProf(pid)} · ${v.n} atend. · ${money(v.fat)}`), h('b', null, money(v.com)))) : h('p', { class: 'muted' }, 'Sem fechamentos no mês.')),
        h('div', { class: 'card pad' }, h('h3', { class: 'ch' }, 'Serviços mais vendidos'),
          r.porSrv.length ? r.porSrv.slice(0, 10).map(([n, v]) => h('div', { class: 'hb' }, h('div', { class: 'kv' }, h('span', null, n), h('small', null, `${v.n}× · ${money(v.fat)}`)), h('div', { class: 'track' }, h('i', { style: { width: Math.round((v.n / maxS) * 100) + '%' } })))) : h('p', { class: 'muted' }, 'Sem vendas no mês.')),
        h('div', { class: 'card pad' }, h('h3', { class: 'ch' }, 'Produtos mais vendidos'),
          r.porProd.length ? r.porProd.slice(0, 10).map((v) => h('div', { class: 'hb' }, h('div', { class: 'kv' }, h('span', null, v.nome), h('small', null, `${v.n} un. · ${money(v.fat)}`)), h('div', { class: 'track' }, h('i', { style: { width: Math.round((v.n / maxP) * 100) + '%' } })))) : h('p', { class: 'muted' }, 'Nenhum produto vendido no mês.')),
        h('div', { class: 'card pad' }, h('h3', { class: 'ch' }, 'Recebido por forma de pagamento'),
          r.porForma.size ? [...r.porForma].map(([f, v]) => h('div', { class: 'kv' }, h('span', null, FORMAS[f]), h('b', null, money(v)))) : h('p', { class: 'muted' }, 'Sem pagamentos no mês.')),
        h('div', { class: 'card pad kv span-2' }, h('span', null, 'Clientes atendidos / novos cadastros'), h('b', null, `${r.clientes} / ${r.novos}`))),
    };
  });
}

function lancarCaixa(d) {
  const tp = select([['entrada', 'Entrada'], ['saida', 'Saída (despesa, retirada)']], 'saida');
  const v = input({ inputmode: 'decimal', placeholder: '0,00' });
  const f = select(FORMAS_CAIXA.map((k) => [k, FORMAS[k]]), 'dinheiro');
  const ds = input({ maxlength: 120, placeholder: 'Ex.: compra de materiais' });
  const go2 = async () => {
    try { await S.lancarCaixa({ data: d, tipo: tp.value, valor: parseMoney(v.value), forma: f.value, desc: ds.value }); closeSheet(); toast('Lançamento registrado', true); rerender(); }
    catch (e) { if (e instanceof NeedCaixa) abrirCaixaSheet(e.data, go2); else toast(e.message); }
  };
  sheet('Lançar no caixa', h('div', { class: 'stack' }, h('p', { class: 'muted' }, fmtDate(d)), field('Tipo', tp), field('Valor (R$)', v), field('Forma', f), field('Descrição', ds)), h('button', { class: 'btn pri', onclick: go2 }, 'Lançar'));
}

// RN-70: fechar o caixa. Mostra o esperado por forma, pede o dinheiro contado e calcula a diferença; diferença pede motivo.
function fecharSheet(d, confirmar = false, rascunho = {}) {
  const p = S.previaFechamentoCaixa(d);
  const contado = input({ inputmode: 'decimal', placeholder: '0,00', id: 'cx-contado', value: rascunho.contado ?? '' });
  const motivo = input({ maxlength: 200, id: 'cx-motivo', placeholder: 'Ex.: faltou troco', value: rascunho.motivo ?? '' });
  const dif = h('b', { id: 'cx-dif', 'aria-live': 'polite' }, '—');
  const campoMotivo = field('Motivo da diferença', motivo, 'Obrigatório quando o contado não bate com o esperado (3 a 200 caracteres).');
  const calc = () => {
    const ok = contado.value.trim() !== '' && Number.isFinite(parseMoney(contado.value));
    const df = ok ? parseMoney(contado.value) - p.esperado.dinheiro : null;
    dif.textContent = df === null ? '—' : df === 0 ? 'Sem diferença' : (df > 0 ? 'Sobra de ' : 'Falta de ') + money(Math.abs(df));
    campoMotivo.hidden = df === null || df === 0;
  };
  contado.addEventListener('input', calc); calc();
  const enviar = async (confirmarAbertas) => {
    try { await S.fecharCaixa({ data: d, contado: parseMoney(contado.value), motivo: motivo.value, confirmarComandasAbertas: confirmarAbertas }); closeSheet(); toast('Caixa fechado', true); rerender(); }
    catch (e) {
      if (e instanceof ComandasAbertas) return avisoAbertas(d, e.lista, { contado: contado.value, motivo: motivo.value });
      toast(e.message);
    }
  };
  sheet('Fechar o caixa', h('div', { class: 'stack' }, h('p', { class: 'muted' }, dataBR(d)),
    h('div', { class: 'card pad stack-s' }, ...FORMAS_CAIXA.map((k) => h('div', { class: 'kv' }, h('span', null, `${FORMAS[k]} esperado`), h('b', null, money(p.esperado[k])))),
      h('small', { class: 'muted' }, `Dinheiro esperado = valor inicial (${money(p.inicial)}) + entradas - saídas em dinheiro.`)),
    field('Dinheiro contado na gaveta (R$)', contado), h('div', { class: 'kv' }, h('span', null, 'Diferença'), dif), campoMotivo,
    h('p', { class: 'small muted' }, 'Depois de fechado, o dia fica travado. Só um gestor pode reabrir, com motivo.')),
  h('button', { class: 'btn pri', type: 'button', id: 'cx-confirmar', onclick: () => enviar(false) }, 'Fechar o caixa'));
}

function avisoAbertas(d, lista, rascunho) {
  sheet('Há comandas abertas', h('div', { class: 'stack-s' }, h('p', null, `Este dia ainda tem ${lista.length} comanda(s) aberta(s), sem fechamento:`),
    h('ul', { class: 'lista-simples' }, lista.slice(0, 8).map((c) => h('li', null, `${c.cliente} · ${c.itens} item(ns)`)), lista.length > 8 ? h('li', { class: 'muted' }, `e mais ${lista.length - 8}...`) : null),
    h('p', { class: 'small muted' }, 'Fechado o caixa, elas só podem ser fechadas em outro dia.')),
  h('div', { class: 'acts-row' }, h('button', { class: 'btn', type: 'button', id: 'cx-cancelar', onclick: () => fecharSheet(d, false, rascunho) }, 'Cancelar'),
    h('button', { class: 'btn pri', type: 'button', id: 'cx-mesmo-assim', onclick: async () => { try { await S.fecharCaixa({ data: d, contado: parseMoney(rascunho.contado), motivo: rascunho.motivo, confirmarComandasAbertas: true }); closeSheet(); toast('Caixa fechado', true); rerender(); } catch (e) { toast(e.message); } } }, 'Fechar mesmo assim')));
}

function reabrirSheet(d) {
  const motivo = input({ maxlength: 200, id: 'reab-motivo' });
  sheet('Reabrir o caixa', h('div', { class: 'stack' }, h('p', null, `O caixa de ${dataBR(d)} volta a aceitar lançamentos. A reabertura fica registrada na auditoria.`), field('Motivo', motivo, '3 a 200 caracteres.')),
    h('button', { class: 'btn pri', type: 'button', id: 'reab-confirmar', onclick: async () => { try { await S.reabrirCaixa(d, motivo.value); closeSheet(); toast('Caixa reaberto', true); rerender(); } catch (e) { toast(e.message); } } }, 'Reabrir'));
}
