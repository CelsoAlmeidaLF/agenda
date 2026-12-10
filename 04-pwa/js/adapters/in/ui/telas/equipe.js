// Equipe: lista com saldo e ficha do profissional (conta corrente e comissões pendentes).
import { money, parseMoney, fmtDate, h } from '../base.js';
import { can } from '../../../../domain/permissoes.js';
import { FORMAS, FORMAS_CAIXA } from '../../../../domain/financeiro.js';
import { NeedCaixa } from '../../../../application/erros.js';
import { chipsServicos } from '../chips-selecao.js';
import { agruparPorCategoria } from '../../../../domain/servicos-lista.js';
import { route, go, sheet, closeSheet, toast, run, field, input, select, avatar, emptyState, tabs, rerender, telaLarga } from '../kit.js';
import { movRow } from './clientes.js';
import { abrirCaixaSheet } from './comanda.js';

let S; // aplicação (casos de uso), injetada pela raiz de composição

export function registerEquipe(app) {
  S = app;
  route('equipe', () => {
    const me = S.me();
    const lista = S.profs().filter((p) => can(me, 'equipe.ver', { profId: p.id }));
    if (!lista.length) return { title: 'Equipe', body: emptyState('lock', 'Sem acesso à conta da equipe', '') };
    if (telaLarga()) return { title: 'Equipe', layout: 'largo', body: h('div', { class: 'split' }, h('div', { class: 'mestre' }, listaEquipe(lista, null)), h('div', { class: 'card' }, emptyState('equipe', 'Escolha um profissional', 'A conta corrente aparece aqui, ao lado da lista.'))) };
    return { title: 'Equipe', body: listaEquipe(lista, null) };
  });

  route('profissional', ({ id, t = 'conta' }) => {
    const me = S.me();
    const p = S.prof(id || me.id);
    if (!p || !can(me, 'equipe.ver', { profId: p.id })) return { title: 'Ficha do profissional', back: 'equipe', body: emptyState('lock', 'Sem acesso', 'Você não tem permissão para ver esta conta.') };
    const s = S.saldo('prof:' + p.id);
    const head = h('div', { class: 'cli-head' }, avatar(p, 58), h('div', null, h('b', { class: 'big' }, p.nome), h('span', { class: 'saldo ' + (s >= 0 ? 'pos solid' : 'neg') }, money(s))));
    const tb = tabs([['conta', 'Conta corrente', () => go('profissional', { id: p.id, t: 'conta' })], ['pend', 'Comissões pendentes', () => go('profissional', { id: p.id, t: 'pend' })], ['srv', 'Serviços', () => go('profissional', { id: p.id, t: 'srv' })]], t);
    let body;
    if (t === 'srv') {
      body = servicosDoProfissional(p);
    } else if (t === 'pend') {
      // Atendimentos já realizados que ainda não foram fechados: comissão prevista.
      const pend = S.comissoesPrevistas(p.id);
      body = pend.length ? h('div', { class: 'card' }, pend.map((i) => h('button', { class: 'mov', onclick: () => go('comanda', { id: i.comandaId }) },
        h('div', { class: 'mov-c' }, h('small', { class: 'muted' }, `${fmtDate(i.data)} · ${i.hora}`), h('b', null, i.tipo === 'produto' ? `${i.qtd}× ${i.nome} (venda)` : i.nome), h('span', null, 'Cliente: ' + S.nomeCliente(i))),
        h('div', { class: 'mov-r' }, h('b', null, money(i.comissaoPrevista)), h('small', { class: 'muted' }, 'prevista')))))
        : emptyState('chart', 'Sem resultados', 'Não existem comissões pendentes.');
    } else {
      const podeMov = can(me, 'equipe.movimentos', { profId: p.id });
      const ls = podeMov ? S.lancs('prof:' + p.id) : [];
      const ent = ls.filter((l) => l.valor > 0), sai = ls.filter((l) => l.valor < 0);
      let acc = s;
      body = h('div', { class: 'stack' },
        podeMov ? h('div', { class: 'card pad row2' }, h('div', null, h('small', { class: 'in-t' }, `Entradas | ${ent.length}`), h('div', null, money(ent.reduce((a, l) => a + l.valor, 0)))), h('div', null, h('small', { class: 'out-t' }, `Saídas | ${sai.length}`), h('div', null, money(sai.reduce((a, l) => a + l.valor, 0))))) : h('p', { class: 'muted' }, 'Você pode ver apenas o saldo.'),
        podeMov ? (ls.length ? h('div', { class: 'card' }, ls.map((l) => { const ap = acc; acc -= l.valor; return movRow(l, ap); })) : emptyState('money', 'Sem movimentos', 'As comissões aparecem aqui quando as comandas são fechadas.')) : null);
    }
    const podeLancar = can(me, 'equipe.lancar') || can(me, 'equipe.recibo');
    const ficha = h('div', { class: 'stack' }, head, tb, body);
    const fab = podeLancar && t === 'conta' ? { label: 'Lançar movimento', onclick: () => lancarProf(p) } : null;
    const lista = S.profs().filter((x) => can(me, 'equipe.ver', { profId: x.id }));
    if (telaLarga() && lista.length > 1) return { title: 'Equipe', sub: p.nome, layout: 'largo', fab, body: h('div', { class: 'split' }, h('div', { class: 'mestre' }, listaEquipe(lista, p.id)), h('div', { class: 'detalhe' }, ficha)) };
    return { title: 'Ficha do profissional', back: 'equipe', body: ficha, fab };
  });
}

// Lista da equipe com o saldo de cada um. "sel" destaca o profissional aberto (tela larga).
function listaEquipe(lista, sel) {
  return h('div', { class: 'card' },
    h('div', { class: 'thead' }, h('b', null, 'Profissional'), h('b', null, 'Saldo')),
    lista.map((p) => { const s = S.saldo('prof:' + p.id); return h('button', { class: 'prow' + (p.id === sel ? ' on' : ''), 'aria-current': p.id === sel ? 'true' : null, onclick: () => go('profissional', { id: p.id }) }, avatar(p, 46), h('span', { class: 'pn' }, h('b', null, p.nome), h('small', null, p.area)), h('span', { class: 'pv' + (s ? '' : ' muted') }, money(s))); }));
}

function lancarProf(p) {
  const me = S.me();
  const tipos = [
    can(me, 'equipe.recibo') ? ['recibo', 'Recibo (pagar o profissional — sai do caixa)'] : null,
    can(me, 'equipe.lancar') ? ['adiantamento', 'Adiantamento (sai do caixa)'] : null,
    can(me, 'equipe.lancar') ? ['credito', 'Outros — crédito'] : null,
    can(me, 'equipe.lancar') ? ['debito', 'Outros — débito'] : null,
  ].filter(Boolean);
  const tp = select(tipos, tipos[0][0]);
  const v = input({ inputmode: 'decimal', placeholder: '0,00' });
  const f = select(FORMAS_CAIXA.map((k) => [k, FORMAS[k]]), 'pix');
  const d = input({ maxlength: 120, placeholder: 'Descrição' });
  const s = S.saldo('prof:' + p.id);
  const fill = h('button', { class: 'link small', type: 'button', onclick: () => { v.value = (Math.max(0, s) / 100).toFixed(2).replace('.', ','); } }, `Usar saldo total (${money(Math.max(0, s))})`);
  const go2 = async () => {
    try { await S.lancarProfissional(p.id, { tipo: tp.value, valor: parseMoney(v.value), forma: f.value, desc: d.value }); closeSheet(); toast('Movimento registrado', true); rerender(); }
    catch (e) { if (e instanceof NeedCaixa) abrirCaixaSheet(e.data, go2); else toast(e.message); }
  };
  sheet(`Lançar para ${p.nome}`, h('div', { class: 'stack' }, field('Tipo', tp), field('Valor (R$)', v), fill, field('Forma (quando sai do caixa)', f), field('Descrição', d)), h('button', { class: 'btn pri', onclick: go2 }, 'Lançar'));
}

// Aba "Serviços": os serviços que o profissional faz. Mesma fonte de "Quem executa" na ficha do serviço (srv.profs, RN-47 e RN-66):
// quem tem a permissão dos itens marca e salva aqui; quem não tem só consulta.
function servicosDoProfissional(p) {
  const pode = can(S.me(), 'gestao.itens');
  const todos = S.servicos(true);
  const dele = todos.filter((x) => (x.profs || []).includes(p.id));
  if (!pode) {
    return dele.length
      ? h('div', { class: 'stack', id: 'servicos-do-prof' }, agruparPorCategoria(dele).map(({ categoria, servicos }) => h('section', null, h('h3', { class: 'gtitle' }, categoria),
        h('div', { class: 'card' }, servicos.map((x) => h('div', { class: 'kv' }, h('span', null, x.nome), h('small', { class: 'muted' }, x.ativo === false ? 'inativo' : '')))))))
      : emptyState('scissors', 'Nenhum serviço', 'Este profissional ainda não executa nenhum serviço.');
  }
  if (!todos.length) return emptyState('scissors', 'Nenhum serviço cadastrado', 'Cadastre os serviços em Serviços, no menu.');
  const sel = new Set(dele.filter((x) => x.ativo !== false).map((x) => x.id));
  const travados = new Set(dele.filter((x) => x.ativo === false).map((x) => x.id));
  const aviso = h('p', { class: 'note', role: 'status', hidden: true }, 'Nenhum serviço marcado: este profissional não aparece para agendar até você marcar algum.');
  const mostrar = () => { aviso.hidden = sel.size > 0 || travados.size > 0; };
  const chips = chipsServicos(todos.filter((x) => x.ativo !== false || travados.has(x.id)), sel, { travados, aoMudar: mostrar });
  mostrar();
  const salvar = () => run(() => S.vincularServicosDoProfissional(p.id, [...sel]), 'Serviços salvos').then(() => rerender()).catch(() => {});
  return h('div', { class: 'stack', id: 'servicos-do-prof' },
    h('p', { class: 'muted small' }, 'Marque o que ', h('b', null, p.nome), ' faz. É o mesmo vínculo de "Quem executa" na ficha do serviço: o que você marcar aqui aparece lá.'),
    chips, aviso,
    h('button', { class: 'btn pri block', type: 'button', id: 'salvar-servicos-prof', onclick: salvar }, 'Salvar serviços'));
}
