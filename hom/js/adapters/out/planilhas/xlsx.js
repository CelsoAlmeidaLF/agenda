import {PLAN_MAX_LINHAS, PLAN_MAX_COLUNAS} from '../../../domain/importacao.js';
import {neutralizarCelula, desneutralizarCelula, escXml} from './neutralizacao.js';
import {gerarZip, lerZip} from './zip.js';

const enc = new TextEncoder(), dec = new TextDecoder('utf-8', {fatal: true});

/* Excel OOXML (.xlsx) nativo: escrita multi-aba e leitura (sharedStrings + inlineStr + números) */
export function colLetra(idx) { let s = '', n = idx + 1; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; }
export function colIndice(ref) { const m = /^([A-Za-z]+)/.exec(ref || ''); if (!m) return -1; let n = 0; for (const c of m[1].toUpperCase()) n = n * 26 + (c.charCodeAt(0) - 64); return n - 1; }
export function gerarXlsx(abas) {
  const arqs = [];
  const overrides = abas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('');
  arqs.push({nome: '[Content_Types].xml', bytes: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${overrides}</Types>`)});
  arqs.push({nome: '_rels/.rels', bytes: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>')});
  const sheetsXml = abas.map((a, i) => `<sheet name="${escXml(a.nome.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('');
  arqs.push({nome: 'xl/workbook.xml', bytes: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheetsXml}</sheets></workbook>`)});
  const relsXml = abas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('');
  arqs.push({nome: 'xl/_rels/workbook.xml.rels', bytes: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relsXml}</Relationships>`)});
  abas.forEach((aba, idx) => {
    const rows = aba.linhas.map((l, r) => `<row r="${r + 1}">${l.map((v, c) => `<c r="${colLetra(c)}${r + 1}" t="inlineStr"><is><t>${escXml(neutralizarCelula(v))}</t></is></c>`).join('')}</row>`).join('');
    arqs.push({nome: `xl/worksheets/sheet${idx + 1}.xml`, bytes: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows}</sheetData></worksheet>`)});
  });
  return gerarZip(arqs);
}
export function xmlDoc(u8) {
  const txt = dec.decode(u8);
  if (/<!(DOCTYPE|ENTITY)/i.test(txt)) throw new Error('XML não permitido dentro do arquivo Excel (.xlsx).'); // sem entidades: nada de expansão
  const d = new DOMParser().parseFromString(txt, 'application/xml');
  if (d.querySelector('parsererror')) throw new Error('XML inválido dentro do arquivo Excel (.xlsx).');
  return d;
}
export async function lerXlsx(buf) {
  const zip = await lerZip(buf);
  const sst = [];
  if (zip.has('xl/sharedStrings.xml')) {
    const sd = xmlDoc(zip.get('xl/sharedStrings.xml'));
    for (const si of sd.getElementsByTagName('si')) {
      let t = ''; for (const n of si.getElementsByTagName('t')) t += n.textContent || '';
      sst.push(t);
    }
  }
  const rels = new Map();
  if (zip.has('xl/_rels/workbook.xml.rels')) {
    const rd = xmlDoc(zip.get('xl/_rels/workbook.xml.rels'));
    for (const r of rd.getElementsByTagName('Relationship')) {
      const id = r.getAttribute('Id'), tgt = r.getAttribute('Target') || '';
      if (id && tgt) rels.set(id, tgt.startsWith('/') ? tgt.slice(1) : (tgt.startsWith('xl/') ? tgt : 'xl/' + tgt.replace(/^\.?\//, '')));
    }
  }
  const abasInfo = [];
  if (zip.has('xl/workbook.xml')) {
    const wd = xmlDoc(zip.get('xl/workbook.xml'));
    for (const s of wd.getElementsByTagName('sheet')) {
      const nome = s.getAttribute('name') || 'Planilha';
      const rid = s.getAttribute('r:id') || s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
      const path = rels.get(rid) || `xl/worksheets/sheet${abasInfo.length + 1}.xml`;
      if (zip.has(path)) abasInfo.push({nome, path});
    }
  }
  if (!abasInfo.length && zip.has('xl/worksheets/sheet1.xml')) abasInfo.push({nome: 'Planilha1', path: 'xl/worksheets/sheet1.xml'});
  if (!abasInfo.length) throw new Error('Nenhuma planilha encontrada no arquivo Excel (.xlsx).');
  const abas = [];
  for (const {nome, path} of abasInfo) {
    const doc = xmlDoc(zip.get(path)), linhas = [];
    for (const row of doc.getElementsByTagName('row')) {
      const vals = [];
      let ult = -1;
      for (const c of row.getElementsByTagName('c')) {
        let ci = colIndice(c.getAttribute('r'));
        if (ci < 0) ci = ult + 1;
        ult = ci;
        if (ci >= PLAN_MAX_COLUNAS) continue; // r="ZZZZZZ1" forjado faria o preenchimento abaixo travar a aba
        const tipo = c.getAttribute('t') || '';
        let txt = '';
        if (tipo === 's') { const idx = Number(c.getElementsByTagName('v')[0]?.textContent ?? -1); txt = sst[idx] ?? ''; }
        else if (tipo === 'inlineStr') { for (const t of c.getElementsByTagName('t')) txt += t.textContent || ''; }
        else if (tipo === 'b') txt = (c.getElementsByTagName('v')[0]?.textContent === '1') ? 'sim' : 'nao';
        else txt = c.getElementsByTagName('v')[0]?.textContent ?? '';
        while (vals.length < ci) vals.push('');
        vals[ci] = desneutralizarCelula(txt);
      }
      if (vals.some(x => String(x).trim() !== '')) linhas.push(vals);
      if (linhas.length > PLAN_MAX_LINHAS + 1) break;
    }
    abas.push({nome, linhas});
  }
  return {abas};
}
