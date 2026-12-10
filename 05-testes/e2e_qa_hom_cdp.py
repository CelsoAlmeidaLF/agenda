"""QA da 1.10.0 (Thiago): cópia de HOMOLOGAÇÃO gerada por tools/publicar-hom.mjs, servida sob /agenda/hom/.
Confere título, banco IndexedDB, nome do cache, que o cache pré-carrega TODOS os .js/.css/.html do app (inclui servicos.js, chips-selecao.js, servicos-lista.js,
pin-tela.js, pin-fluxos.js), que a produção (studio-agenda) não é tocada e que o app abre offline e funciona (PIN, Serviços).
Uso: python3 05-testes/e2e_qa_hom_cdp.py   (gera a cópia em pasta temporária; nada é publicado)
"""
import asyncio, json, os, shutil, subprocess, sys, tempfile
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
TMP = Path(tempfile.mkdtemp(prefix='sa-hom-'))
(TMP / 'agenda').mkdir()
subprocess.run(['node', str(REPO / 'tools' / 'publicar-hom.mjs'), str(TMP / 'agenda' / 'hom')], check=True, capture_output=True)
os.environ['SA_APP'] = str(TMP)  # o servidor serve a raiz; o app fica em /agenda/hom/
sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e_cdp  # noqa: E402
from e2e_cdp import abrir_aba, conectar, subir_ambiente, SAIDA  # noqa: E402

CHROME = os.environ.get('CHROME') or shutil.which('google-chrome') or shutil.which('chromium') or shutil.which('brave-browser')
PIN = '482916'
HOM = TMP / 'agenda' / 'hom'
OUT = SAIDA / 'qa-hom'
e2e_cdp.OUT = OUT
RES = []
NOVOS = ['servicos.js', 'chips-selecao.js', 'servicos-lista.js', 'pin-tela.js', 'pin-fluxos.js']


def chk(cid, titulo, ok, obtido=''):
    RES.append((cid, bool(ok), titulo, str(obtido)))
    print(f"  [{'PASS' if ok else 'FAIL'}] {cid} {titulo}" + ('' if ok else f'  -> {obtido}'), flush=True)


async def principal():
    OUT.mkdir(parents=True, exist_ok=True)
    base = f'http://localhost:{e2e_cdp.PORTA_APP}/agenda/hom/'
    p = await conectar(abrir_aba('about:blank'), 360, 740)
    await p.cmd('Page.navigate', url=base)
    await p.esperar("document.querySelector('form.auth-card')", 30)
    chk('H-01', 'título da aba é "Studio Agenda (HOMOLOGAÇÃO)"', await p.js('document.title') == 'Studio Agenda (HOMOLOGAÇÃO)', await p.js('document.title'))
    mf = await p.js("fetch('./manifest.webmanifest').then(r => r.json()).then(m => [m.name, m.short_name])")
    chk('H-02', 'manifest com nome de homologação', mf == ['Studio Agenda (HOMOLOGAÇÃO)', 'Agenda HOM'], mf)
    await p.preencher('form.auth-card input.inp', 'Studio Hom QA', 0)
    await p.preencher('form.auth-card input.inp', 'Patrícia Souza', 1)
    await p.js("(() => { const c = document.querySelector('#ex'); if (c && !c.checked) c.click(); })()")
    await e2e_cdp.criar_pin(p, PIN)
    await p.esperar("document.querySelector('.keypad')", 60)
    await p.teclar(PIN)
    await p.esperar("document.querySelector('.shell')", 60)
    chk('H-03', 'primeiro acesso no hom abre o app (PIN no teclado da tela)', True)
    dbs = await p.js("indexedDB.databases().then(l => l.map(d => d.name))")
    chk('H-04', 'banco do hom é studio-agenda-hom e NÃO existe studio-agenda (produção)', 'studio-agenda-hom' in dbs and 'studio-agenda' not in dbs, dbs)
    # service worker e cache
    await p.js("navigator.serviceWorker.ready")
    await p.esperar("navigator.serviceWorker.controller || true", 5)
    await p.cmd('Page.navigate', url=base)
    await p.esperar("document.querySelector('.keypad') || document.querySelector('.shell')", 40)
    await asyncio.sleep(1.5)
    escopo = await p.js("navigator.serviceWorker.getRegistration().then(r => r && r.scope)")
    chk('H-05', 'service worker registrado no escopo /agenda/hom/', str(escopo).endswith('/agenda/hom/'), escopo)
    ks = await p.js("caches.keys()")
    chk('H-06', 'cache com prefixo studio-agenda-hom-completo- e nenhum cache de produção', len(ks) >= 1 and all(k.startswith('studio-agenda-hom-completo-') for k in ks), ks)
    urls = await p.js("(async () => { const k = (await caches.keys())[0]; const c = await caches.open(k); return (await c.keys()).map(r => new URL(r.url).pathname); })()")
    faltam = [n for n in NOVOS if not any(u.endswith('/' + n) for u in urls)]
    chk('H-07', 'cache pré-carrega os arquivos novos (servicos, chips-selecao, servicos-lista, pin-tela, pin-fluxos)', not faltam, faltam)
    # todo arquivo de código do app está no cache (nada de JS esquecido no sw.js)
    todos = sorted('/agenda/hom/' + str(f.relative_to(HOM)) for f in HOM.rglob('*') if f.is_file() and f.suffix in ('.js', '.css', '.webmanifest', '.html') and f.name != 'sw.js')
    sem = [t for t in todos if t not in urls and not t.endswith('/index.html')]
    chk('H-08', f'todos os {len(todos)} arquivos .js/.css/.webmanifest estão no cache do SW', not sem, sem[:10])
    # offline
    await p.cmd('Network.emulateNetworkConditions', offline=True, latency=0, downloadThroughput=0, uploadThroughput=0)
    await p.cmd('Page.navigate', url=base)
    await p.esperar("document.querySelector('.keypad') || document.querySelector('.who-b')", 40)
    await p.teclar(PIN)
    await p.esperar("document.querySelector('.shell')", 60)
    chk('H-09', 'offline: o app abre e o PIN entra', True)
    await p.ir('#/servicos'); await p.esperar("document.querySelector('#lista-servicos .srow')", 20)
    n = await p.js("document.querySelectorAll('#lista-servicos .srow').length")
    chk('H-10', 'offline: tela Serviços (arquivos novos) funciona com 8 serviços', n == 8, n)
    await p.ir('#/meupin'); await p.esperar("document.body.innerText.includes('Trocar o PIN')", 20)
    await p.clicar('button', 'Trocar o PIN'); await p.esperar("document.querySelector('.tela-cheia .keypad')", 20)
    chk('H-11', 'offline: Meu PIN abre o teclado da tela (pin-tela.js e pin-fluxos.js do cache)', True)
    await p.cmd('Network.emulateNetworkConditions', offline=False, latency=0, downloadThroughput=-1, uploadThroughput=-1)
    erros = [e for e in p.erros if e and 'favicon' not in e and 'Failed to fetch' not in e and 'ERR_INTERNET' not in e]
    chk('GER', 'sem erro de console fora o esperado offline', not erros, erros[:4])


def main():
    assert CHROME
    parar = subir_ambiente('sa-hom-', CHROME)
    print(f'portas: app={e2e_cdp.PORTA_APP} cdp={e2e_cdp.PORTA_CDP}', flush=True)
    try:
        asyncio.run(principal())
    except Exception as e:  # noqa: BLE001
        RES.append(('ERRO', False, 'fluxo interrompido', f'{type(e).__name__}: {str(e)[:500]}')); print('FALHOU:', e)
    finally:
        parar(); shutil.rmtree(TMP, ignore_errors=True)
    falhas = [r for r in RES if not r[1]]
    print(f'\nhom: {len(RES)} checks | PASS {len(RES) - len(falhas)} | FAIL {len(falhas)}')
    for cid, _, t, o in falhas:
        print(f'  FAIL {cid}: {t}\n       obtido: {o[:500]}')
    sys.exit(1 if falhas else 0)


if __name__ == '__main__':
    main()
