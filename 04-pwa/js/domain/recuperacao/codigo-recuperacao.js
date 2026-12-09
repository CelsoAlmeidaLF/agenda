import { LISTA_PALAVRAS_PT } from './lista-palavras-pt.js';

export const PALAVRAS_NO_CODIGO = 8; // 8 x 11 bits = 88 bits (SPEC-002, seção 1)
export const POSICOES_CONFERENCIA = 3;
const POR_PALAVRA = new Map(LISTA_PALAVRAS_PT.map((p, i) => [p, i]));
const POR_PREFIXO4 = new Map(LISTA_PALAVRAS_PT.map((p) => [p.slice(0, 4), p])); // a lista garante prefixo único de 4 letras (teste)

/** Regras puras do código de recuperação do PIN: sorteio (bytes injetados), normalização da digitação, forma canônica e conferência por posições. */
export class CodigoDeRecuperacao {
  /** @param {Uint8Array} bytes 16 bytes aleatórios (crypto). 2048 = 2^11: pegar 11 bits de cada 2 bytes não tem viés. */
  static gerar(bytes) {
    if (!bytes || bytes.length < PALAVRAS_NO_CODIGO * 2) throw new Error('aleatoriedade insuficiente');
    return Array.from({ length: PALAVRAS_NO_CODIGO }, (_, i) => LISTA_PALAVRAS_PT[((bytes[2 * i] << 8) | bytes[2 * i + 1]) & 0x7ff]);
  }

  /** Posições (0 a 7) distintas e em ordem crescente que a tela pede para conferir. Não é segredo. */
  static posicoes(bytes) {
    const livres = Array.from({ length: PALAVRAS_NO_CODIGO }, (_, i) => i), r = [];
    for (let i = 0; i < POSICOES_CONFERENCIA; i++) r.push(livres.splice(bytes[i] % livres.length, 1)[0]);
    return r.sort((a, b) => a - b);
  }

  /** Forma canônica que vai ao verificador: as palavras completas, minúsculas, um espaço entre elas. */
  static canonico(palavras) { return palavras.join(' '); }

  /** Uma palavra digitada -> palavra da lista, ou null. Aceita acento, maiúsculas e prefixo de 4+ letras que identifique uma palavra só. */
  static lerPalavra(texto) {
    const f = String(texto ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
    if (POR_PALAVRA.has(f)) return f;
    const p = f.length >= 4 && /^[a-z]+$/.test(f) ? POR_PREFIXO4.get(f.slice(0, 4)) : null;
    return p?.startsWith(f) ? p : null;
  }

  /**
   * Lê o que a pessoa digitou: espaços, vírgulas ou hífens entre as palavras. Palavra fora da lista é erro de digitação
   * (a lista é pública: não gasta tentativa).
   * @returns {{ok:true, palavras:string[]}|{ok:false, msg:string}}
   */
  static normalizar(texto) {
    const fichas = String(texto ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().split(/[^a-z]+/).filter(Boolean);
    if (fichas.length !== PALAVRAS_NO_CODIGO) return { ok: false, msg: `O código tem ${PALAVRAS_NO_CODIGO} palavras. Você digitou ${fichas.length}.` };
    const palavras = [];
    for (const f of fichas) {
      const p = CodigoDeRecuperacao.lerPalavra(f);
      if (!p) return { ok: false, msg: `A palavra "${f.slice(0, 12)}" não está na lista do código. Confira a digitação.` };
      palavras.push(p);
    }
    return { ok: true, palavras };
  }

  /** @param {string[]} palavras o código de 8 palavras @param {number[]} posicoes @param {string[]} digitadas uma por posição */
  static conferir(palavras, posicoes, digitadas) {
    return posicoes.length === digitadas.length && posicoes.every((pos, i) => CodigoDeRecuperacao.lerPalavra(digitadas[i]) === palavras[pos]);
  }

  /** Conteúdo codificado no QR Code de recuperação (prefixo versionado + 8 palavras canônicas). */
  static payloadQr(palavras) {
    return 'STUDIOREC1:' + CodigoDeRecuperacao.canonico(palavras);
  }

  /** Normaliza um hash SHA-256 de 64 caracteres hexadecimais (ignora prefixo SHA-256:, espaços, hífens e quebras). */
  static normalizarHash(texto) {
    const limpo = String(texto ?? '')
      .trim()
      .replace(/^sha-?256\s*:\s*/i, '')
      .replace(/[\s-]+/g, '');
    return /^[0-9a-f]{64}$/i.test(limpo) ? limpo.toLowerCase() : null;
  }

  /**
   * Interpreta qualquer entrada de recuperação: payload de QR Code (STUDIOREC1:...), Hash SHA-256 (64 hex) ou as 8 palavras.
   * @returns {{ok:true, tipo:'palavras'|'hash', segredo:string, palavras?:string[]}|{ok:false, msg:string}}
   */
  static lerEntrada(texto) {
    const bruto = String(texto ?? '').trim();
    if (!bruto) return { ok: false, msg: 'Informe as 8 palavras, o Hash SHA-256, leia o QR Code ou importe o PDF.' };
    if (/^studiorec1:/i.test(bruto)) {
      return CodigoDeRecuperacao.lerEntrada(bruto.slice(11).trim());
    }
    const hex = CodigoDeRecuperacao.normalizarHash(bruto);
    if (hex) return { ok: true, tipo: 'hash', segredo: hex };
    const norm = CodigoDeRecuperacao.normalizar(bruto);
    if (norm.ok) {
      return { ok: true, tipo: 'palavras', segredo: CodigoDeRecuperacao.canonico(norm.palavras), palavras: norm.palavras };
    }
    return { ok: false, msg: norm.msg };
  }

  /**
   * Extrai as 8 palavras ou o Hash SHA-256 de um PDF gerado pelo Studio Agenda (texto Latin-1).
   * @returns {{ok:true, entrada:string, origem:string}|{ok:false, msg:string}}
   */
  static extrairDePdfTexto(pdfLatin1) {
    const txt = String(pdfLatin1 ?? '');
    if (!txt.startsWith('%PDF-')) {
      return { ok: false, msg: 'O arquivo selecionado não é um PDF válido.' };
    }
    const achadas = [];
    for (let i = 1; i <= PALAVRAS_NO_CODIGO; i++) {
      const num = String(i).padStart(2, '0');
      const re = new RegExp(`\\(${num}\\.\\)[\\s\\S]{0,160}?\\(([a-z]{4,16})\\)`, 'i');
      const m = txt.match(re);
      const p = m ? CodigoDeRecuperacao.lerPalavra(m[1]) : null;
      if (p) achadas.push(p);
    }
    if (achadas.length === PALAVRAS_NO_CODIGO) {
      return { ok: true, entrada: CodigoDeRecuperacao.canonico(achadas), origem: 'pdf-palavras' };
    }
    const mHash = txt.match(/SHA-256:\s*([0-9a-f]{64})/i);
    if (mHash && mHash[1]) {
      return { ok: true, entrada: mHash[1].toLowerCase(), origem: 'pdf-hash' };
    }
    return { ok: false, msg: 'Não foi possível localizar as 8 palavras nem o Hash SHA-256 neste PDF.' };
  }
}
