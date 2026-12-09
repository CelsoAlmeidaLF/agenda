// Erros da aplicação que a interface trata de forma especial.
export class Denied extends Error {}
export class NeedCaixa extends Error { constructor(data) { super('O caixa deste dia ainda não foi aberto.'); this.data = data; } }
export class HorarioPassado extends Error { constructor() { super('Este horário já passou. Registrar mesmo assim?'); } } // R5: exige confirmarPassado: true
// RN-68: o caixa do dia foi fechado; ninguém lança, paga ou fecha comanda nesse dia até um gestor reabrir.
const br = (iso) => String(iso).split('-').reverse().join('/');
export class CaixaFechado extends Error { constructor(data) { super(`O caixa de ${br(data)} está fechado. Para lançar nesse dia, um gestor precisa reabri-lo, com motivo.`); this.data = data; } }
// RN-68: ao fechar o caixa ainda há comandas abertas com itens a cobrar naquele dia. A tela pergunta: fechar mesmo assim ou cancelar.
export class ComandasAbertas extends Error { constructor(data, lista) { super(`Há ${lista.length} comanda(s) aberta(s) neste dia, ainda sem fechamento.`); this.data = data; this.lista = lista; } }
