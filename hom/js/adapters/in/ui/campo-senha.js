// Campo de senha com botão de olho (olho aberto / olho riscado, SVG), exigido pelo AGENTS.md §3.
// Uso: const c = campoSenha('Senha do backup', { autocomplete: 'new-password' }, 'dica'); c.value; c.input
// Devolve o bloco do campo (rótulo + input + olho + dica). `value` lê e grava no input.
import { h, icon } from './dom.js';
import { input } from './kit.js';

export function senhaInput(attrs = {}, nome = 'senha') {
  const inp = input({ type: 'password', ...attrs });
  inp.classList.add('pw-inp');
  const eye = h('button', { type: 'button', class: 'pw-eye', 'aria-label': `Mostrar ${nome}`, 'aria-pressed': 'false' }, icon('eye', 20));
  eye.addEventListener('click', () => {
    const show = inp.type === 'password';
    inp.type = show ? 'text' : 'password';
    eye.setAttribute('aria-pressed', String(show));
    eye.setAttribute('aria-label', show ? `Ocultar ${nome}` : `Mostrar ${nome}`);
    eye.replaceChildren(icon(show ? 'eye-off' : 'eye', 20));
  });
  const wrap = h('div', { class: 'pw' }, inp, eye);
  return { wrap, inp };
}

export function campoSenha(label, attrs = {}, hint) {
  const { wrap, inp } = senhaInput(attrs);
  const id = inp.id || (inp.id = 'f' + Math.random().toString(36).slice(2, 9));
  const lab = h('label', { for: id }, label);
  const hintEl = hint ? h('small', { id: id + '-dica' }, hint) : null;
  if (hint) inp.setAttribute('aria-describedby', id + '-dica');
  const el = h('div', { class: 'field' }, lab, wrap, hintEl);
  Object.defineProperty(el, 'value', { get: () => inp.value, set: (v) => { inp.value = v; } });
  el.input = inp; el.label = lab; el.hintEl = hintEl;
  return el;
}
// O PIN não tem campo: é digitado no teclado da tela (pin-pad.js / pin-tela.js). Ver RN-76.
