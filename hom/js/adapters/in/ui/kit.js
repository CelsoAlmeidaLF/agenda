// Kit de interface: roteador por hash, menu, folhas, avisos e peças. Sem innerHTML: todo texto entra por textContent.
import { h, icon, clear } from './dom.js';
import { initials, mascaraCelular } from '../../../shared/texto.js';

// ---------- Roteador (hash) ----------
const routes = new Map();
export const route = (name, fn) => routes.set(name, fn);
export function go(name, params = {}) {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== '')).toString();
  const target = `#/${name}${q ? '?' + q : ''}`;
  if (location.hash === target) render(); else location.hash = target;
}
export function current() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [name, q] = raw.split('?');
  return { name: name || 'agenda', params: Object.fromEntries(new URLSearchParams(q || '')) };
}
let navBuilder = () => null;
export const setNav = (fn) => { navBuilder = fn; };
export function render() {
  closeSheet(false); closeDrawer(false);
  const { name, params } = current();
  const fn = routes.get(name) || routes.get('agenda');
  let scr;
  try { scr = fn(params); } catch (e) { scr = { title: 'Sem acesso', body: emptyState('shield', e.message || 'Algo deu errado.', '') }; console.error(e); }
  if (scr instanceof Promise) scr.then(paint).catch((e) => toast(e.message)); else paint(scr);
}
export const rerender = () => render();

// Telas largas (notebook e maiores): conteúdo em duas colunas e lista ao lado da ficha.
// O ponto de quebra é o mesmo do CSS (.content.largo, .duo, .split); ao cruzar, a tela é desenhada de novo.
const LARGA = typeof matchMedia === 'function' ? matchMedia('(min-width: 1200px)') : null;
export const telaLarga = () => !!LARGA?.matches;
LARGA?.addEventListener?.('change', () => { if (document.querySelector('.shell')) render(); });

let telaAnterior = null;
function paint(scr) {
  const tela = location.hash.replace(/\?.*/, '');
  const app = document.getElementById('app');
  clear(app);
  if (scr.bare) { app.append(scr.body); return; }
  const left = scr.back
    ? h('button', { class: 'hbtn', 'aria-label': 'Voltar', onclick: () => (typeof scr.back === 'function' ? scr.back() : typeof scr.back === 'string' ? go(scr.back) : history.length > 1 ? history.back() : go('agenda')) }, icon('back', 24))
    : h('button', { class: 'hbtn only-mobile', 'aria-label': 'Abrir menu', onclick: openDrawer }, icon('menu', 26));
  const header = h('header', { class: 'top' },
    left,
    h('div', { class: 'ttl' }, scr.sub ? h('small', null, scr.sub) : null, h('h1', null, scr.title)),
    h('div', { class: 'acts' }, scr.actions || []));
  const layout = scr.layout ? ' ' + scr.layout : '';
  const main = h('main', { class: 'content' + (scr.wide ? ' wide' : '') + (scr.fill ? ' fill' : '') + layout }, scr.body);
  const nav = navBuilder();
  app.append(h('div', { class: 'shell' + (scr.fill ? ' fill' : '') }, nav ? h('aside', { class: 'side' }, nav) : null, h('div', { class: 'page' }, header, main, scr.footer ? h('div', { class: 'foot' + layout }, scr.footer) : null)));
  if (scr.fab) app.append(h('button', { class: 'fab' + (scr.footer ? ' up' : ''), 'aria-label': scr.fab.label, onclick: scr.fab.onclick }, icon('plus', 28)));
  document.title = scr.title ? `${scr.title} · Studio Agenda (HOMOLOGAÇÃO)` : 'Studio Agenda (HOMOLOGAÇÃO)';
  // Troca de tela: o foco vai para o título (o leitor de tela anuncia onde está). Mesmo redesenho: só se o foco se perdeu.
  const h1 = header.querySelector('h1'); h1.tabIndex = -1;
  const ativo = document.activeElement;
  if (telaAnterior !== tela || !ativo || ativo === document.body || !document.body.contains(ativo)) h1.focus({ preventScroll: true });
  telaAnterior = tela;
  window.scrollTo(0, 0);
  scr.after?.(main);
}

// ---------- Modais: menu e folha ----------
// Enquanto um modal está aberto, o fundo (#app) fica `inert`: sem foco, sem clique e fora da árvore de acessibilidade.
// O foco entra no primeiro controle do modal, Tab/Shift+Tab giram dentro dele, Esc fecha e o foco volta a quem abriu.
const FOCAVEIS = 'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
let abriu = null; // elemento que abriu o modal (o foco volta para ele ao fechar)
const fundo = (inerte) => document.getElementById('app')?.toggleAttribute('inert', inerte || !!document.querySelector('.tela-cheia'));
function abrirModal(root, primeiro) {
  if (!document.querySelector('.drawer, .sheet-root')) abriu = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : abriu;
  document.body.append(root);
  fundo(true);
  const alvo = primeiro || root.querySelector(FOCAVEIS);
  alvo?.focus({ preventScroll: true });
}
function fecharModal(root, voltar) {
  root?.remove();
  if (document.querySelector('.drawer, .sheet-root')) return; // ainda há outro modal aberto
  fundo(false);
  if (voltar && abriu?.isConnected) abriu.focus({ preventScroll: true });
  abriu = null;
}
document.addEventListener('keydown', (e) => {
  if (document.querySelector('.tela-cheia')) return; // a tela cheia (PIN) por cima trata as próprias teclas
  const topo = [...document.querySelectorAll('.sheet-root, .drawer')].pop();
  if (!topo) return;
  if (e.key === 'Escape') { e.preventDefault(); if (topo.classList.contains('drawer')) closeDrawer(); else closeSheet(); return; }
  if (e.key !== 'Tab') return;
  const lista = [...topo.querySelectorAll(FOCAVEIS)].filter((n) => n.offsetParent !== null || n === document.activeElement);
  if (!lista.length) return;
  const ini = lista[0], fim = lista[lista.length - 1];
  if (!topo.contains(document.activeElement)) { e.preventDefault(); ini.focus(); }
  else if (e.shiftKey && document.activeElement === ini) { e.preventDefault(); fim.focus(); }
  else if (!e.shiftKey && document.activeElement === fim) { e.preventDefault(); ini.focus(); }
});

// ---------- Drawer (menu lateral no celular) ----------
export function openDrawer() {
  const nav = navBuilder();
  if (!nav) return;
  const root = h('div', { class: 'drawer', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Menu' },
    h('div', { class: 'scrim', onclick: () => closeDrawer() }),
    h('div', { class: 'panel' }, nav));
  abrirModal(root, root.querySelector('.nav-i.on, .nav-i, a, button'));
}
export function closeDrawer(voltar = true) { fecharModal(document.querySelector('.drawer'), voltar); }

// ---------- Folha (bottom sheet / modal) ----------
// O foco vai para o primeiro campo; sem campos (folhas só com botões), para o primeiro botão de ação; por último, o "Fechar".
const alvoInicial = (root) => root.querySelector('.sheet-b :is(input:not([type=checkbox]):not([type=radio]),select,textarea)')
  || root.querySelector(`.sheet-b :is(${FOCAVEIS})`) || root.querySelector(`.sheet-f :is(${FOCAVEIS})`) || root.querySelector('.sheet-h button');
export function sheet(title, body, footer) {
  const anterior = abriu; // numa folha aberta de dentro de outra, o foco continua voltando a quem abriu a primeira
  closeSheet(false);
  const root = h('div', { class: 'sheet-root', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('div', { class: 'scrim', onclick: () => closeSheet() }),
    h('div', { class: 'sheet' },
      h('div', { class: 'sheet-h' }, h('b', null, title), h('button', { class: 'hbtn', type: 'button', 'aria-label': 'Fechar', onclick: () => closeSheet() }, icon('close', 22))),
      h('div', { class: 'sheet-b' }, body),
      footer ? h('div', { class: 'sheet-f' }, footer) : null));
  abriu = anterior;
  abrirModal(root, alvoInicial(root));
  return root;
}
export function closeSheet(voltar = true) {
  const todas = [...document.querySelectorAll('.sheet-root')];
  todas.forEach((n, i) => (i < todas.length - 1 ? n.remove() : fecharModal(n, voltar)));
}

// ---------- Toast ----------
let tt;
// Sucesso: aviso curto (role=status). Erro: role=alert, dura conforme o tamanho do texto (mín. 6 s), toque ou Esc dispensam.
// Erro de preenchimento de campo deve usar erroCampo(), que fica no campo e não some sozinho.
export function toast(msg, ok = false) {
  document.querySelector('.toast')?.remove();
  const t = h('div', { class: 'toast' + (ok ? ' good' : ''), role: ok ? 'status' : 'alert', title: ok ? null : 'Toque para dispensar', onclick: () => t.remove() }, msg);
  document.body.append(t);
  clearTimeout(tt); tt = setTimeout(() => t.remove(), ok ? 3200 : Math.max(6000, String(msg).length * 70));
}

// Erro de validação ligado ao campo: texto abaixo dele (role=alert), aria-invalid, aria-describedby e foco no campo.
// Passe o controle (input/select) ou o bloco composto do campo de PIN. Limpa sozinho ao digitar.
export function erroCampo(controle, msg) {
  const ctl = controle?.ctl || controle;
  const caixa = ctl.closest?.('.field') || ctl.parentElement;
  caixa.querySelector('.err.campo')?.remove();
  const id = (ctl.id ||= 'f' + Math.random().toString(36).slice(2, 9)) + '-err';
  const p = h('small', { class: 'err campo', role: 'alert', id }, msg);
  caixa.append(p);
  ctl.setAttribute('aria-invalid', 'true');
  ctl.setAttribute('aria-describedby', [...new Set([...(ctl.getAttribute('aria-describedby') || '').split(' ').filter(Boolean), id])].join(' '));
  ctl.addEventListener('input', () => { p.remove(); ctl.removeAttribute('aria-invalid'); }, { once: true });
  ctl.focus();
  return false;
}

// Executa ação assíncrona mostrando erro de forma amigável.
export async function run(fn, okMsg) {
  try { const r = await fn(); if (okMsg) toast(okMsg, true); return r; }
  catch (e) { toast(e.message || 'Não foi possível concluir.'); throw e; }
}

// Botão de confirmação em dois toques (sem confirm()). `onConfirm` recebe o botão (o foco volta a ele depois de uma tela cheia).
export function dangerBtn(label, onConfirm, cls = 'btn danger') {
  const b = h('button', { class: cls, type: 'button' }, label);
  let armed = false, t;
  b.addEventListener('click', async () => {
    if (!armed) { armed = true; b.textContent = 'Toque de novo para confirmar'; t = setTimeout(() => { armed = false; b.textContent = label; }, 4000); return; }
    clearTimeout(t); b.disabled = true;
    try { await onConfirm(b); } finally { b.disabled = false; armed = false; b.textContent = label; }
  });
  return b;
}

// ---------- Peças ----------
export const avatar = (p, size = 32) => h('span', { class: 'av', style: { '--c': p?.cor || '#8b8e96', width: size + 'px', height: size + 'px', 'font-size': Math.round(size * 0.36) + 'px' } }, p?.sigla || initials(p?.nome));
export const pill = (txt, cor) => h('span', { class: 'pill', style: { '--sc': cor } }, txt);
export function emptyState(ic, title, txt) { return h('div', { class: 'empty' }, icon(ic, 56), h('b', null, title), txt ? h('p', null, txt) : null); }
export function field(label, input, hint) {
  const ctl = input.ctl || input; // blocos compostos (campo de PIN) expõem o controle real em .ctl
  const id = ctl.id || (ctl.id = 'f' + Math.random().toString(36).slice(2, 9));
  if (hint) ctl.setAttribute('aria-describedby', id + '-dica');
  return h('div', { class: 'field' }, h('label', { for: id }, label), input, hint ? h('small', { id: id + '-dica' }, hint) : null);
}
export const input = (attrs) => h('input', { class: 'inp', autocomplete: 'off', ...attrs });
// Campo de celular com máscara (DD) 9XXXX-XXXX. O valor do campo é o texto mascarado; os casos de uso aceitam com ou sem máscara.
export function celularInput(attrs = {}) {
  const el = h('input', { class: 'inp', autocomplete: 'off', type: 'tel', inputmode: 'tel', maxlength: 15, placeholder: '(11) 91234-5678', ...attrs });
  el.value = mascaraCelular(el.value);
  el.addEventListener('input', () => { el.value = mascaraCelular(el.value); });
  return el;
}
export function select(options, value, attrs = {}) {
  return h('select', { class: 'inp', ...attrs }, options.map(([v, t]) => h('option', { value: v, selected: String(v) === String(value) }, t)));
}
export const sec = (title, ...kids) => h('section', { class: 'sec' }, title ? h('h2', null, title) : null, kids);
export const row = (...kids) => h('div', { class: 'row2' }, kids);
export function navRow(label, onclick, right) {
  return h('button', { class: 'navrow', onclick }, h('span', null, label), right || null, icon('right', 16, 'chev'));
}
// Cada "aba" troca de tela (go), então é navegação: botões com aria-current, sem o papel tablist (que exigiria setas e painéis).
export function tabs(items, active, label = 'Seções') {
  return h('nav', { class: 'tabs', 'aria-label': label }, items.map(([k, label, onclick]) => h('button', { type: 'button', 'aria-current': k === active ? 'page' : null, class: k === active ? 'on' : '', onclick }, label)));
}
