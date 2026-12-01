// Casos de uso dos status do agendamento (RN-06): consulta para as telas e edição em Configurações.
// A lista fica em est.statuses (cofre cifrado); base sem ela usa a semente, ver domain/status.js.
import { statusConfig, statusInfo, statusInicial, nextStatuses, abreviacao, statusProblem, nomeProblem, copiarStatus, PAPEL, COR_RE } from '../../domain/status.js';
import { conflitosAoOcupar } from '../../domain/agenda.js';
import { Denied } from '../erros.js';

export function casosStatus(ctx, d) {
  const R = ctx.cofre;
  const { need, audit, uid, est } = ctx;
  const logado = () => { if (!R.isUnlocked()) throw new Denied('Sessão bloqueada. Entre com seu PIN.'); };
  const lista = () => statusConfig(est());
  // Cópia editável da lista (o cache do cofre é congelado).
  const copia = () => lista().map(copiarStatus);
  const gravar = (nova, acao, alvo, detalhe, inicial = statusInicial(est())) => {
    const prob = statusProblem(nova, inicial);
    if (prob) throw new Error(prob);
    return R.commit([{ put: 'est', obj: { ...est(), statuses: nova, statusInicial: inicial } }, audit(acao, alvo, detalhe)]);
  };
  const bool = (v, atual, padrao) => (v === undefined ? (atual === undefined ? padrao : atual) : !!v);
  const novoId = (nova) => {
    let id;
    do id = 'st_' + String(uid()).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12); while (nova.some((s) => s.id === id));
    return id;
  };
  // Escritas de status são serializadas: cada uma lê a lista já gravada pela anterior. Sem isso, duas chamadas simultâneas
  // (duas abas, duplo clique) partem da mesma cópia e a última sobrescreve a primeira (QA-04).
  let fila = Promise.resolve();
  const serial = (fn) => { const r = fila.then(fn); fila = r.catch(() => {}); return r; };
  const dataBR = (iso) => iso.split('-').reverse().join('/');
  const usoDe = (id) => R.all('item').filter((i) => i.status === id).length;

  return {
    // ---------- Consulta (qualquer pessoa logada: as telas precisam de nome e cor) ----------
    // Lista ordenada. incluirInativos=false devolve só os que podem ser escolhidos como destino.
    listarStatus({ incluirInativos = true } = {}) {
      logado();
      return lista().filter((s) => incluirInativos || s.ativo !== false).map((s) => ({ ...copiarStatus(s), emUso: usoDe(s.id) }));
    },
    // Um status pelo id. Nunca devolve null: id que não está na lista vem cinza e inativo.
    statusDe(id) { logado(); return copiarStatus(statusInfo(lista(), id)); },
    // Destinos manuais a partir de um status, já resolvidos em objetos (ativos, sem pago).
    statusDestinos(id) { logado(); const l = lista(); return nextStatuses(id, l).map((x) => copiarStatus(statusInfo(l, x))); },
    abreviacaoStatus(id) { logado(); return abreviacao(statusInfo(lista(), id)); },
    // Status inicial dos agendamentos novos, como objeto (nunca null).
    statusInicial() { logado(); return copiarStatus(statusInfo(lista(), statusInicial(est()))); },
    // Quantos itens (agendamentos e produtos de comanda) usam o status.
    statusEmUso(id) { logado(); return usoDe(id); },

    // ---------- Edição (Configurações do estabelecimento) ----------
    // Cria (sem id) ou edita (com id). Em edição, campo ausente (undefined) mantém o valor atual.
    // Entrada: { id?, nome, cor, ativo?, transicoes?, ocupaHorario?, pendente?, lembrete? }. Em status novo, os padrões são ativo, ocupaHorario e pendente = true, lembrete = false. Sistema, id e ordem não mudam por aqui.
    salvarStatus(input = {}) {
      return serial(async () => {
      need('gestao.status', {}, 'Você não tem permissão para alterar os status.');
      const nova = copia();
      const i = input.id ? nova.findIndex((s) => s.id === input.id) : -1;
      if (input.id && i < 0) throw new Error('Status não encontrado.');
      const atual = i >= 0 ? nova[i] : null;
      const nome = input.nome === undefined && atual ? atual.nome : String(input.nome ?? '').trim();
      const pn = nomeProblem(nome);
      if (pn) throw new Error(pn);
      const cor = input.cor === undefined && atual ? atual.cor : String(input.cor ?? '').trim().toLowerCase();
      if (!COR_RE.test(cor)) throw new Error('Cor inválida. Use o formato #rrggbb.');
      const ativo = input.ativo === undefined ? (atual ? atual.ativo : true) : !!input.ativo;
      const flags = { ocupaHorario: bool(input.ocupaHorario, atual?.ocupaHorario, true), pendente: bool(input.pendente, atual?.pendente, true), lembrete: bool(input.lembrete, atual?.lembrete, false) };
      let obj;
      if (atual) {
        obj = { ...atual, nome, cor, ativo, ...flags };
        if (input.transicoes !== undefined) obj.transicoes = [...input.transicoes];
        nova[i] = obj;
      } else {
        obj = { id: novoId(nova), nome, cor, ordem: Math.max(-1, ...nova.map((s) => s.ordem)) + 1, ativo, sistema: false, transicoes: [], ...flags };
        // Sem destinos informados, o status novo pode ir para qualquer outro status ativo (menos pago).
        obj.transicoes = input.transicoes !== undefined ? [...input.transicoes] : nova.filter((s) => s.ativo && s.id !== PAPEL.PAGO).map((s) => s.id);
        nova.push(obj);
      }
      if (!Array.isArray(obj.transicoes)) throw new Error(`Transições inválidas em "${nome}".`);
      // Ligar "Ocupa horário" num status que já tem itens: confere se isso cria conflito (RN-02) com algum item de hoje em diante.
      if (atual && !atual.ocupaHorario && flags.ocupaHorario) {
        const cs = conflitosAoOcupar({ items: R.all('item'), statusId: atual.id, statusLista: nova, desde: ctx.hoje() });
        if (cs.length) {
          const { item: a, outro: o } = cs[0];
          throw new Error(`Não dá para ligar "Ocupa horário" em "${nome}": ${cs.length === 1 ? '1 conflito de horário' : `${cs.length} conflitos de horário`} com itens que já ocupam a agenda. O primeiro: ${dataBR(a.data)} às ${a.hora}, ${ctx.nomeProf(a.profId)} (conflita com ${o.hora}). Mude ou cancele um dos itens antes.`);
        }
      }
      // Deixar de ser cobrável (as duas flags desligadas) com itens abertos no status os tiraria do fechamento sem aviso (QA-05).
      if (atual && (atual.ocupaHorario || atual.pendente) && !flags.ocupaHorario && !flags.pendente) {
        const abertos = R.all('item').filter((i) => i.status === atual.id).sort((x, y) => (x.data + x.hora).localeCompare(y.data + y.hora));
        if (abertos.length) {
          const p = abertos[0];
          throw new Error(`Não dá para desligar "Ocupa horário" e "Conta como pendente" juntos em "${nome}": ${abertos.length === 1 ? '1 item aberto usa' : `${abertos.length} itens abertos usam`} este status e ficariam fora da cobrança. O primeiro: ${dataBR(p.data)} às ${p.hora}, ${ctx.nomeProf(p.profId)}. Mova-os para outro status antes.`);
        }
      }
      // Desativar tira o status dos destinos dos outros (senão a lista fica apontando para um status desativado).
      if (atual && atual.ativo && !ativo) for (const s of nova) if (s.id !== obj.id) s.transicoes = s.transicoes.filter((t) => t !== obj.id);
      await gravar(nova, atual ? 'Editou status' : 'Criou status', nome, `${cor}${ativo ? '' : ' · desativado'}`);
      return { ...copiarStatus(obj), emUso: usoDe(obj.id) };
      });
    },
    // Só exclui status criado pelo usuário e sem nenhum item usando. Senão, desative.
    excluirStatus(id) {
      return serial(async () => {
      need('gestao.status', {}, 'Você não tem permissão para alterar os status.');
      const nova = copia();
      const s = nova.find((x) => x.id === id);
      if (!s) throw new Error('Status não encontrado.');
      if (s.sistema) throw new Error(`"${s.nome}" é um status do sistema e não pode ser excluído.`);
      if (id === statusInicial(est())) throw new Error(`"${s.nome}" é o status inicial. Escolha outro status inicial antes de excluir.`);
      const n = usoDe(id);
      if (n) throw new Error(`${n === 1 ? '1 item usa' : `${n} itens usam`} o status "${s.nome}". Desative-o em vez de excluir.`);
      const resto = nova.filter((x) => x.id !== id).map((x) => ({ ...x, transicoes: x.transicoes.filter((t) => t !== id) }));
      await gravar(resto, 'Excluiu status', s.nome, '');
      });
    },
    // Escolhe o status de todo agendamento novo (e da RN-07). Precisa estar ativo e não pode ser Pago.
    definirStatusInicial(id) {
      return serial(async () => {
      need('gestao.status', {}, 'Você não tem permissão para alterar os status.');
      const s = lista().find((x) => x.id === id);
      if (!s) throw new Error('Status não encontrado.');
      await gravar(copia(), 'Definiu status inicial', s.nome, '', id);
      });
    },
    // Recebe todos os ids na nova ordem.
    reordenarStatus(ids) {
      return serial(async () => {
      need('gestao.status', {}, 'Você não tem permissão para alterar os status.');
      const nova = copia();
      if (!Array.isArray(ids) || ids.length !== nova.length || new Set(ids).size !== ids.length || !nova.every((s) => ids.includes(s.id))) throw new Error('A nova ordem precisa conter todos os status, cada um uma vez.');
      const reord = ids.map((id, ordem) => ({ ...nova.find((s) => s.id === id), ordem }));
      await gravar(reord, 'Reordenou status', '', '');
      return reord.map(copiarStatus);
      });
    },
  };
}
