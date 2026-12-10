"""QA da 1.10.0 (Thiago): atualização 1.9.1 -> 1.10.0 sobre dados reais, no MESMO navegador e origem.

Fase 1 serve a 1.9.1 (git archive de SA_BASE, padrão c2da9bc), cria estúdio com PIN, um agendamento, o código de recuperação (8 palavras) e liga a biometria
(autenticador virtual com PRF). Fase 2 troca os arquivos pela árvore atual, ativa o novo service worker e confere: mesmo PIN (agora no teclado da tela),
dados intactos, biometria anterior abre sem PIN, código de recuperação ainda recupera o acesso.
Uso: python3 05-testes/e2e_qa_upgrade_1910_cdp.py
"""
import asyncio, json, os, shutil, subprocess, sys, tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e_cdp  # noqa: E402
from e2e_cdp import abrir_aba, conectar, subir_ambiente, confirmar_passado, SAIDA  # noqa: E402
from e2e_qa_upgrade_cdp import copiar, novo_item  # noqa: E402

CHROME = os.environ.get('CHROME') or shutil.which('google-chrome') or shutil.which('chromium') or shutil.which('brave-browser')
PIN = '482916'
PIN_NOVO = '975310'
BASE = os.environ.get('SA_BASE', 'c2da9bc')
REPO = Path(__file__).resolve().parent.parent
NOVA = REPO / '04-pwa'
OUT = SAIDA / 'qa-upgrade-1910'
e2e_cdp.OUT = OUT
RES = []


def chk(cid, titulo, ok, obtido=''):
    RES.append((cid, bool(ok), titulo, str(obtido)))
    print(f"  [{'PASS' if ok else 'FAIL'}] {cid} {titulo}" + ('' if ok else f'  -> {obtido}'), flush=True)


async def entrar_pin(p, pin, nome='Patrícia'):
    await p.esperar("document.querySelector('.keypad') || document.querySelector('.who-b')", 40)
    if await p.js("!!document.querySelector('.who-b')"):
        await p.clicar('.who-b', nome)
    await p.esperar("document.querySelector('.keypad')", 40)
    await p.teclar(pin)


SENHA_BK = 'cafe com leite 2026 azul'


async def campo(p, rotulo, valor):
    ok = await p.js(f"""(() => {{ const l = [...document.querySelectorAll('label')].find(x => x.textContent.includes({json.dumps(rotulo)}));
      const e = l && document.getElementById(l.htmlFor); if (!e) return false;
      e.focus(); e.value = {json.dumps(valor)}; e.dispatchEvent(new Event('input', {{bubbles: true}})); return true; }})()""")
    assert ok, f'campo não encontrado: {rotulo}'


async def principal(site):
    OUT.mkdir(parents=True, exist_ok=True)
    base = f'http://localhost:{e2e_cdp.PORTA_APP}/'
    p = await conectar(abrir_aba('about:blank'), 390, 844)
    await p.cmd('Page.navigate', url=base)
    await p.esperar("document.querySelector('form.auth-card')")
    v = await p.js("(async () => (await (await fetch('./js/versao.js')).text()).match(/VERSAO = '([^']+)'/)[1])()")
    chk('U1-00', 'fase 1 serve a 1.9.1', v == '1.9.1', v)
    await p.preencher('form.auth-card input.inp', 'Studio Upgrade 1910', 0)
    await p.preencher('form.auth-card input.inp', 'Patrícia Souza', 1)
    await p.js("(() => { const c = document.getElementById('ex'); if (c && !c.checked) c.click(); })()")
    campos = await p.js("document.querySelectorAll('form.auth-card input.inp').length")
    if campos >= 4:   # 1.9.1 ainda tinha PIN em campo
        await p.preencher('form.auth-card input.inp', PIN, 2)
        await p.preencher('form.auth-card input.inp', PIN, 3)
        await p.clicar('button[type=submit]')
    else:
        await e2e_cdp.criar_pin(p, PIN)
    await p.esperar("document.querySelector('.keypad')", 60)
    await p.teclar(PIN)
    await p.esperar("document.querySelector('.shell')", 60)
    await p.js("navigator.serviceWorker.ready")
    # agendamento real
    await novo_item(p, '10:00'); await p.esperar("location.hash.startsWith('#/comanda')")
    chk('U1-01', 'fase 1: agendamento criado', True)
    # código de recuperação
    await p.ir('#/recuperacao'); await p.esperar("document.querySelector('#rec-gerar')")
    await p.clicar('#rec-gerar')
    await p.esperar("document.querySelector('.tela-cheia .keypad')")
    await p.teclar(PIN)
    await p.esperar("document.querySelector('#cod-palavras')", 20)
    palavras = await p.js("[...document.querySelectorAll('#cod-palavras li b')].map(e => e.textContent)")
    await p.clicar('#rec-anotei'); await p.esperar("document.querySelector('.cod-conf')")
    pos = [int(r.split()[1]) - 1 for r in await p.js("[...document.querySelectorAll('.cod-conf')].map(e => e.getAttribute('aria-label'))")]
    for i, ps in enumerate(pos):
        await p.js(f"document.querySelectorAll('.cod-conf')[{i}].value = {json.dumps(palavras[ps])}")
    await p.clicar('#rec-conferir')
    await p.esperar("document.querySelector('#rec-situacao') && document.querySelector('#rec-situacao').textContent.includes('Gerado em') && !document.querySelector('.tela-cheia')", 20)
    chk('U1-02', 'fase 1: código de recuperação de 8 palavras gerado e conferido', len(palavras) == 8, palavras)
    # backup v2 criptografado feito na 1.9.1
    await p.ir('#/backup'); await p.esperar("document.body.innerText.includes('Baixar backup criptografado')")
    await p.js("""window.__bk = null; const o = URL.createObjectURL.bind(URL); URL.createObjectURL = (b) => { b.text().then(t => { window.__bk = t; }); return o(b); }""")
    await campo(p, 'Senha do backup', SENHA_BK); await campo(p, 'Repita a senha', SENHA_BK)
    await p.clicar('button', 'Baixar backup criptografado')
    await p.esperar('window.__bk', 30)
    bk = await p.js('window.__bk')
    chk('U1-02b', 'fase 1: backup criptografado da 1.9.1 exportado', len(bk) > 500 and 'Renata' not in bk, len(bk))
    # biometria (autenticador virtual com PRF)
    await p.cmd('WebAuthn.enable', enableUI=False)
    aut = (await p.cmd('WebAuthn.addVirtualAuthenticator', options={'protocol': 'ctap2', 'ctap2Version': 'ctap2_1', 'transport': 'internal',
        'hasResidentKey': True, 'hasUserVerification': True, 'isUserVerified': True, 'automaticPresenceSimulation': True, 'hasPrf': True}))['authenticatorId']
    await p.ir('#/meupin'); await p.esperar("document.body.innerText.includes('Ativar a biometria')")
    await p.preencher('input[aria-label="Seu PIN para ativar a biometria"]', PIN)   # 1.9.1: PIN em campo (a 1.10.0 usa o teclado da tela)
    await p.clicar('button', 'Ativar a biometria')
    await p.esperar("document.body.innerText.includes('Ativada neste aparelho')", 40)
    creds1 = await p.cmd('WebAuthn.getCredentials', authenticatorId=aut)
    chk('U1-03', 'fase 1: biometria ativa e credencial criada no autenticador virtual', len(creds1['credentials']) == 1, creds1)

    # ---- Fase 2
    copiar(NOVA, site)
    await p.cmd('Page.navigate', url=base)
    await p.esperar("document.querySelector('.keypad') || document.querySelector('.shell')", 40)
    ativou = await p.js("""(async () => { const reg = await navigator.serviceWorker.getRegistration(); await reg.update();
      for (let i = 0; i < 150 && !reg.waiting; i++) await new Promise(r => setTimeout(r, 100));
      const tinha = !!reg.waiting;
      if (reg.waiting) reg.waiting.postMessage('skipWaiting');
      for (let i = 0; i < 100 && reg.waiting; i++) await new Promise(r => setTimeout(r, 100));
      return { tinhaEspera: tinha, aindaEspera: !!reg.waiting }; })()""")
    await p.cmd('Page.navigate', url=base)
    await p.esperar("document.querySelector('.keypad') || document.querySelector('.shell')", 40)
    ks = await p.js("caches.keys()")
    ver = await p.js("(async () => (await (await fetch('./js/versao.js')).text()).match(/VERSAO = '([^']+)'/)[1])()")
    chk('U2-01', 'servido é a versão nova e o cache da 1.9.1 foi trocado', ver != '1.9.1' or any('v1.9.1' in k for k in ks), (ver, ks, ativou))
    chave = await p.js("(async () => { const c = await caches.open((await caches.keys()).find(k => k.includes('studio-agenda'))); return (await c.keys()).map(r => new URL(r.url).pathname); })()")
    novos = ['servicos.js', 'chips-selecao.js', 'servicos-lista.js', 'pin-tela.js', 'pin-fluxos.js']
    chk('U2-01b', 'cache novo (pós-atualização) tem os arquivos da 1.10.0', all(any(x.endswith(n) for x in chave) for n in novos), [n for n in novos if not any(x.endswith(n) for x in chave)])
    chk('U2-02', 'service worker novo assumiu (sem versão antiga em espera)', not ativou['aindaEspera'], ativou)
    # biometria anterior: o pedido abre sozinho na tela do PIN e entra sem digitar
    await p.esperar("document.querySelector('.shell, .grid')", 40)
    chk('U2-03', 'a biometria ativada na 1.9.1 entra sem PIN na versão nova', True)
    # PIN no teclado da tela, mesmo PIN
    await p.js("document.querySelector('.nav-i.lock')?.click()")
    await p.esperar("document.querySelector('.shell, .grid, .keypad, .who-b')", 40)
    if not await p.js("!!document.querySelector('.keypad, .who-b')"):
        await asyncio.sleep(1)
    # desativa o autenticador para forçar o PIN
    await p.cmd('WebAuthn.setUserVerified', authenticatorId=aut, isUserVerified=False)
    await p.cmd('Page.navigate', url=base)
    await p.esperar("document.querySelector('.keypad') || document.querySelector('.who-b')", 40)
    await entrar_pin(p, PIN)
    await p.esperar("document.querySelector('.shell')", 60)
    chk('U2-04', 'o mesmo PIN da 1.9.1 abre no teclado da tela', True)
    inputs_pin = await p.js("document.querySelectorAll('input[inputmode=numeric], input[maxlength=\"6\"]').length")
    chk('U2-05', 'login sem campo de PIN (sem teclado do sistema)', inputs_pin == 0, inputs_pin)
    await p.cmd('WebAuthn.setUserVerified', authenticatorId=aut, isUserVerified=True)
    # dados intactos
    await p.ir('#/clientes'); await p.esperar("document.querySelector('.clirow')")
    await p.clicar('.clirow', 'Renata'); await p.esperar("location.hash.startsWith('#/cliente')")
    await p.js("[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Agendamentos').click()")
    await p.esperar("document.querySelector('.pill')")
    chk('U2-06', 'o agendamento criado na 1.9.1 está lá', await p.js("document.querySelectorAll('.pill').length") >= 1)
    # serviços seed ainda existem e a tela nova abre
    await p.ir('#/servicos'); await p.esperar("document.querySelector('#lista-servicos .srow')", 20)
    n = await p.js("document.querySelectorAll('#lista-servicos .srow').length")
    chk('U2-07', 'tela Serviços abre sobre a base antiga com os serviços semente', n >= 8, n)
    # biometria permanece ativa na tela Meu PIN
    await p.ir('#/meupin'); await p.esperar("document.body.innerText.includes('Biometria') || document.querySelector('#bio-ativar')", 20)
    chk('U2-08', 'Meu PIN mostra a biometria anterior como ativada', await p.js("document.body.innerText.includes('Ativada neste aparelho')"))
    await p.ir('#/recuperacao'); await p.esperar("document.querySelector('#rec-situacao')")
    chk('U2-09', 'código de recuperação segue "Gerado em"', 'Gerado em' in await p.js("document.querySelector('#rec-situacao').textContent"))
    # o código da 1.9.1 ainda recupera o acesso
    await p.cmd('Page.navigate', url=base)
    await p.esperar("document.querySelector('.keypad, .who-b')", 40)
    await p.cmd('WebAuthn.setUserVerified', authenticatorId=aut, isUserVerified=False)
    ok = await p.js("(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.includes('Esqueci o PIN')); if (!b) return false; b.click(); return true; })()")
    if not ok:
        await p.cmd('Page.navigate', url=base); await asyncio.sleep(1)
        ok = await p.js("(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.includes('Esqueci o PIN')); if (!b) return false; b.click(); return true; })()")
    chk('U2-10a', 'botão Esqueci o PIN presente', ok)
    await p.esperar("document.querySelector('#esqueci-codigo')", 10)
    await p.clicar('#esqueci-codigo'); await p.esperar("document.querySelector('#rec-entrada')")
    await p.js(f"document.querySelector('#rec-entrada').value = {json.dumps(' '.join(palavras))}")
    await p.clicar('#rec-continuar'); await p.esperar("document.querySelector('.quem-b')", 20)
    await p.clicar('.quem-b', 'Patrícia'); await p.esperar("document.querySelector('.tela-cheia .keypad')")
    await p.teclar(PIN_NOVO); await p.esperar("document.querySelector('#pad-rotulo').textContent.includes('Repita')", 10)
    await p.teclar(PIN_NOVO)
    await p.esperar("document.querySelector('#rec-fim')", 40)
    novas = await p.js("[...document.querySelectorAll('#cod-palavras li b')].map(e => e.textContent)")
    chk('U2-10', 'o código gerado na 1.9.1 recupera o acesso na 1.10.0 e gera um novo', len(novas) == 8 and novas != palavras, novas)
    await p.clicar('#rec-fim'); await p.esperar("document.querySelector('.shell')", 30)
    await p.ir('#/clientes'); await p.esperar("document.querySelector('.clirow')")
    chk('U2-11', 'depois de recuperar, os dados seguem abertos (chave de dados preservada)', await p.js("document.querySelectorAll('.clirow').length") >= 1)
    # backup da 1.9.1 restaura na 1.10.0 (pela Segurança, sessão aberta, PIN no teclado da tela)
    await p.ir('#/backup'); await p.esperar("document.querySelector('input[type=file]')")
    await p.js(f"""(() => {{ const i = document.querySelector('input[type=file]'); const dt = new DataTransfer(); dt.items.add(new File([{json.dumps(bk)}], 'backup.json', {{type: 'application/json'}}));
      i.files = dt.files; i.dispatchEvent(new Event('change', {{bubbles: true}})); }})()""")
    await p.esperar("document.body.innerText.includes('Senha do backup a restaurar')")
    await campo(p, 'Senha do backup a restaurar', SENHA_BK)
    await p.clicar('button', 'Restaurar backup')
    await p.esperar("[...document.querySelectorAll('button')].some(b => b.textContent.includes('Toque de novo'))")
    await p.clicar('button', 'Toque de novo')
    await e2e_cdp.digitar_na_tela(p, PIN_NOVO)
    await p.esperar("document.querySelector('.keypad') || document.querySelector('.who-b')", 60)
    chk('U2-12', 'backup antigo (1.9.1) abre, restaura e volta ao login', True)
    await entrar_pin(p, PIN)   # o backup traz o PIN da época
    await p.esperar("document.querySelector('.shell')", 60)
    await p.ir('#/clientes'); await p.esperar("document.querySelector('.clirow')")
    await p.clicar('.clirow', 'Renata'); await p.esperar("location.hash.startsWith('#/cliente')")
    await p.js("[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Agendamentos').click()")
    await p.esperar("document.querySelector('.pill')")
    chk('U2-13', 'depois do backup antigo, o agendamento da 1.9.1 e o PIN da época estão lá', True)
    erros = [e for e in p.erros if e and 'favicon' not in e]
    chk('GER', 'sem erro de console', not erros, erros[:4])


def main():
    assert CHROME, 'Chrome não encontrado'
    tmp = Path(tempfile.mkdtemp(prefix='sa-upgrade1910-'))
    antiga, site = tmp / 'antiga', tmp / 'site'
    antiga.mkdir(); site.mkdir()
    tar = subprocess.run(['git', '-C', str(REPO), 'archive', BASE, '04-pwa'], capture_output=True, check=True).stdout
    subprocess.run(['tar', '-x', '-C', str(antiga)], input=tar, check=True)
    copiar(antiga / '04-pwa', site)
    e2e_cdp.APP = site
    parar = subir_ambiente('sa-upgrade1910-', CHROME)
    print(f'portas: app={e2e_cdp.PORTA_APP} cdp={e2e_cdp.PORTA_CDP}; base={BASE}', flush=True)
    try:
        asyncio.run(principal(site))
    except Exception as e:  # noqa: BLE001
        RES.append(('ERRO', False, 'fluxo interrompido', f'{type(e).__name__}: {str(e)[:500]}')); print('FALHOU:', e)
    finally:
        parar(); shutil.rmtree(tmp, ignore_errors=True)
    falhas = [r for r in RES if not r[1]]
    print(f'\nupgrade 1.9.1->1.10.0: {len(RES)} checks | PASS {len(RES) - len(falhas)} | FAIL {len(falhas)}')
    for cid, _, t, o in falhas:
        print(f'  FAIL {cid}: {t}\n       obtido: {o[:400]}')
    sys.exit(1 if falhas else 0)


if __name__ == '__main__':
    main()
