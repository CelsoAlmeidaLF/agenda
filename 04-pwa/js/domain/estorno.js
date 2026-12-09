// Estorno parcial de fechamento (RN-69). Funções puras, tudo em centavos inteiros.
// Convive com a anulação total (RN-36), que reabre a comanda: o estorno parcial devolve dinheiro e comissão sem reabrir nada.
import { pct, money } from '../shared/money.js';

export const MODOS_COMISSAO = Object.freeze({ integral: 'Devolver a comissão integral', proporcional: 'Devolver a comissão proporcional', nenhuma: 'Não devolver a comissão' });

const liquido = (l) => l.preco - (l.desconto || 0);
export const pagoDoFechamento = (f) => f.total - (f.pendente || 0); // o que de fato entrou (o pendente ainda é dívida do cliente)
export const estornadoDoFechamento = (f) => (f.estornos || []).reduce((s, e) => s + e.valor, 0);
export const saldoEstornavel = (f) => Math.max(0, pagoDoFechamento(f) - estornadoDoFechamento(f));
export const linhasJaEstornadas = (f) => new Set((f.estornos || []).flatMap((e) => e.itens || []));
// Linhas do fechamento que ainda podem ser escolhidas no estorno por item.
export const linhasEstornaveis = (f) => { const ja = linhasJaEstornadas(f); return f.linhas.filter((l) => !ja.has(l.itemId)); };
export const situacaoEstorno = (f) => (!estornadoDoFechamento(f) ? null : saldoEstornavel(f) === 0 ? 'estornado' : 'parcial');

// Comissão por profissional neste fechamento: lançada (soma das linhas), já devolvida (estornos anteriores) e o que falta devolver.
export function comissaoPorProfissional(f) {
  const m = new Map();
  const get = (id) => { if (!m.has(id)) m.set(id, { profId: id, lancada: 0, devolvida: 0, falta: 0 }); return m.get(id); };
  for (const l of f.linhas) if (l.comissao > 0) get(l.profId).lancada += l.comissao;
  for (const e of f.estornos || []) for (const c of e.comissoes || []) get(c.profId).devolvida += c.valor;
  for (const c of m.values()) c.falta = Math.max(0, c.lancada - c.devolvida);
  return m;
}

// Plano do estorno: valor, linhas atingidas e a comissão a devolver por profissional. Não grava nada.
//   modo 'itens': devolve o líquido (preço - desconto) das linhas escolhidas. A gorjeta fica fora (é do profissional).
//   modo 'valor': devolve o valor digitado, até o saldo estornável.
//   comissao: 'integral' | 'proporcional' | 'nenhuma' (decisão do gestor).
//     por item:  integral = comissão inteira das linhas; proporcional = a comissão delas na proporção do que foi pago do fechamento.
//     por valor: integral = toda a comissão que ainda não foi devolvida; proporcional = comissão acumulada x (estornado / pago), com arredondamento acumulado.
// Lança Error com a mensagem para a tela.
export function planejarEstorno(f, { modo, itens = [], valor, comissao = 'proporcional' }) {
  if (!f) throw new Error('Fechamento não encontrado.');
  if (f.anulado) throw new Error('Este fechamento foi anulado: não há o que estornar.');
  const pago = pagoDoFechamento(f), jaEstornado = estornadoDoFechamento(f), saldo = pago - jaEstornado;
  if (pago <= 0) throw new Error('Este fechamento não teve valor pago: não há dinheiro a devolver.');
  if (saldo <= 0) throw new Error('Este fechamento já foi estornado por inteiro.');
  if (!MODOS_COMISSAO[comissao]) throw new Error('Escolha o que fazer com a comissão: integral, proporcional ou nenhuma.');
  const porProf = comissaoPorProfissional(f);
  let v, linhas = [];
  if (modo === 'itens') {
    const disponiveis = new Map(linhasEstornaveis(f).map((l) => [l.itemId, l]));
    const ids = [...new Set(itens)];
    if (!ids.length) throw new Error('Escolha ao menos um item para estornar.');
    for (const id of ids) { const l = disponiveis.get(id); if (!l) throw new Error('Um dos itens escolhidos não está neste fechamento ou já foi estornado.'); linhas.push(l); }
    v = linhas.reduce((s, l) => s + liquido(l), 0);
    if (v <= 0) throw new Error('Os itens escolhidos não têm valor a devolver.');
    if (v > saldo) throw new Error(`Os itens somam mais do que ainda pode ser estornado (${money(saldo)}). Use o estorno por valor.`);
  } else if (modo === 'valor') {
    if (!Number.isInteger(valor) || valor <= 0) throw new Error('Informe um valor maior que zero.');
    if (valor > saldo) throw new Error(`O valor passa do máximo que ainda pode ser estornado (${money(saldo)}).`);
    v = valor;
  } else throw new Error('Escolha estornar por item ou por valor.');

  // Comissão a devolver, sempre limitada ao que ainda não foi devolvido daquele profissional.
  const dev = new Map();
  const soma = (id, c) => dev.set(id, (dev.get(id) || 0) + c);
  if (comissao !== 'nenhuma') {
    if (modo === 'itens') {
      const base = f.total - (f.gorjeta?.valor || 0);
      const fator = comissao === 'proporcional' && base > 0 ? Math.min(1, pago / base) : 1;
      for (const l of linhas) if (l.comissao > 0) soma(l.profId, comissao === 'integral' ? l.comissao : pct(l.comissao, fator * 100));
    } else if (comissao === 'integral') {
      for (const c of porProf.values()) if (c.falta > 0) soma(c.profId, c.falta);
    } else {
      const acumulado = jaEstornado + v;
      for (const c of porProf.values()) {
        const alvo = acumulado >= pago ? c.lancada : Math.round(c.lancada * acumulado / pago); // zerar o fechamento devolve tudo o que falta
        const d = alvo - c.devolvida;
        if (d > 0) soma(c.profId, d);
      }
    }
  }
  const comissoes = [...dev].map(([profId, valorC]) => ({ profId, valor: Math.min(valorC, porProf.get(profId)?.falta || 0) })).filter((c) => c.valor > 0);
  return { valor: v, itens: linhas.map((l) => l.itemId), comissoes, saldoAntes: saldo, saldoDepois: saldo - v, comissaoModo: comissao };
}
