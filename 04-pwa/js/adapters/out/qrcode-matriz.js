/**
 * Gerador QR Code ISO/IEC 18004 puro (Byte Mode, Nível M, Versões 1 a 10, 100% offline, zero dependências).
 * Produz matriz booleana para renderização vetorial em SVG e em operadores nativos PDF 1.4.
 */

// Capacidade em bytes no modo Byte (0100) com correção nível M, e parâmetros de blocos Reed-Solomon [totalCodewords, ecPerBlock, numBlocksG1, dataPerBlockG1, numBlocksG2, dataPerBlockG2]
const VERSOES_M = [
  null,
  { cap: 14, ec: 10, g1: [1, 16], g2: [0, 0], align: [] },
  { cap: 26, ec: 16, g1: [1, 28], g2: [0, 0], align: [6, 18] },
  { cap: 42, ec: 26, g1: [1, 44], g2: [0, 0], align: [6, 22] },
  { cap: 62, ec: 18, g1: [2, 32], g2: [0, 0], align: [6, 26] },
  { cap: 84, ec: 24, g1: [2, 43], g2: [0, 0], align: [6, 30] },
  { cap: 106, ec: 16, g1: [4, 27], g2: [0, 0], align: [6, 34] },
  { cap: 122, ec: 18, g1: [4, 31], g2: [0, 0], align: [6, 22, 38] },
  { cap: 152, ec: 22, g1: [2, 38], g2: [2, 39], align: [6, 24, 42] },
  { cap: 180, ec: 22, g1: [3, 36], g2: [2, 37], align: [6, 26, 46] },
  { cap: 213, ec: 26, g1: [4, 43], g2: [1, 44], align: [6, 28, 50] }
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

const gfMul = (a, b) => (a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]]);

function rsGerador(grau) {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < grau; i++) {
    const next = new Uint8Array(poly.length + 1);
    const fator = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], fator);
    }
    poly = next;
  }
  return poly;
}

function rsResto(dados, grau) {
  const gen = rsGerador(grau);
  const resto = new Uint8Array(grau);
  for (let i = 0; i < dados.length; i++) {
    const coef = dados[i] ^ resto[0];
    resto.copyWithin(0, 1);
    resto[grau - 1] = 0;
    if (coef !== 0) {
      for (let j = 0; j < grau; j++) resto[j] ^= gfMul(gen[j + 1], coef);
    }
  }
  return resto;
}

function utf8Bytes(str) {
  const out = [];
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i);
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    else if (c < 0xd800 || c >= 0xe000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    else {
      i++;
      c = 0x10000 + (((c & 0x3ff) << 10) | (str.charCodeAt(i) & 0x3ff));
      out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 0x3f), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
  }
  return out;
}

function montarCodewords(bytes, cfg, ver) {
  const totalData = cfg.g1[0] * cfg.g1[1] + cfg.g2[0] * cfg.g2[1];
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };
  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, ver <= 9 ? 8 : 16);
  for (const b of bytes) pushBits(b, 8);

  const maxBits = totalData * 8;
  const term = Math.min(4, maxBits - bits.length);
  pushBits(0, term);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataWords = new Uint8Array(totalData);
  for (let i = 0; i < bits.length / 8; i++) {
    let v = 0;
    for (let b = 0; b < 8; b++) v = (v << 1) | bits[i * 8 + b];
    dataWords[i] = v;
  }
  let padIdx = bits.length / 8;
  for (let p = 0; padIdx < totalData; padIdx++, p++) {
    dataWords[padIdx] = p % 2 === 0 ? 0xec : 0x11;
  }

  const blocosDados = [];
  const blocosEc = [];
  let offset = 0;
  for (let b = 0; b < cfg.g1[0]; b++) {
    const fatia = dataWords.slice(offset, offset + cfg.g1[1]);
    offset += cfg.g1[1];
    blocosDados.push(fatia);
    blocosEc.push(rsResto(fatia, cfg.ec));
  }
  for (let b = 0; b < cfg.g2[0]; b++) {
    const fatia = dataWords.slice(offset, offset + cfg.g2[1]);
    offset += cfg.g2[1];
    blocosDados.push(fatia);
    blocosEc.push(rsResto(fatia, cfg.ec));
  }

  const final = [];
  const maxDataLen = Math.max(cfg.g1[1], cfg.g2[1]);
  for (let i = 0; i < maxDataLen; i++) {
    for (const bl of blocosDados) if (i < bl.length) final.push(bl[i]);
  }
  for (let i = 0; i < cfg.ec; i++) {
    for (const ec of blocosEc) final.push(ec[i]);
  }
  return final;
}

function bitsFormatoNivelM(mascara) {
  // Nível M em ISO/IEC 18004 = 00
  const data = (0b00 << 3) | mascara;
  let rem = data << 10;
  for (let i = 14; i >= 10; i--) {
    if ((rem >>> i) & 1) rem ^= 0x537 << (i - 10);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function mascaraFn(id, r, c) {
  switch (id) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
  }
}

function penalidade(mat) {
  const n = mat.length;
  let pen = 0;
  for (let r = 0; r < n; r++) {
    let run = 1;
    for (let c = 1; c < n; c++) {
      if (mat[r][c] === mat[r][c - 1]) {
        run++;
        if (run === 5) pen += 3;
        else if (run > 5) pen += 1;
      } else run = 1;
    }
  }
  for (let c = 0; c < n; c++) {
    let run = 1;
    for (let r = 1; r < n; r++) {
      if (mat[r][c] === mat[r - 1][c]) {
        run++;
        if (run === 5) pen += 3;
        else if (run > 5) pen += 1;
      } else run = 1;
    }
  }
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      const v = mat[r][c];
      if (v === mat[r][c + 1] && v === mat[r + 1][c] && v === mat[r + 1][c + 1]) pen += 3;
    }
  }
  return pen;
}

function construirComMascara(ver, cfg, codewords, maskId) {
  const n = ver * 4 + 17;
  const mat = Array.from({ length: n }, () => Array(n).fill(false));
  const fixo = Array.from({ length: n }, () => Array(n).fill(false));

  const setFixo = (r, c, val) => {
    if (r < 0 || c < 0 || r >= n || c >= n) return;
    mat[r][c] = val;
    fixo[r][c] = true;
  };

  const finder = (r0, c0) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const claro = dr < 0 || dr > 6 || dc < 0 || dc > 6;
        const borda = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const miolo = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFixo(r0 + dr, c0 + dc, !claro && (borda || miolo));
      }
    }
  };
  finder(0, 0);
  finder(0, n - 7);
  finder(n - 7, 0);

  for (let i = 8; i < n - 8; i++) {
    if (!fixo[6][i]) setFixo(6, i, i % 2 === 0);
    if (!fixo[i][6]) setFixo(i, 6, i % 2 === 0);
  }

  for (const ar of cfg.align) {
    for (const ac of cfg.align) {
      if (fixo[ar][ac]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          setFixo(ar + dr, ac + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
        }
      }
    }
  }

  // Reserva áreas de formato + módulo escuro fixo
  for (let i = 0; i < 9; i++) {
    if (!fixo[8][i]) setFixo(8, i, false);
    if (!fixo[i][8]) setFixo(i, 8, false);
  }
  for (let i = 0; i < 8; i++) {
    if (!fixo[8][n - 1 - i]) setFixo(8, n - 1 - i, false);
    if (!fixo[n - 1 - i][8]) setFixo(n - 1 - i, 8, false);
  }
  setFixo(n - 8, 8, true);

  // Bits de dados em zigue-zague
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  let subir = true;
  for (let col = n - 1; col >= 1; col -= 2) {
    if (col === 6) col--;
    for (let passo = 0; passo < n; passo++) {
      const r = subir ? n - 1 - passo : passo;
      for (let dc = 0; dc < 2; dc++) {
        const c = col - dc;
        if (fixo[r][c]) continue;
        let escuro = false;
        if (bitIdx < totalBits) {
          escuro = ((codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1) === 1;
          bitIdx++;
        }
        if (mascaraFn(maskId, r, c)) escuro = !escuro;
        mat[r][c] = escuro;
      }
    }
    subir = !subir;
  }

  // Grava os 15 bits de informação de formato
  const fmt = bitsFormatoNivelM(maskId);
  const bit = (i) => ((fmt >>> i) & 1) === 1;
  for (let i = 0; i <= 5; i++) mat[8][i] = bit(14 - i);
  mat[8][7] = bit(8);
  mat[8][8] = bit(7);
  mat[7][8] = bit(6);
  for (let i = 0; i <= 5; i++) mat[5 - i][8] = bit(5 - i);

  for (let i = 0; i <= 7; i++) mat[8][n - 1 - i] = bit(i);
  for (let i = 0; i <= 6; i++) mat[n - 7 + i][8] = bit(14 - i);

  return mat;
}

/**
 * Gera a matriz booleana (N x N) de um QR Code para o texto informado.
 * @param {string} texto
 * @returns {boolean[][]}
 */
export function gerarMatrizQr(texto) {
  const bytes = utf8Bytes(String(texto ?? ''));
  let ver = 1;
  while (ver <= 10 && VERSOES_M[ver].cap < bytes.length) ver++;
  if (ver > 10) throw new Error('Conteúdo excede o tamanho máximo suportado pelo QR Code local.');

  const cfg = VERSOES_M[ver];
  const codewords = montarCodewords(bytes, cfg, ver);

  let melhorMat = null;
  let menorPen = Infinity;
  for (let m = 0; m < 8; m++) {
    const cand = construirComMascara(ver, cfg, codewords, m);
    const p = penalidade(cand);
    if (p < menorPen) {
      menorPen = p;
      melhorMat = cand;
    }
  }
  return melhorMat;
}

function escapeAttr(s) {
  return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * Gera um SVG vetorial enxuto do QR Code (sem elementos <text> para não interferir em leitores de DOM).
 * @param {string} texto
 * @param {{margem?: number, incluirMetadado?: boolean}} [opcoes]
 * @returns {string}
 */
export function gerarSvgQr(texto, { margem = 3, incluirMetadado = false } = {}) {
  const mat = gerarMatrizQr(texto);
  const n = mat.length;
  const tam = n + margem * 2;
  let path = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (mat[r][c]) path += `M${c + margem} ${r + margem}h1v1h-1z`;
    }
  }
  const meta = incluirMetadado ? ` data-qr-payload="${escapeAttr(texto)}"` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${tam} ${tam}" shape-rendering="crispEdges" role="img" aria-label="QR Code de recuperação"${meta}><rect width="${tam}" height="${tam}" fill="#ffffff"/><path d="${path}" fill="#111317"/></svg>`;
}
