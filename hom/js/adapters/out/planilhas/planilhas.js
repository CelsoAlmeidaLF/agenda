// Leitura e geração de planilhas (xlsx, csv, vCard, JSON de clientes) no navegador. Sem dependência externa: zip, xml e csv são próprios.
import { PLAN_MAX_LINHAS, PLAN_MAX_BYTES, MODELOS_PLANILHA, normalizarCabecalho } from '../../../domain/importacao.js';
import { ehVCard, lerVCard, normalizarGoogleContatosCsv } from '../../../domain/contatos-externos.js';
import { gerarCsv, lerCsv } from './csv.js';
import { gerarXlsx, lerXlsx } from './xlsx.js';

const ALVOS = { profissionais: ['profissionais', 'equipe', 'profissional'], servicos: ['servicos', 'servico'], clientes: ['clientes', 'cliente'] };
// Uma aba só: ela. Várias: a de nome conhecido, senão a primeira.
export function escolherAba(abas, tipo) {
  if (abas.length === 1) return abas[0];
  return abas.find((a) => (ALVOS[tipo] || []).includes(normalizarCabecalho(a.nome))) || abas[0];
}
// Defesa contra poluição de protótipo em JSON importado.
const temChaveProibida = (o, n = 0) => {
  if (!o || typeof o !== 'object' || n > 20) return false;
  return Object.keys(o).some((k) => k === '__proto__' || k === 'constructor' || k === 'prototype') || Object.values(o).some((v) => temChaveProibida(v, n + 1));
};

// B-03: texto de CSV/vCard/JSON pode vir em UTF-8 (com ou sem BOM), UTF-16 com BOM ou Windows-1252 (o "CSV" do Excel BR).
// BOM manda; sem BOM tenta UTF-8 estrito (fatal) e, se houver byte inválido, cai para windows-1252 (nunca falha: todo byte tem mapa).
export function decodificarTexto(u8) {
  if (u8[0] === 0xff && u8[1] === 0xfe) return new TextDecoder('utf-16le').decode(u8);
  if (u8[0] === 0xfe && u8[1] === 0xff) return new TextDecoder('utf-16be').decode(u8);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(u8); } // o decode já descarta o BOM UTF-8 (EF BB BF)
  catch { return new TextDecoder('windows-1252').decode(u8); }
}

export async function lerArquivoPlanilha(file, tipo) {
  if (file.size > PLAN_MAX_BYTES) throw new Error('Arquivo muito grande (limite de 10 MB).');
  const nm = (file.name || '').toLowerCase();
  const buf = await file.arrayBuffer();
  const u8 = new Uint8Array(buf);
  const ehZip = u8.length >= 4 && u8[0] === 0x50 && u8[1] === 0x4b && u8[2] === 0x03 && u8[3] === 0x04;
  if (ehZip || nm.endsWith('.xlsx')) return escolherAba((await lerXlsx(buf)).abas, tipo).linhas;
  const txt = decodificarTexto(u8);
  const trim = txt.replace(/^﻿/, '').trim();
  if (tipo === 'clientes' && (nm.endsWith('.vcf') || nm.endsWith('.vcard') || ehVCard(trim))) return lerVCard(txt, PLAN_MAX_LINHAS);
  if (tipo === 'clientes' && (trim.startsWith('{') || trim.startsWith('['))) {
    let o; try { o = JSON.parse(trim); } catch { throw new Error('Arquivo JSON inválido.'); }
    if (temChaveProibida(o)) throw new Error('Arquivo JSON contém chaves não permitidas.');
    const lista = Array.isArray(o) ? o : (Array.isArray(o?.clientes) ? o.clientes : null);
    if (!lista) throw new Error('JSON sem lista de clientes.');
    const linhas = [['nome', 'celular', 'aniversario', 'observacoes', 'criado_em']];
    for (const c of lista.slice(0, PLAN_MAX_LINHAS)) {
      if (!c || typeof c !== 'object') continue;
      linhas.push([c.nome ?? '', c.celular ?? c.telefone ?? c.tel ?? '', c.aniversario ?? '', c.obs ?? c.observacoes ?? '', c.criadoEm ?? c.criado_em ?? '']);
    }
    return linhas;
  }
  const csv = lerCsv(txt);
  return tipo === 'clientes' ? normalizarGoogleContatosCsv(csv) : csv;
}
export const gerarModeloXlsx = () => gerarXlsx(['profissionais', 'servicos', 'clientes'].map((k) => ({ nome: MODELOS_PLANILHA[k].aba, linhas: MODELOS_PLANILHA[k].linhas })));
export const gerarModeloCsv = (tipo) => { const m = MODELOS_PLANILHA[tipo]; return m ? { texto: gerarCsv(m.linhas), arquivo: m.arquivo, rotulo: m.rotulo } : null; };
