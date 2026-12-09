// Parser e adaptador puro de contatos externos (vCard .vcf, CSV do Google Contatos e Contact Picker API)
// para o formato de linhas tabulares consumido por planejarImportacaoPlanilha('clientes', linhas).
// Camada Domain: zero dependência de API de navegador.

import { normalizarCabecalho } from './importacao.js';

// Celular de contato externo: tira o +55 e exige 10 ou 11 dígitos. {tel, dig} ou null.
const Telefone = {
  normalizarImportado(raw) {
    let d = String(raw ?? '').replace(/\D/g, '');
    if ((d.length === 12 || d.length === 13) && d.startsWith('55')) d = d.slice(2);
    if (d.length < 10 || d.length > 11) return null;
    return { tel: d, dig: d };
  },
};

const CABECALHO_CANONICO = ['nome', 'celular', 'aniversario', 'observacoes'];

/** Escolhe o melhor telefone de uma lista: prioriza celular BR de 11 dígitos, depois 10 dígitos, depois primeiro não-vazio. */
export function escolherMelhorTelefone(candidatos) {
  const lista = [];
  for (const item of candidatos || []) {
    if (!item) continue;
    // Google Contatos separa múltiplos números na mesma célula por " ::: "
    for (const parte of String(item).split(/\s*:::\s*/)) {
      const limpo = parte.trim();
      if (limpo) lista.push(limpo);
    }
  }
  if (!lista.length) return '';

  let fallback10 = '';
  for (const bruto of lista) {
    const norm = Telefone.normalizarImportado(bruto);
    if (!norm) continue;
    if (norm.dig.length === 11 && norm.dig[2] === '9') return norm.tel;
    if (!fallback10) fallback10 = norm.tel;
  }
  return fallback10 || lista[0];
}

/** Formata data de aniversário vCard/Google (YYYY-MM-DD, YYYYMMDD, --MM-DD, --MMDD) para dd/mm/aaaa ou dd/mm. */
function formatarAniversario(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s) || /^(\d{4})(\d{2})(\d{2})$/.exec(s);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  m = /^--(\d{2})-?(\d{2})$/.exec(s);
  if (m) return `${m[2]}/${m[1]}`;
  return s;
}

/** Decodifica valor QUOTED-PRINTABLE (comum em vCard 2.1 exportado por Android/Samsung) em UTF-8. */
function decodificarQuotedPrintable(texto) {
  const limpo = String(texto ?? '').replace(/=\r?\n/g, '');
  const bytes = [];
  for (let i = 0; i < limpo.length; i++) {
    if (limpo[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(limpo.slice(i + 1, i + 3))) {
      bytes.push(parseInt(limpo.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      const code = limpo.charCodeAt(i);
      if (code <= 0x7f) {
        bytes.push(code);
      } else {
        for (const b of new TextEncoder().encode(limpo[i])) bytes.push(b);
      }
    }
  }
  return new TextDecoder('utf-8').decode(new Uint8Array(bytes));
}

/** Desescapa sequências padrão vCard 3.0/4.0 (\n, \,, \;, \\). */
function desescaparVCard(s) {
  return String(s ?? '')
    .replace(/\\n/gi, ' ')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .trim();
}

/** Desdobra linhas continuadas do vCard (RFC 6350: linha começando com espaço/tab; QP: terminando em "="). */
function desdobrarLinhasVCard(texto) {
  const brutas = String(texto ?? '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const out = [];
  for (const linha of brutas) {
    if (!out.length) {
      out.push(linha);
      continue;
    }
    const prev = out[out.length - 1];
    if (/^[ \t]/.test(linha)) {
      out[out.length - 1] = prev + linha.slice(1);
    } else if (/ENCODING=QUOTED-PRINTABLE/i.test(prev) && prev.endsWith('=')) {
      out[out.length - 1] = prev.slice(0, -1) + linha;
    } else {
      out.push(linha);
    }
  }
  return out;
}

/** Detecta se o texto corresponde a um arquivo vCard (.vcf). */
export function ehVCard(texto) {
  return /^\s*BEGIN:VCARD\b/im.test(String(texto ?? '').replace(/^\uFEFF/, ''));
}

/**
 * Converte um arquivo vCard (.vcf 2.1 / 3.0 / 4.0) em matriz tabular canônica para importação de clientes.
 * Ignora contatos sem nenhum telefone (ex.: entradas só com e-mail na agenda do celular).
 */
export function lerVCard(texto, maxLinhas = 5000) {
  const linhasTexto = desdobrarLinhasVCard(texto);
  const linhas = [CABECALHO_CANONICO.slice()];
  let atual = null;

  const finalizarCard = () => {
    if (!atual) return;
    const nome = (atual.fn || atual.n || atual.org || '').trim();
    const tel = escolherMelhorTelefone(atual.tels);
    if (nome && tel && linhas.length <= maxLinhas) {
      linhas.push([nome, tel, atual.bday, atual.note]);
    }
    atual = null;
  };

  for (const raw of linhasTexto) {
    const linha = raw.trim();
    if (!linha) continue;
    if (/^BEGIN:VCARD$/i.test(linha)) {
      atual = { fn: '', n: '', org: '', tels: [], bday: '', note: '' };
      continue;
    }
    if (/^END:VCARD$/i.test(linha)) {
      finalizarCard();
      continue;
    }
    if (!atual) continue;

    const sep = linha.indexOf(':');
    if (sep < 0) continue;
    const cab = linha.slice(0, sep);
    let val = linha.slice(sep + 1);

    const ehQP = /ENCODING=QUOTED-PRINTABLE|;QUOTED-PRINTABLE\b/i.test(cab);
    if (ehQP) val = decodificarQuotedPrintable(val);

    // Remove eventual prefixo de grupo (ex.: "item1.TEL;...")
    const prop = cab.split(';')[0].replace(/^[^.]+\./, '').toUpperCase();

    if (prop === 'FN') {
      const limpo = desescaparVCard(val);
      if (limpo) atual.fn = limpo;
    } else if (prop === 'N' && !atual.n) {
      // N:Sobrenome;Nome;Meio;Prefixo;Sufixo
      const partes = val.split(';').map(p => desescaparVCard(p));
      const montado = [partes[1], partes[2], partes[0]].filter(Boolean).join(' ').trim();
      if (montado) atual.n = montado;
    } else if (prop === 'ORG' && !atual.org) {
      atual.org = desescaparVCard(val.split(';')[0]);
    } else if (prop === 'TEL') {
      const limpo = val.replace(/^tel:/i, '').trim();
      if (limpo) atual.tels.push(limpo);
    } else if (prop === 'BDAY' && !atual.bday) {
      atual.bday = formatarAniversario(val);
    } else if (prop === 'NOTE' && !atual.note) {
      atual.note = desescaparVCard(val);
    }
  }
  finalizarCard();

  if (linhas.length < 2) {
    throw new Error('Nenhum contato com telefone encontrado no arquivo vCard (.vcf).');
  }
  return linhas;
}

/**
 * Detecta se a matriz CSV veio do Google Contatos (EN ou PT-BR) e converte para o formato canônico
 * `['nome', 'celular', 'aniversario', 'observacoes']`. Se já for CSV padrão ZION, devolve intacta.
 */
export function normalizarGoogleContatosCsv(linhas) {
  if (!Array.isArray(linhas) || linhas.length < 2) return linhas;
  const cab = linhas[0].map(normalizarCabecalho);

  const phoneCols = cab
    .map((c, i) => (/^(?:phone|telefone)_\d+_(?:value|valor)$/.test(c) ? i : -1))
    .filter(i => i >= 0);

  const ehGoogle =
    phoneCols.length > 0 ||
    (cab.includes('first_name') && cab.includes('last_name')) ||
    (cab.includes('nome') && cab.includes('sobrenome') && phoneCols.length > 0);

  if (!ehGoogle) return linhas;

  const idxOf = (...aliases) => {
    for (const a of aliases) {
      const i = cab.indexOf(a);
      if (i >= 0) return i;
    }
    return -1;
  };

  const iFullName = idxOf('name', 'nome_completo');
  const iFirst = idxOf('first_name', 'nome', 'primeiro_nome');
  const iMiddle = idxOf('middle_name', 'nome_do_meio');
  const iLast = idxOf('last_name', 'sobrenome');
  const iOrg = idxOf('organization_name', 'organization_1_name', 'empresa');
  const iBday = idxOf('birthday', 'aniversario', 'data_de_nascimento');
  const iNotes = idxOf('notes', 'observacoes', 'notas');
  const extraPhoneCol = idxOf('celular', 'telefone', 'tel', 'whatsapp');
  const todasPhoneCols = phoneCols.length ? phoneCols : (extraPhoneCol >= 0 ? [extraPhoneCol] : []);

  const out = [CABECALHO_CANONICO.slice()];
  for (let r = 1; r < linhas.length; r++) {
    const row = linhas[r];
    if (!Array.isArray(row)) continue;
    const nomeDireto = iFullName >= 0 ? String(row[iFullName] ?? '').trim() : '';
    const nomePartes = [iFirst, iMiddle, iLast]
      .filter(i => i >= 0)
      .map(i => String(row[i] ?? '').trim())
      .filter(Boolean)
      .join(' ');
    const nomeOrg = iOrg >= 0 ? String(row[iOrg] ?? '').trim() : '';
    const nome = (nomeDireto || nomePartes || nomeOrg).trim();

    const tel = escolherMelhorTelefone(todasPhoneCols.map(i => row[i]));
    if (!nome || !tel) continue;

    const bday = iBday >= 0 ? formatarAniversario(row[iBday]) : '';
    const obs = iNotes >= 0 ? String(row[iNotes] ?? '').trim() : '';
    out.push([nome, tel, bday, obs]);
  }

  if (out.length < 2) {
    throw new Error('Nenhum contato com nome e telefone encontrado no CSV do Google Contatos.');
  }
  return out;
}

/**
 * Converte contatos retornados pela Contact Picker API (`navigator.contacts.select`)
 * para a matriz canônica `['nome', 'celular', 'aniversario', 'observacoes']`.
 */
export function contatosPickerParaLinhas(contatos, maxLinhas = 5000) {
  if (!Array.isArray(contatos) || !contatos.length) {
    throw new Error('Nenhum contato selecionado.');
  }
  const out = [CABECALHO_CANONICO.slice()];
  for (const c of contatos.slice(0, maxLinhas)) {
    if (!c || typeof c !== 'object') continue;
    const nome = Array.isArray(c.name) ? String(c.name.find(Boolean) ?? '').trim() : String(c.name ?? '').trim();
    const tels = Array.isArray(c.tel) ? c.tel : (c.tel ? [c.tel] : []);
    const tel = escolherMelhorTelefone(tels);
    if (!tel) continue;
    out.push([nome, tel, '', '']);
  }
  if (out.length < 2) {
    throw new Error('Os contatos selecionados não possuem telefone.');
  }
  return out;
}
