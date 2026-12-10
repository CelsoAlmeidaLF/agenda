// Domínio financeiro: formas de pagamento, totais e comissão (RN-18, RN-21, RN-28).
import { pct } from '../shared/money.js';

export const FORMAS = {
  pix: 'Pix', dinheiro: 'Dinheiro', debito: 'Débito', credito: 'Crédito', credito_cliente: 'Crédito do cliente',
};
// Formas que movimentam o caixa (o crédito do cliente só mexe na conta corrente dele).
export const FORMAS_CAIXA = Object.keys(FORMAS).filter((k) => k !== 'credito_cliente');

export function comandaTotals(linhas, gorjeta = 0) {
  let bruto = 0, desc = 0;
  for (const l of linhas) { bruto += l.preco; desc += l.desconto || 0; }
  return { bruto, desc, gorjeta, total: bruto - desc + gorjeta };
}
export const comissao = (linha, pctProf) => pct(Math.max(0, linha.preco - (linha.desconto || 0)), pctProf);
// Serviço: % do profissional para aquele serviço (RN-68), senão o % padrão. Produto: % de venda definido no produto para aquele profissional, 0% por padrão (RN-58).
export function pctComissao(item, prof, prod) {
  if (item.tipo === 'produto') return Number(prod?.comissoes?.[item.profId] || 0);
  const regra = item.srvId ? prof?.comissaoServico?.[item.srvId] : undefined;
  return Number(regra ?? prof?.comissao ?? 0);
}

// ---------- Produtos (RN-54 a RN-60) ----------
export const UNIDADES_CONSUMO = ['Unidades', 'Mililitros', 'Gramas'];
export const QTD_MAX_PRODUTO = 99;

export const TIPOS_LANC_CAIXA = ['entrada', 'saida'];
export const TIPOS_LANC_CLIENTE = ['credito', 'debito'];
export const TIPOS_LANC_PROF = { recibo: 'Recibo', adiantamento: 'Adiantamento', credito: 'Outros (crédito)', debito: 'Outros (débito)' };

// Histórico de fechamentos do dia (B-07, RN-70). Caixa da 1.9.0 não tem `fechamentos`: reconstrói das reaberturas
// (o motivo vem de `fechadoMotivo`, guardado desde a 1.10.0; antes disso não era guardado) e do fechamento atual.
export const historicoFechamentos = (cx) => cx.fechamentos
  || [...(cx.reaberturas || []).map((x) => ({ por: x.fechadoPor, em: x.fechadoEm, contado: x.contado, diferenca: x.diferenca, motivo: x.fechadoMotivo || '' })),
    ...(cx.fechado ? [{ por: cx.fechado.por, em: cx.fechado.em, contado: cx.fechado.contado, diferenca: cx.fechado.diferenca, motivo: cx.fechado.motivo || '' }] : [])];
