// Teclado numérico e pontos do padrão da tela do PIN (.dots / .keypad), para as telas cheias de recuperação.
// O PIN só existe na variável da closure: é zerado ao completar e ao destruir. Também aceita o teclado físico (só dígitos e Backspace).
import { h, icon } from './dom.js';
import { pinProblem } from '../../../domain/pin.js';

/**
 * @param {{rotulo: string, aoCompletar: (pin: string) => Promise<string|void>|string|void}} op
 *   aoCompletar devolve um texto de erro (a pessoa digita de novo) ou nada (segue).
 * @returns {{nos: Node[], definirRotulo: (t: string) => void, reiniciar: (msg?: string) => void, destruir: () => void}}
 */
export function pinPad({ rotulo, aoCompletar, textoOcupado = 'Verificando…' }) {
  let pin = '', busy = false, vivo = true;
  const titulo = h('b', { class: 'big', id: 'pad-rotulo' }, rotulo);
  const dots = h('div', { class: 'dots', 'aria-hidden': 'true' }, [...Array(6)].map(() => h('i')));
  const live = h('span', { class: 'sr', role: 'status', 'aria-live': 'polite' });
  const msg = h('p', { class: 'err', role: 'alert', id: 'pad-erro' });
  const pinta = () => { [...dots.children].forEach((d, i) => d.classList.toggle('on', i < pin.length)); live.textContent = `${pin.length} de 6 dígitos`; };
  const completa = async () => {
    busy = true; pad.classList.add('busy');
    const aviso = setTimeout(() => { if (busy && vivo) msg.textContent = textoOcupado; }, 250); // só se demorar (PBKDF2 leva um instante)
    const valor = pin; pin = ''; // some da memória antes de qualquer espera
    let erro;
    try { erro = await aoCompletar(valor); } catch (e) { erro = e?.message || 'Não foi possível concluir.'; }
    clearTimeout(aviso); busy = false; pad.classList.remove('busy');
    if (vivo) { msg.textContent = erro || ''; if (erro) { dots.classList.add('shake'); setTimeout(() => dots.classList.remove('shake'), 400); } pinta(); }
  };
  const press = (d) => {
    if (busy || !vivo) return;
    msg.textContent = '';
    if (d === 'del') pin = pin.slice(0, -1); else if (pin.length < 6) pin += d;
    pinta();
    if (pin.length === 6) completa();
  };
  const pad = h('div', { class: 'keypad', role: 'group', 'aria-label': 'Teclado numérico' }, ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map((d) => d === ''
    ? h('span')
    : h('button', { type: 'button', 'aria-label': d === 'del' ? 'Apagar dígito' : d, onclick: () => press(d) }, d === 'del' ? icon('back', 24) : d)));
  const onKey = (e) => {
    if (!vivo || !pad.isConnected) return;
    if (e.target?.closest?.('input,textarea,select') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^\d$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('del');
  };
  document.addEventListener('keydown', onKey);
  pinta();
  return {
    nos: [titulo, dots, live, msg, pad],
    definirRotulo: (t) => { titulo.textContent = t; },
    reiniciar: (m = '') => { pin = ''; msg.textContent = m; pinta(); },
    destruir: () => { vivo = false; pin = ''; document.removeEventListener('keydown', onKey); },
  };
}

/** PIN novo em duas fases (escolher e repetir) no mesmo teclado. `aoConfirmar(pin)` devolve erro ou nada. */
export function pinNovoPad({ aoConfirmar, rotulo1 = 'Escolha o PIN novo', rotulo2 = 'Repita o PIN novo', textoOcupado }) {
  let primeiro = null, fase = 1;
  const pad = pinPad({ rotulo: rotulo1, textoOcupado, aoCompletar: async (pin) => {
    if (fase === 1) {
      const prob = pinProblem(pin);
      if (prob) return prob;
      primeiro = pin; fase = 2; pad.definirRotulo(rotulo2); return;
    }
    const a = primeiro;
    if (pin !== a) { primeiro = null; fase = 1; pad.definirRotulo(rotulo1); return 'Os dois PINs não são iguais. Comece de novo.'; }
    primeiro = null;
    const r = await aoConfirmar(pin);
    if (r) { fase = 1; pad.definirRotulo(rotulo1); }
    return r;
  } });
  return { ...pad, fase: () => fase, recomecar: () => { primeiro = null; fase = 1; pad.definirRotulo(rotulo1); pad.reiniciar(); }, destruir: () => { primeiro = null; pad.destruir(); } };
}
