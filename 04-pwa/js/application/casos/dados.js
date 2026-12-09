import { normalizaCelular } from '../../domain/validacao.js';
import { statusConfig, cobravel } from '../../domain/status.js';
import { FORMAS_CAIXA } from '../../domain/financeiro.js';
// Leituras internas da aplicação, sem filtro de permissão. Só os casos de uso usam estas funções;
// a interface recebe as versões filtradas de consultas.js.
export function dados(ctx) {
  const R = ctx.cofre;
  const profs = (incluirInativos = false) => R.all('prof').filter((p) => incluirInativos || p.ativo !== false).sort((a, b) => a.nome.localeCompare(b.nome));
  const itensDaComanda = (cid) => R.all('item').filter((i) => i.comandaId === cid).sort((a, b) => a.hora.localeCompare(b.hora));
  const saldo = (conta) => R.all('lanc').filter((l) => l.conta === conta).reduce((s, l) => s + l.valor, 0);
  const caixaDia = (data) => R.get('cx', data);
  const caixaAberto = (data) => !ctx.est().usaCaixa || !!caixaDia(data);
  const caixaFechado = (data) => !!caixaDia(data)?.fechado;
  const lancsCaixaDia = (data) => R.all('lanc').filter((l) => l.conta === 'caixa' && l.data === data).sort((a, b) => b.em.localeCompare(a.em));
  const ehMeuCliente = (cliId) => !!cliId && R.all('item').some((i) => i.cliId === cliId && i.profId === R.userId());
  // Resumo do caixa de um dia: dinheiro esperado = inicial + entradas - saídas em dinheiro; as outras formas, o líquido do dia (RN-68).
  const resumoCaixa = (data) => {
    const cx = caixaDia(data), ls = lancsCaixaDia(data);
    const porForma = Object.fromEntries(FORMAS_CAIXA.map((f) => [f, 0]));
    let entradas = 0, saidas = 0;
    for (const l of ls) { if (l.forma in porForma) porForma[l.forma] += l.valor; if (l.valor >= 0) entradas += l.valor; else saidas += l.valor; }
    const inicial = cx?.inicial || 0;
    return { inicial, entradas, saidas: -saidas, porForma, esperado: { ...porForma, dinheiro: inicial + porForma.dinheiro }, saldo: inicial + entradas + saidas, lancamentos: ls.length };
  };
  const nomeCliente = (x) => (x.cliId ? R.get('cli', x.cliId)?.nome : x.avulso) || 'Cliente avulso';
  // Compara pela forma normalizada (sem DDI 55): vale também para clientes gravados antes da normalização.
  const celularEmUso = (cel, exceptId) => {
    const n = normalizaCelular(cel);
    return !!n && R.all('cli').some((x) => x.id !== exceptId && x.ativo !== false && normalizaCelular(x.cel) === n);
  };
  // Configuração de status e os itens que entram no fechamento (status que ocupa horário OU conta como pendente), para os casos de uso.
  const statusLista = () => statusConfig(ctx.est());
  const cobraveis = (itens) => { const l = statusLista(); return itens.filter((i) => cobravel(i, l)); };
  return { statusLista, cobraveis, profs, itensDaComanda, saldo, caixaDia, caixaAberto, caixaFechado, resumoCaixa, lancsCaixaDia, ehMeuCliente, nomeCliente, celularEmUso };
}
