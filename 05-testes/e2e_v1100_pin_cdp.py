"""E2E da v1.10.0: o PIN só existe no teclado da tela (RN-76, ADR-011). Nenhum fluxo de PIN mostra <input> (nem inputmode numérico),
todos usam o pin-pad (6 pontos + teclado numérico) em tela cheia, no cartão .auth-card, em 360 px, e a biometria pede só o aparelho.

Fluxos: primeiro acesso, Meu PIN (trocar), PIN de profissional novo, gestor redefinindo o PIN de outro, restaurar backup, gerar e remover o código de
recuperação, ativar a biometria (modo aparelho e a escolha explícita do Gerenciador de senhas), trocar a chave dos dados e apagar tudo.

Uso: python3 05-testes/e2e_v1100_pin_cdp.py   (portas livres; capturas em 05-testes/saida/v1100)
Cada check vira PASS/FAIL; o processo sai com 1 se algum falhar.
"""
import asyncio, json, os, shutil, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e_cdp  # noqa: E402
from e2e_cdp import abrir_aba, conectar, subir_ambiente, SAIDA  # noqa: E402

CHROME = os.environ.get('CHROME') or shutil.which('google-chrome') or shutil.which('chromium') or shutil.which('brave-browser')
PIN = '482916'
PIN2 = '975310'      # Meu PIN: o novo PIN do gestor
PIN_PROF = '864209'  # profissional criada
PIN_PROF2 = '531864'  # redefinido pelo gestor
SENHA_BK = 'cafe com leite 2026 azul'
OUT = SAIDA / 'v1100'
e2e_cdp.OUT = OUT
RES = []

# Campo de PIN = qualquer input feito para digitar PIN (6 caracteres, padrão \d{6}, rótulo ou id com PIN, senha numérica).
JS_CAMPOS_PIN = """[...document.querySelectorAll('input')].filter(i => i.maxLength === 6 || i.pattern === '\\\\d{6}' || /pin/i.test((i.getAttribute('aria-label') || '') + ' ' + i.id + ' ' + (i.getAttribute('placeholder') || ''))
  || (i.type === 'password' && /numeric|tel/.test(i.getAttribute('inputmode') || '')) || /^\\u2022+$/.test(i.getAttribute('placeholder') || '')).length"""


GANCHO_WEBAUTHN = """window.__wa = []; const c = navigator.credentials; const oc = c.create.bind(c), og = c.get.bind(c);
      const lim = (o) => JSON.parse(JSON.stringify(o, (k, v) => (v instanceof ArrayBuffer || ArrayBuffer.isView(v)) ? '[bytes]' : v));
      c.create = (o) => { window.__wa.push({ tipo: 'create', pk: lim(o.publicKey) }); return oc(o); };
      c.get = (o) => { window.__wa.push({ tipo: 'get', pk: lim(o.publicKey) }); return og(o); };"""


def chk(cid, titulo, ok, obtido=''):
    RES.append((cid, bool(ok), titulo, str(obtido)))
    print(f"  [{'PASS' if ok else 'FAIL'}] {cid} {titulo}" + ('' if ok else f'  -> {obtido}'), flush=True)


async def foto(p, nome):
    await p.js("document.querySelectorAll('.toast').forEach(e => e.remove())")
    await p.foto(nome)


async def clicar_texto(p, seletor, texto):
    ok = await p.js(f"(() => {{ const b = [...document.querySelectorAll({json.dumps(seletor)})].find(e => e.textContent.includes({json.dumps(texto)})); if (!b) return false; b.click(); return true; }})()")
    assert ok, f'não achei {seletor} com "{texto}"'


async def dois_toques(p, texto):
    await p.clicar('button', texto)
    await p.esperar("[...document.querySelectorAll('button')].some(b => b.textContent.includes('Toque de novo'))")
    await p.clicar('button', 'Toque de novo')


async def campo(p, rotulo, valor):
    ok = await p.js(f"""(() => {{ const l = [...document.querySelectorAll('label')].find(x => x.textContent.includes({json.dumps(rotulo)}));
      const e = l && document.getElementById(l.htmlFor); if (!e) return false;
      e.focus(); e.value = {json.dumps(valor)}; e.dispatchEvent(new Event('input', {{bubbles: true}})); return true; }})()""")
    assert ok, f'campo não encontrado: {rotulo}'


async def tela_pin(p, cid, titulo, fase=None, nome_foto=None, sem_campos_atras=True):
    """A tela cheia aberta é o padrão da tela do PIN: 6 pontos, 10 dígitos e apagar, aria-live, cartão .auth-card, sem input e sem teclado do sistema, sem rolagem horizontal."""
    await p.esperar("document.querySelector('.tela-cheia .keypad')", 30)
    await asyncio.sleep(0.15)
    r = await p.js("""(() => {
      const t = document.querySelector('.tela-cheia'); const card = t.querySelector('.auth-card'); const b = card.getBoundingClientRect();
      const a = document.activeElement;
      return {
        dots: t.querySelectorAll('.dots i').length, teclas: t.querySelectorAll('.keypad button').length, digitos: [...t.querySelectorAll('.keypad button')].map(x => x.textContent.trim()).filter(x => /^\\d$/.test(x)).join(''),
        inputs: t.querySelectorAll('input,textarea,select,[contenteditable]').length, inputmode: document.querySelectorAll('.tela-cheia [inputmode]').length,
        live: !!t.querySelector('[aria-live=polite][role=status]'), dialog: t.getAttribute('role') === 'dialog' && t.getAttribute('aria-modal') === 'true',
        inert: document.getElementById('app').hasAttribute('inert'), largura: Math.round(b.width), cabe: b.right <= innerWidth + 1 && b.left >= -1,
        foco_editavel: !!(a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))), foco_dentro: t.contains(a),
        sw: document.documentElement.scrollWidth, w: innerWidth, h1: (t.querySelector('h1') || {}).textContent || '', rotulo: (document.getElementById('pad-rotulo') || {}).textContent || '' };
    })()""")
    ok = (r['dots'] == 6 and r['teclas'] == 11 and r['digitos'] == '1234567890' and r['inputs'] == 0 and r['inputmode'] == 0 and r['live'] and r['dialog'] and r['inert']
          and r['cabe'] and r['largura'] <= 440 and not r['foco_editavel'] and r['foco_dentro'] and r['sw'] <= r['w'])
    chk(cid, f'{titulo}: pin-pad (6 pontos, 10 dígitos e apagar, aria-live) no auth-card, sem input nem teclado do sistema', ok, r)
    if fase:
        chk(cid + 'f', f'{titulo}: rótulo da fase', fase in r['rotulo'] or fase in r['h1'], r)
    if nome_foto:
        await foto(p, nome_foto)
    if sem_campos_atras:
        n = await p.js(JS_CAMPOS_PIN)
        chk(cid + 'c', f'{titulo}: nenhum campo de PIN em lugar nenhum da página', n == 0, n)
    return r


async def msg_pad(p, trecho, t=30):
    await p.esperar(f"(document.getElementById('pad-erro') || {{textContent: ''}}).textContent.includes({json.dumps(trecho)})", t)


async def pin_novo_na_tela(p, pin):
    """Escolher e repetir no teclado da tela; espera o fim do fluxo (a tela cheia some)."""
    await p.teclar(pin)
    await p.esperar("(document.getElementById('pad-rotulo') || {textContent: ''}).textContent.includes('Repita')", 20)
    await p.teclar(pin)
    await p.esperar("!document.querySelector('.tela-cheia')", 60)


async def cancelar_tela(p):
    await p.js("document.querySelector('.tela-cheia .voltar').click()")
    await p.esperar("!document.querySelector('.tela-cheia')", 10)


async def entrar_como(p, nome, pin, esperar_ok=True):
    await p.js("document.querySelector('.nav-i.lock')?.click()")
    await p.esperar("document.querySelector('.keypad') || document.querySelector('.who-b')", 40)
    if await p.js("!!document.querySelector('.who-b')"):
        await p.clicar('.who-b', nome)
    await p.esperar("document.querySelector('.keypad')", 40)
    await p.teclar(pin)
    if esperar_ok:
        await p.esperar("document.querySelector('.shell')", 60)
    else:
        await p.esperar("document.querySelector('.auth-card .err') && document.querySelector('.auth-card .err').textContent.includes('incorreto')", 40)


async def principal():
    OUT.mkdir(parents=True, exist_ok=True)
    base = f'http://localhost:{e2e_cdp.PORTA_APP}/'
    p = await conectar(abrir_aba('about:blank'), 360, 740)
    await p.cmd('Page.navigate', url=base)
    await p.esperar("document.querySelector('form.auth-card')")

    # ---------- 1. Primeiro acesso (PIN do gestor)
    n = await p.js(JS_CAMPOS_PIN)
    chk('P1-00', 'primeiro acesso: o formulário não tem campo de PIN (só nomes)', n == 0 and await p.js("document.querySelectorAll('form.auth-card input[type=password]').length") == 0, n)
    await p.foto('01-primeiro-acesso-formulario.png')
    await p.preencher('form.auth-card input.inp', 'Studio PIN 1100', 0)
    await p.preencher('form.auth-card input.inp', 'Patrícia Souza', 1)
    await p.clicar('button[type=submit]')
    await tela_pin(p, 'P1-01', 'primeiro acesso, escolher', fase='Escolha', nome_foto='02-primeiro-acesso-escolher.png')
    await p.teclar('123456')
    await msg_pad(p, 'sequências')
    chk('P1-02', 'primeiro acesso: PIN fraco (sequência) é recusado e a escolha recomeça', True)
    await p.teclar('111111')
    await msg_pad(p, 'mesmo número')
    await p.teclar(PIN)
    await p.esperar("document.getElementById('pad-rotulo').textContent.includes('Repita')", 20)
    await tela_pin(p, 'P1-03', 'primeiro acesso, repetir', fase='Repita', nome_foto='03-primeiro-acesso-repetir.png', sem_campos_atras=False)
    await p.teclar('111111')
    await msg_pad(p, 'não são iguais')
    chk('P1-04', 'primeiro acesso: repetição diferente recomeça a escolha', await p.js("document.getElementById('pad-rotulo').textContent.includes('Escolha')"))
    await p.teclar(PIN)
    await p.esperar("document.getElementById('pad-rotulo').textContent.includes('Repita')", 20)
    await p.teclar(PIN)
    await p.esperar("!document.querySelector('.tela-cheia') && document.querySelector('.keypad')", 90)
    await p.teclar(PIN)
    await p.esperar("document.querySelector('.grid')", 60)
    chk('P1-05', 'primeiro acesso: o PIN criado no teclado da tela abre o app', True)

    # ---------- 2. Meu PIN (trocar)
    await p.ir('#/meupin')
    await p.esperar("document.querySelector('#meupin-trocar')")
    n = await p.js(JS_CAMPOS_PIN)
    chk('P2-00', 'Meu PIN: a tela não tem campo de PIN (botão que abre a tela cheia)', n == 0 and await p.js("document.querySelectorAll('input[type=password]').length") == 0, n)
    await p.foto('04-meu-pin-tela.png')
    await p.clicar('#meupin-trocar')
    await tela_pin(p, 'P2-01', 'Meu PIN, PIN atual', fase='atual', nome_foto='05-meu-pin-atual.png')
    await p.teclar('111111')
    await msg_pad(p, 'PIN incorreto')
    chk('P2-02', 'Meu PIN: PIN atual errado é recusado no teclado (com contagem de tentativas)', await p.js("document.getElementById('pad-erro').textContent.includes('Restam')"))
    await p.teclar(PIN)
    await p.esperar("document.getElementById('pad-rotulo').textContent.includes('PIN novo')", 30)
    await tela_pin(p, 'P2-03', 'Meu PIN, escolher o novo', fase='Escolha', nome_foto='06-meu-pin-novo.png')
    await p.teclar('123456')
    await msg_pad(p, 'sequências')
    await p.teclar(PIN2)
    await p.esperar("document.getElementById('pad-rotulo').textContent.includes('Repita')", 20)
    await tela_pin(p, 'P2-04', 'Meu PIN, repetir', fase='Repita', nome_foto='07-meu-pin-repetir.png', sem_campos_atras=False)
    await p.teclar(PIN2)
    await p.esperar("!document.querySelector('.tela-cheia')", 60)
    await p.esperar("document.querySelector('.toast') && document.querySelector('.toast').textContent.includes('PIN alterado')", 10)
    chk('P2-05', 'Meu PIN: trocou, a tela cheia fechou e o foco voltou ao botão', await p.js("document.activeElement.id === 'meupin-trocar' && !document.getElementById('app').hasAttribute('inert')"))
    await entrar_como(p, 'Patrícia', PIN, esperar_ok=False)
    chk('P2-06', 'Meu PIN: o PIN antigo não entra mais', True)
    await p.cmd('Page.navigate', url=base)
    await p.esperar("document.querySelector('.keypad')", 40)
    await p.teclar(PIN2)
    await p.esperar("document.querySelector('.grid')", 60)
    chk('P2-07', 'Meu PIN: o PIN novo entra', True)

    # ---------- 3. PIN de profissional novo (folha com tela cheia por cima)
    await p.ir('#/profissionais')
    await p.esperar("document.querySelector('.fab')")
    await p.clicar('.fab')
    await p.esperar("document.querySelector('.sheet-root input.inp')")
    n = await p.js(JS_CAMPOS_PIN)
    chk('P3-00', 'profissional novo: a folha não tem campo de PIN (botão "Criar o PIN de acesso")', n == 0 and await p.js("!!document.querySelector('#prof-pin')"), n)
    await p.preencher('.sheet-root input.inp', 'QA Nova Pessoa', 0)
    await p.js("(() => { const f = [...document.querySelectorAll('.sheet-root .field')].find(x => x.querySelector('label')?.textContent === 'Serviços que faz'); const c = f?.querySelector('input[type=checkbox]'); if (c && !c.checked) c.click(); })()")
    await p.clicar('#prof-pin')
    await tela_pin(p, 'P3-01', 'profissional novo, escolher', fase='Escolha', nome_foto='08-profissional-novo-escolher.png')
    chk('P3-02', 'profissional novo: a folha e o app ficam inertes atrás da tela cheia', await p.js("document.querySelector('.sheet-root').hasAttribute('inert') && document.getElementById('app').hasAttribute('inert')"))
    # toque nas teclas da tela (sem teclado físico) para provar os dois caminhos
    for d in PIN_PROF:
        await p.js(f"[...document.querySelectorAll('.tela-cheia .keypad button')].find(b => b.textContent.trim() === {json.dumps(d)}).click()")
    await p.esperar("document.getElementById('pad-rotulo').textContent.includes('Repita')", 20)
    for d in PIN_PROF:
        await p.js(f"[...document.querySelectorAll('.tela-cheia .keypad button')].find(b => b.textContent.trim() === {json.dumps(d)}).click()")
    await p.esperar("!document.querySelector('.tela-cheia')", 30)
    chk('P3-03', 'profissional novo: PIN escolhido; a folha segue aberta com o aviso e o foco voltou ao botão',
        await p.js("!!document.querySelector('.sheet-root') && !document.querySelector('.sheet-root').hasAttribute('inert') && document.getElementById('prof-pin-estado').textContent.includes('Salvar') && document.activeElement.id === 'prof-pin'"))
    await p.foto('09-profissional-novo-pin-escolhido.png')
    await p.clicar('.sheet-root .sheet-f .btn.pri')
    await p.esperar("!document.querySelector('.sheet-root')", 30)
    ln = await p.js("[...document.querySelectorAll('.prow')].map(e => e.innerText.replace(/\\n/g, ' | ')).find(t => t.includes('QA Nova Pessoa')) || ''")
    chk('P3-04', 'profissional novo: salvo com "Com PIN"', 'Com PIN' in ln, ln)
    await entrar_como(p, 'QA Nova', PIN_PROF)
    chk('P3-05', 'profissional novo: entra com o PIN escolhido no teclado da tela', True)
    await entrar_como(p, 'Patrícia', PIN2)

    # ---------- 4. Gestor redefinindo o PIN de outro
    await p.ir('#/profissionais')
    await p.esperar("document.querySelector('.prow')")
    await clicar_texto(p, '.prow', 'QA Nova Pessoa')
    await p.esperar("document.querySelector('#prof-pin')")
    chk('P4-00', 'redefinir: botão "Redefinir o PIN de acesso", sem campo', await p.js("document.querySelector('#prof-pin').textContent.includes('Redefinir') && " + JS_CAMPOS_PIN + " === 0"))
    await p.clicar('#prof-pin')
    await tela_pin(p, 'P4-01', 'gestor redefinindo o PIN de outro', fase='Escolha', nome_foto='10-redefinir-pin-de-outro.png')
    await pin_novo_na_tela(p, PIN_PROF2)
    await p.clicar('.sheet-root .sheet-f .btn.pri')
    await p.esperar("!document.querySelector('.sheet-root')", 30)
    await entrar_como(p, 'QA Nova', PIN_PROF, esperar_ok=False)
    chk('P4-02', 'redefinir: o PIN antigo da profissional não entra mais', True)
    await p.cmd('Page.navigate', url=base)
    await p.esperar("document.querySelector('.who-b')", 40)
    await p.clicar('.who-b', 'QA Nova')
    await p.esperar("document.querySelector('.keypad')", 40)
    await p.teclar(PIN_PROF2)
    await p.esperar("document.querySelector('.shell')", 60)
    chk('P4-03', 'redefinir: o PIN novo entra', True)
    await entrar_como(p, 'Patrícia', PIN2)

    # ---------- 5. Restaurar backup (PIN por tela cheia)
    await p.ir('#/backup')
    await p.esperar("document.querySelector('input[type=file]')")
    n = await p.js(JS_CAMPOS_PIN)
    chk('P5-00', 'backup: a tela não tem campo de PIN (senhas de backup seguem como campo com olho)', n == 0 and await p.js("document.querySelectorAll('input[type=password]').length") >= 3 and await p.js("document.querySelectorAll('.pw-eye').length") >= 3, n)
    await p.js("""window.__bk = null; const o = URL.createObjectURL.bind(URL);
      URL.createObjectURL = (b) => { b.text().then(t => { window.__bk = t; }); return o(b); }""")
    await campo(p, 'Senha do backup', SENHA_BK)
    await campo(p, 'Repita a senha', SENHA_BK)
    await p.clicar('button', 'Baixar backup criptografado')
    await p.esperar('window.__bk', 60)
    bk = await p.js('window.__bk')
    await p.ir('#/backup')
    await p.esperar("document.querySelector('input[type=file]')")
    await p.js(f"""(() => {{ const i = document.querySelector('input[type=file]'); const dt = new DataTransfer(); dt.items.add(new File([{json.dumps(bk)}], 'backup.json', {{type: 'application/json'}}));
      i.files = dt.files; i.dispatchEvent(new Event('change', {{bubbles: true}})); }})()""")
    await p.esperar("document.body.innerText.includes('Senha do backup a restaurar')")
    await campo(p, 'Senha do backup a restaurar', SENHA_BK)
    await dois_toques(p, 'Restaurar backup')
    await tela_pin(p, 'P5-01', 'restaurar backup', nome_foto='11-restaurar-backup-pin.png')
    chk('P5-02', 'restaurar backup: título "Restaurar o backup" na tela cheia', await p.js("document.querySelector('.tela-cheia h1').textContent.includes('Restaurar')"))
    await p.teclar('111111')
    await msg_pad(p, 'PIN incorreto')
    chk('P5-03', 'restaurar backup: PIN errado é recusado no teclado e nada é restaurado', True)
    await p.js("window.__marca = 1")
    await p.teclar(PIN2)
    await p.esperar("window.__marca === undefined && (document.querySelector('.keypad') || document.querySelector('.who-b'))", 90)
    await p.esperar("document.querySelector('.keypad') || document.querySelector('.who-b')", 30)
    if await p.js("!!document.querySelector('.who-b')"):
        await p.clicar('.who-b', 'Patrícia')
    await p.esperar("document.querySelector('.keypad')", 30)
    await p.teclar(PIN2)
    await p.esperar("document.querySelector('.shell')", 60)
    chk('P5-04', 'restaurar backup: com o PIN certo restaurou e o app reabriu', True)

    # ---------- 6. Código de recuperação: gerar (PIN) e remover (PIN)
    await p.ir('#/recuperacao')
    await p.esperar("document.querySelector('#rec-gerar')")
    n = await p.js(JS_CAMPOS_PIN)
    chk('P6-00', 'recuperação: a tela não tem campo de PIN', n == 0, n)
    await p.clicar('#rec-gerar')
    await tela_pin(p, 'P6-01', 'gerar o código, PIN', nome_foto='12-gerar-codigo-pin.png')
    await p.teclar(PIN2)
    await p.esperar("document.querySelector('#cod-palavras')", 60)
    palavras = await p.js("[...document.querySelectorAll('#cod-palavras li b')].map(b => b.textContent)")
    await p.clicar('#rec-anotei')
    await p.esperar("document.querySelector('.cod-conf')", 20)
    rot = await p.js("[...document.querySelectorAll('.cod-conf')].map(i => +i.getAttribute('aria-label').replace(/\\D/g, ''))")
    for i, pos in enumerate(rot):
        await p.preencher('.cod-conf', palavras[pos - 1], i)
    await p.clicar('#rec-conferir')
    await p.esperar("!document.querySelector('.tela-cheia') && document.querySelector('#rec-situacao').textContent.includes('Gerado')", 60)
    await p.esperar("[...document.querySelectorAll('button')].some(b => b.textContent.includes('Remover o código de recuperação'))", 20)
    await dois_toques(p, 'Remover o código de recuperação')
    await tela_pin(p, 'P6-02', 'remover o código, PIN', nome_foto='13-remover-codigo-pin.png')
    chk('P6-03', 'remover o código: título "Remover o código" no teclado da tela', await p.js("document.querySelector('.tela-cheia h1').textContent.includes('Remover')"))
    await p.teclar(PIN2)
    await p.esperar("!document.querySelector('.tela-cheia') && document.querySelector('#rec-situacao').textContent.includes('Ainda não gerado')", 60)
    chk('P6-04', 'remover o código: com o PIN no teclado da tela o código foi removido', True)

    # ---------- 7. Biometria: modo aparelho (credencial não descobrível) e escolha explícita do Gerenciador de senhas
    await p.cmd('WebAuthn.enable', enableUI=False)
    aut = (await p.cmd('WebAuthn.addVirtualAuthenticator', options={'protocol': 'ctap2', 'ctap2Version': 'ctap2_1', 'transport': 'internal',
        'hasResidentKey': True, 'hasUserVerification': True, 'isUserVerified': True, 'automaticPresenceSimulation': True, 'hasPrf': True}))['authenticatorId']
    await p.ir('#/meupin')
    await p.esperar("document.querySelector('#bio-ativar')")
    n = await p.js(JS_CAMPOS_PIN)
    chk('P7-00', 'biometria: o cartão não tem campo de PIN e diz que o app não abre outro aplicativo', n == 0 and await p.js("document.getElementById('bio-aviso').textContent.includes('não abre outro aplicativo')"), n)
    await p.js(GANCHO_WEBAUTHN)
    await p.foto('14-biometria-cartao.png')
    await p.clicar('#bio-ativar')
    await tela_pin(p, 'P7-01', 'ativar a biometria, PIN', nome_foto='15-biometria-pin.png')
    await p.teclar('111111')
    await msg_pad(p, 'PIN incorreto')
    await p.teclar(PIN2)
    await p.esperar("document.querySelector('#bio-continuar')", 30)
    r = await p.js("""(() => { const t = document.querySelector('.tela-cheia'); return { inputs: t.querySelectorAll('input,textarea,select').length, texto: document.getElementById('bio-explica').textContent,
      h1: t.querySelector('h1').textContent, sw: document.documentElement.scrollWidth, w: innerWidth, a11y: t.getAttribute('role') === 'dialog' }; })()""")
    chk('P7-02', 'biometria passo 2: em tela cheia, sem input, texto simples do que vai aparecer, sem rolagem', r['inputs'] == 0 and 'não abre outro aplicativo' in r['texto'] and 'digital' in r['texto'] and r['sw'] <= r['w'] and r['a11y'], r)
    await foto(p, '16-biometria-passo2.png')
    await p.js("document.querySelectorAll('.toast').forEach(e => e.remove()); document.querySelector('#bio-continuar').scrollIntoView({block: 'center'})")  # o aviso anterior não pode cobrir o botão
    await p.tocar('#bio-continuar')
    await p.esperar("!document.querySelector('.tela-cheia') && document.body.innerText.includes('Ativada neste aparelho')", 60)
    wa = await p.js('window.__wa')
    cr = next((x for x in wa if x['tipo'] == 'create'), None)
    sel = (cr or {}).get('pk', {}).get('authenticatorSelection', {})
    chk('P7-03', 'biometria: o cadastro pede credencial NÃO descobrível, só plataforma, UV obrigatório, hint client-device, attestation none',
        sel == {'authenticatorAttachment': 'platform', 'userVerification': 'required', 'residentKey': 'discouraged', 'requireResidentKey': False}
        and cr['pk'].get('hints') == ['client-device'] and cr['pk'].get('attestation') == 'none', cr)
    creds = (await p.cmd('WebAuthn.getCredentials', authenticatorId=aut))['credentials']
    chk('P7-04', 'biometria: a credencial criada no autenticador do aparelho não é residente (nada de passkey salva)', len(creds) == 1 and creds[0].get('isResidentCredential') is False, creds and {k: creds[0].get(k) for k in ('isResidentCredential', 'rpId')})
    await foto(p, '17-biometria-ativada.png')
    # entra pela biometria (a assertion usa só transporte interno e a dica client-device)
    await p.js("document.querySelector('.nav-i.lock').click()")  # o bloqueio recarrega a página: o gancho é refeito
    await p.esperar("document.querySelector('.who-b') || document.querySelector('.keypad')", 40)
    await p.js(GANCHO_WEBAUTHN)
    if await p.js("!!document.querySelector('.who-b')"):
        await p.clicar('.who-b', 'Patrícia')
    await p.esperar("document.querySelector('.grid')", 40)  # a biometria abre sozinha na tela do PIN
    wa = await p.js('window.__wa')
    gt = next((x for x in wa if x['tipo'] == 'get'), None)
    chk('P7-05', 'biometria: o uso pede só o aparelho (allowCredentials internal, sem hybrid, hint client-device) e entra sem PIN',
        gt and gt['pk']['allowCredentials'][0]['transports'] == ['internal'] and gt['pk'].get('hints') == ['client-device'] and gt['pk']['userVerification'] == 'required', gt)

    # Aparelho que não entrega o segredo sem o Gerenciador de senhas: o app NÃO cai sozinho; explica e pergunta
    await p.cmd('WebAuthn.removeVirtualAuthenticator', authenticatorId=aut)
    aut2 = (await p.cmd('WebAuthn.addVirtualAuthenticator', options={'protocol': 'ctap2', 'ctap2Version': 'ctap2_1', 'transport': 'internal',
        'hasResidentKey': True, 'hasUserVerification': True, 'isUserVerified': True, 'automaticPresenceSimulation': True, 'hasPrf': False}))['authenticatorId']
    await p.ir('#/meupin')
    await p.esperar("document.querySelector('#bio-ativar') || [...document.querySelectorAll('button')].some(b => b.textContent.includes('Desativar a biometria'))")
    if await p.js("!document.querySelector('#bio-ativar')"):
        await dois_toques(p, 'Desativar a biometria')
        await p.esperar("document.querySelector('#bio-ativar')", 20)
    await p.js("window.__wa.length = 0")
    await p.clicar('#bio-ativar')
    await p.esperar("document.querySelector('.tela-cheia .keypad')", 30)
    await p.teclar(PIN2)
    await p.esperar("document.querySelector('#bio-continuar')", 30)
    await p.js("document.querySelectorAll('.toast').forEach(e => e.remove()); document.querySelector('#bio-continuar').scrollIntoView({block: 'center'})")  # o aviso anterior não pode cobrir o botão
    await p.tocar('#bio-continuar')
    await p.esperar("document.querySelector('#bio-passkey')", 40)
    criados = await p.js("window.__wa.filter(x => x.tipo === 'create').length")
    r = await p.js("""(() => { const t = document.querySelector('.tela-cheia'); return { texto: t.innerText, inputs: t.querySelectorAll('input,textarea,select').length, sw: document.documentElement.scrollWidth, w: innerWidth }; })()""")
    chk('P7-06', 'biometria sem PRF no aparelho: uma só tentativa (sem fallback silencioso) e a tela explica o que vai aparecer, em linguagem simples',
        criados == 1 and 'Gerenciador de senhas' in r['texto'] and 'O que vai aparecer' in r['texto'] and 'Só a chave de acesso' in r['texto'] and r['inputs'] == 0 and r['sw'] <= r['w'], {'criados': criados, **r})
    await foto(p, '18-biometria-gerenciador-de-senhas.png')
    await p.clicar('#bio-so-pin')
    await p.esperar("!document.querySelector('.tela-cheia')", 20)
    chk('P7-07', 'biometria: "Continuar só com o PIN" fecha sem ativar nada', await p.js("!document.body.innerText.includes('Ativada neste aparelho') && !!document.querySelector('#bio-ativar')"))
    await p.cmd('WebAuthn.removeVirtualAuthenticator', authenticatorId=aut2)

    # ---------- 8. Trocar a chave dos dados e apagar tudo (Segurança)
    await p.ir('#/seguranca')
    await p.esperar("document.body.innerText.includes('Trocar a chave dos dados')")
    n = await p.js(JS_CAMPOS_PIN)
    chk('P8-00', 'segurança: sem campo de PIN (trocar a chave e apagar tudo pedem o PIN em tela cheia)', n == 0 and await p.js("document.querySelectorAll('input[type=password]').length") == 0, n)
    await p.foto('19-seguranca-sem-campo-de-pin.png')
    await dois_toques(p, 'Trocar a chave e remover os outros PINs')
    await tela_pin(p, 'P8-01', 'trocar a chave dos dados', nome_foto='20-trocar-chave-pin.png')
    await p.teclar(PIN2)
    await p.esperar("!document.querySelector('.tela-cheia')", 90)
    await p.esperar("document.querySelector('.toast') && document.querySelector('.toast').textContent.includes('Chave trocada')", 15)
    chk('P8-02', 'trocar a chave: com o PIN no teclado da tela a chave foi trocada', True)
    await p.js("[...document.querySelectorAll('input.inp')].find(i => (i.getAttribute('aria-label') || '') === 'Confirmação').value = 'apagar tudo'")
    await dois_toques(p, 'Apagar tudo deste aparelho')
    await tela_pin(p, 'P8-03', 'apagar tudo', nome_foto='21-apagar-tudo-pin.png')
    await p.teclar('111111')
    await msg_pad(p, 'PIN incorreto')
    await cancelar_tela(p)
    chk('P8-04', 'apagar tudo: PIN errado é recusado e cancelar não apaga nada', await p.js("location.hash.startsWith('#/seguranca')"))
    await dois_toques(p, 'Apagar tudo deste aparelho')
    await p.esperar("document.querySelector('.tela-cheia .keypad')", 20)
    await p.teclar(PIN2)
    await p.esperar("location.hash === '#/setup' && document.querySelector('form.auth-card')", 60)
    chk('P8-05', 'apagar tudo: com o PIN no teclado da tela apagou e voltou ao primeiro acesso', True)

    # ---------- 9. Varredura: nenhum campo de PIN em nenhuma tela do app
    # (a base foi apagada; reconstrói só o necessário e olha todas as rotas e folhas)
    await p.preencher('form.auth-card input.inp', 'Studio Varredura', 0)
    await p.preencher('form.auth-card input.inp', 'Patrícia Souza', 1)
    await e2e_cdp.criar_pin(p, PIN)
    await p.teclar(PIN)
    await p.esperar("document.querySelector('.grid')", 60)
    sujas = []
    for rota in ['#/agenda', '#/clientes', '#/configuracoes', '#/estabelecimento', '#/horario', '#/preferencias', '#/servicos', '#/profissionais', '#/meupin', '#/seguranca',
                 '#/backup', '#/recuperacao', '#/auditoria', '#/financeiro', '#/comandas', '#/produtos', '#/caixa', '#/relatorios', '#/importacao', '#/status']:
        await p.ir(rota)
        await asyncio.sleep(0.25)
        n = await p.js(JS_CAMPOS_PIN + " + [...document.querySelectorAll('input')].filter(i => i.getAttribute('inputmode') === 'numeric' && i.type === 'password').length")
        if n:
            sujas.append((rota, n))
    chk('P9-01', f'varredura: nenhuma das 20 rotas tem campo de PIN ({len(sujas)} com problema)', not sujas, sujas)
    # fontes: nada de pinInput, nem inputmode numérico com maxlength 6 nas telas
    fontes = await p.js("""(async () => { const arq = ['telas/auth.js', 'telas/gestao.js', 'telas/configuracoes.js', 'telas/recuperacao.js', 'telas/equipe.js', 'campo-senha.js', 'kit.js'];
      const ruim = []; for (const a of arq) { const t = await (await fetch('./js/adapters/in/ui/' + a)).text();
        if (/pinInput/.test(t) || /inputmode:\\s*'numeric',\\s*maxlength:\\s*6/.test(t) || /maxlength:\\s*6\\b/.test(t) && /pin/i.test(t.match(/.{0,80}maxlength:\\s*6\\b.{0,80}/)[0])) ruim.push(a); } return ruim; })()""")
    chk('P9-02', 'fontes servidas: nenhuma tela monta campo de PIN (pinInput, inputmode numérico com maxlength 6)', fontes == [], fontes)
    pad = await p.js("(async () => (await (await fetch('./js/adapters/in/ui/pin-pad.js')).text()).includes(\"'input'\") || (await (await fetch('./js/adapters/in/ui/pin-pad.js')).text()).includes('inputmode'))()")
    chk('P9-03', 'pin-pad.js não cria <input> nem usa inputmode', pad is False, pad)
    chk('P9-04', 'console sem erros durante todos os fluxos', not [e for e in p.erros if 'favicon' not in str(e)], p.erros[:3])


def main():
    assert CHROME, 'Chrome não encontrado (defina CHROME=/caminho)'
    parar = subir_ambiente('sa-v1100-', CHROME)
    print(f'portas: app={e2e_cdp.PORTA_APP} cdp={e2e_cdp.PORTA_CDP}; capturas em {OUT}', flush=True)
    try:
        asyncio.run(principal())
    except Exception as e:  # noqa: BLE001
        RES.append(('ERRO', False, 'fluxo interrompido', f'{type(e).__name__}: {str(e)[:500]}')); print('FALHOU:', e)
    finally:
        parar()
    falhas = [r for r in RES if not r[1]]
    print(f'\nv1.10.0 (PIN só no teclado da tela): {len(RES)} checks | PASS {len(RES) - len(falhas)} | FAIL {len(falhas)}')
    for cid, _, t, o in falhas:
        print(f'  FAIL {cid}: {t}\n       obtido: {o[:400]}')
    sys.exit(1 if falhas else 0)


if __name__ == '__main__':
    main()
