"""E2E do backup v2 (exportar com senha e restaurar) e do "Esqueci o PIN" (restaurar sem sessão e APAGAR TUDO).

Uso: python3 05-testes/e2e_backup_cdp.py      (portas livres, Chrome headless, CSP ativa)
Fluxo: setup -> cria cliente A -> exporta backup com senha -> cria cliente B -> restaura pela Segurança (B some, A volta)
       -> bloqueia -> "Esqueci o PIN": senha errada recusada, arquivo inválido recusado, restaura com a senha certa
       -> "Esqueci o PIN": APAGAR TUDO (frase errada recusada) -> volta ao setup, sem dados.
Cada verificação usa assert; qualquer falha encerra com código 1.
"""
import asyncio, json, os, shutil, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e_cdp  # noqa: E402
from e2e_cdp import abrir_aba, conectar, subir_ambiente, SAIDA  # noqa: E402

CHROME = os.environ.get('CHROME') or shutil.which('google-chrome') or shutil.which('chromium') or shutil.which('brave-browser')
PIN = '482916'
SENHA = 'cafe com leite 2026 azul'
OUT = SAIDA / 'backup'
e2e_cdp.OUT = OUT


async def campo(p, rotulo, valor):
    """Preenche o input ligado ao <label> que contém `rotulo` (campos de senha com olho)."""
    ok = await p.js(f"""(() => {{ const l = [...document.querySelectorAll('label')].find(x => x.textContent.includes({json.dumps(rotulo)}));
      const e = l && document.getElementById(l.htmlFor); if (!e) return false;
      e.focus(); e.value = {json.dumps(valor)}; e.dispatchEvent(new Event('input', {{bubbles: true}})); return true; }})()""")
    assert ok, f'campo não encontrado: {rotulo}'


async def aviso(p, esperado):
    """Espera o aviso (erro inline do campo ou toast) com o trecho `esperado` e devolve o texto."""
    await p.esperar(f"[...document.querySelectorAll('.err.campo, .toast, .tela-cheia .err')].some(e => e.textContent.includes({json.dumps(esperado)}))", 15)
    return await p.js("[...document.querySelectorAll('.err.campo, .toast, .tela-cheia .err')].map(e => e.textContent).join(' | ')")


async def dois_toques(p, texto):
    await p.clicar('button', texto)
    await p.esperar("[...document.querySelectorAll('button')].some(b => b.textContent.includes('Toque de novo'))")
    await p.clicar('button', 'Toque de novo')


async def anexar(p, texto, nome='backup.json'):
    """Coloca o arquivo no <input type=file> (equivale a escolher o arquivo no seletor do sistema)."""
    ok = await p.js(f"""(() => {{ const i = document.querySelector('input[type=file]'); if (!i) return false;
      const dt = new DataTransfer(); dt.items.add(new File([{json.dumps(texto)}], {json.dumps(nome)}, {{type: 'application/json'}}));
      i.files = dt.files; i.dispatchEvent(new Event('change', {{bubbles: true}})); return true; }})()""")
    assert ok, 'input de arquivo não encontrado'


async def entrar(p):
    await p.esperar("document.querySelector('.keypad') || document.querySelector('.who-b')", 40)
    if await p.js("!!document.querySelector('.who-b')"):
        await p.clicar('.who-b', 'Patrícia')
    await p.esperar("document.querySelector('.keypad')", 40)
    await p.teclar(PIN)
    await p.esperar("document.querySelector('.shell')", 40)


_CEL = 0


async def criar_cliente(p, nome):
    await p.ir('#/clientes')
    await p.esperar("document.querySelector('.fab')")
    await p.clicar('.fab')
    await p.esperar("document.querySelector('.sheet-root input.inp')")
    await p.preencher('.sheet-root input.inp', nome, 0)
    global _CEL
    _CEL += 1  # RN-64: celular obrigatório e único
    await p.preencher('.sheet-root input.inp', f'1191111{_CEL:04d}', 1)
    await p.clicar('.sheet-root .sheet-f .btn.pri')
    await p.esperar("location.hash.startsWith('#/cliente?')")


async def tem_cliente(p, nome):
    await p.ir('#/clientes')
    await p.esperar("document.querySelector('.searchbar')")
    return await p.js(f"[...document.querySelectorAll('.clirow')].some(e => e.textContent.includes({json.dumps(nome)}))")


async def principal():
    OUT.mkdir(parents=True, exist_ok=True)
    base = f'http://localhost:{e2e_cdp.PORTA_APP}/'
    p = await conectar(abrir_aba('about:blank'), 390, 844)
    await p.cmd('Page.navigate', url=base)
    await p.esperar("document.querySelector('form.auth-card')")
    await p.preencher('form.auth-card input.inp', 'Studio Backup QA', 0)
    await p.preencher('form.auth-card input.inp', 'Patrícia Souza', 1)
    await e2e_cdp.criar_pin(p, PIN)
    await p.esperar("document.querySelector('.keypad')", 60)
    await p.teclar(PIN)
    await p.esperar("document.querySelector('.shell')", 60)

    await criar_cliente(p, 'QA Antes Do Backup')

    # --- Exportar: regras da senha e conteúdo do arquivo
    await p.ir('#/backup')
    await p.esperar("document.body.innerText.includes('Baixar backup criptografado')")
    await p.js("""window.__bk = null; const o = URL.createObjectURL.bind(URL);
      URL.createObjectURL = (b) => { b.text().then(t => { window.__bk = t; }); return o(b); }""")
    await campo(p, 'Senha do backup', 'curta')
    await campo(p, 'Repita a senha', 'curta')
    await p.clicar('button', 'Baixar backup criptografado')
    t = await aviso(p, 'pelo menos')
    assert await p.js('window.__bk') is None, 'senha curta não pode gerar arquivo'
    await campo(p, 'Senha do backup', SENHA)
    await campo(p, 'Repita a senha', SENHA + 'x')
    await p.clicar('button', 'Baixar backup criptografado')
    await aviso(p, 'não são iguais')
    assert await p.js('window.__bk') is None
    await campo(p, 'Repita a senha', SENHA)
    await p.clicar('button', 'Baixar backup criptografado')
    await p.esperar('window.__bk')
    bk = await p.js('window.__bk')
    assert 'QA Antes Do Backup' not in bk and 'Patrícia' not in bk and 'Studio Backup QA' not in bk, 'o backup não pode expor dados em claro'
    assert SENHA not in bk and PIN not in bk
    assert json.loads(bk), 'backup deve ser JSON'
    (OUT / 'backup-v2.json').write_text(bk)
    print(f'backup v2 exportado: {len(bk)} bytes, sem dados em claro')

    # --- Restaurar pela Segurança (sessão aberta): substitui os dados atuais
    await criar_cliente(p, 'QA Depois Do Backup')
    assert await tem_cliente(p, 'QA Depois Do Backup')
    await p.ir('#/backup')
    await p.esperar("document.querySelector('input[type=file]')")
    await anexar(p, bk)
    await p.esperar("document.body.innerText.includes('Senha do backup a restaurar')")
    await campo(p, 'Senha do backup a restaurar', 'senha errada de proposito')
    chk_sem_campo_pin = await p.js("document.querySelectorAll('input[inputmode=numeric]').length")
    assert chk_sem_campo_pin == 0, 'o PIN da restauração não pode ser campo de texto'
    await dois_toques(p, 'Restaurar backup')
    await e2e_cdp.digitar_na_tela(p, PIN)  # v1.10.0: o PIN é pedido numa tela cheia, com o teclado da tela
    await p.esperar("document.querySelector('.tela-cheia #pad-erro').textContent.includes('não abre este backup')", 40)
    await p.js("document.querySelector('.tela-cheia .voltar').click()")  # Cancelar
    await p.esperar("!document.querySelector('.tela-cheia')", 10)
    assert await tem_cliente(p, 'QA Depois Do Backup'), 'senha errada não pode alterar os dados'
    await p.ir('#/backup')
    await anexar(p, bk)
    await campo(p, 'Senha do backup a restaurar', SENHA)
    await p.js("window.__marca = 1")
    await dois_toques(p, 'Restaurar backup')
    await e2e_cdp.digitar_na_tela(p, PIN)
    await p.esperar("window.__marca === undefined && (document.querySelector('.keypad') || document.querySelector('.who-b'))", 60)
    await entrar(p)
    assert await tem_cliente(p, 'QA Antes Do Backup'), 'restaurar deve trazer o cliente do backup'
    assert not await tem_cliente(p, 'QA Depois Do Backup'), 'restaurar deve substituir os dados atuais'
    await p.foto('01-restaurado.png')
    print('restauração com sessão aberta: ok')

    # --- Esqueci o PIN: restaurar sem sessão
    await p.js("document.querySelector('.nav-i.lock').click()")
    await p.esperar("document.querySelector('.keypad') || document.querySelector('.who-b')", 30)
    if await p.js("!!document.querySelector('.who-b')"):
        await p.clicar('.who-b', 'Patrícia')
    await p.esperar("[...document.querySelectorAll('button.link')].some(b => b.textContent.includes('Esqueci o PIN'))")
    await p.clicar('button.link', 'Esqueci o PIN')
    await p.esperar("document.querySelector('.tela-cheia input[type=file]')")
    await anexar(p, 'isto nao e um backup')
    await p.clicar('.tela-cheia button', 'Restaurar backup')
    await aviso(p, 'não é um backup')
    await p.esperar("!document.querySelector('.toast')", 15)
    await anexar(p, bk)
    await p.esperar("document.querySelector('.tela-cheia').innerText.includes('Senha do backup')")
    await campo(p, 'Senha do backup', 'senha errada de proposito')
    await p.clicar('.tela-cheia button', 'Restaurar backup')
    await aviso(p, 'não abre este backup')
    assert not await p.js("document.body.innerText.includes('Backup restaurado')"), 'senha errada não restaura'
    await p.esperar("!document.querySelector('.toast')", 15)
    await campo(p, 'Senha do backup', SENHA)
    await p.js("window.__marca = 1")  # some quando a página recarrega depois da restauração
    await p.clicar('.tela-cheia button', 'Restaurar backup')
    await p.esperar("window.__marca === undefined && (document.querySelector('.keypad') || document.querySelector('.who-b'))", 60)
    await entrar(p)
    assert await tem_cliente(p, 'QA Antes Do Backup')
    await p.foto('02-esqueci-restaurado.png')
    print('Esqueci o PIN + backup v2: ok')

    # --- Esqueci o PIN: APAGAR TUDO
    await p.js("document.querySelector('.nav-i.lock').click()")
    await p.esperar("[...document.querySelectorAll('button.link')].some(b => b.textContent.includes('Esqueci o PIN')) || document.querySelector('.who-b')", 30)
    if await p.js("!!document.querySelector('.who-b')"):
        await p.clicar('.who-b', 'Patrícia')
        await p.esperar("[...document.querySelectorAll('button.link')].some(b => b.textContent.includes('Esqueci o PIN'))")
    await p.clicar('button.link', 'Esqueci o PIN')
    await p.esperar("document.querySelector('#esqueci-apagar')")
    await p.clicar('#esqueci-apagar')  # subtela de confirmação (apagar tudo é destacado como perigoso)
    await p.esperar("document.querySelector('.tela-cheia input[placeholder=\"Digite APAGAR TUDO\"]')")
    await p.preencher('.tela-cheia input[placeholder="Digite APAGAR TUDO"]', 'apagar')
    await p.clicar('.tela-cheia button', 'Apagar todos os dados')
    await aviso(p, 'APAGAR TUDO')
    assert not await p.js("!!document.querySelector('form.auth-card')"), 'frase errada não pode apagar'
    await p.preencher('.tela-cheia input[placeholder="Digite APAGAR TUDO"]', 'APAGAR TUDO')
    await p.clicar('.tela-cheia button', 'Apagar todos os dados')
    await p.esperar("document.querySelector('form.auth-card')", 40)
    await p.foto('03-apagado-setup.png')
    existe = await p.js("(async () => (await indexedDB.databases()).map(d => d.name))()")
    print('depois de apagar, bancos restantes:', existe)
    erros = [e for e in p.erros if e and 'favicon' not in e]
    assert not erros, erros
    print('E2E BACKUP OK: exportar com senha, restaurar (sessão aberta e Esqueci o PIN), APAGAR TUDO')


def main():
    assert CHROME, 'Chrome não encontrado (defina CHROME=/caminho)'
    parar = subir_ambiente('sa-backup-', CHROME)
    print(f'portas: app={e2e_cdp.PORTA_APP} cdp={e2e_cdp.PORTA_CDP}; capturas em {OUT}', flush=True)
    try:
        asyncio.run(principal())
    except AssertionError as e:
        print('FALHOU:', e); sys.exit(1)
    finally:
        parar()


if __name__ == '__main__':
    main()
