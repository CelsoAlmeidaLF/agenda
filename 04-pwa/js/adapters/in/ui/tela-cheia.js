// Tela cheia para fluxos com segredo (Esqueci o PIN, recuperação por código, gerar o código): ZION `#recScr`, aqui no padrão da tela do PIN (.auth / .auth-card).
// Regras (RN-75, ADR-010, ZA-SEC-01):
//  - sem rota: nada de segredo em location.hash, em storage ou no histórico. O estado da navegação guarda só uma marca booleana;
//  - o app de fundo (#app) fica `inert` e o foco gira dentro da tela; ao fechar, o foco volta a quem abriu;
//  - Esc e o botão Voltar do Android (popstate) fazem o mesmo que o botão "Voltar" da etapa; etapas sem `voltar` (ex.: "Anote o código novo")
//    ignoram os dois e o clique fora. Nenhum popstate reabre uma etapa: as etapas só existem na memória desta tela;
//  - ao trocar de etapa, sair, expirar ou o navegador descarregar a página: campos zerados, câmera encerrada, rotinas de limpeza executadas.
import { h } from './dom.js';

const MARCA = 'stkTelaCheia';
const FOCAVEIS = 'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
let ativa = null;
let ignorarPop = 0;

export const telaCheiaAberta = () => !!ativa;

// A tela cheia pode abrir de dentro de uma folha (ex.: criar o PIN de um profissional): a folha e o menu também ficam inertes enquanto ela existe.
const inertFundo = (v) => {
  document.getElementById('app')?.toggleAttribute('inert', v || !!document.querySelector('.sheet-root, .drawer'));
  document.querySelectorAll('.sheet-root, .drawer').forEach((n) => n.toggleAttribute('inert', v));
};

// Zera o que a pessoa digitou ou colou (memória do DOM) antes de remover ou trocar de etapa.
function zerar(raiz) {
  raiz?.querySelectorAll('input,textarea').forEach((el) => { if (el.type !== 'checkbox' && el.type !== 'radio' && el.type !== 'file') el.value = ''; if (el.type === 'file') { try { el.value = ''; } catch { /* ignora */ } } });
}

/**
 * @param {{expiraMs?: number, aoExpirar?: () => void, abriu?: HTMLElement}} [op] abriu: elemento que recebe o foco ao fechar; expiraMs: inatividade máxima (padrão 5 min); aoExpirar: o que fazer (padrão: fechar e avisar)
 * @returns {{mostrar: Function, aoSair: Function, fechar: Function, aberta: () => boolean, titulo: string}}
 */
export function abrirTelaCheia({ expiraMs = 5 * 60000, aoExpirar, abriu: quemAbriu } = {}) {
  ativa?.fechar();
  // Quem abriu recebe o foco de volta ao fechar (toque em botão nem sempre o foca no celular: o chamador passa o botão).
  const abriu = quemAbriu || (document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null);
  const raiz = h('div', { class: 'auth tela-cheia', role: 'dialog', 'aria-modal': 'true' });
  let passo = null; // { voltar }
  let limpeza = [];
  let aoFim = [];
  let aberta = true;
  let entradaViva = false; // há uma entrada de histórico com a nossa marca no topo
  let timer = null;

  const rodarLimpeza = () => { const l = limpeza; limpeza = []; l.forEach((f) => { try { f(); } catch { /* ignora */ } }); };
  const agendar = () => {
    clearTimeout(timer);
    const ms = passo?.expiraMs ?? expiraMs, fn = passo?.aoExpirar ?? aoExpirar;
    if (ms) timer = setTimeout(() => (fn ? fn() : (api.fechar(), avisarExpirou())), ms);
  };
  const empilhar = () => { try { history.pushState({ [MARCA]: 1 }, '', location.href); entradaViva = true; } catch { /* ignora */ } };

  const api = {
    get titulo() { return raiz.getAttribute('aria-label') || ''; },
    aberta: () => aberta,
    /** Registra uma limpeza do fluxo todo (ex.: apagar o código na memória). Roda uma vez, ao fechar a tela. */
    aoFechar(fn) { aoFim.push(fn); },
    /**
     * Troca a etapa. `corpo`: o cartão (.auth-card). `voltar`: função do Voltar/Esc/Android; omitida ou nula = a etapa não sai por Esc nem pelo Voltar do aparelho.
     * `foco`: elemento a focar (padrão: o título).
     * `aoSair`: limpeza desta etapa (encerrar a câmera, destruir o teclado); roda ao trocar de etapa e ao fechar.
     */
    mostrar({ titulo, corpo, voltar = null, foco = null, expiraMs: ms, aoExpirar: fn, aoSair }) {
      if (!aberta) return;
      rodarLimpeza(); zerar(raiz);
      passo = { voltar, expiraMs: ms, aoExpirar: fn };
      if (aoSair) limpeza.push(aoSair);
      raiz.setAttribute('aria-label', titulo);
      raiz.replaceChildren(corpo);
      const alvo = foco || corpo.querySelector('h1'); // sem `foco`, o título: o leitor de tela anuncia a etapa e o teclado do celular não abre sozinho
      if (alvo && !alvo.hasAttribute('tabindex') && alvo.tagName === 'H1') alvo.tabIndex = -1;
      alvo?.focus({ preventScroll: true });
      raiz.scrollTop = 0; agendar();
    },
    /** @param {{historico?: 'voltar'|'manter'}} [o] 'manter': a navegação seguinte (login) acontece já, sem desfazer a entrada de histórico. */
    fechar({ historico = 'voltar' } = {}) {
      if (!aberta) return;
      aberta = false; clearTimeout(timer);
      rodarLimpeza(); zerar(raiz); raiz.remove();
      aoFim.forEach((f) => { try { f(); } catch { /* ignora */ } }); aoFim = [];
      if (ativa === api) ativa = null;
      removeEventListener('hashchange', aoHash); removeEventListener('pagehide', aoSairPagina);
      document.removeEventListener('keydown', aoTecla, true); raiz.removeEventListener('pointerdown', agendar); raiz.removeEventListener('input', agendar);
      document.removeEventListener('visibilitychange', aoVisibilidade);
      inertFundo(false);
      if (entradaViva) {
        entradaViva = false;
        try {
          if (historico === 'voltar') { ignorarPop++; history.back(); } // desfaz a entrada que empilhamos; nenhum estado fica no histórico
          else history.replaceState(null, '', location.href); // a marca some; a entrada vira uma entrada comum, igual à URL
        } catch { /* ignora */ }
      }
      if (abriu?.isConnected) abriu.focus({ preventScroll: true });
    },
    /** O Voltar do aparelho (popstate) chama isto: a etapa decide; se a tela continua aberta, a entrada de histórico é refeita. */
    aoPop() {
      entradaViva = false;
      if (!aberta) return;
      if (passo?.voltar) passo.voltar();
      if (aberta) empilhar();
    },
  };

  const aoHash = () => api.fechar({ historico: 'manter' }); // a rota mudou por fora: some tudo, sem reabrir nada
  const aoSairPagina = () => api.fechar({ historico: 'manter' });
  // Ao ir para segundo plano a câmera é encerrada (o resto continua: seletor de arquivos e permissões também escondem a página).
  const aoVisibilidade = () => { if (document.hidden) rodarLimpezaCamera(); };
  const rodarLimpezaCamera = () => raiz.querySelectorAll('video').forEach((v) => { try { v.srcObject?.getTracks?.().forEach((t) => t.stop()); v.srcObject = null; v.hidden = true; } catch { /* ignora */ } });
  const aoTecla = (e) => {
    if (!raiz.isConnected) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (passo?.voltar) passo.voltar(); return; }
    if (e.key !== 'Tab') return;
    const lista = [...raiz.querySelectorAll(FOCAVEIS)].filter((n) => n.offsetParent !== null || n === document.activeElement);
    if (!lista.length) { e.preventDefault(); return; }
    const ini = lista[0], fim = lista[lista.length - 1];
    if (!raiz.contains(document.activeElement)) { e.preventDefault(); ini.focus(); }
    else if (e.shiftKey && document.activeElement === ini) { e.preventDefault(); fim.focus(); }
    else if (!e.shiftKey && document.activeElement === fim) { e.preventDefault(); ini.focus(); }
  };

  document.body.append(raiz);
  inertFundo(true);
  empilhar();
  addEventListener('hashchange', aoHash); addEventListener('pagehide', aoSairPagina);
  document.addEventListener('keydown', aoTecla, true); raiz.addEventListener('pointerdown', agendar); raiz.addEventListener('input', agendar);
  document.addEventListener('visibilitychange', aoVisibilidade);
  ativa = api;
  return api;
}

// Voltar do Android / popstate: a etapa decide. Sem tela aberta, não faz nada (nenhuma etapa com segredo é reaberta a partir do histórico).
addEventListener('popstate', () => {
  if (ignorarPop > 0) { ignorarPop--; return; }
  ativa?.aoPop();
});

function avisarExpirou() {
  document.querySelector('.toast')?.remove();
  document.body.append(h('div', { class: 'toast', role: 'alert' }, 'A tela foi fechada por inatividade. Nada foi alterado.'));
  setTimeout(() => document.querySelector('.toast')?.remove(), 6000);
}
