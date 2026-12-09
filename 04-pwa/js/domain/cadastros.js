// Regras de cadastro de cliente, profissional e serviço (RN-64 a RN-68). Funções puras: devolvem a mensagem do
// problema ou null. Os casos de uso as chamam, então a regra vale mesmo sem a tela (RT-20).
import { normalizaCelular, isEmail } from './validacao.js';
import { norm } from '../shared/texto.js';

export const LIM = Object.freeze({
  CLI_NOME: [3, 120], CLI_OBS: 5000,
  PROF_NOME: [2, 120],
  SRV_NOME: [2, 120], SRV_CAT: 80, SRV_DUR: [5, 720], SRV_PRECO_MAX: 100000000, // R$ 1.000.000,00 em centavos
  MOTIVO: [3, 200],
});

const aparado = (s) => String(s ?? '').trim();
const dentro = (s, [min, max]) => s.length >= min && s.length <= max;

// ---------- Celular e aniversário ----------
// Só dígitos, sem DDI 55. Celular brasileiro: DDD (11 a 99) + 9 + 8 dígitos = "(DDD) 9XXXX-XXXX".
export const celularDigitos = (raw) => normalizaCelular(String(raw ?? '').replace(/\D/g, ''));
export const ehCelularBR = (d) => /^[1-9]{2}9\d{8}$/.test(d);

// Celular obrigatório (cliente): devolve problema ou null. `d` já normalizado (celularDigitos).
export function celularObrigatorioProblem(raw) {
  const txt = aparado(raw);
  if (!txt) return 'Informe o celular do cliente.';
  if (/\p{L}/u.test(txt)) return 'Celular inválido. Use o formato (DDD) 9XXXX-XXXX.';
  return ehCelularBR(celularDigitos(txt)) ? null : 'Celular inválido. Use o formato (DDD) 9XXXX-XXXX.';
}
// Celular opcional (profissional): vazio vale; preenchido segue o mesmo formato.
export function celularOpcionalProblem(raw) {
  return aparado(raw) ? celularObrigatorioProblem(raw) : null;
}

// Aniversário "dd/mm" ou "dd/mm/aaaa" (aceita também aaaa-mm-dd). Devolve '' (vazio), o texto normalizado ou null (inválido).
// Sem o ano, 29/02 vale; com o ano, a data precisa existir e não pode ser futura nem anterior a 1900.
export function aniversarioNormalizado(raw, hoje = new Date()) {
  const s = aparado(raw);
  if (!s) return '';
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  const m = iso ? [null, iso[3], iso[2], iso[1]] : /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(s);
  if (!m) return null;
  const dia = Number(m[1]), mes = Number(m[2]), ano = m[3] ? Number(m[3]) : null;
  if (mes < 1 || mes > 12 || dia < 1) return null;
  const diasNoMes = new Date(ano ?? 2000, mes, 0).getDate(); // sem ano usa um bissexto (29/02 vale)
  if (dia > diasNoMes) return null;
  if (ano != null && (ano < 1900 || new Date(ano, mes - 1, dia) > hoje)) return null;
  const p = (n) => String(n).padStart(2, '0');
  return ano != null ? `${p(dia)}/${p(mes)}/${ano}` : `${p(dia)}/${p(mes)}`;
}

// ---------- Cliente (RN-64) ----------
// `cel` aqui é o texto digitado ou os dígitos. `exigeCelular` = false só para ler/gravar o que já existe (cliente antigo sem celular).
export function clienteProblem({ nome, cel, email, obs, aniversario }, { exigeCelular = true, emailMudou = true } = {}) {
  const n = aparado(nome);
  if (!n) return 'Informe o nome do cliente.';
  if (!dentro(n, LIM.CLI_NOME)) return `O nome deve ter de ${LIM.CLI_NOME[0]} a ${LIM.CLI_NOME[1]} caracteres.`;
  if (exigeCelular) { const p = celularObrigatorioProblem(cel); if (p) return p; }
  else if (aparado(cel)) { const p = celularObrigatorioProblem(cel); if (p) return p; }
  if (emailMudou && aparado(email) && !isEmail(aparado(email))) return 'E-mail inválido.';
  if (String(obs ?? '').length > LIM.CLI_OBS) return `As observações aceitam até ${LIM.CLI_OBS} caracteres.`;
  if (aniversarioNormalizado(aniversario) === null) return 'Aniversário inválido. Use dd/mm ou dd/mm/aaaa.';
  return null;
}

// ---------- Comissão ----------
// De 0 a 100, com até 2 casas decimais. Vazio NÃO é 0%: é recusado com "Informe ..." (B-02, RN-66).
// Quem aceita vazio com outro sentido (comissão por serviço = "usa a padrão", RN-68) trata o vazio antes de chamar.
export const pctVazio = (v) => v == null || (typeof v === 'string' && v.trim() === '');
export function pctProblem(valor, rotulo = 'A comissão') {
  if (pctVazio(valor)) return `Informe ${rotulo.charAt(0).toLowerCase()}${rotulo.slice(1)}.`;
  const n = typeof valor === 'string' ? Number(valor.replace(',', '.')) : valor;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > 100) return `${rotulo} deve estar entre 0 e 100%.`;
  if (Math.abs(n * 100 - Math.round(n * 100)) > 1e-7) return `${rotulo} aceita no máximo 2 casas decimais.`;
  return null;
}
// Vazio vira NaN (nunca 0): assim um campo em branco não passa por 0%.
export const pctNumero = (v) => (pctVazio(v) ? NaN : typeof v === 'string' ? Number(v.replace(',', '.')) : Number(v));

// ---------- Folga e almoço do profissional (RN-69) ----------
export function folgaProblem(folga) {
  if (!Array.isArray(folga)) return 'Folga inválida.';
  if (!folga.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)) return 'Os dias de folga vão de 0 (domingo) a 6 (sábado).';
  if (new Set(folga).size !== folga.length) return 'Há dias de folga repetidos.';
  return null;
}
const HORA = /^([01]\d|2[0-3]):([0-5]\d)$/;
// almoco: null (segue o horário do estúdio) ou { ini, fim }.
export function almocoProblem(almoco) {
  if (almoco == null) return null;
  if (typeof almoco !== 'object' || !HORA.test(almoco.ini || '') || !HORA.test(almoco.fim || '')) return 'Informe o início e o fim do almoço (HH:MM).';
  if (!(almoco.ini < almoco.fim)) return 'O fim do almoço precisa ser depois do início.';
  if (Number(almoco.ini.slice(3)) % 5 || Number(almoco.fim.slice(3)) % 5) return 'O almoço usa horários de 5 em 5 minutos.';
  return null;
}

// ---------- Profissional (RN-66) ----------
export function profissionalProblem({ nome, comissao, celular, aniversario, folga, almoco }) {
  const n = aparado(nome);
  if (!n) return 'Informe o nome do profissional.';
  if (!dentro(n, LIM.PROF_NOME)) return `O nome deve ter de ${LIM.PROF_NOME[0]} a ${LIM.PROF_NOME[1]} caracteres.`;
  return pctProblem(comissao, 'A comissão padrão') || celularOpcionalProblem(celular)
    || (aniversarioNormalizado(aniversario) === null ? 'Aniversário inválido. Use dd/mm ou dd/mm/aaaa.' : null)
    || folgaProblem(folga ?? []) || almocoProblem(almoco ?? null);
}

// ---------- Serviço (RN-67) ----------
// `outros`: os demais serviços (para o nome único entre os ativos).
export function servicoProblem({ nome, categoria, duracao, preco, ativo = true }, outros = []) {
  const n = aparado(nome), c = aparado(categoria);
  if (!n) return 'Informe o nome do serviço.';
  if (!dentro(n, LIM.SRV_NOME)) return `O nome deve ter de ${LIM.SRV_NOME[0]} a ${LIM.SRV_NOME[1]} caracteres.`;
  if (!c) return 'Informe a categoria do serviço.';
  if (c.length > LIM.SRV_CAT) return `A categoria aceita até ${LIM.SRV_CAT} caracteres.`;
  if (!(Number.isInteger(duracao) && duracao >= LIM.SRV_DUR[0] && duracao <= LIM.SRV_DUR[1] && duracao % 5 === 0)) return 'A duração deve ser múltiplo de 5 minutos, entre 5 e 720.';
  if (preco == null || preco === '') return 'Informe o preço.';
  if (!Number.isInteger(preco)) return 'Preço inválido.';
  if (preco <= 0) return 'O preço deve ser maior que zero.';
  if (preco > LIM.SRV_PRECO_MAX) return 'O preço passa do máximo de R$ 1.000.000,00.';
  if (ativo !== false && outros.some((o) => o.ativo !== false && norm(o.nome) === norm(n))) return 'Já existe um serviço ativo com este nome.';
  return null;
}

export const motivoProblem = (motivo, rotulo = 'o motivo') => (dentro(aparado(motivo), LIM.MOTIVO) ? null : `Informe ${rotulo} (de ${LIM.MOTIVO[0]} a ${LIM.MOTIVO[1]} caracteres).`);
