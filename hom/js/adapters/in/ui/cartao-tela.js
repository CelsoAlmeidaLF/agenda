// Peças das telas cheias de recuperação, no padrão da tela do PIN (.auth-card): cabeçalho com Voltar, bloco de opção e aviso.
import { h, icon } from './dom.js';

/**
 * Cartão de uma etapa. `pin: true` centraliza (teclado numérico); o resto fica alinhado à esquerda, com a mesma largura (.auth-card).
 * `voltar`: função do botão Voltar (omitida = sem botão; a etapa também não sai por Esc).
 */
export function cartao({ titulo, sub, icone = 'shield', voltar, voltarTexto = 'Voltar', pin = false, passo, perigo = false }, ...filhos) {
  return h('div', { class: 'auth-card tela' + (pin ? ' pin' : '') + (perigo ? ' perigo' : '') },
    voltar ? h('button', { class: 'link with-ic voltar', type: 'button', onclick: voltar }, icon('left', 18), voltarTexto) : null,
    h('div', { class: 'brand' }, h('span', { class: 'logo' + (perigo ? ' perigo' : '') }, icon(icone, 28)),
      h('div', null, h('h1', { class: 'tela-tit', tabindex: '-1' }, titulo), sub ? h('small', { class: 'tela-sub' }, sub) : null)),
    passo ? h('p', { class: 'passo small muted' }, passo) : null,
    ...filhos);
}

/** Bloco de opção: ícone, título, texto e o que mais vier (botão, campos). `perigo`: borda e ícone de alerta (apagar tudo). */
export function opcao({ icone, titulo, perigo = false }, ...filhos) {
  return h('section', { class: 'opc' + (perigo ? ' perigo' : '') },
    h('div', { class: 'opc-h' }, h('span', { class: 'opc-ic' }, icon(icone, 20)), h('h2', null, titulo)),
    ...filhos);
}

/** Aviso em destaque (role=note) com ícone de alerta. */
export const aviso = (...filhos) => h('div', { class: 'aviso-t', role: 'note' }, icon('alert', 20), h('div', null, ...filhos));
