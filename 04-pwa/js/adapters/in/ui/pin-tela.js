// Telas cheias do PIN no padrão da tela de login (6 pontos e teclado numérico na tela, no cartão .auth-card).
// Regra do app (v1.10.0, RN-76, ADR-011): o PIN NUNCA é digitado num <input>, para o teclado do celular não abrir e o PIN não passar por
// campo de formulário (autofill, gerenciador de senhas, histórico do teclado). Criar, trocar, confirmar e redefinir PIN passam por aqui.
// O PIN só existe em variáveis de closure destas telas: é descartado ao concluir, cancelar, expirar ou sair.
import { abrirTelaCheia } from './tela-cheia.js';
import { cartao } from './cartao-tela.js';
import { pinPad, pinNovoPad } from './pin-pad.js';

/** Etapa com uma digitação do PIN. `aoPin(pin)` devolve um texto de erro (a pessoa digita de novo) ou nada (segue). */
export function etapaPin({ titulo, sub, icone = 'key', passo, rotulo = 'Digite o seu PIN', voltar, voltarTexto = 'Cancelar', aoPin }) {
  const pad = pinPad({ rotulo, aoCompletar: aoPin });
  return { titulo, voltar, aoSair: pad.destruir, corpo: cartao({ titulo, sub, icone, pin: true, passo, voltar, voltarTexto }, ...pad.nos) };
}

/** Etapa que escolhe um PIN novo em duas fases (escolher e repetir). PIN fraco é recusado na primeira fase. `aoPinNovo(pin)` devolve erro ou nada. */
export function etapaPinNovo({ titulo, sub, icone = 'lock', passo, rotulo1 = 'Escolha o PIN', rotulo2 = 'Repita o PIN', voltar, voltarTexto = 'Voltar', textoOcupado, aoPinNovo }) {
  const pad = pinNovoPad({ rotulo1, rotulo2, textoOcupado, aoConfirmar: aoPinNovo });
  const volta = () => { if (pad.fase() === 2) pad.recomecar(); else voltar(); }; // na fase 2 o Voltar e o Esc só recomeçam a escolha
  return { titulo, voltar: volta, aoSair: pad.destruir, corpo: cartao({ titulo, sub, icone, pin: true, passo, voltar: volta, voltarTexto }, ...pad.nos) };
}

/**
 * Abre uma tela cheia e devolve uma promessa que resolve `true` se o fluxo concluiu e `false` se foi cancelado, expirou ou fechou por fora.
 * `montar(ctl, concluir)`: monte as etapas com ctl.mostrar(); chame `concluir()` (fecha e conta como feito) ao terminar.
 * `historico`: 'manter' quando quem chama navega logo depois (login, recarregar a página); senão o padrão desfaz a entrada de histórico.
 */
export function abrirFluxo({ abriu, historico = 'voltar' } = {}, montar) {
  return new Promise((resolve) => {
    const ctl = abrirTelaCheia({ abriu });
    let feito = false;
    ctl.aoFechar(() => resolve(feito));
    montar(ctl, (op = {}) => { feito = true; ctl.fechar({ historico: op.historico || historico }); });
  });
}

/**
 * Confirmação de ação sensível: tela cheia "Confirme com o seu PIN". `aoConfirmar(pin)` faz a ação e lança Error com a mensagem
 * se falhar (PIN incorreto, bloqueio, regra); a mensagem aparece no teclado e a pessoa tenta de novo ou cancela.
 */
export function confirmarComPin({ abriu, titulo = 'Confirme com o seu PIN', sub = 'O PIN confirma que é você.', icone = 'key', passo, historico, aoConfirmar }) {
  return abrirFluxo({ abriu, historico }, (ctl, concluir) => {
    const sair = () => ctl.fechar();
    ctl.mostrar(etapaPin({ titulo, sub, icone, passo, voltar: sair, aoPin: async (pin) => {
      try { await aoConfirmar(pin); } catch (e) { return e?.message || 'Não foi possível confirmar.'; }
      concluir();
    } }));
  });
}

/** Escolher um PIN novo (primeiro acesso, profissional novo, redefinição por gestor). `aoDefinir(pin)` devolve erro ou nada; nada = concluiu. */
export function definirPinNovo({ abriu, titulo = 'Crie o PIN', sub, icone = 'lock', passo, voltarTexto = 'Cancelar', historico, textoOcupado, aoDefinir }) {
  return abrirFluxo({ abriu, historico }, (ctl, concluir) => {
    const sair = () => ctl.fechar();
    ctl.mostrar(etapaPinNovo({ titulo, sub, icone, passo, voltar: sair, voltarTexto, textoOcupado, aoPinNovo: async (pin) => {
      const erro = await aoDefinir(pin);
      if (erro) return erro;
      concluir();
    } }));
  });
}
