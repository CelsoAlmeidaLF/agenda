// Lista de caixas marcáveis ("chips") para o vínculo serviço x profissional (RN-47, RN-66), usada nos dois lados:
// serviços agrupados por categoria (ficha do profissional) e profissionais (ficha do serviço).
// Traz busca quando a lista é longa, "Marcar todos" e "Nenhum" e um contador de marcados anunciado a leitores de tela.
import { h } from './dom.js';
import { norm } from '../../../shared/texto.js';
import { input } from './kit.js';

// itens: [{ id, nome, grupo?, inativo? }]. `sel`: Set de ids marcados (alterado no lugar).
// `travados`: ids que ficam marcados e sem edição (serviço desativado já vinculado). `rotulo`: "serviços" ou "profissionais".
export function chipsSelecao(itens, sel, { travados = new Set(), aoMudar = () => {}, rotulo = 'itens' } = {}) {
  const filtro = input({ placeholder: `Filtrar ${rotulo}`, 'aria-label': `Filtrar ${rotulo}`, class: 'inp search' });
  const box = h('div', { class: 'stack-s' });
  const contador = h('small', { class: 'muted', role: 'status', 'aria-live': 'polite' });
  const grupos = new Map();
  for (const x of itens) { const g = x.grupo || ''; if (!grupos.has(g)) grupos.set(g, []); grupos.get(g).push(x); }
  const editaveis = itens.filter((x) => !x.inativo && !travados.has(x.id));
  const conta = () => { const n = itens.filter((x) => sel.has(x.id) || travados.has(x.id)).length; contador.textContent = `${n} de ${itens.length} marcado${n === 1 ? '' : 's'}`; };
  const draw = () => {
    const t = norm(filtro.value);
    box.replaceChildren(...[...grupos].map(([g, xs]) => {
      const vis = xs.filter((x) => !t || norm(x.nome).includes(t));
      if (!vis.length) return null;
      return h('div', { class: 'stack-s' }, g ? h('small', { class: 'lbl' }, g) : null, h('div', { class: 'chips' }, vis.map((x) => h('label', { class: 'chip' },
        h('input', { type: 'checkbox', checked: sel.has(x.id) || travados.has(x.id), disabled: travados.has(x.id), onchange: (e) => { e.target.checked ? sel.add(x.id) : sel.delete(x.id); conta(); aoMudar(); } }),
        h('span', null, x.inativo ? `${x.nome} (inativo)` : x.nome)))));
    }).filter(Boolean));
    if (!box.childNodes.length) box.append(h('p', { class: 'muted small' }, `Nenhum resultado para "${filtro.value.trim()}".`));
  };
  filtro.addEventListener('input', draw);
  draw(); conta();
  const todos = (marcar) => { editaveis.forEach((x) => (marcar ? sel.add(x.id) : sel.delete(x.id))); draw(); conta(); aoMudar(); };
  const acoes = itens.length > 1 ? h('div', { class: 'acts-row' },
    h('button', { class: 'btn sm', type: 'button', 'data-acao': 'todos', onclick: () => todos(true) }, 'Marcar todos'),
    h('button', { class: 'btn sm', type: 'button', 'data-acao': 'nenhum', onclick: () => todos(false) }, 'Nenhum')) : null;
  return h('div', { class: 'stack-s' }, itens.length > 6 ? filtro : null, acoes, contador, box);
}

// Serviços (ficha do profissional): agrupados por categoria.
export const chipsServicos = (lista, sel, opcoes = {}) => chipsSelecao(lista.map((x) => ({ id: x.id, nome: x.nome, grupo: x.categoria, inativo: x.ativo === false })), sel, { ...opcoes, rotulo: 'serviços' });
// Profissionais (ficha do serviço).
export const chipsProfissionais = (lista, sel, opcoes = {}) => chipsSelecao(lista.map((p) => ({ id: p.id, nome: p.nome })), sel, { ...opcoes, rotulo: 'profissionais' });
