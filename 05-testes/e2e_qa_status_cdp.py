"""QA da 1.8.0 (Thiago): XSS no nome do status em agenda/comanda/ficha, 360px e service worker offline com os JS novos.

Uso: python3 05-testes/e2e_qa_status_cdp.py   (portas livres; capturas em 05-testes/saida/qa-status)
"""
import asyncio, json, os, re, shutil, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e_cdp  # noqa: E402
from e2e_cdp import abrir_aba, conectar, subir_ambiente, confirmar_passado, SAIDA  # noqa: E402

CHROME = os.environ.get('CHROME') or shutil.which('google-chrome') or shutil.which('chromium') or shutil.which('brave-browser')
PIN = '482916'
OUT = SAIDA / 'qa-status'
e2e_cdp.OUT = OUT
RES = []
XSS = '<img src=x onerror=x=1>'  # 23 caracteres: cabe no limite de 24


def chk(cid, titulo, ok, obtido=''):
    RES.append((cid, bool(ok), titulo, str(obtido)))
    print(f"  [{'PASS' if ok else 'FAIL'}] {cid} {titulo}" + ('' if ok else f'  -> {obtido}'), flush=True)


async def principal():
    OUT.mkdir(parents=True, exist_ok=True)
    base = f'http://localhost:{e2e_cdp.PORTA_APP}/'
    p = await conectar(abrir_aba('about:blank'), 360, 740)
    await p.cmd('Page.navigate', url=base)
    await p.esperar("document.querySelector('form.auth-card')")
    await p.preencher('form.auth-card input.inp', 'Studio QA', 0)
    await p.preencher('form.auth-card input.inp', 'Patrícia Souza', 1)
    await p.preencher('form.auth-card input.inp', PIN, 2)
    await p.preencher('form.auth-card input.inp', PIN, 3)
    await p.js("(() => { const c = document.getElementById('ex'); if (c && !c.checked) c.click(); })()")
    await p.clicar('button[type=submit]')
    await p.esperar("document.querySelector('.keypad')", 60)
    await p.teclar(PIN)
    await p.esperar("document.querySelector('.shell')", 60)

    # ---- Service worker: v1.9.0 instalado com os 3 JS novos e funcionando offline
    sw = await p.js("""(async () => { const reg = await navigator.serviceWorker.ready; const ks = await caches.keys();
      const out = {}; for (const k of ks) out[k] = (await (await caches.open(k)).keys()).map(r => new URL(r.url).pathname); return { ativo: !!reg.active, chaves: ks, itens: out }; })()""")
    chk('SW-01', 'service worker ativo e cache v1.9.0 criado', sw['ativo'] and any(k.endswith('v1.9.0') for k in sw['chaves']), sw['chaves'])
    cache = next((v for k, v in sw['itens'].items() if k.endswith('v1.9.0')), [])
    for f in ('/js/domain/status.js', '/js/application/casos/status.js', '/js/adapters/in/ui/telas/status.js'):
        chk('SW-02', f'{f} no cache', f in cache, len(cache))
    fonte = (Path(e2e_cdp.APP) / 'sw.js').read_text()
    shell = re.findall(r"'\./([^']+)'", fonte.split('SHELL')[1].split('];')[0])
    faltam = [s for s in shell if '/' + s not in cache]
    chk('SW-03', 'todo o SHELL do sw.js está no cache', not faltam, faltam)
    chk('SW-04', 'versão antiga (v1.7.0) não ficou no cache', not any(k.endswith('v1.7.0') for k in sw['chaves']), sw['chaves'])

    # ---- XSS: cria status com HTML no nome
    await p.ir('#/status')
    await p.esperar("document.querySelector('.strow')")
    await p.clicar('.fab')
    await p.esperar("document.querySelector('.sheet-root')")
    await p.preencher('.sheet-root input.inp', XSS, 0)
    await p.clicar('.sheet-root .btn.pri', 'Salvar')
    await p.esperar("[...document.querySelectorAll('.strow .stn b')].some(b => b.textContent === " + json.dumps(XSS) + ")")
    r = await p.js("({ img: document.querySelectorAll('.strow img, .sheet-root img').length, flag: window.x || null })")
    chk('XSS-01', 'tela de status mostra o nome como texto, sem elemento img e sem executar', r['img'] == 0 and not r['flag'], r)

    # agendamento novo, mudado para o status XSS na comanda
    await p.js("location.hash = '#/novo?d=' + new Date().toISOString().slice(0, 10)")
    await p.esperar("document.querySelector('.searchbar input')")
    await p.preencher('.searchbar input', 'Ren')
    await p.esperar("document.querySelector('.clirow')")
    await p.clicar('.clirow')
    await p.esperar("document.querySelector('form.stack select')")
    await p.js("""(() => { const s = document.querySelectorAll('form.stack select')[0];
      s.value = [...s.options].find(o => o.textContent.includes('Camila')).value; s.dispatchEvent(new Event('change')); })()""")
    await p.preencher('form.stack input[type=time]', '10:00')
    await p.js("document.querySelector('form.stack').requestSubmit()")
    await confirmar_passado(p)
    await p.esperar("location.hash.startsWith('#/comanda')")
    await p.clicar('.stbtn')
    await p.esperar("document.querySelector('.sheet-root .opt')")
    await p.js(f"(() => {{ const b = [...document.querySelectorAll('.sheet-root .opt')].find(o => o.textContent === {json.dumps(XSS)}); b.click(); }})()")
    await p.esperar(f"document.querySelector('.stbtn').textContent.includes({json.dumps(XSS)})")
    r = await p.js("({ img: document.querySelectorAll('img').length, flag: window.x || null, w: document.documentElement.scrollWidth <= innerWidth, btn: document.querySelector('.stbtn').getBoundingClientRect().width })")
    chk('XSS-02', 'comanda: nome do status como texto; sem img; sem rolagem horizontal em 360px', r['img'] == 0 and not r['flag'] and r['w'], r)
    await p.foto('comanda-xss-360.png')
    await p.js("history.back()")
    cid = await p.js("location.hash")
    await p.ir('#/agenda')
    await p.esperar("document.querySelector('.grid')")
    r = await p.js("({ img: document.querySelectorAll('img').length, flag: window.x || null, txt: [...document.querySelectorAll('.ev, .ev *')].map(e => e.textContent).join('|').slice(0, 200), w: document.documentElement.scrollWidth <= innerWidth })")
    chk('XSS-03', 'agenda: nada executa e sem img', r['img'] == 0 and not r['flag'], r)
    await p.foto('agenda-xss-360.png')
    await p.ir('#/clientes')
    await p.esperar("document.querySelector('.clirow')")
    await p.clicar('.clirow', 'Renata')
    await p.esperar("location.hash.startsWith('#/cliente')")
    await p.js("[...document.querySelectorAll('[role=tab], .tab, button')].find(b => b.textContent.trim() === 'Agendamentos').click()")
    await p.esperar("document.querySelector('.pill')", 10)
    r = await p.js("({ img: document.querySelectorAll('img').length, flag: window.x || null, pill: [...document.querySelectorAll('.pill')].map(x => x.textContent), w: document.documentElement.scrollWidth <= innerWidth })")
    chk('XSS-04', 'ficha do cliente: pílula mostra o texto literal, sem img, sem executar, sem rolagem horizontal', r['img'] == 0 and not r['flag'] and any(XSS in t for t in r['pill']) and r['w'], r)
    await p.foto('ficha-xss-360.png')

    # ---- Offline: recarrega sem rede e abre a tela de status
    await p.cmd('Network.enable')
    await p.cmd('Network.emulateNetworkConditions', offline=True, latency=0, downloadThroughput=0, uploadThroughput=0)
    await p.cmd('Page.navigate', url=base)
    await p.esperar("document.querySelector('.keypad')", 30)
    await p.teclar(PIN)
    await p.esperar("document.querySelector('.shell')", 30)
    await p.ir('#/status')
    await p.esperar("document.querySelector('.strow')", 15)
    nomes = await p.js("[...document.querySelectorAll('.strow .stn b')].map(b => b.textContent)")
    chk('OFF-01', 'offline: app abre, entra com PIN e a tela Status (JS novos) funciona', XSS in nomes and len(nomes) == 8, nomes)
    await p.cmd('Network.emulateNetworkConditions', offline=False, latency=0, downloadThroughput=-1, uploadThroughput=-1)
    erros = [e for e in p.erros if e and 'favicon' not in e and 'ERR_INTERNET_DISCONNECTED' not in e]
    chk('GER', 'sem erro de console fora o esperado offline', not erros, erros[:4])


def main():
    assert CHROME, 'Chrome não encontrado (defina CHROME=/caminho)'
    parar = subir_ambiente('sa-qa-status-', CHROME)
    print(f'portas: app={e2e_cdp.PORTA_APP} cdp={e2e_cdp.PORTA_CDP}; capturas em {OUT}', flush=True)
    try:
        asyncio.run(principal())
    except Exception as e:  # noqa: BLE001
        RES.append(('ERRO', False, 'fluxo interrompido', f'{type(e).__name__}: {str(e)[:500]}')); print('FALHOU:', e)
    finally:
        parar()
    falhas = [r for r in RES if not r[1]]
    print(f'\nqa-status: {len(RES)} checks | PASS {len(RES) - len(falhas)} | FAIL {len(falhas)}')
    for cid, _, t, o in falhas:
        print(f'  FAIL {cid}: {t}\n       obtido: {o[:400]}')
    sys.exit(1 if falhas else 0)


if __name__ == '__main__':
    main()
