// Domínio da agenda: status, horário de funcionamento e conflitos (RN-01 a RN-07).
import { toMin, fromMin, weekday } from '../shared/datas.js';

// ---------- Status do item (RN-06) ----------
// A lista de status é configurável e mora em domain/status.js; estes nomes seguem exportados daqui por compatibilidade.
export { STATUS, nextStatuses, isActive } from './status.js';
import { isActive } from './status.js';
export const ehProduto = (it) => it?.tipo === 'produto';

// ---------- Horário de funcionamento (RN-03, RN-04) ----------
export const DEFAULT_HORARIO = { 0: [], 1: [], 2: [['08:00', '19:00']], 3: [['08:00', '19:00']], 4: [['08:00', '19:00']], 5: [['08:00', '19:00']], 6: [['08:00', '18:00']] };
export const SLOTS = [15, 30, 60];

export function intervalsOf(est, date) { return (est.horario?.[weekday(date)] || []).map(([a, b]) => [toMin(a), toMin(b)]); }

export function dayBounds(est, date) {
  const iv = intervalsOf(est, date);
  if (!iv.length) return [toMin('08:00'), toMin('19:00'), true];
  return [Math.min(...iv.map((i) => i[0])), Math.max(...iv.map((i) => i[1])), false];
}

export function withinOpening(est, date, start, end) {
  return intervalsOf(est, date).some(([a, b]) => start >= a && end <= b);
}

export const overlap = (a1, a2, b1, b2) => a1 < b2 && b1 < a2;

// RN-02 e RN-03: devolve mensagem de problema ou null
// statusLista: configuração de status (quem ocupa horário); sem ela vale a semente.
// Conflitos RN-02 que passariam a existir se o status `statusId` passasse a ocupar horário: pares (item no status × outro item que
// ocupa horário) do mesmo profissional, no mesmo dia e com horários sobrepostos, de `desde` (hoje) em diante. `statusLista` já é a
// lista nova (com a flag ligada). Cada par conta uma vez. Devolve a lista ordenada por data e hora; o primeiro é o mais próximo.
export function conflitosAoOcupar({ items, statusId, statusLista, desde }) {
  const servico = (i) => i.tipo !== 'produto';
  const doStatus = items.filter((i) => servico(i) && i.status === statusId && i.data >= desde);
  const out = [];
  const vistos = new Set();
  for (const a of doStatus) {
    const as = toMin(a.hora), ae = as + a.duracao;
    for (const o of items) {
      if (o.id === a.id || !servico(o) || o.profId !== a.profId || o.data !== a.data || !isActive(o, statusLista)) continue;
      const os = toMin(o.hora);
      if (!overlap(as, ae, os, os + o.duracao)) continue;
      const chave = [a.id, o.id].sort().join('|');
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      out.push({ item: a, outro: o });
    }
  }
  return out.sort((x, y) => (x.item.data + x.item.hora).localeCompare(y.item.data + y.item.hora));
}

export function scheduleProblem({ est, items, bloqueios, item, nomeDe, statusLista }) {
  const s = toMin(item.hora), e = s + item.duracao;
  if (!withinOpening(est, item.data, s, e)) {
    const iv = intervalsOf(est, item.data);
    return iv.length ? `Fora do horário de funcionamento (${iv.map(([a, b]) => `${fromMin(a)}–${fromMin(b)}`).join(', ')}).` : 'O estabelecimento está fechado neste dia.';
  }
  for (const b of bloqueios) {
    if (b.profId !== item.profId || b.data !== item.data) continue;
    if (overlap(s, e, toMin(b.inicio), toMin(b.fim))) return `${nomeDe(item.profId)} tem um bloqueio (${b.motivo || 'ausência'}) das ${b.inicio} às ${b.fim}.`;
  }
  for (const o of items) {
    // Produto vendido não ocupa horário (RN-56).
    if (o.tipo === 'produto' || o.id === item.id || o.profId !== item.profId || o.data !== item.data || !isActive(o, statusLista)) continue;
    const os = toMin(o.hora), oe = os + o.duracao;
    if (overlap(s, e, os, oe)) return `${nomeDe(item.profId)} já tem um atendimento às ${o.hora} (até ${fromMin(oe)}).`;
  }
  return null;
}
