"""Teste ponta a ponta do Studio Agenda no Chrome headless via CDP (sem Playwright).

Uso:  python3 05-testes/e2e_cdp.py            (sobe o servidor e o Chrome sozinho)
Requer: google-chrome (ou CHROME=/caminho) e o pacote python "websockets".
A CSP do app fica ATIVA: nada de bypass. Cada verificação usa assert; qualquer falha encerra com código 1.
"""
import asyncio, base64, json, os, shutil, signal, socket, subprocess, sys, tempfile, time, urllib.request
from pathlib import Path

import websockets
from websockets.exceptions import ConnectionClosed

AQUI = Path(__file__).resolve().parent
APP = Path(os.environ.get('SA_APP') or AQUI.parent / '04-pwa')  # SA_APP: servir outra cópia do app (ex.: snapshot congelado)
# Capturas vão para uma pasta ignorada pelo git; 05-testes/capturas fica só com o que está versionado.
SAIDA = Path(os.environ.get('SA_SAIDA') or AQUI / 'saida')
OUT = SAIDA / 'basico'
RESERVADAS = {9333, 9533, 8765}  # portas de outras sessões (regra do projeto)
PORTA_APP = PORTA_CDP = 0  # escolhidas em tempo de execução por subir_ambiente()
CHROME = os.environ.get('CHROME') or shutil.which('google-chrome') or shutil.which('chromium')
PIN = '482916'


def porta_livre():
    """Pede ao sistema uma porta livre (bind em 0) e evita as reservadas. Nunca fixa número."""
    while True:
        with socket.socket() as sk:
            sk.bind(('127.0.0.1', 0))
            porta = sk.getsockname()[1]
        if porta not in RESERVADAS:
            return porta


def esperar_http(url, timeout=20):
    """Espera por estado (servidor respondendo), não por tempo fixo. Falha com mensagem clara."""
    fim, ultimo = time.time() + timeout, None
    while time.time() < fim:
        try:
            urllib.request.urlopen(url, timeout=2).read(1)
            return
        except Exception as e:  # noqa: BLE001
            ultimo = e
            time.sleep(0.1)
    raise AssertionError(f'ambiente não subiu: {url} ({ultimo})')


def subir_ambiente(prefixo, chrome_bin):
    """Sobe servidor estático e Chrome headless em portas livres. Devolve (parar, porta_app, porta_cdp)."""
    global PORTA_APP, PORTA_CDP
    PORTA_APP = int(os.environ.get('SA_PORTA_APP') or 0) or porta_livre()
    PORTA_CDP = int(os.environ.get('SA_PORTA_CDP') or 0) or porta_livre()
    assert PORTA_CDP not in RESERVADAS and PORTA_APP not in RESERVADAS, 'portas reservadas a outras sessões'
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORTA_APP), '--bind', '127.0.0.1'], cwd=APP, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    perfil = tempfile.mkdtemp(prefix=prefixo)
    chrome = subprocess.Popen([chrome_bin, '--headless=new', f'--remote-debugging-port={PORTA_CDP}', f'--user-data-dir={perfil}', '--no-first-run', '--no-default-browser-check', '--disable-gpu', 'about:blank'],
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)

    def parar():
        # O google-chrome é um script que abre outros processos: encerra o grupo inteiro.
        try: os.killpg(chrome.pid, signal.SIGTERM)
        except ProcessLookupError: pass
        srv.terminate()
        try: srv.wait(5)
        except subprocess.TimeoutExpired: srv.kill()
        shutil.rmtree(perfil, ignore_errors=True)
    try:
        esperar_http(f'http://127.0.0.1:{PORTA_CDP}/json/version', 30)
        esperar_http(f'http://127.0.0.1:{PORTA_APP}/', 15)
    except BaseException:
        parar()
        raise
    return parar


class Pagina:
    """Sessão CDP de uma aba. Se o WebSocket cair (ConnectionClosedError do Chrome), reconecta à mesma aba e repete o comando."""
    TENTATIVAS = 3

    def __init__(self, ws, alvo=None, viewport=None):
        self.ws, self.alvo, self.viewport = ws, alvo, viewport
        self.n, self.pend, self.eventos, self.erros, self.reconexoes = 0, {}, [], [], 0
        self.leitor = asyncio.create_task(self.ler())

    async def ler(self):
        try:
            await self._ler()
        except ConnectionClosed:
            pass
        finally:
            for fut in self.pend.values():  # quem esperava resposta descobre na hora, sem esperar o timeout
                if not fut.done():
                    fut.set_exception(ConnectionError('WebSocket do Chrome fechou'))
            self.pend.clear()

    async def _ler(self):
        async for raw in self.ws:
            m = json.loads(raw)
            if 'id' in m and m['id'] in self.pend:
                self.pend.pop(m['id']).set_result(m)
            elif m.get('method') == 'Runtime.exceptionThrown':
                self.erros.append(m['params']['exceptionDetails'].get('exception', {}).get('description') or m['params']['exceptionDetails'].get('text'))
            elif m.get('method') == 'Runtime.consoleAPICalled' and m['params']['type'] in ('error', 'warning'):
                self.erros.append(' '.join(str(a.get('value', a.get('description', ''))) for a in m['params']['args']))
            elif m.get('method') == 'Log.entryAdded' and m['params']['entry']['level'] == 'error':
                self.erros.append(m['params']['entry']['text'])

    async def _habilitar(self):
        for d in ('Page.enable', 'Runtime.enable', 'Log.enable'):
            await self._enviar(d, {})
        if self.viewport:
            await self._enviar('Emulation.setDeviceMetricsOverride', self.viewport)

    async def _enviar(self, method, params):
        self.n += 1
        fut = asyncio.get_running_loop().create_future()
        self.pend[self.n] = fut
        await self.ws.send(json.dumps({'id': self.n, 'method': method, 'params': params}))
        r = await asyncio.wait_for(fut, 60)
        if 'error' in r:
            raise RuntimeError(f'{method}: {r["error"]}')
        return r.get('result', {})

    async def reconectar(self):
        assert self.alvo, 'sem id da aba para reconectar'
        self.reconexoes += 1
        print(f'  [infra] WebSocket caiu; reconectando à aba {self.alvo[:8]} (#{self.reconexoes})', flush=True)
        for t in range(10):
            try:
                abas = json.loads(urllib.request.urlopen(f'http://127.0.0.1:{PORTA_CDP}/json/list', timeout=5).read())
                info = next((a for a in abas if a['id'] == self.alvo), None)
                assert info, 'a aba não existe mais (Chrome reiniciou ou a aba travou)'
                self.ws = await websockets.connect(info['webSocketDebuggerUrl'], max_size=50_000_000)
                self.leitor = asyncio.create_task(self.ler())
                await self._habilitar()
                return
            except AssertionError:
                raise
            except Exception:  # noqa: BLE001
                await asyncio.sleep(0.3 * (t + 1))
        raise ConnectionError('não consegui reconectar ao Chrome')

    async def cmd(self, method, **params):
        if method == 'Emulation.setDeviceMetricsOverride':
            self.viewport = params  # reconexão restaura o tamanho de tela atual
        for tentativa in range(self.TENTATIVAS):
            try:
                if self.ws.close_code is not None:
                    await self.reconectar()
                return await self._enviar(method, params)
            except (ConnectionClosed, ConnectionError):
                if tentativa == self.TENTATIVAS - 1:
                    raise
                await self.reconectar()

    async def js(self, expr):
        r = await self.cmd('Runtime.evaluate', expression=expr, awaitPromise=True, returnByValue=True)
        if 'exceptionDetails' in r:
            raise RuntimeError(r['exceptionDetails'].get('exception', {}).get('description') or r['exceptionDetails'])
        return r['result'].get('value')

    async def esperar(self, expr, timeout=30):
        fim = time.time() + timeout
        while time.time() < fim:
            try:
                if await self.js(f"!!({expr})"):
                    return
            except RuntimeError:
                pass
            await asyncio.sleep(0.15)
        tela = await self.js("document.body.innerText.slice(0, 400)")
        raise AssertionError(f'tempo esgotado esperando: {expr}\n  tela: {tela!r}\n  erros: {self.erros}')

    async def ir(self, rota):
        """Navega por hash e espera o estado: rota aplicada e dois quadros renderizados (em vez de sleep fixo)."""
        await self.js(f"location.hash = {json.dumps(rota)}")
        await self.esperar(f"location.hash === {json.dumps(rota)}")
        await self.js("new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")

    async def clicar(self, seletor, texto=None):
        alvo = f"[...document.querySelectorAll({json.dumps(seletor)})].find(e => {json.dumps(texto)} === null || e.textContent.includes({json.dumps(texto)}))"
        ok = await self.js(f"(() => {{ const e = {alvo}; if (!e) return false; e.click(); return true; }})()")
        assert ok, f'não achei para clicar: {seletor} {texto or ""}'

    async def tocar(self, seletor):
        # Clique "de verdade" (evento confiável do navegador): necessário para gestos como pedir a biometria.
        r = await self.js(f"(() => {{ const e = document.querySelector({json.dumps(seletor)}); if (!e) return null; const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }})()")
        assert r, f'não achei para tocar: {seletor}'
        for t in ('mousePressed', 'mouseReleased'):
            await self.cmd('Input.dispatchMouseEvent', type=t, x=r[0], y=r[1], button='left', clickCount=1)

    async def preencher(self, seletor, valor, i=0):
        ok = await self.js(f"""(() => {{ const e = document.querySelectorAll({json.dumps(seletor)})[{i}]; if (!e) return false;
            e.focus(); e.value = {json.dumps(valor)}; e.dispatchEvent(new Event('input', {{bubbles: true}})); e.dispatchEvent(new Event('change', {{bubbles: true}})); return true; }})()""")
        assert ok, f'campo não encontrado: {seletor}[{i}]'

    async def teclar(self, texto):
        for ch in texto:
            await self.cmd('Input.dispatchKeyEvent', type='keyDown', key=ch, text=ch)
            await self.cmd('Input.dispatchKeyEvent', type='keyUp', key=ch)

    async def foto(self, nome):
        r = await self.cmd('Page.captureScreenshot', format='png')
        OUT.mkdir(parents=True, exist_ok=True)
        (OUT / nome).write_bytes(base64.b64decode(r['data']))


def abrir_aba(url):
    req = urllib.request.Request(f'http://127.0.0.1:{PORTA_CDP}/json/new?{url}', method='PUT')
    return json.loads(urllib.request.urlopen(req).read())


async def conectar(info, largura=390, altura=844, mobile=None):
    ws = await websockets.connect(info['webSocketDebuggerUrl'], max_size=50_000_000)
    mobile = largura < 600 if mobile is None else mobile
    p = Pagina(ws, info['id'], dict(width=largura, height=altura, deviceScaleFactor=1, mobile=mobile))
    await p._habilitar()
    return p


async def digitar_na_tela(p, pin, rotulo_esperado=None):
    """Digita o PIN no teclado da tela (v1.10.0: nenhum fluxo de PIN usa campo de texto). Espera a tela cheia aparecer."""
    await p.esperar("document.querySelector('.tela-cheia .keypad')", 30)
    await p.teclar(pin)


async def criar_pin(p, pin, clicar='button[type=submit]'):
    """Primeiro acesso (v1.10.0): depois dos nomes, o botão abre a tela cheia; o PIN é escolhido e repetido no teclado da tela."""
    await p.clicar(clicar)
    await digitar_na_tela(p, pin)
    await p.esperar("(document.getElementById('pad-rotulo') || {textContent: ''}).textContent.includes('Repita')", 30)
    await p.teclar(pin)
    await p.esperar("!document.querySelector('.tela-cheia') && document.querySelector('.keypad')", 90)


async def confirmar_passado(p):
    # R5 (v1.6.1): horário que já passou pede confirmação; o teste agenda às 10:00/13:00 de hoje, que podem já ter passado.
    # Antes do horário (manhã cedo) não há confirmação de "já passou": o agendamento vai direto, ou o conflito aparece no aviso. Não depender da hora do dia.
    await p.esperar("location.hash.startsWith('#/comanda') || [...document.querySelectorAll('.sheet-root .btn.pri')].find(b => b.textContent.includes('Registrar mesmo assim')) || document.querySelector('.toast, .err.campo, [role=alert]')")
    if await p.js("!![...document.querySelectorAll('.sheet-root .btn.pri')].find(b => b.textContent.includes('Registrar mesmo assim'))"):
        await p.clicar('.sheet-root .btn.pri', 'Registrar mesmo assim')


ROTAS_CELULAR = ['#/agenda', '#/comandas', '#/clientes', '#/configuracoes', '#/seguranca', '#/caixa', '#/relatorios', '#/produtos', '#/servicos', '#/profissionais', '#/preferencias']


async def sem_rolagem_horizontal(p, largura, foto=False):
    """Sem rolagem horizontal em cada rota. Reporta o primeiro elemento que passa da borda direita para facilitar o bug."""
    estouros = []
    for rota in ROTAS_CELULAR:
        await p.ir(rota)
        info = await p.js("""(() => { const w = innerWidth, de = document.documentElement;
          const fora = [...document.body.querySelectorAll('*')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > w + 1 && !e.closest('.sheet-root'); });
          return { sw: de.scrollWidth, w, fora: fora.slice(0, 3).map(e => e.tagName.toLowerCase() + '.' + String(e.className).split(' ')[0]) }; })()""")
        if info['sw'] > info['w']:
            estouros.append((rota, info))
        if foto:
            await p.foto(f'overflow-{largura}-{rota.strip("#/")}.png')
    assert not estouros, f'rolagem horizontal em {largura}px: {estouros}'


async def principal():
    OUT.mkdir(parents=True, exist_ok=True)
    base = f'http://localhost:{PORTA_APP}/'
    p = await conectar(abrir_aba('about:blank'))
    await p.cmd('Page.navigate', url=base)
    await p.esperar("document.querySelector('form.auth-card')")
    await p.foto('01-setup.png')

    # Configuração inicial (PIN fraco recusado na tela e no caso de uso)
    await p.preencher('form.auth-card input.inp', 'Studio Bella Forma', 0)
    await p.preencher('form.auth-card input.inp', 'Patrícia Souza', 1)
    await p.clicar('button[type=submit]')
    await digitar_na_tela(p, '123456')
    await p.esperar("document.querySelector('.tela-cheia #pad-erro').textContent.includes('sequências')")  # PIN fraco recusado no teclado da tela
    await p.teclar(PIN)
    await p.esperar("document.getElementById('pad-rotulo').textContent.includes('Repita')")
    await p.teclar('111111')
    await p.esperar("document.querySelector('.tela-cheia #pad-erro').textContent.includes('não são iguais')")  # repetição diferente recomeça
    await p.teclar(PIN)
    await p.esperar("document.getElementById('pad-rotulo').textContent.includes('Repita')")
    await p.teclar(PIN)
    await p.esperar("!document.querySelector('.tela-cheia') && document.querySelector('.keypad')", 90)

    # PIN errado e certo pelo teclado
    await p.teclar('111111')
    await p.esperar("document.querySelector('.err').textContent.includes('incorreto')", 30)
    await p.teclar(PIN)
    await p.esperar("document.querySelector('.grid')", 40)
    await p.foto('02-agenda.png')

    # Console: importar os módulos não dá acesso à sessão aberta
    exp = await p.js("""(async () => {
      const r = {};
      for (const f of ['main', 'application/app', 'adapters/out/cofre-cifrado', 'application/contexto', 'adapters/in/ui/kit'])
        r[f] = Object.keys(await import('./js/' + f + '.js'));
      return r; })()""")
    assert exp['main'] == [], exp
    assert exp['application/app'] == ['createApp'], exp
    assert exp['adapters/out/cofre-cifrado'] == ['createCofreCifrado'], exp
    novo = await p.js("""(async () => { const db = await import('./js/adapters/out/indexeddb.js');
      const c = (await import('./js/adapters/out/cofre-cifrado.js')).createCofreCifrado({ db });
      return { aberto: c.isUnlocked(), commit: await c.commit([]).then(() => 'gravou', (e) => e.message) }; })()""")
    assert novo == {'aberto': False, 'commit': 'Sessão bloqueada. Entre com seu PIN.'}, novo

    # Agendar, fechar e pagar (CSP ativa)
    await p.js("location.hash = '#/novo?d=' + new Date().toISOString().slice(0, 10)")
    await p.esperar("document.querySelector('.searchbar input')")
    await p.preencher('.searchbar input', 'Ren')
    await p.esperar("document.querySelector('.clirow')")
    await p.clicar('.clirow')
    await p.esperar("document.querySelector('form.stack select')")
    await p.js("""(() => { const s = document.querySelectorAll('form.stack select')[0];
      s.value = [...s.options].find(o => o.textContent.includes('Camila')).value; s.dispatchEvent(new Event('change')); })()""")
    await p.preencher('form.stack input[type=time]', '10:00')
    assert await p.js("!!document.querySelector('.hbtn.fav svg.ic')"), 'favorito deve ser ícone SVG'
    await p.clicar('.hbtn.fav')
    await p.esperar("document.querySelector('.hbtn.fav.on')")
    await p.foto('03-adicionar.png')
    await p.js("document.querySelector('form.stack').requestSubmit()")
    await confirmar_passado(p)
    await p.esperar("location.hash.startsWith('#/comanda')")
    await p.esperar("document.querySelector('.circ.tel svg.ic')")
    tel = await p.js("document.querySelector('.circ.tel').getAttribute('href')")
    assert tel == 'tel:+5511900001234', tel
    assert await p.js("!!document.querySelector('.stbtn svg.ic')"), 'seta do status deve ser SVG'
    await p.foto('04-comanda.png')
    # Abre o fechamento, volta e inclui outro item: o fechamento acompanha a comanda
    await p.clicar('.bar.pri', 'Fechamento')
    await p.esperar("location.hash.startsWith('#/fechamento')")
    await p.js("history.back()")
    await p.esperar("location.hash.startsWith('#/comanda')")
    await p.clicar('.fab')
    await p.esperar("document.querySelector('form.stack select')")
    await p.js("""(() => { const s = document.querySelectorAll('form.stack select')[0];
      s.value = [...s.options].find(o => o.textContent.includes('Camila')).value; s.dispatchEvent(new Event('change')); })()""")
    await p.preencher('form.stack input[type=time]', '13:00')
    await p.js("document.querySelector('form.stack').requestSubmit()")
    await confirmar_passado(p)
    await p.esperar("location.hash.startsWith('#/comanda') && document.querySelectorAll('.card.item').length === 2")
    await p.clicar('.bar.pri', 'Fechamento')
    await p.esperar("document.querySelectorAll('.fl').length === 2")
    await p.clicar('.bar.pri', 'Pagamento')
    await p.esperar("document.querySelector('.payrow.pix')")
    total = await p.js("document.querySelector('.paytot b').textContent")
    assert total == '280,00', total

    # Pagamento parcial: R$ 100 no Pix e o resto pendente na conta do cliente
    await p.preencher('.payrow.pix input', '100')
    await p.esperar("document.querySelector('.foot .bar:not(.pri)').textContent.includes('180,00 pendente')")
    await p.clicar('.foot .bar:not(.pri)')
    await p.esperar("document.querySelector('.sheet-root')")
    await p.preencher('.sheet-root input', '0,00')
    await p.clicar('.sheet-root .btn.pri', 'Abrir')
    await p.esperar("document.querySelector('.okbar')", 20)
    ok = await p.js("document.querySelector('.okbar').textContent")
    assert 'Pendente' in ok and '180,00' in ok, ok
    await p.foto('05-pago.png')

    # Caixa: "1.500" é mil e quinhentos reais
    await p.js("location.hash = '#/caixa'"); await p.esperar("document.querySelector('.fab')")
    await p.clicar('.fab'); await p.esperar("document.querySelector('.sheet-root')")
    await p.js("(() => { const s = document.querySelector('.sheet-root select'); s.value = 'entrada'; s.dispatchEvent(new Event('change')); })()")
    await p.preencher('.sheet-root input.inp', '1.500', 0)
    await p.clicar('.sheet-root .btn.pri', 'Lançar')
    await p.esperar("!document.querySelector('.sheet-root')")
    saldo = await p.js("document.querySelector('.ok-t').textContent")
    assert '1.600,00' in saldo, saldo  # 100 do Pix + 1.500 de entrada
    gaveta = await p.js("document.querySelector('.kv.gaveta b').textContent")
    assert '1.500,00' in gaveta, gaveta
    await p.foto('09-caixa.png')

    # Produtos: vender pela aba Produto, cartão na comanda, agenda sem o produto, lista e ficha
    await p.js("location.hash = '#/novo'"); await p.esperar("document.querySelector('.searchbar input')")
    await p.preencher('.searchbar input', 'Mari'); await p.esperar("document.querySelector('.clirow')"); await p.clicar('.clirow', 'Mariana')
    await p.esperar("document.querySelector('.seg button')")
    await p.clicar('.seg button', 'Produto')
    await p.esperar("location.hash.includes('tab=produto') && document.querySelector('form.stack select')")
    await p.js("""(() => { const sels = document.querySelectorAll('form.stack select');
      sels[0].value = [...sels[0].options].find(o => o.textContent.includes('Gel de sobrancelha')).value; sels[0].dispatchEvent(new Event('input'));
      sels[1].value = [...sels[1].options].find(o => o.textContent.includes('Camila')).value; sels[1].dispatchEvent(new Event('input')); })()""")
    await p.preencher('form.stack input[type=number]', '2')
    await p.esperar("document.querySelector('.totrow b').textContent.includes('40,00') && document.body.innerText.includes('Comissão de venda para Camila Rocha: 10%')")
    await p.foto('12-vender-produto.png')
    await p.js("document.querySelector('form.stack').requestSubmit()")
    await p.esperar("location.hash.startsWith('#/comanda') && document.querySelector('.card.item.prod')")
    assert '2× Gel de sobrancelha' in await p.js("document.querySelector('.card.item.prod').innerText")
    await p.foto('13-comanda-produto.png')
    await p.js("location.hash = '#/agenda'"); await p.esperar("document.querySelector('.grid')")
    assert not await p.js("document.querySelector('.grid').innerText.includes('Gel de sobrancelha')"), 'produto não ocupa a agenda'
    await p.js("location.hash = '#/produtos'"); await p.esperar("document.querySelectorAll('.srow').length === 4")
    await p.clicar('.srow', 'Gel de sobrancelha'); await p.esperar("document.querySelector('.prod-head') && document.body.innerText.includes('Comissões de venda')")
    await p.foto('14-ficha-produto.png')

    # Todas as telas abrem para o administrador, sem erro
    await p.js("location.hash = '#/clientes'"); await p.esperar("document.querySelector('.clirow')")
    await p.clicar('.clirow', 'Renata'); await p.esperar("location.hash.startsWith('#/cliente?')")
    cli_hash = await p.js("location.hash")
    rotas = [cli_hash, cli_hash + '&t=conta', cli_hash + '&t=agend', cli_hash + '&t=fech', '#/equipe', '#/profissional', '#/profissional?t=pend',
             '#/estabelecimento', '#/horario', '#/preferencias', '#/servicos', '#/profissionais', '#/meupin', '#/auditoria', '#/financeiro', '#/comandas', '#/produtos']
    for rota in rotas:
        await p.ir(rota)
        bloqueio = await p.js("[...document.querySelectorAll('.empty b')].map(e => e.textContent).join(' | ')")
        assert 'Sem acesso' not in bloqueio and 'Algo deu errado' not in bloqueio, (rota, bloqueio)
    await p.js("location.hash = '#/profissionais'"); await p.esperar("document.querySelector('.prow')")
    await p.clicar('.prow', 'Camila'); await p.esperar("document.querySelector('.sheet-root')")
    await p.clicar('.sheet-root .btn.block', 'Permissões'); await p.esperar("location.hash.startsWith('#/permissoes')")
    await p.esperar("document.querySelectorAll('fieldset.pg').length > 5")
    await p.foto('08-permissoes.png')
    assert not p.erros, p.erros

    # Nenhum caractere usado como ícone na interface
    for rota in ['#/agenda', '#/comanda', '#/clientes', '#/configuracoes', '#/produtos']:
        await p.ir(rota)
    glifos = await p.js("(() => { const t = document.body.innerText; return ['♥','☎','▾','‹','✏','🗑'].filter(g => t.includes(g)); })()")
    assert glifos == [], glifos

    # Segurança: tela com troca de chave e restauração pedindo PIN
    await p.js("location.hash = '#/seguranca'")
    await p.esperar("document.body.innerText.includes('Trocar a chave dos dados')")
    assert await p.js("document.querySelectorAll('input[type=password], input[inputmode=numeric]').length") == 0, 'Segurança não pede PIN em campo de texto'
    await p.foto('06-seguranca.png')

    # Biometria (WebAuthn com PRF) com o autenticador virtual do Chrome
    await p.cmd('WebAuthn.enable', enableUI=False)
    aut = (await p.cmd('WebAuthn.addVirtualAuthenticator', options={'protocol': 'ctap2', 'ctap2Version': 'ctap2_1', 'transport': 'internal',
        'hasResidentKey': True, 'hasUserVerification': True, 'isUserVerified': True, 'automaticPresenceSimulation': True, 'hasPrf': True}))['authenticatorId']
    await p.js("location.hash = '#/meupin'")
    await p.esperar("document.body.innerText.includes('Ativar a biometria')")
    await p.clicar('#bio-ativar')
    await digitar_na_tela(p, '111111')
    await p.esperar("document.querySelector('.tela-cheia #pad-erro').textContent.includes('PIN incorreto')", 30)
    await p.teclar(PIN)
    await p.esperar("document.querySelector('#bio-continuar')", 30)
    await p.foto('10a-biometria-passo2.png')
    await p.tocar('#bio-continuar')
    await p.esperar("document.body.innerText.includes('Ativada neste aparelho')", 40)
    await p.foto('10-biometria-ativa.png')
    # Bloqueia e entra de novo pela biometria (o pedido abre sozinho na tela do PIN)
    await p.js("document.querySelector('.nav-i.lock').click()")
    await p.esperar("document.querySelector('.who-b, .keypad')", 40)
    if await p.js("!!document.querySelector('.who-b')"):
        await p.clicar('.who-b', 'Patrícia')
    await p.esperar("document.querySelector('.grid')", 40)
    print('biometria: entrou sem PIN')

    # Sem rolagem horizontal no celular
    await sem_rolagem_horizontal(p, 390)

    # Layout por tamanho de tela: tablet em pé com menu fixo; notebook com lista ao lado da ficha e duas colunas
    await p.cmd('Emulation.setDeviceMetricsOverride', width=768, height=1024, deviceScaleFactor=1, mobile=True)
    await p.ir('#/agenda')
    assert await p.js("getComputedStyle(document.querySelector('.side')).display !== 'none'"), 'tablet em pé deveria ter menu fixo'
    await p.cmd('Emulation.setDeviceMetricsOverride', width=1366, height=768, deviceScaleFactor=1, mobile=False)
    await p.js("location.hash = '#/clientes'"); await p.esperar("document.querySelector('.split .mestre .clirow')")
    await p.clicar('.split .clirow', 'Renata'); await p.esperar("document.querySelector('.split .detalhe .tabs') && document.querySelector('.clirow.on')")
    await p.ir('#/relatorios'); await p.esperar("document.querySelector('.duo')")
    cols = await p.js("getComputedStyle(document.querySelector('.duo')).gridTemplateColumns.split(' ').length")
    assert cols == 2, cols
    await p.cmd('Emulation.setDeviceMetricsOverride', width=390, height=844, deviceScaleFactor=1, mobile=True)

    # Celulares pequenos (G-02): 360 px (limite inclusivo da media query "max-width: 360px") e 320 px (iPhone SE antigo)
    for largura in (360, 320):
        await p.cmd('Emulation.setDeviceMetricsOverride', width=largura, height=740, deviceScaleFactor=1, mobile=True)
        await sem_rolagem_horizontal(p, largura, foto=True)
    await p.cmd('Emulation.setDeviceMetricsOverride', width=390, height=844, deviceScaleFactor=1, mobile=True)

    # Segunda aba: fica travada (instância única)
    p2 = await conectar(abrir_aba(base))
    await p2.esperar("document.body.innerText.includes('já está aberto em outra aba')", 20)
    await p2.foto('07-outra-aba.png')

    erros = [e for e in p.erros + p2.erros if e and 'favicon' not in e]
    assert not erros, erros
    print('E2E OK: setup, PIN, agenda, comanda, pagamento, ícones SVG, console sem acesso, produtos, segurança, biometria, layout tablet/notebook, aba única, sem rolagem horizontal')


def main():
    assert CHROME, 'Chrome não encontrado (defina CHROME=/caminho)'
    parar = subir_ambiente('sa-e2e-', CHROME)
    print(f'portas: app={PORTA_APP} cdp={PORTA_CDP}; capturas em {OUT}', flush=True)
    try:
        asyncio.run(principal())
    except AssertionError as e:
        print('FALHOU:', e); sys.exit(1)
    finally:
        parar()


if __name__ == '__main__':
    main()
