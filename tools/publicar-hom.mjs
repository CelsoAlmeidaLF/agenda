#!/usr/bin/env node
// Gera a cópia de HOMOLOGAÇÃO (/agenda/hom/) a partir de 04-pwa e FALHA se sobrar o literal de armazenamento de produção.
// Hom e produção dividem a origem (celsoalmeidalf.github.io): sem isto o hom abriria o IndexedDB `studio-agenda`, o cache e a trava
// de instância da produção, e o "Apagar tudo" do hom limparia o banco de produção. Modelo: publicar-hom.mjs do ZION (ZA-SEC-02/06/07/08, HOM-02/03).
// NÃO publica nada nem mexe em gh-pages: só escreve a pasta de destino (recusa raiz do repo, ancestrais, '/', $HOME, pasta de projeto e
// pasta não vazia que o script não gerou). Uso: node tools/publicar-hom.mjs <pasta-de-destino>
//
// Honestidade: o prefixo isola por engano, NÃO é fronteira de segurança. É a mesma origem: JavaScript do hom lê o banco da produção
// (que continua cifrado pelos PINs). Por isso o hom só deve rodar código revisado e nunca com dados reais.
import { readFileSync, writeFileSync, mkdirSync, existsSync, mkdtempSync, renameSync, rmSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve, sep, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const FONTE = '04-pwa';
const MARCADOR = '.agenda-hom-gerado'; // só se sobrescreve pasta vazia ou que este script gerou antes (ZA-SEC-08)

// Cada troca: arquivo, texto de produção (precisa existir, senão o script está desatualizado) e o de hom.
const TROCAS = [
  { arq: 'js/adapters/out/indexeddb.js', de: "const DB_NAME = 'studio-agenda';", para: "const DB_NAME = 'studio-agenda-hom';" },
  { arq: 'js/main.js', de: "'studio-agenda-instancia'", para: "'studio-agenda-hom-instancia'" },
  { arq: 'index.html', de: '<title>Studio Agenda</title>', para: '<title>Studio Agenda (HOMOLOGAÇÃO)</title>' },
  { arq: 'index.html', de: 'content="Studio Agenda">', para: 'content="Agenda HOM">' },
  { arq: 'index.html', de: '<meta name="referrer" content="no-referrer">', para: '<meta name="referrer" content="no-referrer">\n  <meta name="robots" content="noindex, nofollow">' },
  { arq: 'js/adapters/in/ui/kit.js', de: "· Studio Agenda`", para: "· Studio Agenda (HOMOLOGAÇÃO)`" },
  { arq: 'js/adapters/in/ui/kit.js', de: ": 'Studio Agenda';", para: ": 'Studio Agenda (HOMOLOGAÇÃO)';" },
  { arq: 'manifest.webmanifest', de: '"name": "Studio Agenda",', para: '"name": "Studio Agenda (HOMOLOGAÇÃO)",' },
  { arq: 'manifest.webmanifest', de: '"short_name": "Studio Agenda",', para: '"short_name": "Agenda HOM",' },
];
const SW_PREFIXO_RE = /^const PREFIXO = .*$/m; // ZA-SEC-07: a cópia fixa o prefixo do cache em vez de depender de regex de caminho
const SW_PREFIXO_HOM = "const PREFIXO = 'studio-agenda-hom-completo-'; // fixado por tools/publicar-hom.mjs (ZA-SEC-07)";
// Literais de armazenamento/escopo de PRODUÇÃO que não podem sobrar em arquivo nenhum da cópia. Ficam de fora, de propósito, o formato do
// backup e os contextos de cifra (`studio-agenda-backup`, `studio-agenda-recuperacao`, `studio-agenda:biometria:`): são parte do formato e
// precisam ser iguais para o hom abrir backup de produção.
export const PADRAO_PROIBIDO = /['"`]studio-agenda['"`]|studio-agenda-instancia|studio-agenda-completo-/;
const SO_TEXTO = /\.(js|mjs|html|css|webmanifest|json|txt|md)$/;

const dentro = (pai, filho) => filho === pai || filho.startsWith(pai.endsWith(sep) ? pai : pai + sep);

/** ZA-SEC-08: recusa destino perigoso (o script faz rmSync do destino). Lança Error com o motivo. */
export function validarDestino(destino, raiz = RAIZ) {
  if (!destino || !String(destino).trim()) throw new Error('Informe a pasta de destino.');
  const saida = resolve(destino), r = resolve(raiz), casa = resolve(homedir());
  if (dirname(saida) === saida) throw new Error(`destino recusado: ${saida} é a raiz do sistema de arquivos.`);
  if (saida === casa || dentro(saida, casa)) throw new Error(`destino recusado: ${saida} é a pasta pessoal ou um ancestral dela.`);
  if (dentro(saida, r)) throw new Error(`destino recusado: ${saida} é a raiz do repositório ou um ancestral dela.`);
  if (dentro(join(r, FONTE), saida)) throw new Error(`destino recusado: ${saida} está dentro da pasta de origem (${FONTE}).`);
  if (existsSync(saida)) {
    if (!statSync(saida).isDirectory()) throw new Error(`destino recusado: ${saida} não é uma pasta.`);
    if (existsSync(join(saida, '.git')) || existsSync(join(saida, 'package.json'))) throw new Error(`destino recusado: ${saida} tem .git ou package.json (parece um projeto).`);
    if (readdirSync(saida).length && !existsSync(join(saida, MARCADOR))) throw new Error(`destino recusado: ${saida} não está vazio e não foi gerado por este script (falta ${MARCADOR}).`);
  }
}

/** Arquivos publicados: o SHELL do service worker, o próprio sw.js e o index.html (caminhos relativos a 04-pwa). */
export function arquivosPublicados(raiz = RAIZ) {
  const sw = readFileSync(join(raiz, FONTE, 'sw.js'), 'utf8');
  const shell = [...sw.matchAll(/'\.\/([^']*)'/g)].map((m) => m[1]).filter(Boolean);
  return [...new Set(['index.html', 'sw.js', ...shell])];
}

// Todo import relativo precisa apontar para arquivo publicado: faltando um, o hom quebra offline e só se descobre no celular.
function importsQuebrados(rel, texto, publicados) {
  const out = [];
  for (const m of texto.matchAll(/(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+)['"](\.{1,2}\/[^'"]+)['"]/g)) {
    const alvo = posix.normalize(posix.join(posix.dirname(rel), m[1]));
    if (!publicados.has(alvo)) out.push(`${rel}: importa ${m[1]}, que não está no SHELL do service worker`);
  }
  return out;
}

/** @returns {{arquivos: string[]}} lança Error se algum arquivo gerado ainda tiver o literal de produção */
export function gerarHom({ raiz = RAIZ, destino }) {
  validarDestino(destino, raiz);
  const saida = resolve(destino), erros = [], arquivos = arquivosPublicados(raiz), publicados = new Set(arquivos);
  const usadas = new Set();
  const pai = dirname(saida);
  mkdirSync(pai, { recursive: true });
  const temp = mkdtempSync(join(pai, '.hom-tmp-')); // HOM-03: gera ao lado e só move se NADA falhou
  try {
    for (const rel of arquivos) {
      const origem = join(raiz, FONTE, rel);
      if (!existsSync(origem)) { erros.push(`arquivo do SHELL não existe: ${rel}`); continue; }
      let dados = readFileSync(origem);
      if (SO_TEXTO.test(rel)) {
        let t = dados.toString('utf8');
        for (const [i, tr] of TROCAS.entries()) {
          if (tr.arq !== rel) continue;
          if (!t.includes(tr.de)) erros.push(`${rel}: texto esperado não encontrado (${tr.de.slice(0, 50)}): o script precisa ser atualizado`);
          t = t.replace(tr.de, tr.para); usadas.add(i);
        }
        if (rel === 'sw.js') {
          if (!SW_PREFIXO_RE.test(t)) erros.push('sw.js: linha "const PREFIXO" não encontrada (o script precisa ser atualizado)');
          t = t.replace(SW_PREFIXO_RE, SW_PREFIXO_HOM);
          if (/register\([^)]*\bscope\s*:/.test(t) || /clients\.claim/.test(t) === false) erros.push('sw.js: formato inesperado (escopo ou claim); revise o script');
        }
        if (rel === 'js/main.js' && /serviceWorker\.register\(\s*['"]\//.test(t)) erros.push("main.js: registra o service worker por caminho absoluto ('/'): o escopo escaparia de /hom/");
        // sessionStorage é por aba (não cruza hom e produção); localStorage seria compartilhado e exigiria prefixo próprio.
        if (/\blocalStorage\b/.test(t)) erros.push(`${rel}: usa localStorage sem prefixo de ambiente; o script precisa ser atualizado`);
        if (rel === 'manifest.webmanifest') { const mf = JSON.parse(t); for (const k of ['id', 'start_url', 'scope']) if (mf[k] && String(mf[k]).startsWith('/')) erros.push(`manifest: ${k} absoluto (${mf[k]}) escaparia de /hom/`); }
        if (PADRAO_PROIBIDO.test(t)) erros.push(`${rel}: sobrou literal de armazenamento de produção (${PADRAO_PROIBIDO.exec(t)[0]})`);
        if (rel.endsWith('.js')) erros.push(...importsQuebrados(rel, t, publicados));
        dados = Buffer.from(t, 'utf8');
      }
      const alvo = join(temp, rel);
      mkdirSync(dirname(alvo), { recursive: true });
      writeFileSync(alvo, dados);
    }
    for (const [i, tr] of TROCAS.entries()) if (!usadas.has(i)) erros.push(`${tr.arq} não está no conjunto publicado (troca não aplicada)`);
    if (erros.length) throw new Error('hom NÃO gerado com segurança:\n- ' + erros.join('\n- '));
    writeFileSync(join(temp, MARCADOR), 'gerado por tools/publicar-hom.mjs; pode ser sobrescrito pelo próprio script\n');
    rmSync(saida, { recursive: true, force: true });
    renameSync(temp, saida);
  } catch (e) { rmSync(temp, { recursive: true, force: true }); throw e; }
  return { arquivos };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { arquivos } = gerarHom({ destino: process.argv[2] });
    console.log(`OK: ${arquivos.length} arquivos em ${resolve(process.argv[2])}; nenhum literal de produção restou. Nada foi publicado.`);
  } catch (e) { console.error(e.message); process.exit(1); }
}
