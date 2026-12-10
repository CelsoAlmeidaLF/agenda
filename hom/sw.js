// Service worker: guarda só os arquivos do app (shell) para funcionar offline.
// Os dados NUNCA passam por aqui: ficam no IndexedDB, criptografados.
// Prefixo próprio: o site divide o endereço (celsoalmeidalf.github.io) com outros apps e com a versão antiga
// do Studio Agenda; a limpeza só pode apagar os caches deste app.
const PREFIXO = 'studio-agenda-hom-completo-'; // fixado por tools/publicar-hom.mjs (ZA-SEC-07)
const VERSION = PREFIXO + 'v1.10.0';
const SHELL = [
  './', './index.html', './manifest.webmanifest', './css/app.css', './css/campo-senha.css', './js/antiframe.js',
  './js/adapters/in/ui/telas/configuracoes.js',
  './js/adapters/in/ui/telas/recuperacao.js',
  './js/adapters/out/contatos-celular.js',
  './js/adapters/out/leitor-recuperacao.js',
  './js/adapters/out/pdf-recuperacao.js',
  './js/adapters/out/qrcode-matriz.js',
  './js/application/casos/recuperacao.js',
  './js/domain/recuperacao/codigo-recuperacao.js',
  './js/domain/recuperacao/lista-palavras-pt.js',
  './js/adapters/out/planilhas/csv.js',
  './js/adapters/out/planilhas/neutralizacao.js',
  './js/adapters/out/planilhas/planilhas.js',
  './js/adapters/out/planilhas/xlsx.js',
  './js/adapters/out/planilhas/zip.js',
  './js/application/casos/exclusao.js',
  './js/application/casos/importacao.js',
  './js/application/casos/migracao.js',
  './js/domain/cadastros.js',
  './js/domain/contatos-externos.js',
  './js/domain/esquema.js',
  './js/domain/estorno.js',
  './js/domain/importacao.js',
  './js/versao.js',
  './js/adapters/in/ui/base.js',
  './js/adapters/in/ui/campo-senha.js',
  './js/adapters/in/ui/dom.js',
  './js/adapters/in/ui/kit.js',
  './js/adapters/in/ui/tela-cheia.js',
  './js/adapters/in/ui/pin-pad.js',
  './js/adapters/in/ui/pin-tela.js',
  './js/adapters/in/ui/cartao-tela.js',
  './js/adapters/in/ui/telas/agenda.js',
  './js/adapters/in/ui/telas/auth.js',
  './js/adapters/in/ui/telas/clientes.js',
  './js/adapters/in/ui/telas/comanda.js',
  './js/adapters/in/ui/telas/equipe.js',
  './js/adapters/in/ui/telas/financeiro.js',
  './js/adapters/in/ui/telas/gestao.js',
  './js/adapters/in/ui/telas/servicos.js',
  './js/adapters/in/ui/chips-selecao.js',
  './js/domain/servicos-lista.js',
  './js/adapters/in/ui/telas/pin-fluxos.js',
  './js/adapters/in/ui/telas/produtos.js',
  './js/adapters/in/ui/telas/status.js',
  './js/adapters/out/biometria-webauthn.js',
  './js/adapters/out/cofre-cifrado.js',
  './js/adapters/out/indexeddb.js',
  './js/adapters/out/relogio.js',
  './js/adapters/out/webcrypto.js',
  './js/application/app.js',
  './js/application/casos/agenda.js',
  './js/application/casos/consultas.js',
  './js/application/casos/dados.js',
  './js/application/casos/financeiro.js',
  './js/application/casos/gestao.js',
  './js/application/casos/produtos.js',
  './js/application/casos/status.js',
  './js/application/casos/sessao.js',
  './js/application/contexto.js',
  './js/application/erros.js',
  './js/application/ports.js',
  './js/domain/agenda.js',
  './js/domain/equipe.js',
  './js/domain/financeiro.js',
  './js/domain/permissoes.js',
  './js/domain/pin.js',
  './js/domain/senha-backup.js',
  './js/domain/status.js',
  './js/domain/validacao.js',
  './js/main.js',
  './js/shared/datas.js',
  './js/shared/money.js',
  './js/shared/texto.js',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png',
];

// cache: 'reload' ignora o cache HTTP: o Pages serve com max-age=600 e addAll(SHELL) poderia guardar arquivo velho no cache novo.
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIXO) && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('message', (e) => { if (e.data === 'skipWaiting') self.skipWaiting(); });

// Cache primeiro para o shell (abre instantâneo e offline); só requisições do próprio app.
// Só lê e grava no PRÓPRIO cache (VERSION): hom e produção dividem a origem e nunca enxergam o cache um do outro.
// /hom/ tem service worker próprio (escopo próprio): este não intercepta nada ali, nem antes do SW de hom se registrar.
const HOM = new URL('hom/', self.registration.scope).pathname;
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith(HOM)) return;
  e.respondWith(
    caches.open(VERSION).then((c) => c.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok && res.type === 'basic') c.put(req, res.clone());
      return res;
    }).catch(() => (req.mode === 'navigate' ? c.match('./index.html') : Response.error()))))
  );
});
