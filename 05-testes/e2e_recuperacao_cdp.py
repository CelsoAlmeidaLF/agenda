"""E2E da recuperação do PIN por 8 palavras (RN-75, ADR-010): lembrete ao gestor, gerar e conferir o código, PDF, "Esqueci o PIN" por código,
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


async def principal():
    OUT.mkdir(parents=True, exist_ok=True)
    base = f'http://localhost:{e2e_cdp.PORTA_APP}/'
    p = await conectar(abrir_aba('about:blank'), 360, 740)
    await p.cmd('Page.navigate', url=base)
    await p.esperar("document.querySelector('form.auth-card')")
    await p.preencher('form.auth-card input.inp', 'Studio Recuperacao QA', 0)
    await p.preencher('form.auth-card input.inp', 'Patrícia Souza', 1)
    await p.preencher('form.auth-card input.inp', PIN, 2)
    await p.preencher('form.auth-card input.inp', PIN, 3)
    await p.clicar('button[type=submit]')
    await entrar(p, PIN)
    await p.esperar("document.querySelector('.shell')", 60)

    # ---- lembrete ao gestor que ainda não gerou (migração de quem já usava o app)
    await p.ir('#/agenda')
    await p.esperar("document.querySelector('.shell')")
    await asyncio.sleep(0.5)
    chk('REC-01', 'gestor sem código vê o lembrete na Agenda', await p.js("!!document.querySelector('#lembrete-recuperacao')"))

    # ---- gerar: PIN errado recusado, PIN certo mostra as 8 palavras
    await p.ir('#/recuperacao')
    await p.esperar("document.querySelector('#rec-gerar')")
    chk('REC-02', 'a tela mostra "Ainda não gerado"', 'Ainda não gerado' in await p.js("document.querySelector('#rec-situacao').textContent"))
    await p.js("window.__pdf = null; const o = URL.createObjectURL.bind(URL); URL.createObjectURL = (b) => { b.arrayBuffer().then(x => { window.__pdf = new TextDecoder('latin1').decode(new Uint8Array(x)); }); return o(b); }")
    olhos = await p.js("document.querySelectorAll('.pw-eye').length")
    chk('REC-05', 'o campo de PIN tem o botão olho (mostrar e ocultar)', olhos >= 1, olhos)
    await p.js("document.querySelectorAll('.toast').forEach(e => e.remove())")
    await pin_rotulado(p, 'Seu PIN para gerar', '000001')
    await p.clicar('#rec-gerar')
    t = await texto_aviso(p)
    chk('REC-03', 'PIN errado não mostra o código', 'PIN incorreto' in t and not await p.js("!!document.querySelector('#cod-palavras')"), t)
    await asyncio.sleep(1)
    await pin_rotulado(p, 'Seu PIN para gerar', PIN)
    await p.clicar('#rec-gerar')
    await p.esperar("document.querySelector('#cod-palavras')", 20)
    palavras = await p.js("[...document.querySelectorAll('#cod-palavras li b')].map(e => e.textContent)")
    chk('REC-04', 'o código tem 8 palavras numeradas', len(palavras) == 8 and all(palavras), palavras)
    await p.foto('codigo.png')
    await p.clicar('#cod-pdf')
    await p.esperar('window.__pdf', 10)
    pdf = await p.js('window.__pdf')
    chk('REC-06', 'o PDF tem as 8 palavras, o hash SHA-256 e o QR Code', pdf.startswith('%PDF-') and all(w in pdf for w in palavras) and 'SHA-256:' in pdf and 're f' in pdf, pdf[:60])
    rotulos = await p.js("[...document.querySelectorAll('.cod-conf')].map(e => e.getAttribute('aria-label'))")
    pos = [int(r.split()[1]) - 1 for r in rotulos]
    await p.js("document.querySelectorAll('.cod-conf')[0].value = 'zzzzzz'")
    await p.clicar('#rec-conferir')
    t = await texto_aviso(p)
    chk('REC-07', 'palavra errada na conferência não ativa o código', 'não conferem' in t, t)
    for i, ps in enumerate(pos):
        await p.js(f"document.querySelectorAll('.cod-conf')[{i}].value = {json.dumps(palavras[ps])}")
    await p.clicar('#rec-conferir')
    await p.esperar("document.querySelector('#rec-situacao') && document.querySelector('#rec-situacao').textContent.includes('Gerado em')", 20)
    chk('REC-08', 'conferido, o código fica ativo ("Gerado em")', True)

    # ---- Esqueci o PIN por código
    await p.cmd('Page.navigate', url=base)
    await p.esperar("document.querySelector('.keypad') || document.querySelector('.who-b')", 40)
    await clicar_texto(p, 'button', 'Esqueci o PIN')
    await p.esperar("document.querySelector('#esqueci-codigo')")
    await p.clicar('#esqueci-codigo')
    await p.esperar("document.querySelector('#rec-entrada')")
    await p.js("(() => { const e = document.querySelector('#rec-entrada'); e.value = 'abacate abaixo abalar abater abduzir abelha aberto abismo'; })()")
    await pin_rotulado(p, 'PIN novo', PIN_NOVO)
    await pin_rotulado(p, 'Repita o PIN novo', PIN_NOVO)
    await p.js("document.querySelectorAll('.toast, .err').forEach(e => { e.textContent = ''; })")
    await p.clicar('#rec-ir')
    t = await texto_aviso(p)
    chk('REC-10', 'código errado é recusado com as tentativas restantes', 'Código incorreto' in t, t)
    await asyncio.sleep(1)
    await p.js(f"document.querySelector('#rec-entrada').value = {json.dumps(' '.join(palavras).upper())}")
    await pin_rotulado(p, 'PIN novo', '123456')
    await pin_rotulado(p, 'Repita o PIN novo', '123456')
    await p.clicar('#rec-ir')
    t = await texto_aviso(p)
    chk('REC-11', 'PIN novo fraco é recusado', 'sequências' in t, t)
    await asyncio.sleep(0.5)
    await pin_rotulado(p, 'PIN novo', PIN_NOVO)
    await pin_rotulado(p, 'Repita o PIN novo', PIN_NOVO)
    await p.clicar('#rec-ir')
    await p.esperar("document.querySelector('#rec-fim')", 30)
    novas = await p.js("[...document.querySelectorAll('#cod-palavras li b')].map(e => e.textContent)")
    chk('REC-12', 'depois de recuperar mostra o código NOVO (diferente do usado)', len(novas) == 8 and novas != palavras, novas)
    await p.clicar('#rec-fim')
    await p.esperar("document.querySelector('.shell')", 30)
    chk('REC-13', 'o gestor entra no app com o PIN novo', True)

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
    await pin_rotulado(p, 'PIN novo', '864209')
    await pin_rotulado(p, 'Repita o PIN novo', '864209')
    await p.clicar('#rec-ir')
    t = await texto_aviso(p)
    chk('REC-16', 'o código já usado não vale mais', 'Código incorreto' in t, t)

    # ---- sem rolagem horizontal e sem vazamento no armazenamento
    await p.cmd('Page.navigate', url=base)
    await entrar(p, PIN_NOVO)
    await p.esperar("document.querySelector('.shell')", 40)
    await p.ir('#/recuperacao')
    await p.esperar("document.querySelector('#rec-situacao')")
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
