// Importação em massa de clientes, profissionais e serviços (RN-72). Planejar não grava nada: devolve o que entraria, o que já existe
// e as linhas recusadas, para a tela mostrar a prévia. As regras de cada campo são as mesmas dos cadastros (RN-64, RN-66, RN-67),
// então a planilha não entra com o que a tela recusaria. Leitura de arquivo (xlsx, csv, vcf, json) fica nos adaptadores.
import { clienteProblem, servicoProblem, pctProblem, pctNumero, celularDigitos, celularOpcionalProblem, aniversarioNormalizado, ehCelularBR, almocoProblem, LIM } from './cadastros.js';
import { isData, isEmail } from './validacao.js';
import { norm } from '../shared/texto.js';
import { parseMoney } from '../shared/money.js';
import { CORES } from './equipe.js';

// Limites (10 MB, 50 mil linhas, anti zip-bomb): valem na leitura dos arquivos.
export const PLAN_MAX_BYTES = 10 * 1024 * 1024;
export const PLAN_MAX_LINHAS = 50000;
export const PLAN_MAX_ZIP_ENTRADAS = 200;
export const PLAN_MAX_XML_BYTES = 15 * 1024 * 1024;
export const PLAN_MAX_ZIP_TOTAL_BYTES = 40 * 1024 * 1024; // soma de tudo o que se descompacta (antes: 200 entradas x 15 MB)
export const PLAN_MAX_COLUNAS = 256;
// Texto vindo de arquivo: sem caracteres de controle nem de inversão de direção (bidi spoofing) no nome, na observação etc.
export const limparTextoImportado = (s) => String(s ?? '').replace(/[\u200B-\u200F\uFEFF\u202A-\u202E\u2066-\u2069]/g, '').replace(/[\u0000-\u001F\u007F-\u009F]/g, ' ');
export const COMISSAO_PADRAO_IMPORTACAO = 40;

export const normalizarCabecalho = (s) => String(s ?? '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

// Modelos para baixar (CSV por tipo e Excel com as 3 abas). Dado puro.
export const MODELOS_PLANILHA = {
  profissionais: {
    aba: 'Profissionais', rotulo: 'Profissionais', arquivo: 'studio-agenda-modelo-profissionais.csv',
    linhas: [
      ['nome', 'comissao', 'cor', 'atende', 'folgas', 'almoco_inicio', 'almoco_fim', 'servicos', 'celular', 'aniversario'],
      ['Ana Paula', '40', '#2a8ad6', 'sim', 'dom', '12:00', '13:00', 'Corte feminino, Escova', '(11) 98888-1111', '12/05'],
      ['Bia Santos', '45', '#9a6fd0', 'sim', 'dom,seg', '', '', 'Manicure', '', ''],
    ],
  },
  servicos: {
    aba: 'Servicos', rotulo: 'Serviços', arquivo: 'studio-agenda-modelo-servicos.csv',
    linhas: [
      ['nome', 'categoria', 'preco', 'duracao', 'profissionais'],
      ['Corte feminino', 'Cabelos', '90,00', '60', 'Ana Paula'],
      ['Escova', 'Cabelos', '70,00', '45', 'Ana Paula'],
      ['Manicure', 'Unhas', '45,00', '30', 'Bia Santos'],
    ],
  },
  clientes: {
    aba: 'Clientes', rotulo: 'Clientes', arquivo: 'studio-agenda-modelo-clientes.csv',
    linhas: [
      ['nome', 'celular', 'aniversario', 'observacoes', 'email'],
      ['Maria Oliveira', '(11) 99999-1111', '15/03', 'Prefere atendimento pela manhã', 'maria@exemplo.com'],
      ['Carla Souza', '(11) 98888-2222', '', '', ''],
    ],
  },
};
export const TIPOS_PLANILHA = Object.freeze(Object.keys(MODELOS_PLANILHA));

// ---------- Células ----------
export function parseBoolPlan(v, padrao = true) {
  const s = norm(v);
  if (!s) return padrao;
  if (['sim', 's', 'true', '1', 'yes', 'y', 'ativo'].includes(s)) return true;
  if (['nao', 'n', 'false', '0', 'no', 'inativo'].includes(s)) return false;
  return null;
}
const DIA_MAPA = { 0: 0, dom: 0, domingo: 0, 1: 1, seg: 1, segunda: 1, 'segunda-feira': 1, 2: 2, ter: 2, terca: 2, 'terca-feira': 2, 3: 3, qua: 3, quarta: 3, 'quarta-feira': 3, 4: 4, qui: 4, quinta: 4, 'quinta-feira': 4, 5: 5, sex: 5, sexta: 5, 'sexta-feira': 5, 6: 6, sab: 6, sabado: 6 };
// "dom, seg" ou "0|1" -> [0, 1]; texto desconhecido -> null.
export function parseFolgasPlan(v) {
  const s = String(v ?? '').trim();
  if (!s) return [];
  const out = [];
  for (const p of s.split(/[,|;]+/).map((x) => norm(x)).filter(Boolean)) {
    if (!Object.hasOwn(DIA_MAPA, p)) return null;
    out.push(DIA_MAPA[p]);
  }
  return [...new Set(out)].sort((a, b) => a - b);
}
const colIdx = (cab, ...aliases) => { for (const a of aliases) { const i = cab.indexOf(a); if (i >= 0) return i; } return -1; };
const cel = (row, i) => (i >= 0 ? limparTextoImportado(row[i]).trim() : '');
const HORA = /^([01]?\d|2[0-3]):([0-5]\d)$/;
const horaPadrao = (h) => { const m = HORA.exec(h); return m ? `${m[1].padStart(2, '0')}:${m[2]}` : null; };

// estado: { clientes, servicos, profs } (todos os registros, inclusive inativos), agoraISO.
export function planejarImportacao(tipo, linhas, estado) {
  if (!TIPOS_PLANILHA.includes(tipo)) throw new Error('Tipo de importação inválido.');
  if (!Array.isArray(linhas) || linhas.length < 2) throw new Error('A planilha está vazia ou sem linhas de dados.');
  const cab = linhas[0].map(normalizarCabecalho);
  const novos = [], erros = [], avisos = [];
  let existentes = 0;

  if (tipo === 'clientes') {
    const iNome = colIdx(cab, 'nome', 'cliente', 'nome_completo');
    const iCel = colIdx(cab, 'celular', 'telefone', 'tel', 'whatsapp', 'fone');
    if (iNome < 0 || iCel < 0) throw new Error('Cabeçalho inválido: a planilha de clientes precisa das colunas "nome" e "celular".');
    const iObs = colIdx(cab, 'observacoes', 'observacao', 'obs', 'notas'), iNiv = colIdx(cab, 'aniversario', 'nascimento', 'data_nascimento');
    const iCri = colIdx(cab, 'criado_em', 'criadoem'), iMail = colIdx(cab, 'email', 'e_mail');
    const vistos = new Set(estado.clientes.filter((c) => c.ativo !== false && c.cel).map((c) => celularDigitos(c.cel)));
    for (let r = 1; r < linhas.length; r++) {
      const row = linhas[r], ln = r + 1;
      const nome = cel(row, iNome), celRaw = cel(row, iCel);
      if (nome.length < LIM.CLI_NOME[0] || nome.length > LIM.CLI_NOME[1]) { erros.push(`Linha ${ln}: nome inválido ("${nome.slice(0, 30)}"): use de ${LIM.CLI_NOME[0]} a ${LIM.CLI_NOME[1]} caracteres.`); continue; }
      const dig = celularDigitos(celRaw);
      if (!ehCelularBR(dig)) { erros.push(`Linha ${ln} (${nome}): celular inválido ("${celRaw.slice(0, 25)}"). Use (DDD) 9XXXX-XXXX.`); continue; }
      if (vistos.has(dig)) { existentes++; continue; }
      const email = cel(row, iMail);
      if (email && !isEmail(email)) { erros.push(`Linha ${ln} (${nome}): e-mail inválido.`); continue; }
      let obs = cel(row, iObs);
      const niv = cel(row, iNiv);
      const anivOk = aniversarioNormalizado(niv);
      if (niv && anivOk === null && !obs.toLowerCase().includes('anivers')) obs = obs ? `${obs} | Aniversário: ${niv}` : `Aniversário: ${niv}`;
      if (obs.length > LIM.CLI_OBS) { erros.push(`Linha ${ln} (${nome}): observações com mais de ${LIM.CLI_OBS} caracteres.`); continue; }
      const cri = cel(row, iCri).slice(0, 10);
      vistos.add(dig);
      novos.push({ nome, cel: dig, email, obs, aniversario: anivOk || '', criadoEm: isData(cri) ? `${cri}T12:00:00.000Z` : estado.agoraISO });
    }
  } else if (tipo === 'profissionais') {
    const iNome = colIdx(cab, 'nome', 'profissional');
    if (iNome < 0) throw new Error('Cabeçalho inválido: a planilha de profissionais precisa da coluna "nome".');
    const iCom = colIdx(cab, 'comissao', 'comissao_pct', 'percentual'), iCor = colIdx(cab, 'cor'), iAt = colIdx(cab, 'atende', 'agenda', 'aparece_na_agenda');
    const iFol = colIdx(cab, 'folgas', 'folga', 'folga_dias'), iAi = colIdx(cab, 'almoco_inicio', 'almoco_ini'), iAf = colIdx(cab, 'almoco_fim');
    const iSrv = colIdx(cab, 'servicos', 'servicos_que_faz'), iCel = colIdx(cab, 'celular', 'telefone', 'tel', 'whatsapp'), iNiv = colIdx(cab, 'aniversario', 'nascimento');
    const vistos = new Set(estado.profs.map((p) => norm(p.nome)));
    const srvPorNome = new Map(estado.servicos.filter((s) => s.ativo !== false).map((s) => [norm(s.nome), s.id]));
    for (let r = 1; r < linhas.length; r++) {
      const row = linhas[r], ln = r + 1;
      const nome = cel(row, iNome);
      if (nome.length < LIM.PROF_NOME[0] || nome.length > LIM.PROF_NOME[1]) { erros.push(`Linha ${ln}: nome inválido.`); continue; }
      const chave = norm(nome);
      if (vistos.has(chave)) { existentes++; continue; }
      const comRaw = cel(row, iCom);
      const comissao = comRaw === '' ? COMISSAO_PADRAO_IMPORTACAO : pctNumero(comRaw);
      const pc = pctProblem(comissao, 'A comissão');
      if (pc) { erros.push(`Linha ${ln} (${nome}): comissão inválida ("${comRaw}").`); continue; }
      const corRaw = cel(row, iCor).toLowerCase();
      const cor = CORES.includes(corRaw) ? corRaw : CORES[(estado.profs.length + novos.length) % CORES.length];
      const atende = iAt >= 0 ? parseBoolPlan(row[iAt], true) : true;
      if (atende === null) { erros.push(`Linha ${ln} (${nome}): campo "atende" inválido.`); continue; }
      const folga = iFol >= 0 ? parseFolgasPlan(row[iFol]) : [];
      if (folga === null) { erros.push(`Linha ${ln} (${nome}): folgas inválidas.`); continue; }
      const ai = cel(row, iAi), af = cel(row, iAf);
      let almoco = null;
      if ((ai === '') !== (af === '')) { erros.push(`Linha ${ln} (${nome}): almoço incompleto (informe início e fim).`); continue; }
      if (ai) {
        const a = horaPadrao(ai), b = horaPadrao(af);
        const pa = !a || !b ? 'horário de almoço inválido (use HH:MM)' : almocoProblem({ ini: a, fim: b });
        if (pa) { erros.push(`Linha ${ln} (${nome}): ${pa.replace(/\.$/, '')}.`); continue; }
        almoco = { ini: a, fim: b };
      }
      const celular = cel(row, iCel);
      const pcel = celularOpcionalProblem(celular);
      if (pcel) { erros.push(`Linha ${ln} (${nome}): celular inválido.`); continue; }
      const niv = aniversarioNormalizado(cel(row, iNiv));
      if (niv === null) { erros.push(`Linha ${ln} (${nome}): aniversário inválido.`); continue; }
      const servIds = [];
      for (const nm of cel(row, iSrv).split(/[,|]+/).map(norm).filter(Boolean)) if (srvPorNome.has(nm)) servIds.push(srvPorNome.get(nm));
      vistos.add(chave);
      novos.push({ nome, comissao, cor, atende, folga, almoco, celular: celularDigitos(celular), aniversario: niv || '', servIds: [...new Set(servIds)] });
    }
  } else {
    const iNome = colIdx(cab, 'nome', 'servico'), iCat = colIdx(cab, 'categoria', 'grupo'), iPre = colIdx(cab, 'preco', 'preco_r', 'valor'), iDur = colIdx(cab, 'duracao', 'duracao_min', 'minutos', 'tempo');
    if (iNome < 0 || iCat < 0 || iPre < 0 || iDur < 0) throw new Error('Cabeçalho inválido: a planilha de serviços precisa das colunas "nome", "categoria", "preco" e "duracao".');
    const iPro = colIdx(cab, 'profissionais', 'profs', 'quem_executa');
    const ativosNomes = new Set(estado.servicos.filter((s) => s.ativo !== false).map((s) => norm(s.nome)));
    const profPorNome = new Map(estado.profs.filter((p) => p.ativo !== false).map((p) => [norm(p.nome), p.id]));
    const todosQueAtendem = estado.profs.filter((p) => p.ativo !== false && p.atende !== false).map((p) => p.id);
    let semProf = 0;
    const faltantes = [];
    for (let r = 1; r < linhas.length; r++) {
      const row = linhas[r], ln = r + 1;
      const nome = cel(row, iNome), categoria = cel(row, iCat);
      if (ativosNomes.has(norm(nome)) && nome) { existentes++; continue; } // nome único entre os ativos (RN-67)
      const preco = parseMoney(row[iPre] ?? '');
      const durRaw = cel(row, iDur).replace(/\s*min$/i, '');
      const duracao = durRaw === '' ? NaN : Number(durRaw);
      const prob = servicoProblem({ nome, categoria, duracao, preco: Number.isNaN(preco) ? NaN : preco }, []);
      if (prob) { erros.push(`Linha ${ln} (${nome.slice(0, 40) || 'sem nome'}): ${prob.replace(/\.$/, '')}.`); continue; }
      let profs = [];
      const pRaw = cel(row, iPro);
      if (pRaw) {
        if (norm(pRaw) === 'todos' || pRaw === '*') profs = [...todosQueAtendem];
        else {
          const falt = [];
          for (const nm of pRaw.split(/[,|]+/).map((x) => x.trim()).filter(Boolean)) { const id = profPorNome.get(norm(nm)); if (id) profs.push(id); else falt.push(nm); }
          if (falt.length) faltantes.push(...falt);
          if (!profs.length) semProf++;
        }
      } else semProf++;
      ativosNomes.add(norm(nome));
      novos.push({ nome, categoria, preco, duracao, profs: [...new Set(profs)] });
    }
    if (faltantes.length) avisos.push(`Profissional(is) não encontrado(s) e ignorado(s) nos vínculos: ${[...new Set(faltantes)].slice(0, 8).join(', ')}. Cadastre-os e vincule em Configurações.`);
    if (semProf) avisos.push(`${semProf} serviço(s) sem profissional: entram, mas ninguém poderá agendá-los até você escolher quem os executa.`);
  }
  return { tipo, novos, existentes, erros, avisos, totalLinhas: linhas.length - 1 };
}

// Leitura do que o Contact Picker devolve é feita em domain/contatos-externos.js. Aqui só o atalho do nome da coluna.
export { clienteProblem };
