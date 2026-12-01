"""QA 1.8.0 (reteste): ligar "Ocupa horário" num status com dois agendamentos sobrepostos de verdade, de ponta a ponta pela interface (360px).

Uso: python3 05-testes/e2e_qa_conflito_cdp.py
"""
import asyncio, json, os, shutil, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e_cdp  # noqa: E402
from e2e_cdp import abrir_aba, conectar, subir_ambiente, confirmar_passado, SAIDA  # noqa: E402

CHROME = os.environ.get('CHROME') or shutil.which('google-chrome') or shutil.which('chromium') or shutil.which('brave-browser')
PIN = '482916'
OUT = SAIDA / 'qa-conflito'
e2e_cdp.OUT = OUT
RES = []


def chk(cid, titulo, ok, obtido=''):
    RES.append((cid, bool(ok), titulo, str(obtido)))
    print(f"  [{'PASS' if ok else 'FAIL'}] {cid} {titulo}" + ('' if ok else f'  -> {obtido}'), flush=True)


async def novo_item(p, hora):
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
    await confirmar_passado(p)


async def ultimo_para(p, nome):
    await p.js("[...document.querySelectorAll('.stbtn')].pop().click()")
    await p.esperar("document.querySelector('.sheet-root .opt')")
    await p.js(f"[...document.querySelectorAll('.sheet-root .opt')].find(o => o.textContent === {json.dumps(nome)}).click()")
    await p.esperar(f"[...document.querySelectorAll('.stbtn')].pop().textContent.includes({json.dumps(nome)})")


async def abrir_status(p, nome):
    await p.ir('#/status'); await p.esperar("document.querySelector('.strow')")
    await p.js(f"[...document.querySelectorAll('.stmain')].find(b => b.querySelector('b').textContent === {json.dumps(nome)}).click()")
    await p.esperar("document.querySelector('.sheet-root')")


SW = "(t) => [...document.querySelectorAll('.sheet-root input[role=switch]')].find(i => document.getElementById(i.getAttribute('aria-labelledby')).textContent === t)"


async def principal():
    OUT.mkdir(parents=True, exist_ok=True)
    base = f'http://localhost:{e2e_cdp.PORTA_APP}/'
    p = await conectar(abrir_aba('about:blank'), 360, 740)
    await p.cmd('Page.navigate', url=base)
    await p.esperar("document.querySelector('form.auth-card')")
    await p.preencher('form.auth-card input.inp', 'Studio Conflito', 0)
    await p.preencher('form.auth-card input.inp', 'Patrícia Souza', 1)
    await p.preencher('form.auth-card input.inp', PIN, 2)
    await p.preencher('form.auth-card input.inp', PIN, 3)
    await p.js("(() => { const c = document.getElementById('ex'); if (c && !c.checked) c.click(); })()")
    await p.clicar('button[type=submit]')
    await p.esperar("document.querySelector('.keypad')", 60)
    await p.teclar(PIN)
    await p.esperar("document.querySelector('.shell')", 60)

    # status Encaixe: não ocupa horário, é pendente
    await p.ir('#/status'); await p.esperar("document.querySelector('.strow')")
    await p.clicar('.fab'); await p.esperar("document.querySelector('.sheet-root')")
    await p.preencher('.sheet-root input.inp', 'Encaixe', 0)
    await p.js(f"({SW})('Ocupa horário').click()")
    chk('CF-01', 'Encaixe nasce com Ocupa horário desligado e Pendente ligado', await p.js(f"[({SW})('Ocupa horário').checked, ({SW})('Conta como pendente').checked]") == [False, True])
    await p.clicar('.sheet-root .btn.pri', 'Salvar')
    await p.esperar("[...document.querySelectorAll('.strow .stn b')].some(b => b.textContent === 'Encaixe')")

    # dois agendamentos sobrepostos de verdade (mesma profissional, mesmo horário, mesmo dia)
    await novo_item(p, '10:00'); await p.esperar("location.hash.startsWith('#/comanda')")
    await ultimo_para(p, 'Encaixe')
    await novo_item(p, '10:00'); await p.esperar("location.hash.startsWith('#/comanda') && document.querySelectorAll('.card.item').length === 2", 15)
    comanda = await p.js("location.hash")
    chk('CF-02', 'o segundo agendamento às 10:00 foi aceito (o primeiro, em Encaixe, não ocupa)', True)
    st = await p.js("[...document.querySelectorAll('.stbtn')].map(b => b.textContent.trim())")
    chk('CF-03', 'a comanda tem um item Encaixe e um Marcado, ambos 10:00 da mesma profissional', sorted(st) == ['Encaixe', 'Marcado'], st)

    # ligar Ocupa horário: deve recusar na folha, com a mensagem de conflito, sem rolagem horizontal e legível em 360px
    await abrir_status(p, 'Encaixe')
    await p.js(f"({SW})('Ocupa horário').click()")
    await p.clicar('.sheet-root .btn.pri', 'Salvar')
    await p.esperar("document.querySelector('.sheet-root .err-folha [role=alert]')")
    r = await p.js("""(() => { const e = document.querySelector('.sheet-root .err-folha [role=alert]'); const b = e.getBoundingClientRect(); const sh = document.querySelector('.sheet-root');
      return { txt: e.textContent, dentro: b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight && b.top >= 0, scroll: document.documentElement.scrollWidth <= innerWidth, sheetScroll: sh.scrollWidth <= sh.clientWidth + 1, aberta: !!sh }; })()""")
    chk('CF-04', 'recusado na folha: mensagem fala do conflito, com contagem e primeiro horário', 'conflito' in r['txt'] and '10:00' in r['txt'] and 'Ocupa horário' in r['txt'], r['txt'])
    chk('CF-05', 'mensagem visível dentro da tela de 360px, sem rolagem horizontal da página nem da folha', r['dentro'] and r['scroll'] and r['sheetScroll'], r)
    await p.foto('conflito-360.png')
    await tecla_esc(p)
    await abrir_status(p, 'Encaixe')
    chk('CF-06', 'nada foi gravado: reabrir mostra Ocupa horário ainda desligado', await p.js(f"({SW})('Ocupa horário').checked") is False)
    await tecla_esc(p)

    # resolver o conflito (cancelar o item Marcado) e ligar de novo
    await p.ir(comanda); await p.esperar("document.querySelectorAll('.stbtn').length === 2")
    await p.js("[...document.querySelectorAll('.stbtn')].find(b => b.textContent.includes('Marcado')).click()")
    await p.esperar("document.querySelector('.sheet-root .opt')")
    await p.js("[...document.querySelectorAll('.sheet-root .opt')].find(o => o.textContent === 'Cancelado').click()")
    await p.esperar("[...document.querySelectorAll('.stbtn')].some(b => b.textContent.includes('Cancelado'))")
    await abrir_status(p, 'Encaixe')
    await p.js(f"({SW})('Ocupa horário').click()")
    await p.clicar('.sheet-root .btn.pri', 'Salvar')
    await p.esperar("!document.querySelector('.sheet-root')")
    await abrir_status(p, 'Encaixe')
    chk('CF-07', 'conflito resolvido (Marcado cancelado): ligar passa e fica gravado', await p.js(f"({SW})('Ocupa horário').checked") is True)
    await tecla_esc(p)
    erros = [e for e in p.erros if e and 'favicon' not in e]
    chk('GER', 'sem erro de console', not erros, erros[:4])


async def tecla_esc(p):
    for t in ('rawKeyDown', 'keyUp'):
        await p.cmd('Input.dispatchKeyEvent', type=t, key='Escape', code='Escape', windowsVirtualKeyCode=27)
    await p.esperar("!document.querySelector('.sheet-root')")


def main():
    assert CHROME, 'Chrome não encontrado'
    parar = subir_ambiente('sa-conflito-', CHROME)
    print(f'portas: app={e2e_cdp.PORTA_APP} cdp={e2e_cdp.PORTA_CDP}', flush=True)
    try:
        asyncio.run(principal())
    except Exception as e:  # noqa: BLE001
        RES.append(('ERRO', False, 'fluxo interrompido', f'{type(e).__name__}: {str(e)[:500]}')); print('FALHOU:', e)
    finally:
        parar()
    falhas = [r for r in RES if not r[1]]
    print(f'\nconflito: {len(RES)} checks | PASS {len(RES) - len(falhas)} | FAIL {len(falhas)}')
    for cid, _, t, o in falhas:
        print(f'  FAIL {cid}: {t}\n       obtido: {o[:400]}')
    sys.exit(1 if falhas else 0)


if __name__ == '__main__':
    main()
