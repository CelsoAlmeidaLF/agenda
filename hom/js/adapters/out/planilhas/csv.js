import {PLAN_MAX_LINHAS} from '../../../domain/importacao.js';
import {neutralizarCelula, desneutralizarCelula} from './neutralizacao.js';

/* CSV (RFC-4180, O(n), separador ';' padrão Excel PT-BR, aceita ';' ou ',' na leitura) */
export function gerarCsv(linhas) {
  const cel = v => {
    const s = neutralizarCelula(v);
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '\uFEFF' + linhas.map(l => l.map(cel).join(';')).join('\r\n') + '\r\n';
}
export function lerCsv(texto) {
  const s = String(texto ?? '').replace(/^\uFEFF/, '');
  if (!s.trim()) return [];
  const q1 = s.indexOf('\n'), l1 = q1 < 0 ? s : s.slice(0, q1);
  const sep = (l1.match(/;/g) || []).length >= (l1.match(/,/g) || []).length ? ';' : ',';
  const linhas = [];
  let linha = [], campo = '', aspas = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (aspas) {
      if (c === '"') { if (s[i + 1] === '"') { campo += '"'; i++; } else aspas = false; }
      else campo += c;
    } else if (c === '"' && !campo.length) aspas = true;
    else if (c === sep) { linha.push(desneutralizarCelula(campo)); campo = ''; }
    else if (c === '\r') { /* ignora */ }
    else if (c === '\n') {
      linha.push(desneutralizarCelula(campo)); campo = '';
      if (linha.some(x => x.trim() !== '')) linhas.push(linha);
      linha = [];
      if (linhas.length > PLAN_MAX_LINHAS + 1) break;
    } else campo += c;
  }
  if (campo.length || linha.length) {
    linha.push(desneutralizarCelula(campo));
    if (linha.some(x => x.trim() !== '')) linhas.push(linha);
  }
  return linhas;
}
