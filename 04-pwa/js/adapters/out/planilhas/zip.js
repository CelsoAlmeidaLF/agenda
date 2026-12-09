import {PLAN_MAX_ZIP_ENTRADAS, PLAN_MAX_XML_BYTES, PLAN_MAX_ZIP_TOTAL_BYTES} from '../../../domain/importacao.js';

const enc = new TextEncoder(), dec = new TextDecoder('utf-8', {fatal: true});

/* ZIP mínimo (Store na escrita; Store + Deflate-raw nativo na leitura, com proteção contra zip-bomb) */
export const CRC32_TAB = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); t[i] = c >>> 0; }
  return t;
})();
export function crc32(u8) { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC32_TAB[(c ^ u8[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
export function gerarZip(arqs) {
  const partes = [], central = [];
  let offset = 0;
  for (const {nome, bytes} of arqs) {
    const nb = enc.encode(nome), crc = crc32(bytes), sz = bytes.length;
    const lh = new Uint8Array(30 + nb.length), lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true);
    lv.setUint32(14, crc, true); lv.setUint32(18, sz, true); lv.setUint32(22, sz, true); lv.setUint16(26, nb.length, true);
    lh.set(nb, 30); partes.push(lh, bytes);
    const ch = new Uint8Array(46 + nb.length), cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true);
    cv.setUint32(16, crc, true); cv.setUint32(20, sz, true); cv.setUint32(24, sz, true); cv.setUint16(28, nb.length, true); cv.setUint32(42, offset, true);
    ch.set(nb, 46); central.push(ch);
    offset += lh.length + sz;
  }
  const cdSz = central.reduce((s, x) => s + x.length, 0);
  const eocd = new Uint8Array(22), ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, arqs.length, true); ev.setUint16(10, arqs.length, true);
  ev.setUint32(12, cdSz, true); ev.setUint32(16, offset, true);
  const total = offset + cdSz + 22, out = new Uint8Array(total);
  let p = 0;
  for (const x of [...partes, ...central, eocd]) { out.set(x, p); p += x.length; }
  return out;
}
export async function inflarRaw(u8, maxBytes) {
  if (typeof DecompressionStream !== 'function') throw new Error('Este navegador não suporta leitura de Excel comprimido (.xlsx). Salve a planilha como CSV.');
  const ds = new DecompressionStream('deflate-raw');
  const w = ds.writable.getWriter();
  w.write(u8).catch(() => {}); w.close().catch(() => {});
  const rd = ds.readable.getReader(), chunks = [];
  let total = 0;
  while (true) {
    const {done, value} = await rd.read();
    if (done) break;
    total += value.length;
    if (total > maxBytes) { await rd.cancel().catch(() => {}); throw new Error('Planilha grande demais ao descompactar.'); }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let off = 0; for (const c of chunks) { out.set(c, off); off += c.length; }
  return out;
}
export async function lerZip(buf) {
  const u8 = new Uint8Array(buf), dv = new DataView(buf);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Arquivo Excel (.xlsx) inválido ou corrompido.');
  const nEnt = dv.getUint16(eocd + 10, true), cdOff = dv.getUint32(eocd + 16, true);
  if (nEnt > PLAN_MAX_ZIP_ENTRADAS) throw new Error('Arquivo Excel (.xlsx) excede o limite de entradas.');
  const mapa = new Map();
  let total = 0;
  let pos = cdOff;
  for (let i = 0; i < nEnt; i++) {
    if (pos + 46 > u8.length || dv.getUint32(pos, true) !== 0x02014b50) throw new Error('Arquivo Excel (.xlsx) corrompido.');
    const metodo = dv.getUint16(pos + 10, true), cSz = dv.getUint32(pos + 20, true), uSz = dv.getUint32(pos + 24, true);
    const nLen = dv.getUint16(pos + 28, true), xLen = dv.getUint16(pos + 30, true), cmLen = dv.getUint16(pos + 32, true), lhOff = dv.getUint32(pos + 42, true);
    const nome = dec.decode(u8.subarray(pos + 46, pos + 46 + nLen)).replace(/^\/+/, '');
    pos += 46 + nLen + xLen + cmLen;
    if (nome.endsWith('/') || !/\.(xml|rels)$/i.test(nome)) continue;
    if (uSz > PLAN_MAX_XML_BYTES) throw new Error('Planilha excede o limite de tamanho.');
    if (lhOff + 30 > u8.length || dv.getUint32(lhOff, true) !== 0x04034b50) throw new Error('Arquivo Excel (.xlsx) corrompido.');
    const lnLen = dv.getUint16(lhOff + 26, true), lxLen = dv.getUint16(lhOff + 28, true);
    const dOff = lhOff + 30 + lnLen + lxLen;
    if (dOff + cSz > u8.length) throw new Error('Arquivo Excel (.xlsx) truncado.');
    const raw = u8.subarray(dOff, dOff + cSz);
    const dados = metodo === 0 ? raw : metodo === 8 ? await inflarRaw(raw, PLAN_MAX_XML_BYTES) : (() => { throw new Error('Compressão do Excel não suportada.'); })();
    total += dados.length;
    if (total > PLAN_MAX_ZIP_TOTAL_BYTES) throw new Error('Planilha grande demais ao descompactar.');
    mapa.set(nome, dados);
  }
  return mapa;
}
