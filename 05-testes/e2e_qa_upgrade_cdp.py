"""QA da 1.8.0 (Thiago): atualização sobre dados reais da versão anterior (1.7.0) no MESMO navegador e origem.

Fase 1 serve a 1.7.0 (git archive do commit informado em SA_BASE, padrão 227b5fd), cria dados e fecha.
Fase 2 troca os arquivos do servidor pela árvore atual (1.10.0), ativa o novo service worker e confere que nada mudou sem configuração nova.
Uso: python3 05-testes/e2e_qa_upgrade_cdp.py
"""
import asyncio, os, shutil, subprocess, sys, tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e_cdp  # noqa: E402
from e2e_cdp import abrir_aba, conectar, subir_ambiente, confirmar_passado, SAIDA  # noqa: E402

CHROME = os.environ.get('CHROME') or shutil.which('google-chrome') or shutil.which('chromium') or shutil.which('brave-browser')
PIN = '482916'
BASE = os.environ.get('SA_BASE', '227b5fd')
REPO = Path(__file__).resolve().parent.parent
NOVA = REPO / '04-pwa'
OUT = SAIDA / 'qa-upgrade'
e2e_cdp.OUT = OUT
RES = []


def chk(cid, titulo, ok, obtido=''):
    RES.append((cid, bool(ok), titulo, str(obtido)))
    print(f"  [{'PASS' if ok else 'FAIL'}] {cid} {titulo}" + ('' if ok else f'  -> {obtido}'), flush=True)


def copiar(origem, destino):
    for f in destino.iterdir():
        shutil.rmtree(f) if f.is_dir() else f.unlink()
    for f in origem.iterdir():
        shutil.copytree(f, destino / f.name, copy_function=shutil.copy) if f.is_dir() else shutil.copy(f, destino / f.name)


async def novo_item(p, hora, confirmar=True):
    await p.js("location.hash = '#/novo?d=' + new Date().toISOString().slice(0, 10)")
    await p.esperar("document.querySelector('.searchbar input')")
    await p.preencher('.searchbar input', 'Ren')
    await p.esperar("document.querySelector('.clirow')")
    await p.clicar('.clirow')
    await p.esperar("document.querySelector('form.stack select')")
    await p.js("""(() => { const s = document.querySelectorAll('form.stack select')[0];
      s.value = [...s.options].find(o => o.textContent.includes('Camila')).value; s.dispatchEvent(new Event('change')); })()""")
    await p.preencher('form.stack input[type=time]', hora)
    await p.js("document.querySelector('form.stack').requestSubmit()")
    if confirmar:
        await confirmar_passado(p)


async def trocar_status(p, de_texto, para):
    await p.js("[...document.querySelectorAll('.stbtn')].pop().click()")
    await p.esperar("document.querySelector('.sheet-root .opt')")
    opts = await p.js("[...document.querySelectorAll('.sheet-root .opt:not(.cur)')].map(o => o.textContent)")
    await p.js(f"[...document.querySelectorAll('.sheet-root .opt')].find(o => o.textContent === '{para}').click()")
    await p.esperar(f"[...document.querySelectorAll('.stbtn')].pop().textContent.includes('{para}')")
    return opts


async def principal(site):
    OUT.mkdir(parents=True, exist_ok=True)
    base = f'http://localhost:{e2e_cdp.PORTA_APP}/'
    p = await conectar(abrir_aba('about:blank'), 390, 844)
    await p.cmd('Page.navigate', url=base)
    await p.esperar("document.querySelector('form.auth-card')")
    v = await p.js("(async () => (await (await fetch('./js/main.js')).text()).match(/VERSAO = '([^']+)'/)[1])()")
    chk('UP-00', 'fase 1 serve a versão anterior', v == '1.7.0', v)
    await p.preencher('form.auth-card input.inp', 'Studio Upgrade', 0)
    await p.preencher('form.auth-card input.inp', 'Patrícia Souza', 1)
    await p.preencher('form.auth-card input.inp', PIN, 2)
    await p.preencher('form.auth-card input.inp', PIN, 3)
    await p.js("(() => { const c = document.getElementById('ex'); if (c && !c.checked) c.click(); })()")
    await p.clicar('button[type=submit]')
    await p.esperar("document.querySelector('.keypad')", 60)
    await p.teclar(PIN)
    await p.esperar("document.querySelector('.shell')", 60)
    await p.js("navigator.serviceWorker.ready")
    # dados "reais": A 10:00 confirmado; B 13:00 cancelado
    await novo_item(p, '10:00'); await p.esperar("location.hash.startsWith('#/comanda')")
    ops_a = await trocar_status(p, 'Marcado', 'Confirmado')
    await novo_item(p, '13:00'); await p.esperar("location.hash.startsWith('#/comanda')")
    await trocar_status(p, 'Marcado', 'Cancelado')
    chk('UP-01', 'fase 1: 2 itens criados (Confirmado 10:00, Cancelado 13:00); saídas de Marcado na 1.7.0 incluem Cancelado', 'Cancelado' in ops_a, ops_a)
    await p.foto('fase1-agenda.png') if False else None

    # ---- Fase 2: troca para a 1.10.0 e ativa o novo service worker
    copiar(NOVA, site)
    await p.cmd('Page.navigate', url=base)
    await p.esperar("document.querySelector('.keypad') || document.querySelector('.shell')", 30)
    ativou = await p.js("""(async () => { const reg = await navigator.serviceWorker.getRegistration(); await reg.update();
      for (let i = 0; i < 150 && !reg.waiting; i++) await new Promise(r => setTimeout(r, 100));
      const tinha = !!reg.waiting;
      if (reg.waiting) reg.waiting.postMessage('skipWaiting');
      for (let i = 0; i < 100 && reg.waiting; i++) await new Promise(r => setTimeout(r, 100));
      return { tinhaEspera: tinha, aindaEspera: !!reg.waiting }; })()""")
    await p.cmd('Page.navigate', url=base)
    await p.esperar("document.querySelector('.keypad')", 30)
    ks = await p.js("caches.keys()")
    chk('UP-02', 'service worker novo ativo: cache v1.10.0 existe e o da 1.7.0 foi apagado', any(k.endswith('v1.10.0') for k in ks) and not any(k.endswith('v1.7.0') for k in ks), (ks, ativou))
    await p.teclar(PIN)
    await p.esperar("document.querySelector('.shell')", 30)
    ver = await p.js("(async () => (await (await fetch('./js/versao.js')).text()).match(/VERSAO = '([^']+)'/)[1])()")
    chk('UP-03', 'app servido é 1.10.0 e a base antiga abre com o mesmo PIN', ver == '1.10.0', ver)
    await p.ir('#/status'); await p.esperar("document.querySelector('.strow')")
    nomes = await p.js("[...document.querySelectorAll('.strow .stn b')].map(b => b.textContent)")
    chk('UP-04', 'tela de status mostra a semente (7 status na ordem antiga), inicial Marcado', nomes == ['Marcado', 'Confirmado', 'Em espera', 'Iniciado', 'Atrasado', 'Cancelado', 'Pago'] and await p.js("document.getElementById('st-inicial').selectedOptions[0].textContent") == 'Marcado', nomes)
    # itens antigos intactos
    await p.ir('#/clientes'); await p.esperar("document.querySelector('.clirow')")
    await p.clicar('.clirow', 'Renata'); await p.esperar("location.hash.startsWith('#/cliente')")
    await p.js("[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Agendamentos').click()")
    await p.esperar("document.querySelector('.pill')")
    pills = await p.js("[...document.querySelectorAll('.pill')].map(x => x.textContent)")
    chk('UP-05', 'itens criados na 1.7.0 mantêm os status (Confirmado e Cancelado)', 'Confirmado' in pills and 'Cancelado' in pills, pills)
    # conflito às 10:00 continua; 13:00 (cancelado) continua livre
    # Antes das 10:00 o horário ainda não passou e a recusa por conflito vem direto; depois, vem antes o "Registrar mesmo assim" (R5). Os dois caminhos valem.
    await novo_item(p, '10:00', confirmar=False)
    await asyncio.sleep(0.6)
    if await p.js("!![...document.querySelectorAll('.sheet-root .btn.pri')].find(b => b.textContent.includes('Registrar mesmo assim'))"):
        await p.clicar('.sheet-root .btn.pri', 'Registrar mesmo assim')
    await p.esperar("document.querySelector('.toast, .err, [role=alert]')", 10)
    msg = await p.js("(document.querySelector('.toast') || document.querySelector('.err') || document.querySelector('[role=alert]')).textContent")
    chk('UP-06', 'conflito de horário continua recusando (10:00 Confirmado)', 'já tem um atendimento' in msg, msg)
    await p.ir('#/agenda')
    await novo_item(p, '13:00')
    await p.esperar("location.hash.startsWith('#/comanda')", 15)
    chk('UP-07', 'horário do item Cancelado continua livre (13:00)', True)
    opts = await p.js("(async () => { [...document.querySelectorAll('.stbtn')].pop().click(); await new Promise(r => setTimeout(r, 400)); return [...document.querySelectorAll('.sheet-root .opt:not(.cur)')].map(o => o.textContent); })()")
    chk('UP-08', 'item novo nasce Marcado e oferece as 5 saídas da 1.7.0', await p.js("document.querySelector('.sheet-root .opt.cur b').textContent") == 'Marcado' and opts == ['Confirmado', 'Em espera', 'Atrasado', 'Iniciado', 'Cancelado'], opts)
    await p.js("document.querySelector('.sheet-root .opt.cur') && document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape'}))")
    erros = [e for e in p.erros if e and 'favicon' not in e]
    chk('GER', 'sem erro de console', not erros, erros[:4])


def main():
    assert CHROME, 'Chrome não encontrado'
    tmp = Path(tempfile.mkdtemp(prefix='sa-upgrade-'))
    antiga, site = tmp / 'antiga', tmp / 'site'
    antiga.mkdir(); site.mkdir()
    tar = subprocess.run(['git', '-C', str(REPO), 'archive', BASE, '04-pwa'], capture_output=True, check=True).stdout
    subprocess.run(['tar', '-x', '-C', str(antiga)], input=tar, check=True)
    copiar(antiga / '04-pwa', site)
    e2e_cdp.APP = site
    parar = subir_ambiente('sa-upgrade-', CHROME)
    print(f'portas: app={e2e_cdp.PORTA_APP} cdp={e2e_cdp.PORTA_CDP}; base={BASE}', flush=True)
    try:
        asyncio.run(principal(site))
    except Exception as e:  # noqa: BLE001
        RES.append(('ERRO', False, 'fluxo interrompido', f'{type(e).__name__}: {str(e)[:500]}')); print('FALHOU:', e)
    finally:
        parar(); shutil.rmtree(tmp, ignore_errors=True)
    falhas = [r for r in RES if not r[1]]
    print(f'\nupgrade: {len(RES)} checks | PASS {len(RES) - len(falhas)} | FAIL {len(falhas)}')
    for cid, _, t, o in falhas:
        print(f'  FAIL {cid}: {t}\n       obtido: {o[:400]}')
    sys.exit(1 if falhas else 0)


if __name__ == '__main__':
    main()
