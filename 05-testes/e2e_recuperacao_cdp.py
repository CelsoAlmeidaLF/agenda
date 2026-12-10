"""E2E da recuperação do PIN por 8 palavras (RN-75, ADR-010): lembrete ao gestor, gerar e conferir o código em TELA CHEIA, PDF, "Esqueci o PIN" por código em etapas (tela cheia, câmera, Esc/Voltar do aparelho),
PIN antigo cai, código usado deixa de valer, olho nos campos de senha, 360 px e CSP ativa. Também prova o teto de colunas do xlsx forjado.

Uso: python3 05-testes/e2e_recuperacao_cdp.py   (portas livres; capturas em 05-testes/saida/recuperacao)
Cada check vira PASS/FAIL; o processo sai com 1 se algum falhar.
"""
import asyncio, json, os, shutil, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e_cdp  # noqa: E402
from e2e_cdp import abrir_aba, conectar, subir_ambiente, SAIDA  # noqa: E402

CHROME = os.environ.get('CHROME') or shutil.which('google-chrome') or shutil.which('chromium') or shutil.which('brave-browser')
PIN = '482916'
PIN_NOVO = '975310'
OUT = SAIDA / 'recuperacao'
e2e_cdp.OUT = OUT
RES = []


def chk(cid, titulo, ok, obtido=''):
    RES.append((cid, bool(ok), titulo, str(obtido)))
    print(f"  [{'PASS' if ok else 'FAIL'}] {cid} {titulo}" + ('' if ok else f'  -> {obtido}'), flush=True)


async def texto_aviso(p, t=6.0):
    fim = asyncio.get_event_loop().time() + t
    while asyncio.get_event_loop().time() < fim:
        x = await p.js("[...document.querySelectorAll('.toast, .err')].map(e => e.textContent).filter(Boolean).join(' | ')")
        if x:
            return x
        await asyncio.sleep(0.1)
    return ''


async def pin_rotulado(p, rotulo, valor):
    ok = await p.js(f"""(() => {{ const e = [...document.querySelectorAll('input.pw-inp')].find(x => (x.getAttribute('aria-label') || '').includes({json.dumps(rotulo)})); if (!e) return false;
      e.focus(); e.value = {json.dumps(valor)}; e.dispatchEvent(new Event('input', {{bubbles: true}})); return true; }})()""")
    assert ok, f'campo de PIN não encontrado: {rotulo}'


async def clicar_texto(p, seletor, texto):
    ok = await p.js(f"(() => {{ const b = [...document.querySelectorAll({json.dumps(seletor)})].find(e => e.textContent.includes({json.dumps(texto)})); if (!b) return false; b.click(); return true; }})()")
    assert ok, f'não achei {seletor} com "{texto}"'


async def entrar(p, pin):
    await p.esperar("document.querySelector('.keypad') || document.querySelector('.who-b')", 40)
    if await p.js("!!document.querySelector('.who-b')"):
        await p.clicar('.who-b', 'Patrícia')
    await p.esperar("document.querySelector('.keypad')", 40)
    await p.teclar(pin)


async def foto(p, nome):
    await p.js("document.querySelectorAll('.toast').forEach(e => e.remove())")  # o aviso do cadastro inicial não entra na captura
    await p.foto(nome)


async def sem_rolagem(p, cid, titulo):
    info = await p.js("({ sw: document.documentElement.scrollWidth, w: innerWidth, t: (document.querySelector('.tela-cheia') || document.body).scrollWidth, tw: (document.querySelector('.tela-cheia') || document.body).clientWidth })")
    chk(cid, f'sem rolagem horizontal: {titulo}', info['sw'] <= info['w'] and info['t'] <= info['tw'], info)


async def principal():
    OUT.mkdir(parents=True, exist_ok=True)
    base = f'http://localhost:{e2e_cdp.PORTA_APP}/'
    p = await conectar(abrir_aba('about:blank'), 360, 740)
    await p.cmd('Page.navigate', url=base)
    await p.esperar("document.querySelector('form.auth-card')")
    await p.preencher('form.auth-card input.inp', 'Studio Recuperacao QA', 0)
    await p.preencher('form.auth-card input.inp', 'Patrícia Souza', 1)
    await e2e_cdp.criar_pin(p, PIN)
    await entrar(p, PIN)
    await p.esperar("document.querySelector('.shell')", 60)

    # ---- lembrete ao gestor que ainda não gerou (migração de quem já usava o app)
    await p.ir('#/agenda')
    await p.esperar("document.querySelector('.shell')")
    await asyncio.sleep(0.5)
    chk('REC-01', 'gestor sem código vê o lembrete na Agenda', await p.js("!!document.querySelector('#lembrete-recuperacao')"))

    # ---- gerar o código: tela cheia (sem rota), PIN no teclado, anotar, conferir
    await p.ir('#/recuperacao')
    await p.esperar("document.querySelector('#rec-gerar')")
    chk('REC-02', 'a tela mostra "Ainda não gerado"', 'Ainda não gerado' in await p.js("document.querySelector('#rec-situacao').textContent"))
    await p.js("window.__pdf = null; const o = URL.createObjectURL.bind(URL); URL.createObjectURL = (b) => { b.arrayBuffer().then(x => { window.__pdf = new TextDecoder('latin1').decode(new Uint8Array(x)); }); return o(b); }")
    await p.clicar('#rec-gerar')
    await p.esperar("document.querySelector('.tela-cheia .keypad')")
    chk('REC-20', 'gerar abre TELA CHEIA (dialog modal, app de fundo inert), não folha', await p.js("""(() => { const t = document.querySelector('.tela-cheia'); return !!t && t.getAttribute('role') === 'dialog' && t.getAttribute('aria-modal') === 'true'
      && document.getElementById('app').hasAttribute('inert') && !document.querySelector('.sheet-root') && t.querySelector('.auth-card.pin') !== null && t.contains(document.activeElement); })()"""))
    await foto(p, '00-gerar-pin.png')
    chk('REC-21', 'abrir a tela não muda a rota nem o histórico visível (hash segue #/recuperacao)', await p.js("location.hash === '#/recuperacao'"))
    await p.teclar('000001')
    await p.esperar("document.querySelector('#pad-erro').textContent.includes('PIN incorreto')", 20)
    chk('REC-03', 'PIN errado não mostra o código', not await p.js("!!document.querySelector('#cod-palavras')"))
    await asyncio.sleep(1)
    await p.teclar(PIN)
    await p.esperar("document.querySelector('#cod-palavras')", 20)
    palavras = await p.js("[...document.querySelectorAll('#cod-palavras li b')].map(e => e.textContent)")
    chk('REC-04', 'o código tem 8 palavras numeradas', len(palavras) == 8 and all(palavras), palavras)
    await sem_rolagem(p, 'REC-22a', 'código, 360 px')
    await foto(p, '01-anote-o-codigo.png')
    # Esc e o Voltar do Android não fecham a etapa em que o código está na tela
    await p.cmd('Input.dispatchKeyEvent', type='rawKeyDown', key='Escape', code='Escape', windowsVirtualKeyCode=27)
    await p.cmd('Input.dispatchKeyEvent', type='keyUp', key='Escape', code='Escape', windowsVirtualKeyCode=27)
    await p.js("history.back()"); await asyncio.sleep(0.5)
    chk('REC-23', 'Esc e o Voltar do aparelho não fecham a etapa que mostra o código', await p.js("!!document.querySelector('#cod-palavras') && location.hash === '#/recuperacao'"))
    await p.clicar('#cod-pdf')
    await p.esperar('window.__pdf', 10)
    pdf = await p.js('window.__pdf')
    chk('REC-06', 'o PDF tem as 8 palavras, o hash SHA-256 e o QR Code', pdf.startswith('%PDF-') and all(w in pdf for w in palavras) and 'SHA-256:' in pdf and 're f' in pdf, pdf[:60])
    await p.clicar('#rec-anotei')
    await p.esperar("document.querySelector('.cod-conf')")
    await sem_rolagem(p, 'REC-22b', 'conferência, 360 px')
    await foto(p, '02-confira-3-palavras.png')
    chk('REC-24', 'na conferência o código NÃO está na tela', not await p.js("!!document.querySelector('#cod-palavras')") and not await p.js(f"document.body.innerText.includes({json.dumps(palavras[0] + ' ' + palavras[1])})"))
    rotulos = await p.js("[...document.querySelectorAll('.cod-conf')].map(e => e.getAttribute('aria-label'))")
    pos = [int(r.split()[1]) - 1 for r in rotulos]
    await p.js("document.querySelectorAll('.cod-conf')[0].value = 'zzzzzz'")
    await p.clicar('#rec-conferir')
    await p.esperar("document.querySelector('#rec-erro').textContent.includes('não conferem')", 20)
    chk('REC-07', 'palavra errada na conferência não ativa o código', True)
    # Voltar do aparelho na conferência volta ao código (não fecha, não reabre nada à parte)
    await p.js("history.back()")
    await p.esperar("document.querySelector('#cod-palavras')", 5)
    chk('REC-25', 'Voltar do aparelho na conferência volta a "Anote o código" (tela segue aberta)', True)
    await p.clicar('#rec-anotei')
    await p.esperar("document.querySelector('.cod-conf')")
    for i, ps in enumerate(pos):
        await p.js(f"document.querySelectorAll('.cod-conf')[{i}].value = {json.dumps(palavras[ps])}")
    await p.clicar('#rec-conferir')
    await p.esperar("document.querySelector('#rec-situacao') && document.querySelector('#rec-situacao').textContent.includes('Gerado em') && !document.querySelector('.tela-cheia')", 20)
    chk('REC-08', 'conferido, a tela fecha e o código fica ativo ("Gerado em")', True)
    chk('REC-26', 'ao fechar: fundo sem inert, nada do código no DOM, hash sem segredo', await p.js(f"!document.getElementById('app').hasAttribute('inert') && !document.body.innerText.includes({json.dumps(palavras[0] + ' ' + palavras[1])}) && !location.href.includes({json.dumps(palavras[0])})"))
    # Forward/back do histórico depois de fechar não reabre nada
    await p.js("history.forward()"); await asyncio.sleep(0.4)
    await p.js("history.back()"); await asyncio.sleep(0.4); await p.js("history.forward()"); await asyncio.sleep(0.4)
    chk('REC-27', 'back/forward do histórico não reabre etapa nenhuma', await p.js("!document.querySelector('.tela-cheia')"))

    # ---- gerar de novo e cancelar (rota muda por fora: a tela some e o pendente é descartado)
    await p.clicar('#rec-gerar')
    await p.esperar("document.querySelector('.tela-cheia .keypad')")
    await p.teclar(PIN)
    await p.esperar("document.querySelector('#cod-palavras')", 20)
    await p.js("location.hash = '#/agenda'")
    await p.esperar("!document.querySelector('.tela-cheia')", 5)
    chk('REC-28', 'trocar de rota com o código na tela fecha a tela e apaga o código', await p.js("!document.querySelector('#cod-palavras') && !document.getElementById('app').hasAttribute('inert')"))
    await p.ir('#/recuperacao')
    await p.esperar("document.querySelector('#rec-gerar')")

    # ---- Esqueci o PIN: tela cheia com as saídas
    await p.cmd('Page.navigate', url=base)
    await p.esperar("document.querySelector('.keypad') || document.querySelector('.who-b')", 40)
    await clicar_texto(p, 'button', 'Esqueci o PIN')
    await p.esperar("document.querySelector('#esqueci-codigo')")
    chk('REC-29', 'Esqueci o PIN é tela cheia no cartão da tela do PIN (mesma largura), app de fundo inert', await p.js("""(() => { const t = document.querySelector('.tela-cheia'); const c = t.querySelector('.auth-card'); const larg = c.getBoundingClientRect().width;
      return !document.querySelector('.sheet-root') && document.getElementById('app').hasAttribute('inert') && t.getAttribute('role') === 'dialog' && getComputedStyle(c).maxWidth === '440px' && larg <= 360; })()"""))
    await sem_rolagem(p, 'REC-30a', 'Esqueci o PIN, 360 px')
    await foto(p, '03-esqueci-o-pin.png')
    await p.js("(() => { const t = document.querySelector('.tela-cheia'); t.scrollTop = t.scrollHeight; })()")
    await foto(p, '03b-esqueci-o-pin-fim.png')
    await p.js("document.querySelector('.tela-cheia').scrollTop = 0")
    await p.cmd('Emulation.setDeviceMetricsOverride', width=1280, height=800, deviceScaleFactor=1, mobile=False)
    await asyncio.sleep(0.3)
    await sem_rolagem(p, 'REC-30c', 'Esqueci o PIN, desktop 1280 px')
    chk('REC-43', 'no desktop o cartão tem a mesma largura da tela do PIN (440 px)', await p.js("Math.round(document.querySelector('.tela-cheia .auth-card').getBoundingClientRect().width) === 440"))
    await foto(p, '03c-esqueci-o-pin-desktop.png')
    await p.cmd('Emulation.setDeviceMetricsOverride', width=360, height=740, deviceScaleFactor=1, mobile=True)
    await asyncio.sleep(0.3)
    blocos = await p.js("[...document.querySelectorAll('.tela-cheia .opc h2')].map(e => e.textContent)")
    chk('REC-31', 'as 4 saídas em blocos: código, gestor, backup e apagar (destacado como perigo)', len(blocos) == 4 and await p.js("!!document.querySelector('.opc.perigo #esqueci-apagar')"), blocos)
    await p.clicar('.tela-cheia .voltar')
    await p.esperar("!document.querySelector('.tela-cheia')", 5)
    chk('REC-32', 'Voltar para o PIN fecha a tela, devolve o foco ao botão e tira o inert', await p.js("!document.getElementById('app').hasAttribute('inert') && document.activeElement && document.activeElement.id === 'esqueci-pin'"))
    # subtela de confirmação de apagar tudo: abre e volta
    await p.clicar('#esqueci-pin')
    await p.esperar("document.querySelector('#esqueci-apagar')")
    await p.clicar('#esqueci-apagar')
    await p.esperar("document.querySelector('.auth-card.perigo')")
    await sem_rolagem(p, 'REC-30b', 'apagar tudo, 360 px')
    await foto(p, '04-apagar-tudo-confirmacao.png')
    await p.js("history.back()")
    await p.esperar("document.querySelector('#esqueci-codigo')", 5)
    chk('REC-33', 'Voltar do aparelho na confirmação de apagar volta à lista de saídas (nada é apagado)', True)

    # ---- recuperar com o código: câmera encerrada ao voltar
    await p.js("""window.BarcodeDetector = class { async detect() { return window.__lido ? [{ rawValue: window.__lido }] : []; } };
      const md = navigator.mediaDevices; md.getUserMedia = async () => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
        setInterval(() => { g.fillStyle = '#' + Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0'); g.fillRect(0, 0, 64, 64); }, 40);
        window.__stream = c.captureStream(15); return window.__stream; }""")
    await p.clicar('#esqueci-codigo')
    await p.esperar("document.querySelector('#rec-entrada')")
    chk('REC-34', 'a etapa do código tem texto, PDF/foto e câmera', await p.js("!!document.querySelector('#rec-escolher') && !!document.querySelector('#rec-camera')"))
    await sem_rolagem(p, 'REC-35a', 'código, 360 px')
    await foto(p, '05-recuperar-codigo.png')
    await p.clicar('#rec-camera')
    await p.esperar("window.__stream && document.querySelector('#rec-cam:not([hidden])')", 10)
    chk('REC-36', 'a câmera liga na etapa do código', await p.js("window.__stream.getTracks().every(t => t.readyState === 'live')"))
    await foto(p, '06-camera.png')
    await p.clicar('.tela-cheia .voltar')
    await asyncio.sleep(0.4)
    chk('REC-37', 'Voltar encerra a câmera (trilhas ended)', await p.js("window.__stream.getTracks().every(t => t.readyState === 'ended')"))
    # B-12 (QA 1.9.1): sair da etapa com o getUserMedia ainda pendente (prompt de permissão aberto) não pode deixar a câmera ligada
    await p.js("""window.__gum0 = navigator.mediaDevices.getUserMedia; window.__stream = null;
      navigator.mediaDevices.getUserMedia = () => new Promise((res) => setTimeout(() => res(window.__gum0()), 1200));""")
    await p.clicar('#esqueci-codigo')
    await p.esperar("document.querySelector('#rec-camera')")
    await p.clicar('#rec-camera')
    await asyncio.sleep(0.3)
    await p.clicar('.tela-cheia .voltar')  # sai com a permissão ainda pendente
    await p.esperar("window.__stream", 10)  # a trilha chega depois da saída
    await asyncio.sleep(0.5)
    chk('REC-37b', 'B-12: a trilha que chega depois da saída é encerrada (câmera desligada)', await p.js("window.__stream.getTracks().every(t => t.readyState === 'ended') && !document.querySelector('video')"))
    await p.js("navigator.mediaDevices.getUserMedia = window.__gum0")
    # câmera lê o QR: continua e encerra a câmera
    await p.clicar('#esqueci-codigo')
    await p.esperar("document.querySelector('#rec-camera')")
    await p.js(f"window.__lido = {json.dumps(' '.join(palavras))}")
    await p.clicar('#rec-camera')
    await p.esperar("document.querySelector('.quem-b')", 15)
    chk('REC-38', 'ao ler o QR a câmera é encerrada e a etapa avança (escolha do gestor)', await p.js("window.__stream.getTracks().every(t => t.readyState === 'ended')"))
    await p.js("window.__lido = null")
    await sem_rolagem(p, 'REC-35b', 'gestor, 360 px')
    await foto(p, '07-escolha-do-gestor.png')
    # fecha pelo Voltar do aparelho até sair: o código digitado/lido não pode ficar no DOM
    await p.js("history.back()")
    await p.esperar("document.querySelector('#rec-entrada')", 5)
    await p.clicar('.tela-cheia .voltar')
    await p.esperar("document.querySelector('#esqueci-codigo')", 5)
    await p.clicar('.tela-cheia .voltar')
    await p.esperar("!document.querySelector('.tela-cheia')", 5)
    chk('REC-39', 'ao sair, o código lido não fica no DOM, no storage nem na URL', await p.js(f"!document.body.innerText.includes({json.dumps(palavras[0] + ' ' + palavras[1])}) && ![...document.querySelectorAll('textarea,input')].some(e => e.value.includes({json.dumps(palavras[0])})) && !JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage), location.href]).includes({json.dumps(palavras[0])})"))

    # ---- recuperar: código errado volta à etapa do código com a mensagem
    await p.clicar('#esqueci-pin')
    await p.esperar("document.querySelector('#esqueci-codigo')")
    await p.clicar('#esqueci-codigo')
    await p.esperar("document.querySelector('#rec-entrada')")
    await p.clicar('#rec-continuar')
    chk('REC-40', 'código vazio é recusado na etapa do código', await texto_aviso(p) != '')
    await p.js("document.querySelector('#rec-entrada').value = 'abacate abaixo abalar abater abduzir abelha aberto abismo'")
    await p.clicar('#rec-continuar')
    await p.esperar("document.querySelector('.quem-b')")
    await p.clicar('.quem-b', 'Patrícia')
    await p.esperar("document.querySelector('.tela-cheia .keypad')")
    await sem_rolagem(p, 'REC-35c', 'PIN novo, 360 px')
    await foto(p, '08-pin-novo.png')
    await p.teclar(PIN_NOVO); await p.teclar(PIN_NOVO)
    await p.esperar("document.querySelector('#rec-entrada') && document.querySelector('#rec-erro').textContent.includes('Código incorreto')", 30)
    chk('REC-10', 'código errado é recusado com as tentativas restantes e volta à etapa do código', True)
    await asyncio.sleep(1)
    await p.js(f"document.querySelector('#rec-entrada').value = {json.dumps(' '.join(palavras).upper())}")
    await p.clicar('#rec-continuar')
    await p.esperar("document.querySelector('.quem-b')")
    await p.clicar('.quem-b', 'Patrícia')
    await p.esperar("document.querySelector('.tela-cheia .keypad')")
    await p.teclar('123456')
    await p.esperar("document.querySelector('#pad-erro').textContent.includes('sequências')", 10)
    chk('REC-11', 'PIN novo fraco é recusado', True)
    await p.teclar(PIN_NOVO)
    await p.esperar("document.querySelector('#pad-rotulo').textContent.includes('Repita')", 5)
    await p.teclar('111222')
    await p.esperar("document.querySelector('#pad-erro').textContent.includes('não são iguais')", 10)
    chk('REC-41', 'os dois PINs diferentes são recusados e o teclado recomeça', await p.js("document.querySelector('#pad-rotulo').textContent.includes('Escolha')"))
    await p.teclar(PIN_NOVO); await p.teclar(PIN_NOVO)
    await p.esperar("document.querySelector('#rec-fim')", 30)
    novas = await p.js("[...document.querySelectorAll('#cod-palavras li b')].map(e => e.textContent)")
    chk('REC-12', 'depois de recuperar mostra o código NOVO (diferente do usado)', len(novas) == 8 and novas != palavras, novas)
    await sem_rolagem(p, 'REC-35d', 'Anote o código novo, 360 px')
    await foto(p, '09-anote-o-codigo-novo.png')
    await p.cmd('Input.dispatchKeyEvent', type='rawKeyDown', key='Escape', code='Escape', windowsVirtualKeyCode=27)
    await p.cmd('Input.dispatchKeyEvent', type='keyUp', key='Escape', code='Escape', windowsVirtualKeyCode=27)
    await p.js("history.back()"); await asyncio.sleep(0.5)
    await p.js("document.querySelector('.tela-cheia').dispatchEvent(new MouseEvent('click', {bubbles: true}))")
    chk('REC-42', '"Anote o código novo" não fecha por Esc, Voltar do aparelho nem clique fora', await p.js("!!document.querySelector('#rec-fim') && !!document.querySelector('#cod-palavras')"))
    await p.clicar('#rec-fim')
    await p.esperar("document.querySelector('.shell')", 30)
    chk('REC-13', 'o gestor entra no app com o PIN novo', await p.js("!document.querySelector('.tela-cheia') && !document.getElementById('app').hasAttribute('inert')"))

    # ---- PIN antigo cai; PIN novo vale
    await p.cmd('Page.navigate', url=base)
    await entrar(p, PIN)
    await p.esperar("(document.querySelector('.err')||{}).textContent?.includes('PIN incorreto')", 20)
    t = await texto_aviso(p)
    chk('REC-14', 'o PIN antigo não abre mais', 'PIN incorreto' in t, t)
    await p.cmd('Page.navigate', url=base)
    await entrar(p, PIN_NOVO)
    await p.esperar("document.querySelector('.shell')", 40)
    chk('REC-15', 'o PIN novo abre', True)

    # ---- código usado deixa de valer
    await p.cmd('Page.navigate', url=base)
    await p.esperar("document.querySelector('.keypad') || document.querySelector('.who-b')", 40)
    await clicar_texto(p, 'button', 'Esqueci o PIN')
    await p.esperar("document.querySelector('#esqueci-codigo')")
    await p.clicar('#esqueci-codigo')
    await p.esperar("document.querySelector('#rec-entrada')")
    await p.js(f"document.querySelector('#rec-entrada').value = {json.dumps(' '.join(palavras))}")
    await p.clicar('#rec-continuar')
    await p.esperar("document.querySelector('.quem-b')")
    await p.clicar('.quem-b', 'Patrícia')
    await p.esperar("document.querySelector('.tela-cheia .keypad')")
    await p.teclar('864209'); await p.teclar('864209')
    await p.esperar("document.querySelector('#rec-entrada') && document.querySelector('#rec-erro').textContent.includes('Código incorreto')", 30)
    chk('REC-16', 'o código já usado não vale mais', True)

    # ---- sem rolagem horizontal e sem vazamento no armazenamento
    await p.cmd('Page.navigate', url=base)
    await entrar(p, PIN_NOVO)
    await p.esperar("document.querySelector('.shell')", 40)
    await p.ir('#/recuperacao')
    await p.esperar("document.querySelector('#rec-situacao')")
    campos = await p.js("document.querySelectorAll('.pw-eye, input[type=password], input[inputmode=numeric]').length")
    chk('REC-05', '"Remover o código" (1.10.0) não tem campo de PIN: o PIN vem pelo teclado da tela', campos == 0, campos)
    await p.clicar('button', 'Remover o código de recuperação')
    await p.esperar("[...document.querySelectorAll('button')].some(b => b.textContent.includes('Toque de novo'))")
    await p.clicar('button', 'Toque de novo')
    await p.esperar("document.querySelector('.tela-cheia .keypad')", 20)
    chk('REC-05b', 'remover o código pede o PIN numa tela cheia com o teclado da tela', await p.js("!document.querySelector('.tela-cheia input') && document.querySelector('.tela-cheia h1').textContent.includes('Remover o código')"))
    await p.js("document.querySelector('.tela-cheia .voltar').click()"); await p.esperar("!document.querySelector('.tela-cheia')", 10)
    info = await p.js("({ sw: document.documentElement.scrollWidth, w: innerWidth })")
    chk('REC-17', 'sem rolagem horizontal em 360 px', info['sw'] <= info['w'], info)
    vaza = await p.js(f"JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage), location.href]).includes({json.dumps(novas[0])})")
    chk('REC-18', 'o código não aparece em localStorage, sessionStorage nem na URL', not vaza)

    # ---- xlsx forjado: coluna absurda não trava a aba
    ms = await p.js("""(async () => {
      const z = await import('./js/adapters/out/planilhas/zip.js'); const x = await import('./js/adapters/out/planilhas/xlsx.js');
      const enc = new TextEncoder();
      const wb = '<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheets><sheet name="A" sheetId="1"/></sheets></workbook>';
      const sh = '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>nome</t></is></c><c r="ZZZZZZZ1" t="inlineStr"><is><t>x</t></is></c></row></sheetData></worksheet>';
      const zip = z.gerarZip([{ nome: 'xl/workbook.xml', bytes: enc.encode(wb) }, { nome: 'xl/worksheets/sheet1.xml', bytes: enc.encode(sh) }]);
      const t0 = performance.now(); const r = await x.lerXlsx(zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength)); return { ms: performance.now() - t0, cols: r.abas[0].linhas[0].length }; })()""")
    chk('REC-19', 'xlsx com célula em coluna ZZZZZZZ não trava e não vira linha gigante', ms['ms'] < 2000 and ms['cols'] <= 256, ms)


def main():
    assert CHROME, 'Chrome não encontrado (defina CHROME=/caminho)'
    parar = subir_ambiente('sa-rec-', CHROME)
    print(f'portas: app={e2e_cdp.PORTA_APP} cdp={e2e_cdp.PORTA_CDP}; capturas em {OUT}', flush=True)
    try:
        asyncio.run(principal())
    except Exception as e:  # noqa: BLE001
        RES.append(('ERRO', False, 'fluxo interrompido', f'{type(e).__name__}: {str(e)[:500]}')); print('FALHOU:', e)
    finally:
        parar()
    falhas = [r for r in RES if not r[1]]
    print(f'\nrecuperação: {len(RES)} checks | PASS {len(RES) - len(falhas)} | FAIL {len(falhas)}')
    for cid, _, t, o in falhas:
        print(f'  FAIL {cid}: {t}\n       obtido: {o[:300]}')
    sys.exit(1 if falhas else 0)


if __name__ == '__main__':
    main()
