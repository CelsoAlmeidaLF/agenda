/**
 * Gerador PDF 1.4 puro (100% offline, zero dependências) para o comprovante do Código de Recuperação do PIN.
 * Inclui as 8 palavras numeradas + QR Code vetorial + o hash criptográfico SHA-256 da chave canônica + fingerprint + avisos.
 */
import { CodigoDeRecuperacao } from '../../domain/recuperacao/codigo-recuperacao.js';
import { gerarMatrizQr } from './qrcode-matriz.js';

const PDF_W = 595; // A4 largura em pontos
const PDF_H = 842; // A4 altura em pontos

/** Escapa texto UTF-8 para string literal PDF com WinAnsiEncoding (Latin-1 octal para acentos PT-BR). */
function pdfStr(texto) {
  let out = '(';
  for (const ch of String(texto ?? '')) {
    const c = ch.codePointAt(0);
    if (c === 0x28 || c === 0x29 || c === 0x5c) out += '\\' + ch;
    else if (c >= 0x20 && c <= 0x7e) out += ch;
    else if (c >= 0xa0 && c <= 0xff) out += '\\' + c.toString(8).padStart(3, '0');
    else out += '?';
  }
  return out + ')';
}

const MAX_CHARS_AVISO = 84;
/** Quebra `texto` em linhas de até `max` caracteres, só entre palavras. Exportada para teste. */
export function quebrarLinhas(texto, max) {
  const linhas = [];
  let atual = '';
  for (const palavra of String(texto).split(/\s+/).filter(Boolean)) {
    if (atual && (atual + ' ' + palavra).length > max) { linhas.push(atual); atual = palavra; } else atual = atual ? `${atual} ${palavra}` : palavra;
  }
  if (atual) linhas.push(atual);
  return linhas;
}

function fmtDataHora(d) {
  const dt = d instanceof Date ? d : new Date(d || Date.now());
  if (Number.isNaN(dt.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(dt.getDate())}/${pad(dt.getMonth() + 1)}/${dt.getFullYear()} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

function formatarHashBlocos(hex) {
  const up = hex.toUpperCase();
  const grupos = up.match(/.{1,8}/g) || [];
  return [grupos.slice(0, 4).join('  '), grupos.slice(4, 8).join('  ')];
}

function fingerprintCurto(hex) {
  return (hex.slice(0, 16).toUpperCase().match(/.{1,4}/g) || []).join('-');
}

/**
 * Gera um PDF A4 válido (PDF 1.4) como Uint8Array.
 * @param {{estabelecimento?: string, usuario?: string, palavras: string[], hashHex: string, emitidoEm?: Date|string|number, versao?: string}} p
 * @returns {Uint8Array}
 */
export function gerarPdfCodigoRecuperacao({ estabelecimento = 'Studio Agenda', usuario = '', palavras, hashHex, emitidoEm = new Date(), versao = '' }) {
  if (!Array.isArray(palavras) || palavras.length !== 8) throw new Error('O código de recuperação precisa ter exatamente 8 palavras.');
  if (typeof hashHex !== 'string' || !/^[0-9a-f]{64}$/i.test(hashHex)) throw new Error('Hash SHA-256 inválido.');

  const est = String(estabelecimento || 'Studio Agenda').trim().slice(0, 60);
  const usr = String(usuario || '').trim().slice(0, 60);
  const dataTxt = fmtDataHora(emitidoEm);
  const [hLinha1, hLinha2] = formatarHashBlocos(hashHex);
  const fp = fingerprintCurto(hashHex);

  const ops = [];
  const texto = (font, size, x, y, str, rgb = '0.08 0.09 0.11') => {
    ops.push(`BT ${rgb} rg /${font} ${size} Tf 1 0 0 1 ${x} ${y} Tm ${pdfStr(str)} Tj ET`);
  };
  const retangulo = (x, y, w, h, fillRgb, strokeRgb = null, lw = 1) => {
    ops.push('q');
    if (fillRgb) ops.push(`${fillRgb} rg`);
    if (strokeRgb) ops.push(`${lw} w ${strokeRgb} RG`);
    ops.push(`${x} ${y} ${w} ${h} re ${fillRgb && strokeRgb ? 'B' : fillRgb ? 'f' : 'S'}`);
    ops.push('Q');
  };

  // Fundo branco da página + barra de cabeçalho ZION (#C2255C)
  retangulo(0, 0, PDF_W, PDF_H, '1 1 1');
  retangulo(0, PDF_H - 96, PDF_W, 96, '0.761 0.145 0.361');
  texto('F2', 20, 44, PDF_H - 44, 'Studio Agenda - Código de Recuperação do PIN', '1 1 1');
  texto('F1', 10.5, 44, PDF_H - 66, 'Documento confidencial de recuperação local (Zero-Knowledge). Guarde impresso fora do celular.', '0.98 0.88 0.92');
  const metaLinha = [
    `Estabelecimento: ${est}`,
    usr ? `Gestor: ${usr}` : '',
    dataTxt ? `Emitido em: ${dataTxt}` : '',
    versao ? `v${versao}` : ''
  ].filter(Boolean).join('   |   ');
  texto('F1', 9.5, 44, PDF_H - 84, metaLinha, '1 1 1');

  // Cartão 1: As 8 palavras numeradas
  const card1Y = PDF_H - 368;
  retangulo(44, card1Y, PDF_W - 88, 244, '0.976 0.98 0.984', '0.82 0.84 0.87', 1.2);
  texto('F2', 13, 62, card1Y + 216, '1. CHAVE DE RECUPERAÇÃO (8 PALAVRAS NA ORDEM)', '0.08 0.09 0.11');
  texto('F1', 10, 62, card1Y + 198, 'Digite estas 8 palavras na ordem exata caso esqueça o PIN do aplicativo:', '0.35 0.38 0.42');

  for (let i = 0; i < 8; i++) {
    const col = i < 4 ? 0 : 1;
    const row = i % 4;
    const bx = 62 + col * 242;
    const by = card1Y + 148 - row * 42;
    retangulo(bx, by, 224, 32, '1 1 1', '0.86 0.88 0.90', 1);
    texto('F4', 11, bx + 12, by + 11, `${String(i + 1).padStart(2, '0')}.`, '0.761 0.145 0.361');
    texto('F4', 14, bx + 42, by + 10, palavras[i], '0.08 0.09 0.11');
  }

  // Cartão 2: Hash SHA-256 da chave + QR Code vetorial escaneável
  const card2Y = PDF_H - 556;
  retangulo(44, card2Y, PDF_W - 88, 168, '0.96 0.97 0.99', '0.68 0.74 0.84', 1.2);
  texto('F2', 13, 62, card2Y + 142, '2. HASH SHA-256 E QR CODE DE RECUPERAÇÃO', '0.08 0.09 0.11');
  texto('F1', 9.5, 62, card2Y + 122, `Identificador curto (Fingerprint): ${fp}`, '0.22 0.28 0.38');
  retangulo(62, card2Y + 46, 336, 64, '1 1 1', '0.78 0.82 0.88', 1);
  texto('F4', 9.5, 72, card2Y + 84, hLinha1, '0.08 0.09 0.11');
  texto('F4', 9.5, 72, card2Y + 62, hLinha2, '0.08 0.09 0.11');
  texto('F1', 8.3, 62, card2Y + 26, 'Você pode recuperar o acesso pelas 8 palavras, pelo Hash SHA-256, pelo QR Code', '0.35 0.38 0.42');
  texto('F1', 8.3, 62, card2Y + 13, 'ao lado ou importando diretamente este arquivo PDF na tela de recuperação.', '0.35 0.38 0.42');

  // QR Code vetorial à direita dentro do Cartão 2
  const qrMat = gerarMatrizQr(CodigoDeRecuperacao.payloadQr(palavras));
  const qrN = qrMat.length;
  const qrBoxSize = 118;
  const qrX = PDF_W - 62 - qrBoxSize;
  const qrY = card2Y + 34;
  retangulo(qrX, qrY, qrBoxSize, qrBoxSize, '1 1 1', '0.78 0.82 0.88', 1);
  const padQr = 8;
  const cell = (qrBoxSize - padQr * 2) / qrN;
  const qrOps = ['q 0.07 0.08 0.10 rg'];
  for (let r = 0; r < qrN; r++) {
    for (let c = 0; c < qrN; c++) {
      if (qrMat[r][c]) {
        const rx = (qrX + padQr + c * cell).toFixed(2);
        const ry = (qrY + qrBoxSize - padQr - (r + 1) * cell).toFixed(2);
        const rw = (cell + 0.08).toFixed(2);
        qrOps.push(`${rx} ${ry} ${rw} ${rw} re f`);
      }
    }
  }
  qrOps.push('Q');
  ops.push(qrOps.join(' '));

  // Cartão 3: Avisos de segurança
  const card3Y = 56; // vai até logo acima do rodapé; cabe os avisos já quebrados em linhas
  retangulo(44, card3Y, PDF_W - 88, 210, '1 0.984 0.918', '0.788 0.635 0.153', 1.2);
  texto('F2', 12, 62, card3Y + 184, '3. AVISOS IMPORTANTES DE SEGURANÇA', '0.24 0.19 0');
  const avisos = [
    '- Trate este documento como uma chave: quem tiver estas 8 palavras abre TODOS os dados e redefine o PIN do gestor.',
    '- Imprima este PDF, guarde em local seguro, longe do celular e apague o arquivo digital do aparelho.',
    '- Não envie este PDF por WhatsApp, e-mail ou nuvem sem proteção.',
    '- Ninguém, nem a Systekna, consegue mostrar este código novamente. Gerar outro invalida este.',
    '- Ao usar este código para redefinir o PIN, ele deixa de valer e um novo código será gerado.',
    '- O código de recuperação não substitui o backup dos dados nem a senha de backups cifrados.'
  ];
  // Quebra cada aviso para caber dentro do cartão (Helvetica 9,5 pt ~ 5 pt por caractere; 471 pt úteis, com folga) e alinha
  // as continuações sob o texto, não sob o hífen. Sem isso a linha mais longa encostava na borda direita (B-08).
  const linhasAviso = avisos.flatMap((aviso) => quebrarLinhas(aviso, MAX_CHARS_AVISO).map((l, i) => (i === 0 ? l : `   ${l}`)));
  linhasAviso.forEach((linha, idx) => {
    texto('F1', 9.5, 62, card3Y + 164 - idx * 12.5, linha, '0.24 0.19 0');
  });

  // Rodapé
  texto('F1', 8.5, 44, 38, 'Studio Agenda - Gerado localmente no navegador (100% offline, sem envio para servidores).', '0.45 0.48 0.52');
  texto('F3', 8.5, 44, 24, `SHA-256: ${hashHex.toLowerCase()}`, '0.45 0.48 0.52');

  const stream = ops.join('\n') + '\n';
  const objetos = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PDF_W} ${PDF_H}] /Resources << /Font << /F1 4 0 R /F2 5 0 R /F3 6 0 R /F4 7 0 R >> >> /Contents 8 0 R >>\nendobj\n`,
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n',
    '6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>\nendobj\n',
    '7 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold /Encoding /WinAnsiEncoding >>\nendobj\n',
    `8 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}endstream\nendobj\n`
  ];

  // Montagem binária Latin-1 com tabela xref de offsets exatos
  let pdf = '%PDF-1.4\n%\xFF\xFF\xFF\xFF\n';
  const offsets = [0];
  for (const obj of objetos) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefPos = pdf.length;
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objetos.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;

  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i) & 0xff;
  return bytes;
}
