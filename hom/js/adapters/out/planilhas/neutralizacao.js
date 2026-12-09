/* Neutralização de fórmulas (CSV/Excel injection) e escape de XML. Movido do legado sem alteração. */
export const FORMULA_RE = /^[=+\-@\t\r]/;
export const neutralizarCelula = s => {
  const v = String(s ?? '');
  if (!v) return '';
  return FORMULA_RE.test(v) || FORMULA_RE.test(v.trimStart()) ? "'" + v : v;
};
export const desneutralizarCelula = s => {
  const v = String(s ?? '');
  return v.length >= 2 && v[0] === "'" && FORMULA_RE.test(v.slice(1)) ? v.slice(1) : v;
};
export const escXml = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;'}[c])).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
