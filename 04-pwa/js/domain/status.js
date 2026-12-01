// Domínio dos status do agendamento (RN-06): papéis fixos, semente, consulta e validação da lista configurável.
// A lista fica no registro do estabelecimento (est.statuses). Aqui não há I/O: tudo recebe a lista por parâmetro.

// Papéis que o código conhece. Os ids abaixo são de status de sistema e nunca mudam de id.
// INICIAL é só o padrão do status inicial; o estabelecimento escolhe o seu em est.statusInicial.
export const PAPEL = Object.freeze({ INICIAL: 'marcado', CONFIRMADO: 'confirmado', CANCELADO: 'cancelado', PAGO: 'pago' });

export const NOME_MAX = 24;
export const ID_MAX = 40;
export const LISTA_MAX = 60; // limite de status por estabelecimento (protege o cofre e o backup)
export const COR_RE = /^#[0-9a-f]{6}$/i;

// Comportamento por status (flags): ocupaHorario (bloqueia a agenda do profissional), pendente (atendimento ainda por acontecer,
// entra na comissão prevista) e lembrete (entra na lista de lembretes por WhatsApp).
const S = (id, nome, cor, ordem, transicoes, abrev, ocupaHorario = true, pendente = true, lembrete = false) =>
  Object.freeze({ id, nome, cor, ordem, ativo: true, transicoes: Object.freeze(transicoes), sistema: true, ocupaHorario, pendente, lembrete, abrev });

// Semente: exatamente o STATUS, o TRANS e o comportamento de antes da 1.8.0. `abrev` é só a sigla do cartão da agenda (não é gravada).
// Transições livres entre status ativos: a semente mantém as de antes; o usuário edita.
export const STATUS_SEMENTE = Object.freeze([
  S('marcado', 'Marcado', '#1eaee8', 0, ['confirmado', 'espera', 'atrasado', 'iniciado', 'cancelado'], 'Marc.', true, true, true),
  S('confirmado', 'Confirmado', '#5b73c4', 1, ['marcado', 'espera', 'atrasado', 'iniciado', 'cancelado'], 'Conf.', true, true, true),
  S('espera', 'Em espera', '#d9a800', 2, ['confirmado', 'iniciado', 'atrasado', 'cancelado'], 'Esp.'),
  S('iniciado', 'Iniciado', '#7cb342', 3, ['confirmado', 'cancelado'], 'Inic.'),
  S('atrasado', 'Atrasado', '#f08a24', 4, ['confirmado', 'espera', 'iniciado', 'cancelado'], 'Atras.'),
  S('cancelado', 'Cancelado', '#7d7f86', 5, ['marcado'], 'Canc.', false, false, false),
  S('pago', 'Pago', '#16a34a', 6, [], 'Pago', true, false, false),
]);
const ABREV_SEMENTE = Object.fromEntries(STATUS_SEMENTE.map((s) => [s.id, s]));

// Compatível com o uso antigo: id -> { nome, cor } (valores da semente).
export const STATUS = Object.freeze(Object.fromEntries(STATUS_SEMENTE.map((s) => [s.id, Object.freeze({ nome: s.nome, cor: s.cor })])));

// Status de sistema que não podem ser desativados (o status inicial escolhido também não).
const NAO_DESATIVAVEIS = new Set([PAPEL.INICIAL, PAPEL.CANCELADO, PAPEL.PAGO, PAPEL.CONFIRMADO]);

const limpar = (s) => ({ id: s.id, nome: s.nome, cor: s.cor, ordem: s.ordem, ativo: s.ativo !== false, transicoes: [...(s.transicoes || [])], sistema: !!s.sistema, ocupaHorario: s.ocupaHorario, pendente: s.pendente, lembrete: s.lembrete });

// Lista de status do estabelecimento, ordenada. Base sem a configuração (anterior à 1.8.0, ou backup antigo) usa a semente.
export function statusConfig(est) {
  const lista = Array.isArray(est?.statuses) && est.statuses.length ? est.statuses : STATUS_SEMENTE;
  return [...lista].sort((a, b) => a.ordem - b.ordem);
}
export const semente = () => STATUS_SEMENTE.map(limpar);

// ---------- Papéis (por id) ----------
export const ehPago = (id) => id === PAPEL.PAGO;
export const ehCancelado = (id) => id === PAPEL.CANCELADO;

// Status inicial dos agendamentos novos (e destino da RN-07). Sem configuração, 'marcado'.
export function statusInicial(est) {
  const id = est?.statusInicial;
  const lista = statusConfig(est);
  return id && lista.some((s) => s.id === id && s.ativo !== false && !ehPago(id)) ? id : PAPEL.INICIAL;
}

// ---------- Comportamento por flag (lê a lista; id fora da lista cai no comportamento da semente) ----------
const flag = (lista, id, nome, padrao) => { const s = lista.find((x) => x.id === id); return typeof s?.[nome] === 'boolean' ? s[nome] : padrao(id); };
export const ocupaHorario = (id, lista = STATUS_SEMENTE) => flag(lista, id, 'ocupaHorario', (i) => i !== PAPEL.CANCELADO);
export const pendente = (id, lista = STATUS_SEMENTE) => flag(lista, id, 'pendente', (i) => i !== PAPEL.CANCELADO && i !== PAPEL.PAGO);
export const temLembrete = (id, lista = STATUS_SEMENTE) => flag(lista, id, 'lembrete', (i) => i === PAPEL.INICIAL || i === PAPEL.CONFIRMADO);

// ---------- Consulta ----------
const DESCONHECIDO = Object.freeze({ nome: '—', cor: '#7d7f86', ordem: 999, ativo: false, transicoes: [], sistema: false });
// Nunca devolve null: status que não está na lista (dado antigo) aparece com o id e cinza, sem quebrar a tela.
export function statusInfo(lista, id) {
  return lista.find((s) => s.id === id) || { ...DESCONHECIDO, id, nome: String(id || '—'), ocupaHorario: ocupaHorario(id, []), pendente: pendente(id, []), lembrete: temLembrete(id, []) };
}
// Destinos manuais a partir de um status: só os que existem e estão ativos; pago nunca é destino e de pago não se sai.
export function nextStatuses(id, lista = STATUS_SEMENTE) {
  if (ehPago(id)) return [];
  const de = lista.find((s) => s.id === id);
  if (!de) return [];
  // Mantém a ordem das transições, como a tabela antiga.
  return (de.transicoes || []).filter((t) => { const d = lista.find((s) => s.id === t); return d && d.ativo !== false && !ehPago(t); });
}
// Item que ocupa horário (e entra no fechamento): decidido pelo comportamento do status do item.
// Usado na checagem de conflito de horário (RN-02).
export const isActive = (it, lista = STATUS_SEMENTE) => ocupaHorario(it.status, lista);
// Entra no fechamento da comanda (e na prévia): o status ocupa horário OU conta como pendente. Só fica de fora quem tem as duas
// flags desligadas (o Cancelado da semente). Assim um item atendido nunca fica sem cobrança nem preso em Comissões previstas.
export const entraNoFechamento = (id, lista = STATUS_SEMENTE) => ocupaHorario(id, lista) || pendente(id, lista);
export const cobravel = (it, lista = STATUS_SEMENTE) => entraNoFechamento(it.status, lista);
// Status para onde o item volta ao anular o fechamento: Confirmado (como sempre foi) enquanto ele entrar no fechamento; se o
// gestor desligou as duas flags dele, o status inicial e, por último, o primeiro status ativo que entre. Assim o item anulado
// pode ser fechado de novo em vez de ficar preso fora do fechamento.
export function statusAposAnulacao(lista, inicial = PAPEL.INICIAL) {
  const serve = (id) => { const s = lista.find((x) => x.id === id); return !!s && s.ativo !== false && !ehPago(id) && entraNoFechamento(id, lista); };
  if (serve(PAPEL.CONFIRMADO)) return PAPEL.CONFIRMADO;
  if (serve(inicial)) return inicial;
  return lista.find((s) => serve(s.id))?.id ?? PAPEL.CONFIRMADO;
}

// Sigla do cartão da agenda: a da semente enquanto o nome não foi trocado; senão, deriva do nome.
export function abreviacao(st) {
  const sem = ABREV_SEMENTE[st.id];
  if (sem && sem.nome === st.nome) return sem.abrev;
  const n = String(st.nome || '').trim();
  return n.length <= 5 ? n : n.slice(0, 4).trim() + '.';
}

// ---------- Validação ----------
export function nomeProblem(nome) {
  const n = String(nome ?? '').trim();
  if (!n) return 'Informe o nome do status.';
  if (n.length > NOME_MAX) return `O nome do status pode ter no máximo ${NOME_MAX} caracteres.`;
  return null;
}

// Valida a lista inteira (a que vai ser gravada) e o status inicial. Devolve a mensagem do primeiro problema ou null.
export function statusProblem(lista, inicial = PAPEL.INICIAL) {
  if (!Array.isArray(lista)) return 'Lista de status inválida.';
  if (lista.length > LISTA_MAX) return `No máximo ${LISTA_MAX} status.`;
  const ids = new Set();
  const nomes = new Set();
  for (const s of lista) {
    if (!s || typeof s.id !== 'string' || !s.id) return 'Status sem identificador.';
    if (s.id.length > ID_MAX) return 'Identificador de status longo demais.';
    if (typeof s.nome !== 'string') return 'Nome de status inválido.';
    if (ids.has(s.id)) return 'Há status repetido na lista.';
    ids.add(s.id);
    const pn = nomeProblem(s.nome);
    if (pn) return pn;
    const chave = s.nome.trim().toLocaleLowerCase('pt-BR');
    if (nomes.has(chave)) return `Já existe um status chamado "${s.nome.trim()}".`;
    nomes.add(chave);
    if (!COR_RE.test(s.cor || '')) return `Cor inválida em "${s.nome}". Use o formato #rrggbb.`;
    if (!Number.isInteger(s.ordem) || Math.abs(s.ordem) > 100000) return 'Ordem inválida.';
    if (typeof s.ativo !== 'boolean') return `Situação inválida em "${s.nome}".`;
    if (!Array.isArray(s.transicoes) || s.transicoes.length > LISTA_MAX || s.transicoes.some((t) => typeof t !== 'string')) return `Transições inválidas em "${s.nome}".`;
    if (typeof s.sistema !== 'boolean') return 'Marca de sistema inválida.';
    for (const f of ['ocupaHorario', 'pendente', 'lembrete']) if (typeof s[f] !== 'boolean') return `Comportamento inválido em "${s.nome}" (${f}).`;
  }
  for (const sem of STATUS_SEMENTE) {
    const s = lista.find((x) => x.id === sem.id);
    if (!s) return `O status de sistema "${sem.nome}" não pode faltar.`;
    if (!s.sistema) return `"${s.nome}" é um status de sistema.`;
    if (s.ativo === false && NAO_DESATIVAVEIS.has(s.id)) return `O status "${s.nome}" não pode ser desativado.`;
  }
  const pago = lista.find((x) => x.id === PAPEL.PAGO);
  if (!pago.ocupaHorario || pago.pendente || pago.lembrete) return `O comportamento de "${pago.nome}" é fixo e não pode ser alterado.`;
  if (typeof inicial !== 'string') return 'O status inicial não existe.';
  const ini = lista.find((x) => x.id === inicial);
  if (!ini) return 'O status inicial não existe.';
  if (ehPago(ini.id)) return `"${ini.nome}" só é definido pelo fechamento e não pode ser o status inicial.`;
  if (ini.ativo === false) return `O status inicial "${ini.nome}" precisa estar ativo.`;
  for (const s of lista) {
    if (s.sistema && !ABREV_SEMENTE[s.id]) return `"${s.nome}" não é um status de sistema.`;
    const alvo = new Set();
    for (const t of s.transicoes) {
      const d = lista.find((x) => x.id === t);
      if (!d) return `"${s.nome}" aponta para um status que não existe.`;
      if (alvo.has(t)) return `"${s.nome}" repete o destino "${d.nome}".`;
      alvo.add(t);
      if (t === s.id) return `"${s.nome}" não pode ter ele mesmo como destino.`;
      if (ehPago(t)) return `"${d.nome}" só é definido pelo fechamento da comanda e não pode ser destino manual.`;
      if (d.ativo === false) return `"${s.nome}" aponta para "${d.nome}", que está desativado.`;
    }
    if (ehPago(s.id) && s.transicoes.length) return `De "${s.nome}" só se sai anulando o fechamento: não tem transições.`;
  }
  return null;
}

// Valida a configuração de status de um registro `est` (backup restaurado). Sem a lista e sem status inicial vale a semente (base
// anterior à 1.8.0). Devolve a mensagem do primeiro problema ou null.
export function configStatusProblem(est) {
  if (!est || typeof est !== 'object') return null;
  if (est.statuses === undefined && est.statusInicial === undefined) return null;
  return statusProblem(est.statuses === undefined ? semente() : est.statuses, est.statusInicial === undefined ? PAPEL.INICIAL : est.statusInicial);
}

export { limpar as copiarStatus };
