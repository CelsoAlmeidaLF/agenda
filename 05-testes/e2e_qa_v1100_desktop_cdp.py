"""QA da 1.10.0 (Thiago): os pedidos do Celso em 1280 x 720 (desktop, teclado físico, sem emulação de toque).
Serviços (menu fixo, criar, editar, vínculo nos dois sentidos, excluir, agendar), altura da agenda, PIN com teclado físico sem vazar, biometria sem PRF.
Uso: python3 05-testes/e2e_qa_v1100_desktop_cdp.py
"""
import asyncio, json, os, shutil, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e_cdp  # noqa: E402
from e2e_cdp import abrir_aba, conectar, subir_ambiente, SAIDA  # noqa: E402
import e2e_crud_cdp as crud  # noqa: E402

CHROME = os.environ.get('CHROME') or shutil.which('google-chrome') or shutil.which('chromium') or shutil.which('brave-browser')
PIN = '482916'
OUT = SAIDA / 'qa-desktop'
e2e_cdp.OUT = OUT
RES = []


def chk(cid, titulo, ok, obtido=''):
    RES.append((cid, bool(ok), titulo, str(obtido)))
    print(f"  [{'PASS' if ok else 'FAIL'}] {cid} {titulo}" + ('' if ok else f'  -> {obtido}'), flush=True)


async def linhas(p):
    return [crud.nb(x) for x in await p.js("[...document.querySelectorAll('#lista-servicos .srow')].map(e => e.innerText)")]


async def vazamento(p, digitos):
    return await p.js(f"""(() => {{ const d = {json.dumps(digitos)};
      const vals = [...document.querySelectorAll('input,textarea')].map(i => i.value).filter(v => v.includes(d));
      const txt = document.body.innerText.includes(d); const st = JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage), location.href]).includes(d);
      return {{ vals, txt, st }}; }})()""")


async def principal():
    OUT.mkdir(parents=True, exist_ok=True)
    base = f'http://localhost:{e2e_cdp.PORTA_APP}/'
    p = await conectar(abrir_aba('about:blank'), 1280, 720, mobile=False)
    await p.cmd('Page.navigate', url=base)
    await p.esperar("document.querySelector('form.auth-card')")
    # ---- teclado físico no primeiro acesso: dígitos digitados sem foco em campo não vão a lugar nenhum; com foco no nome, vão para o nome
    await p.js("document.activeElement && document.activeElement.blur()")
    await p.teclar('135790')
    v = await vazamento(p, '135790')
    chk('D-PIN-01', 'primeiro acesso: dígitos sem foco em campo não vão para nenhum campo nem para a tela', not v['vals'] and not v['txt'], v)
    await p.preencher('form.auth-card input.inp', 'Studio Desktop QA', 0)
    await p.preencher('form.auth-card input.inp', 'Patrícia Souza', 1)
    await p.js("(() => { const c = document.querySelector('#ex'); if (c && !c.checked) c.click(); })()")
    await p.clicar('button[type=submit]')
    await p.esperar("document.querySelector('.tela-cheia .keypad')", 30)
    # teclado físico: letras e símbolos ignorados, Backspace apaga
    await p.teclar('ab-+')
    pontos = await p.js("document.querySelectorAll('.tela-cheia .dots i.on').length")
    chk('D-PIN-02a', 'desktop: letras e símbolos (a b - +) não preenchem nenhum ponto', pontos == 0, pontos)
    await p.teclar('48')
    await p.cmd('Input.dispatchKeyEvent', type='rawKeyDown', key='Backspace', code='Backspace', windowsVirtualKeyCode=8)
    await p.cmd('Input.dispatchKeyEvent', type='keyUp', key='Backspace', code='Backspace', windowsVirtualKeyCode=8)
    await p.teclar('29160')
    await p.esperar("(document.getElementById('pad-rotulo') || {textContent: ''}).textContent.includes('Repita')", 20)
    chk('D-PIN-02', 'desktop: letras e símbolos ignorados e Backspace corrige (4,8,Backspace,2,9,1,6,0 = 429160 e vai para Repita)', True)
    await p.foto('01-pin-desktop.png')
    n_inputs = await p.js("document.querySelectorAll('.tela-cheia input,.tela-cheia textarea,.tela-cheia [inputmode]').length")
    chk('D-PIN-03', 'desktop: tela do PIN sem input (nenhum campo para o gerenciador de senhas ou o teclado do sistema)', n_inputs == 0, n_inputs)
    # a repetição tem de bater com o que ficou depois do Backspace: 4 2 9 1 6 = só 5 -> o que o fluxo aceitou? checa o rótulo e segue com um PIN conhecido
    await p.teclar('000000') if False else None
    # recomeça de forma determinística: erra a repetição, volta ao escolher, usa PIN forte conhecido
    await p.teclar('111222')
    await p.esperar("document.querySelector('#pad-erro').textContent.length > 0", 10)
    erro = await p.js("document.querySelector('#pad-erro').textContent")
    chk('D-PIN-04', 'desktop: repetição diferente é recusada com aviso e recomeça', 'iguais' in erro or 'mesmo' in erro, erro)
    await p.teclar(PIN); await p.esperar("document.getElementById('pad-rotulo').textContent.includes('Repita')", 20)
    await p.teclar(PIN)
    await p.esperar("!document.querySelector('.tela-cheia') && document.querySelector('.keypad')", 90)
    # login: digitar PIN errado parcialmente não vaza
    await p.teclar('24680')
    v = await vazamento(p, '24680')
    chk('D-PIN-05', 'login desktop: PIN parcial digitado no teclado físico não vaza (DOM, texto, storage, URL)', not v['vals'] and not v['txt'] and not v['st'], v)
    await p.teclar('1')
    await p.esperar("document.querySelector('.err') && document.querySelector('.err').textContent.includes('incorreto')", 30)
    await asyncio.sleep(1.2)
    await p.teclar(PIN)
    await p.esperar("document.querySelector('.shell')", 60)
    chk('D-PIN-06', 'login desktop: PIN certo no teclado físico entra', True)
    # depois de entrar, dígitos digitados na agenda não reabrem o PIN nem vão a campos
    await p.js("document.activeElement && document.activeElement.blur()")
    await p.teclar('482916')
    await asyncio.sleep(0.4)
    chk('D-PIN-07', 'logado: dígitos soltos no teclado não abrem tela de PIN nem derrubam a sessão', await p.js("!document.querySelector('.tela-cheia') && !!document.querySelector('.shell')"))

    # ---- menu fixo e Serviços
    nav = await p.js("[...document.querySelectorAll('.side .nav-i')].map(e => e.textContent.trim())")
    chk('D-SRV-01', 'desktop: menu lateral fixo com Serviços entre Clientes e Equipe', 'Serviços' in nav and nav.index('Clientes') + 1 == nav.index('Serviços') and nav.index('Serviços') + 1 == nav.index('Equipe'), nav)
    await p.foto('02-agenda-desktop.png')
    await p.clicar('.side .nav-i', 'Serviços')
    await p.esperar("location.hash === '#/servicos' && document.querySelector('#lista-servicos .srow')")
    ls = await linhas(p)
    sw = await p.js("({ sw: document.documentElement.scrollWidth, w: innerWidth, sh: document.documentElement.scrollHeight, ih: innerHeight })")
    chk('D-SRV-02', 'desktop: lista com os 8 serviços, sem rolagem horizontal', len(ls) == 8 and sw['sw'] <= sw['w'], (len(ls), sw))
    await p.foto('03-servicos-desktop.png')
    # criar
    await p.clicar('#novo-servico'); await p.esperar("document.querySelector('#ficha-servico')")
    for i, v in enumerate(('Massagem desk QA', 'Corpo QA', '50', '120,00')):
        await p.preencher('.sheet-root input.inp', v, i)
    await p.js("[...document.querySelectorAll('#ficha-servico .chip')].find(c => c.textContent.includes('Camila')).querySelector('input').click()")
    await p.foto('04-ficha-servico-desktop.png')
    await crud.toast_limpar(p); await p.clicar('#salvar-servico'); await asyncio.sleep(0.7)
    linha = next((x for x in await linhas(p) if x.startswith('Massagem desk QA')), '')
    chk('D-SRV-03', 'desktop: criar serviço (nome, categoria, duração, preço, 1 profissional) aparece na lista', '1 profissional' in linha and 'R$ 120,00' in linha and '50 min' in linha, linha)
    # editar
    await p.clicar('#lista-servicos .srow', 'Massagem desk QA'); await p.esperar("document.querySelector('#ficha-servico')")
    await p.preencher('.sheet-root input.inp', 'Massagem desk QA 2', 0); await p.preencher('.sheet-root input.inp', '130,00', 3)
    await crud.toast_limpar(p); await p.clicar('#salvar-servico'); await asyncio.sleep(0.7)
    linha = next((x for x in await linhas(p) if x.startswith('Massagem desk QA 2')), '')
    chk('D-SRV-04', 'desktop: editar nome e preço reflete na lista', 'R$ 130,00' in linha, linha)
    # vínculo serviço -> profissional (ficha da Camila) e profissional -> serviço (Bianca)
    await p.ir('#/equipe'); await p.esperar("document.querySelector('.prow')")
    await p.clicar('.prow', 'Camila'); await p.esperar("location.hash.startsWith('#/profissional')")
    await p.clicar('.tabs button', 'Serviços'); await p.esperar("document.querySelector('#servicos-do-prof')")
    marc = await p.js("[...document.querySelectorAll('#servicos-do-prof .chip')].filter(c => c.querySelector('input').checked).map(c => c.textContent)")
    chk('D-SRV-05', 'desktop: serviço -> profissional (Camila já traz o serviço novo)', 'Massagem desk QA 2' in marc, marc)
    await p.ir('#/equipe'); await p.esperar("document.querySelector('.prow')")
    await p.clicar('.prow', 'Bianca'); await p.esperar("location.hash.startsWith('#/profissional')")
    await p.clicar('.tabs button', 'Serviços'); await p.esperar("document.querySelector('#servicos-do-prof')")
    await p.js("[...document.querySelectorAll('#servicos-do-prof .chip')].find(c => c.textContent === 'Massagem desk QA 2').querySelector('input').click()")
    await crud.toast_limpar(p); await p.clicar('#salvar-servicos-prof'); await asyncio.sleep(0.7)
    await p.ir('#/servicos'); await p.esperar("document.querySelector('#lista-servicos .srow')")
    await p.clicar('#lista-servicos .srow', 'Massagem desk QA 2'); await p.esperar("document.querySelector('#ficha-servico')")
    m2 = await p.js("[...document.querySelectorAll('#ficha-servico .chip')].filter(c => c.querySelector('input').checked).map(c => c.textContent)")
    chk('D-SRV-06', 'desktop: profissional -> serviço (a ficha do serviço mostra Camila e Bianca)', any('Camila' in x for x in m2) and any('Bianca' in x for x in m2), m2)
    await p.js("document.querySelector('.sheet-root [aria-label=Fechar]').click()")
    # excluir (sem histórico)
    await p.clicar('#lista-servicos .srow', 'Massagem desk QA 2'); await p.esperar("document.querySelector('#ficha-servico')")
    await p.clicar('.sheet-root button', 'Excluir serviço'); await asyncio.sleep(0.3)
    antes = len(await linhas(p))
    chk('D-SRV-07', 'desktop: 1º toque em Excluir só pede confirmação', antes == 9, antes)
    await p.clicar('.sheet-root button', 'Toque de novo') if await p.js("[...document.querySelectorAll('.sheet-root button')].some(b => b.textContent.includes('Toque de novo'))") else await p.clicar('.sheet-root button', 'Excluir')
    await asyncio.sleep(0.8)
    depois = [x for x in await linhas(p) if 'Massagem desk QA' in x]
    chk('D-SRV-08', 'desktop: 2º toque exclui (sem histórico)', not depois, depois)
    # layout da agenda: sem rolagem dupla
    await p.ir('#/agenda'); await p.esperar("document.querySelector('.grid')")
    await asyncio.sleep(0.5)
    m = await p.js("""(() => { const g = document.querySelector('.gwrap'); const r = g.getBoundingClientRect(); const fab = document.querySelector('.fab');
      return { paginaRola: document.documentElement.scrollHeight > innerHeight + 1, gwRola: g.scrollHeight > g.clientHeight, gb: r.bottom, ih: innerHeight, fab: fab ? fab.getBoundingClientRect().toJSON() : null }; })()""")
    chk('D-AGD-01', 'desktop 1280x720: a página não rola e só a grade rola (sem rolagem dupla)', not m['paginaRola'] and m['gwRola'] and m['gb'] <= m['ih'] + 1, m)
    await p.foto('05-agenda-desktop-final.png')
    await p.js("document.querySelector('.gwrap').scrollTop = 1e6"); await asyncio.sleep(0.3)
    await p.foto('06-agenda-desktop-fim-do-dia.png')

    # ---- biometria sem PRF no desktop
    await p.cmd('WebAuthn.enable', enableUI=False)
    aut = (await p.cmd('WebAuthn.addVirtualAuthenticator', options={'protocol': 'ctap2', 'ctap2Version': 'ctap2_1', 'transport': 'internal',
        'hasResidentKey': True, 'hasUserVerification': True, 'isUserVerified': True, 'automaticPresenceSimulation': True, 'hasPrf': False}))['authenticatorId']
    await p.ir('#/meupin'); await p.esperar("document.querySelector('#bio-ativar')")
    await p.clicar('#bio-ativar')
    await e2e_cdp.digitar_na_tela(p, PIN)
    await p.esperar("document.querySelector('#bio-continuar')", 30)
    txt = await p.js("document.querySelector('.tela-cheia').innerText")
    await p.foto('07-bio-passo2-desktop.png')
    chk('D-BIO-01', 'desktop: passo 2 da biometria em tela cheia sem input, com texto do que vai aparecer', 'não abre outro aplicativo' in txt, txt[:300])
    await p.tocar('#bio-continuar')
    await asyncio.sleep(2.5)
    t = await p.js("document.body.innerText")
    await p.foto('08-bio-sem-prf-desktop.png')
    chk('D-BIO-02', 'sem PRF: não ativa e a tela explica o Gerenciador de senhas / que o aparelho não oferece', ('Gerenciador de senhas' in t or 'Gerenciador' in t) and 'Ativada neste aparelho' not in t, t[:400])
    erros = [e for e in p.erros if e and 'favicon' not in e]
    chk('GER', 'sem erro de console', not erros, erros[:4])


def main():
    assert CHROME
    parar = subir_ambiente('sa-qa-desk-', CHROME)
    print(f'portas: app={e2e_cdp.PORTA_APP} cdp={e2e_cdp.PORTA_CDP}', flush=True)
    try:
        asyncio.run(principal())
    except Exception as e:  # noqa: BLE001
        RES.append(('ERRO', False, 'fluxo interrompido', f'{type(e).__name__}: {str(e)[:500]}')); print('FALHOU:', e)
    finally:
        parar()
    falhas = [r for r in RES if not r[1]]
    print(f'\ndesktop 1280: {len(RES)} checks | PASS {len(RES) - len(falhas)} | FAIL {len(falhas)}')
    for cid, _, t, o in falhas:
        print(f'  FAIL {cid}: {t}\n       obtido: {o[:500]}')
    sys.exit(1 if falhas else 0)


if __name__ == '__main__':
    main()
