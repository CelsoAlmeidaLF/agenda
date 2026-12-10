// Lista de serviços da tela própria (RN-67): busca sem acento e sem caixa, agrupamento por categoria e rótulos.
// Funções puras: a tela só desenha o que elas devolvem.
import { norm } from '../shared/texto.js';

// Busca em nome e categoria. Termo vazio devolve tudo.
export function filtrarServicos(lista, termo) {
  const t = norm(termo);
  return t ? lista.filter((s) => norm(s.nome).includes(t) || norm(s.categoria).includes(t)) : [...lista];
}

// Agrupa por categoria (ordem alfabética sem acento; dentro dela, por nome). Serviço sem categoria cai em "Geral".
export function agruparPorCategoria(lista) {
  const grupos = new Map();
  for (const s of lista) {
    const cat = String(s.categoria || '').trim() || 'Geral';
    if (!grupos.has(cat)) grupos.set(cat, []);
    grupos.get(cat).push(s);
  }
  const cmp = (a, b) => norm(a).localeCompare(norm(b));
  return [...grupos].sort(([a], [b]) => cmp(a, b)).map(([categoria, servicos]) => ({ categoria, servicos: servicos.sort((a, b) => cmp(a.nome, b.nome)) }));
}

// 45 -> "45 min"; 60 -> "1h"; 90 -> "1h 30m".
export function rotuloDuracao(min) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

// "Ninguém executa" / "1 profissional" / "3 profissionais". `ofertaveis`: ids de quem hoje aparece para agendar (ativo e atende).
export function rotuloExecutores(servico, ofertaveis) {
  const n = (servico.profs || []).filter((id) => ofertaveis.has(id)).length;
  return n === 0 ? 'Ninguém executa' : n === 1 ? '1 profissional' : `${n} profissionais`;
}
