// Agenda em grade, lista de comandas, lembretes e bloqueios.
import { h, icon, today, addDays, toMin, fromMin, nowMin, relDay, fmtDate, parseDate, e164 } from '../base.js';
import { can } from '../../../../domain/permissoes.js';
import { dayBounds, intervalsOf, faixasIndisponiveis } from '../../../../domain/agenda.js';
import { route, go, sheet, closeSheet, run, field, input, avatar, pill, emptyState, rerender, dangerBtn } from '../kit.js';

let S; // aplicação (casos de uso), injetada pela raiz de composição

// Altura de cada linha da grade; no celular deitado (pouca altura) as linhas ficam mais baixas para caber mais horas.
const DEITADO = typeof matchMedia === 'function' ? matchMedia('(orientation: landscape) and (max-height: 520px)') : null;
let RH = 56;

function dateBar(name, d) {
  const di = input({ type: 'date', value: d, 'aria-label': 'Escolher data', onchange: (e) => e.target.value && go(name, { d: e.target.value }) });
  return h('div', { class: 'datebar' },
    h('button', { class: 'hbtn', 'aria-label': 'Dia anterior', onclick: () => go(name, { d: addDays(d, -1) }) }, icon('left', 22)),
    h('button', { class: 'btn sm', disabled: d === today(), onclick: () => go(name, { d: today() }) }, 'Hoje'),
    h('button', { class: 'hbtn', 'aria-label': 'Próximo dia', onclick: () => go(name, { d: addDays(d, 1) }) }, icon('right', 22)),
    di);
}
export function dayTitle(d) {
  const r = relDay(d);
  return ['Hoje', 'Amanhã', 'Ontem'].includes(r) ? `${r}, ${fmtDate(d, { day: 'numeric', month: 'short' })}` : fmtDate(d, { weekday: 'short', day: 'numeric', month: 'short' });
}

// Quem aparece na grade/lista do dia: profissionais ativos que atendem, mais os inativados (ou sem "Atende clientes")
// que ainda têm atendimento não cancelado no dia: o agendamento não pode sumir (B2).
export function visibleProfs(d) {
  const me = S.me();
  const comItem = new Set(d ? S.itensDoDia(d).filter((i) => S.statusDe(i.status).ocupaHorario).map((i) => i.profId) : []);
  const all = S.profs(true).filter((p) => (p.ativo !== false && p.atende !== false) || comItem.has(p.id));
  return can(me, 'agenda.verTodos') ? all : all.filter((p) => p.id === me.id);
}
const emUso = (p) => p.ativo !== false && p.atende !== false; // false = coluna só para atendimentos já marcados
const estadoProf = (p) => (p.ativo === false ? 'inativo' : p.atende === false ? 'não atende' : '');
const rotuloProf = (p) => (estadoProf(p) ? `${p.nome} (${estadoProf(p)})` : p.nome);

function pendentesLembrete(d) {
  return S.itensDoDia(d).filter((i) => i.tipo !== 'produto' && !i.notificado && S.statusDe(i.status).lembrete && can(S.me(), 'agenda.notificar', { profId: i.profId }));
}
function headerActions(name, d) {
  const n = pendentesLembrete(d).length + pendentesLembrete(addDays(d, 1)).length;
  return [
    h('button', { class: 'hbtn badge-wrap', 'aria-label': `Lembretes por WhatsApp (${n} pendentes)`, onclick: () => lembretes(d) }, icon('bell', 24), n ? h('span', { class: 'badge' }, n) : null),
    name === 'agenda'
      ? h('button', { class: 'hbtn', 'aria-label': 'Ver comandas em lista', onclick: () => go('comandas', { d }) }, icon('list', 24))
      : h('button', { class: 'hbtn', 'aria-label': 'Ver agenda em grade', onclick: () => go('agenda', { d }) }, icon('agenda', 24)),
  ];
}

// RN-73: aviso de backup vencido. "Depois" esconde só nesta sessão (o app bloqueado recarrega e o aviso volta).
function lembreteBackup() {
  const l = S.lembreteBackup();
  if (!l.vencido || sessionStorage.getItem('bk-adiado')) return null;
  const nota = h('div', { class: 'note', id: 'lembrete-backup', role: 'status' }, h('b', null, l.nunca ? 'Você ainda não fez backup deste aparelho. ' : `Faz ${l.passados} dias do último backup. `), 'Sem backup, trocar de aparelho ou limpar o navegador apaga tudo.',
    h('div', { class: 'acts-row' }, h('button', { class: 'btn sm', type: 'button', id: 'bk-agora', onclick: () => go('backup') }, 'Fazer backup'), h('button', { class: 'btn sm', type: 'button', id: 'bk-depois', onclick: () => { sessionStorage.setItem('bk-adiado', '1'); nota.remove(); } }, 'Depois')));
  return nota;
}

// RN-75: gestor que ainda não gerou o código de recuperação é lembrado (quem já usava o app antes da 1.9.0). "Depois" vale só na sessão.
function lembreteRecuperacao() {
  if (!S.precisaCodigoRecuperacao() || sessionStorage.getItem('rec-adiado')) return null;
  const nota = h('div', { class: 'note', id: 'lembrete-recuperacao', role: 'status' }, h('b', null, 'Crie o código de recuperação do PIN. '), 'Sem ele, se um gestor esquecer o PIN, só o backup traz o acesso de volta.',
    h('div', { class: 'acts-row' }, h('button', { class: 'btn sm', type: 'button', id: 'rec-agora', onclick: () => go('recuperacao') }, 'Criar o código'), h('button', { class: 'btn sm', type: 'button', onclick: () => { sessionStorage.setItem('rec-adiado', '1'); nota.remove(); } }, 'Depois')));
  return nota;
}

export function registerAgenda(app) {
  S = app;
  // Girar o celular muda a altura das linhas: redesenha a agenda aberta.
  DEITADO?.addEventListener?.('change', () => { if (document.querySelector('.grid')) rerender(); });
  route('agenda', ({ d = today() }) => {
    RH = DEITADO?.matches ? 40 : 56;
    const me = S.me();
    if (!can(me, 'agenda.ver', { profId: me.id })) return { title: 'Agenda', body: emptyState('lock', 'Sem acesso à agenda', 'Peça ao gestor para liberar a sua permissão.') };
    const e = S.est();
    const ps = visibleProfs(d);
    const [ini, fim, fechado] = dayBounds(e, d);
    const slot = e.slot || 30;
    const start = Math.floor(ini / 60) * 60, end = Math.ceil(fim / 60) * 60;
    const nSlots = (end - start) / slot;
    const itens = S.itensDoDia(d).filter((i) => S.statusDe(i.status).ocupaHorario && i.tipo !== 'produto'); // produto não ocupa horário (RN-56)
    const blqs = S.bloqueiosDoDia(d);
    const ivs = intervalsOf(e, d);
    const gaps = []; // períodos fechados para hachurar
    let cur = start;
    for (const [a, b] of [...ivs].sort((x, y) => x[0] - y[0])) { if (a > cur) gaps.push([cur, a]); cur = Math.max(cur, b); }
    if (cur < end) gaps.push([cur, end]);
    if (!ivs.length) gaps.splice(0, gaps.length, [start, end]);
    const y = (m) => ((m - start) / slot) * RH;

    // Primeiro horário livre da coluna (de agora em diante, se for hoje); serve de sugestão no botão "Novo horário".
    const nextFree = (p) => {
      const fx = faixasIndisponiveis(p, d);
      const ocupado = (m) => fx.some((f) => m >= f.ini && m < f.fim) || itens.some((i) => i.profId === p.id && m >= toMin(i.hora) && m < toMin(i.hora) + i.duracao) || blqs.some((b) => b.profId === p.id && m >= toMin(b.inicio) && m < toMin(b.fim));
      const aberto = (m) => ivs.some(([a, b]) => m >= a && m < b);
      const de = d === today() ? Math.max(start, Math.ceil(nowMin() / slot) * slot) : start;
      for (let m = de; m < end; m += slot) if (aberto(m) && !ocupado(m)) return fromMin(m);
      return fromMin(Math.min(de, end - slot));
    };
    const cols = ps.map((p) => {
      const col = h('div', { class: 'gcol' });
      col.style.setProperty('height', nSlots * RH + 'px');
      col.setAttribute('role', 'group'); col.setAttribute('aria-labelledby', 'gh-' + p.id);
      const fxs = faixasIndisponiveis(p, d);
      for (const f of fxs) { // folga e almoço fixos do profissional (RN-69): faixa bloqueada na grade, sem horário clicável
        const a = Math.max(start, f.ini), b = Math.min(end, f.fim);
        if (b > a) col.append(h('div', { class: 'fx fx-' + f.tipo, role: 'img', 'aria-label': f.tipo === 'folga' ? `${p.nome}: folga neste dia` : `${p.nome}: almoço das ${fromMin(f.ini)} às ${fromMin(f.fim)}`, style: { top: y(a) + 'px', height: y(b) - y(a) + 'px' } }, h('span', null, f.tipo === 'folga' ? 'Folga' : 'Almoço')));
      }
      for (const [a, b] of gaps) col.append(h('div', { class: 'hatch', 'aria-hidden': 'true', style: { top: y(a) + 'px', height: y(b) - y(a) + 'px' } }));
      const podeNovo = emUso(p) && can(me, 'agenda.editar', { profId: p.id });
      // Ordem do DOM = ordem do Tab: "Novo horário" (visível só com foco), bloqueios e atendimentos; os 22 horários vazios vêm por último e saem do Tab.
      if (podeNovo) col.append(h('button', { class: 'gnovo', type: 'button', onclick: () => slotMenu(d, nextFree(p), p, slot) }, icon('plus', 16), h('span', null, 'Novo horário'), h('span', { class: 'sr' }, ` com ${p.nome}`)));
      for (const b of blqs.filter((x) => x.profId === p.id)) {
        col.append(h('button', { class: 'blk', 'aria-label': `Bloqueio das ${b.inicio} às ${b.fim}, ${p.nome}: ${b.motivo}`, style: { top: y(toMin(b.inicio)) + 2 + 'px', height: Math.max(26, y(toMin(b.fim)) - y(toMin(b.inicio)) - 4) + 'px' }, onclick: () => bloqueioSheet(d, p, b) },
          h('b', null, `${b.inicio} Bloqueio`), h('span', null, b.motivo)));
      }
      for (const it of itens.filter((x) => x.profId === p.id)) {
        const st = S.statusDe(it.status); // nome, cor e sigla vêm da configuração (Configurações)
        const top = y(toMin(it.hora)), hgt = Math.max(30, (it.duracao / slot) * RH - 4), fimIt = fromMin(toMin(it.hora) + it.duracao);
        col.append(h('button', { class: 'ap st-' + it.status, 'aria-label': `${it.hora} às ${fimIt}, ${S.nomeCliente(it)}, ${it.nome}, com ${p.nome}, status ${st.nome}${it.nota ? ', com nota interna' : ''}`,
          style: { top: top + 2 + 'px', height: hgt + 'px', '--sc': st.cor }, onclick: () => go('comanda', { id: it.comandaId }) },
          h('span', { class: 't' }, h('span', { class: 'tm' }, `${it.hora} - ${fimIt}`), h('em', { class: 'stt', 'aria-hidden': 'true' }, S.abreviacaoStatus(it.status))),
          h('b', null, S.nomeCliente(it)),
          h('span', null, it.nome),
          it.nota ? h('i', { class: 'flag', 'aria-hidden': 'true' }) : null));
      }
      if (podeNovo) {
        for (let k = 0; k < nSlots; k++) {
          if (fxs.some((f) => start + k * slot >= f.ini && start + k * slot < f.fim)) continue;
          const hm = fromMin(start + k * slot);
          col.append(h('button', { class: 'slot' + ((start + (k + 1) * slot) % 60 === 0 ? ' hr' : ''), tabindex: '-1', style: { top: k * RH + 'px', height: RH + 'px' }, 'aria-label': `Novo em ${hm} com ${p.nome}`, onclick: () => (can(me, 'agenda.bloqueio', { profId: p.id }) ? slotMenu(d, hm, p, slot) : go('novo', { d, h: hm, p: p.id })) })); // sem permissão de bloqueio só há uma ação: pula a folha (U-12)
        }
      }
      if (d === today()) { const nm = nowMin(); if (nm > start && nm < end) col.append(h('div', { class: 'now', style: { top: y(nm) + 'px' } })); }
      return col;
    });

    const grid = h('div', { class: 'grid', style: { '--n': String(Math.max(1, ps.length)), '--rh': RH + 'px' } },
      h('div', { class: 'gh corner' }),
      ps.map((p) => { const n = itens.filter((i) => i.profId === p.id).length; return h('div', { class: 'gh', id: 'gh-' + p.id, role: 'heading', 'aria-level': '2', 'aria-label': rotuloProf(p) + `, ${n} ${n === 1 ? 'atendimento' : 'atendimentos'}`, title: rotuloProf(p), style: { '--c': p.cor } },
        avatar(p, 26), h('span', { class: 'gn' }, h('span', { class: 'nm' }, p.nome), estadoProf(p) ? h('small', { class: 'est' }, estadoProf(p)) : null), h('small', { class: 'qt', 'aria-hidden': 'true' }, String(n))); }),
      h('div', { class: 'tcol', 'aria-hidden': 'true' }, [...Array(nSlots)].map((_, k) => { const m = start + k * slot; return h('div', { class: 'tl' + (m % 60 ? ' half' : ''), style: { height: RH + 'px' } }, m % 60 ? '' : String(m / 60).padStart(2, '0')); })),
      cols);

    return {
      title: dayTitle(d), sub: e.nome, actions: headerActions('agenda', d), wide: true, fill: ps.length > 0,
      body: h('div', { class: 'fill-body' }, dateBar('agenda', d), lembreteBackup(), lembreteRecuperacao(), fechado ? h('p', { class: 'note' }, 'O estabelecimento está fechado neste dia (veja Configurações › Horário de funcionamento).') : null,
        !fechado && ps.length && !itens.length ? h('p', { class: 'note' }, 'Nenhum horário marcado neste dia. Toque em um horário da grade (ou em Novo horário, no topo da coluna) para agendar.') : null,
        ps.length ? h('div', { class: 'gwrap card' }, grid) : emptyState('equipe', 'Nenhum profissional na agenda', 'Cadastre a equipe em Configurações › Equipe.')),
      fab: can(me, 'agenda.editar', { profId: me.id }) || can(me, 'agenda.verTodos') ? { label: 'Agendar ou vender', onclick: () => go('novo', { d }) } : null,
      after: (main) => { const g = main.querySelector('.gwrap'); if (g && d === today()) g.scrollTop = Math.max(0, y(nowMin()) - 120); },
    };
  });

  route('comandas', ({ d = today() }) => {
    const me = S.me();
    if (!can(me, 'agenda.ver', { profId: me.id })) return { title: 'Comandas', body: emptyState('lock', 'Sem acesso à agenda', '') };
    const vis = new Set(visibleProfs(d).map((p) => p.id));
    // O horário da comanda vem dos serviços; uma comanda só de produtos usa a hora da venda.
    const cs = S.comandasDoDia(d).map((c) => { const itens = S.itensDaComanda(c.id).filter((i) => vis.has(i.profId) && S.statusDe(i.status).ocupaHorario); const srv = itens.filter((i) => i.tipo !== 'produto'); return { c, itens, tempo: srv.length ? srv : itens }; }).filter((x) => x.itens.length)
      .sort((a, b) => a.tempo[0].hora.localeCompare(b.tempo[0].hora));
    const byHour = new Map();
    for (const x of cs) { const k = x.tempo[0].hora.slice(0, 2) + ':00'; if (!byHour.has(k)) byHour.set(k, []); byHour.get(k).push(x); }
    return {
      title: dayTitle(d), sub: `Comandas · ${cs.length}`, actions: headerActions('comandas', d), layout: 'largo',
      body: h('div', null, dateBar('comandas', d),
        cs.length ? [...byHour].map(([hr, list]) => h('div', null, h('h3', { class: 'hour' }, hr), h('div', { class: 'grade-cmd' },
          list.map(({ c, itens, tempo }) => {
            const last = tempo[tempo.length - 1];
            return h('button', { class: 'card cmd', onclick: () => go('comanda', { id: c.id }) },
              h('div', { class: 'cmd-h' }, h('b', null, S.nomeCliente(c)), h('span', null, h('b', null, tempo[0].hora), ` - ${fromMin(toMin(last.hora) + last.duracao)}`)),
              itens.map((i) => h('div', { class: 'cmd-i' }, i.tipo === 'produto' ? icon('cart', 14) : h('i', { class: 'dot', style: { '--sc': S.statusDe(i.status).cor } }), h('span', null, i.tipo === 'produto' ? `${i.qtd}× ${i.nome}` : i.nome), avatar(S.prof(i.profId), 24))),
              c.status === 'fechada' ? pill(S.statusDe('pago').nome, S.statusDe('pago').cor) : null);
          })))) : emptyState('agenda', 'Nenhuma comanda neste dia', 'Toque em + para agendar ou vender.')),
      fab: { label: 'Agendar ou vender', onclick: () => go('novo', { d }) },
    };
  });
}

function slotMenu(d, hora, prof, passo = 30) {
  const me = S.me();
  const hi = input({ type: 'time', value: hora, step: passo * 60, required: true });
  sheet(`Novo horário · ${prof.nome}`, h('div', { class: 'stack' },
    field('Horário', hi),
    h('button', { class: 'btn pri block', onclick: () => { closeSheet(); go('novo', { d, h: hi.value || hora, p: prof.id }); } }, 'Agendar cliente neste horário'),
    can(me, 'agenda.bloqueio', { profId: prof.id }) ? h('button', { class: 'btn block', onclick: () => bloqueioSheet(d, prof, null, hi.value || hora) }, 'Bloquear horário (ausência, almoço)') : null));
}

function bloqueioSheet(d, prof, b, hora) {
  const me = S.me();
  const podeEditar = can(me, 'agenda.bloqueio', { profId: prof.id });
  const ini = input({ type: 'time', value: b?.inicio || hora || '12:00', step: 300, disabled: !podeEditar });
  const fim = input({ type: 'time', value: b?.fim || fromMin(toMin(hora || '12:00') + 60), step: 300, disabled: !podeEditar });
  const mot = input({ value: b?.motivo || 'Almoço', maxlength: 60, disabled: !podeEditar });
  sheet(b ? 'Bloqueio de agenda' : 'Novo bloqueio', h('div', { class: 'stack' },
    h('p', { class: 'muted' }, `${prof.nome} · ${fmtDate(d)}`),
    h('div', { class: 'row2' }, field('Início', ini), field('Fim', fim)), field('Motivo', mot)),
    podeEditar ? [b ? dangerBtn('Remover', () => run(() => S.removerBloqueio(b.id), 'Bloqueio removido').then(() => { closeSheet(); rerender(); }).catch(() => {})) : null,
      h('button', { class: 'btn pri', onclick: () => run(() => S.salvarBloqueio({ id: b?.id, profId: prof.id, data: d, inicio: ini.value, fim: fim.value, motivo: mot.value }), 'Bloqueio salvo').then(() => { closeSheet(); rerender(); }).catch(() => {}) }, 'Salvar')] : null);
}

export function waLink(cel, text) {
  const n = e164(cel);
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : null;
}
export const telLink = (cel) => { const n = e164(cel); return n ? 'tel:+' + n : null; };
export function mensagemLembrete(itens) {
  const e = S.est();
  const c = itens[0];
  const nome = (S.nomeCliente(c) || '').split(' ')[0];
  const d = c.data === today() ? 'hoje' : c.data === addDays(today(), 1) ? 'amanhã' : `no dia ${parseDate(c.data).toLocaleDateString('pt-BR')}`;
  const servs = itens.map((i) => `${i.nome} às ${i.hora} com ${S.nomeProf(i.profId).split(' ')[0]}`).join('; ');
  return `Olá, ${nome}! Lembrete do seu horário ${d} no ${e.nome}: ${servs}. Podemos confirmar?${e.tel1 ? ` Contato: ${e.tel1}` : ''}`;
}

function lembretes(d) {
  const dias = [d, addDays(d, 1)];
  const blocks = dias.map((dia) => {
    const its = pendentesLembrete(dia);
    const porComanda = new Map();
    for (const i of its) { if (!porComanda.has(i.comandaId)) porComanda.set(i.comandaId, []); porComanda.get(i.comandaId).push(i); }
    return h('div', null, h('h3', { class: 'hour' }, `${relDay(dia)} · ${fmtDate(dia)}`),
      porComanda.size ? [...porComanda.values()].map((list) => {
        list.sort((a, b) => a.hora.localeCompare(b.hora));
        const cli = list[0].cliId ? S.cliente(list[0].cliId) : null;
        const podeContato = cli && can(S.me(), 'cliente.contatos', { ehMeuCliente: S.ehMeuCliente(cli.id) });
        const link = podeContato ? waLink(cli.cel, mensagemLembrete(list)) : null;
        return h('div', { class: 'card pad stack-s' }, h('b', null, `${list[0].hora} · ${S.nomeCliente(list[0])}`), h('p', { class: 'muted small' }, mensagemLembrete(list)),
          h('div', { class: 'acts-row' },
            link ? h('a', { class: 'btn ok sm', href: link, target: '_blank', rel: 'noopener noreferrer', onclick: () => setTimeout(() => S.marcarNotificado(list.map((i) => i.id)).then(() => { closeSheet(); rerender(); }).catch(() => {}), 300) }, icon('whats', 18), 'Abrir no WhatsApp')
              : h('span', { class: 'muted small' }, cli ? (podeContato ? 'Cliente sem celular.' : 'Sem permissão para ver o contato.') : 'Cliente avulso, sem contato.'),
            h('button', { class: 'btn sm', onclick: () => run(() => S.marcarNotificado(list.map((i) => i.id)), 'Marcado como avisado').then(() => { closeSheet(); rerender(); }).catch(() => {}) }, 'Marcar avisado')));
      }) : h('p', { class: 'muted' }, 'Nenhum lembrete pendente.'));
  });
  sheet('Lembretes por WhatsApp', h('div', { class: 'stack' }, h('p', { class: 'muted small' }, 'O botão abre o WhatsApp com a mensagem pronta. Envie e o cliente fica marcado como avisado.'), blocks));
}

