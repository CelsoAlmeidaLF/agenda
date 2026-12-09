// tools/publicar-hom.mjs: cópia de homologação na mesma origem da produção. Só usa pastas temporárias. Rodar: node --test 05-testes/unit/publicar-hom.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, mkdirSync, cpSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gerarHom, validarDestino, arquivosPublicados, PADRAO_PROIBIDO } from '../../tools/publicar-hom.mjs';

const RAIZ = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const tmp = () => mkdtempSync(join(tmpdir(), 'sa-hom-'));
const ler = (d, rel) => readFileSync(join(d, rel), 'utf8');

test('gera a cópia com banco, trava, cache e título próprios de hom e nenhum literal de produção', () => {
  const d = join(tmp(), 'hom');
  const { arquivos } = gerarHom({ destino: d });
  assert.ok(arquivos.length > 60);
  assert.match(ler(d, 'js/adapters/out/indexeddb.js'), /DB_NAME = 'studio-agenda-hom'/);
  assert.match(ler(d, 'js/main.js'), /'studio-agenda-hom-instancia'/);
  assert.match(ler(d, 'sw.js'), /^const PREFIXO = 'studio-agenda-hom-completo-';/m);
  assert.match(ler(d, 'index.html'), /<title>Studio Agenda \(HOMOLOGAÇÃO\)<\/title>/);
  assert.match(ler(d, 'index.html'), /noindex/);
  assert.match(ler(d, 'js/adapters/in/ui/kit.js'), /HOMOLOGAÇÃO/);
  const mf = JSON.parse(ler(d, 'manifest.webmanifest'));
  assert.match(mf.name, /HOMOLOGAÇÃO/);
  assert.equal(mf.scope, './'); assert.equal(mf.id, './'); assert.match(mf.start_url, /^\.\//);
  for (const rel of arquivos) if (/\.(js|html|css|webmanifest)$/.test(rel)) assert.ok(!PADRAO_PROIBIDO.test(ler(d, rel)), rel);
  assert.ok(existsSync(join(d, '.agenda-hom-gerado')));
});

test('a produção não é tocada: o código-fonte continua com os nomes de produção', () => {
  gerarHom({ destino: join(tmp(), 'hom') });
  assert.match(readFileSync(join(RAIZ, '04-pwa/js/adapters/out/indexeddb.js'), 'utf8'), /DB_NAME = 'studio-agenda';/);
  assert.match(readFileSync(join(RAIZ, '04-pwa/sw.js'), 'utf8'), /PREFIXO = 'studio-agenda-completo-'/);
});

test('escopo: o SW de hom é registrado por caminho relativo e o de produção ignora /hom/ e só lê o próprio cache', () => {
  const d = join(tmp(), 'hom');
  gerarHom({ destino: d });
  assert.match(ler(d, 'js/main.js'), /register\('\.\/sw\.js'\)/);
  const sw = readFileSync(join(RAIZ, '04-pwa/sw.js'), 'utf8');
  assert.match(sw, /new URL\('hom\/', self\.registration\.scope\)/);
  assert.match(sw, /caches\.open\(VERSION\)\.then\(\(c\) => c\.match/);
  assert.ok(!/\bcaches\.match\(/.test(sw), 'caches.match global enxergaria o cache de outro app da origem');
});

test('a cópia é completa: todo import relativo aponta para arquivo publicado e o SHELL cobre todos os módulos', () => {
  const d = join(tmp(), 'hom');
  const { arquivos } = gerarHom({ destino: d });
  const pub = new Set(arquivos);
  const todos = [];
  const varre = (dir, pre = '') => { for (const e of readdirSync(dir, { withFileTypes: true })) { const r = pre + e.name; if (e.isDirectory()) varre(join(dir, e.name), r + '/'); else if (r.endsWith('.js') && r.startsWith('js/')) todos.push(r); } };
  varre(join(RAIZ, '04-pwa/js'), 'js/');
  for (const r of todos) assert.ok(pub.has(r), `${r} não está no SHELL`);
});

test('falha se sobrar literal de produção e não deixa nada no destino (HOM-03)', () => {
  const raiz = tmp();
  cpSync(join(RAIZ, '04-pwa'), join(raiz, '04-pwa'), { recursive: true });
  const f = join(raiz, '04-pwa/js/adapters/in/ui/telas/clientes.js');
  writeFileSync(f, readFileSync(f, 'utf8') + "\nconst X = 'studio-agenda';\n");
  const d = join(tmp(), 'hom');
  assert.throws(() => gerarHom({ raiz, destino: d }), /sobrou literal de armazenamento de produção/);
  assert.equal(existsSync(d), false);
});

test('falha se a troca esperada não existir (script desatualizado) e se usar localStorage sem prefixo', () => {
  const raiz = tmp();
  cpSync(join(RAIZ, '04-pwa'), join(raiz, '04-pwa'), { recursive: true });
  const f = join(raiz, '04-pwa/js/adapters/out/indexeddb.js');
  writeFileSync(f, readFileSync(f, 'utf8').replace("const DB_NAME = 'studio-agenda';", "const DB_NAME = 'outro';"));
  assert.throws(() => gerarHom({ raiz, destino: join(tmp(), 'hom') }), /precisa ser atualizado/);
  cpSync(join(RAIZ, '04-pwa/js/adapters/out/indexeddb.js'), f);
  const g = join(raiz, '04-pwa/js/adapters/in/ui/telas/clientes.js');
  writeFileSync(g, readFileSync(g, 'utf8') + "\nlocalStorage.setItem('x','1');\n");
  assert.throws(() => gerarHom({ raiz, destino: join(tmp(), 'hom') }), /usa localStorage/);
});

test('falha com import quebrado (arquivo fora do SHELL) e com service worker por caminho absoluto', () => {
  const raiz = tmp();
  cpSync(join(RAIZ, '04-pwa'), join(raiz, '04-pwa'), { recursive: true });
  const g = join(raiz, '04-pwa/js/adapters/in/ui/telas/clientes.js');
  writeFileSync(g, "import './nao-listado.js';\n" + readFileSync(g, 'utf8'));
  assert.throws(() => gerarHom({ raiz, destino: join(tmp(), 'hom') }), /não está no SHELL/);
  cpSync(join(RAIZ, '04-pwa/js/adapters/in/ui/telas/clientes.js'), g);
  const m = join(raiz, '04-pwa/js/main.js');
  writeFileSync(m, readFileSync(m, 'utf8').replace("register('./sw.js')", "register('/agenda/sw.js')"));
  assert.throws(() => gerarHom({ raiz, destino: join(tmp(), 'hom') }), /caminho absoluto/);
});

test('recusa destino perigoso: raiz, ancestrais, pasta pessoal, pasta do projeto, dentro de 04-pwa, vazio e pasta alheia', () => {
  assert.throws(() => validarDestino('/'), /raiz do sistema/);
  assert.throws(() => validarDestino(homedir()), /pessoal/);
  assert.throws(() => validarDestino(resolve(homedir(), '..')), /pessoal/);
  assert.throws(() => validarDestino(RAIZ), /raiz do repositório/);
  assert.throws(() => validarDestino(resolve(RAIZ, '..')), /raiz do repositório|pessoal/);
  assert.throws(() => validarDestino(join(RAIZ, '04-pwa')), /raiz do repositório|origem/);
  assert.throws(() => validarDestino(join(RAIZ, '04-pwa', 'hom')), /origem/);
  assert.throws(() => validarDestino(''), /Informe/);
  assert.throws(() => validarDestino(undefined), /Informe/);
  const alheia = tmp(); writeFileSync(join(alheia, 'arquivo.txt'), 'x');
  assert.throws(() => validarDestino(alheia), /não foi gerado por este script/);
  const projeto = tmp(); mkdirSync(join(projeto, '.git'));
  assert.throws(() => validarDestino(projeto), /parece um projeto/);
  const arquivo = join(tmp(), 'a.txt'); writeFileSync(arquivo, 'x');
  assert.throws(() => validarDestino(arquivo), /não é uma pasta/);
  assert.doesNotThrow(() => validarDestino(tmp()));
});

test('só sobrescreve pasta que o próprio script gerou; pasta alheia fica intacta', () => {
  const d = join(tmp(), 'hom');
  gerarHom({ destino: d });
  writeFileSync(join(d, 'lixo.txt'), 'x');
  gerarHom({ destino: d });
  assert.equal(existsSync(join(d, 'lixo.txt')), false);
  const alheia = tmp(); writeFileSync(join(alheia, 'importante.txt'), 'x');
  assert.throws(() => gerarHom({ destino: alheia }), /não foi gerado/);
  assert.ok(existsSync(join(alheia, 'importante.txt')));
  rmSync(d, { recursive: true, force: true });
});

test('arquivosPublicados lê o SHELL do sw.js e inclui sw.js e index.html', () => {
  const a = arquivosPublicados();
  for (const x of ['index.html', 'sw.js', 'js/main.js', 'js/application/casos/recuperacao.js', 'manifest.webmanifest']) assert.ok(a.includes(x), x);
});
