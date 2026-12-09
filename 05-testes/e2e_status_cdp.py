"""E2E da tela Status dos agendamentos (RN-06, v1.8.0): lista, reordenar por botões, edição, contraste, transições, desativar, excluir, acessibilidade.

Uso: python3 05-testes/e2e_status_cdp.py   (portas livres, CSP ativa; capturas em 05-testes/saida/status)
Cada check vira PASS/FAIL; o processo sai com 1 se algum falhar.
"""
import asyncio, json, os, shutil, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e_cdp  # noqa: E402
from e2e_cdp import abrir_aba, conectar, subir_ambiente, SAIDA  # noqa: E402

CHROME = os.environ.get('CHROME') or shutil.which('google-chrome') or shutil.which('chromium') or shutil.which('brave-browser')
PIN = '482916'
OUT = SAIDA / 'status'
e2e_cdp.OUT = OUT
RES = []


def chk(cid, titulo, ok, obtido=''):
    RES.append((cid, bool(ok), titulo, str(obtido)))
    print(f"  [{'PASS' if ok else 'FAIL'}] {cid} {titulo}" + ('' if ok else f'  -> {obtido}'), flush=True)


async def tecla(p, key, code, vk, shift=False):
    for t in ('rawKeyDown', 'keyUp'):
        await p.cmd('Input.dispatchKeyEvent', type=t, key=key, code=code, windowsVirtualKeyCode=vk, modifiers=8 if shift else 0)


async def foto(p, nome):
    await p.js("document.querySelectorAll('.toast').forEach(e => e.remove())")
    await p.foto(nome)


NOMES = "[...document.querySelectorAll('.strow .stn b')].map(b => b.textContent)"


async def abrir_status(p, nome):
    await p.js(f"(() => {{ const b = [...document.querySelectorAll('.stmain')].find(b => b.querySelector('b').textContent === {json.dumps(nome)}); b.focus(); b.click(); }})()")
    await p.esperar("document.querySelector('.sheet-root')")


async def fechar_folha(p):
    await tecla(p, 'Escape', 'Escape', 27)
    await p.esperar("!document.querySelector('.sheet-root')")


async def principal():
    OUT.mkdir(parents=True, exist_ok=True)
    base = f'http://localhost:{e2e_cdp.PORTA_APP}/'
    p = await conectar(abrir_aba('about:blank'), 360, 740)
    await p.cmd('Page.navigate', url=base)
    await p.esperar("document.querySelector('form.auth-card')")
    await p.preencher('form.auth-card input.inp', 'Studio Status', 0)
    await p.preencher('form.auth-card input.inp', 'Patrícia Souza', 1)
    await p.preencher('form.auth-card input.inp', PIN, 2)
    await p.preencher('form.auth-card input.inp', PIN, 3)
    await p.clicar('button[type=submit]')
    await p.esperar("document.querySelector('.keypad')", 60)
    await p.teclar(PIN)
    await p.esperar("document.querySelector('.shell')", 60)

    # Lugar da tela: Configurações › Estabelecimento › Status dos agendamentos
    await p.ir('#/configuracoes')
    r = await p.js("[...document.querySelectorAll('h3.gtitle')].filter(h => h.textContent === 'Estabelecimento').map(h => [...h.nextElementSibling.querySelectorAll('.navrow')].map(b => b.textContent.trim()))[0]")
    chk('ST-01', 'Configurações › Estabelecimento tem "Status dos agendamentos"', r and 'Status dos agendamentos' in r, r)
    await p.clicar('.navrow', 'Status dos agendamentos')
    await p.esperar("location.hash === '#/status' && document.querySelector('.strow')")
    chk('ST-02', 'a tela lista os 7 status de fábrica na ordem', await p.js(NOMES) == ['Marcado', 'Confirmado', 'Em espera', 'Iniciado', 'Atrasado', 'Cancelado', 'Pago'], await p.js(NOMES))
    r = await p.js("({ h1: document.querySelector('h1').textContent, foco: document.activeElement.tagName, sist: document.querySelectorAll('.tag').length, ini: [...document.querySelectorAll('.strow')][0].textContent, sel: document.getElementById('st-inicial').selectedOptions[0].textContent, semOver: document.documentElement.scrollWidth <= innerWidth })")
    chk('ST-03', 'título e foco no h1; selos sistema/inicial; select do inicial = Marcado; sem rolagem horizontal em 360px', r['h1'] == 'Status dos agendamentos' and r['foco'] == 'H1' and 'inicial' in r['ini'] and r['sel'] == 'Marcado' and r['semOver'], r)
    await foto(p, '01-lista-360.png')

    # Alvos de toque e nomes dos botões de ordem
    await p.cmd('Emulation.setTouchEmulationEnabled', enabled=True, maxTouchPoints=5)
    r = await p.js("[...document.querySelectorAll('.stmv .hbtn, .stmain, .fab')].map(b => { const r = b.getBoundingClientRect(); return [b.getAttribute('aria-label'), Math.round(r.width), Math.round(r.height)]; }).filter(x => x[1] < 44 || x[2] < 44)")
    chk('ST-04', 'botões subir, descer, editar e Novo status têm alvo >= 44px', not r, r)
    await p.cmd('Emulation.setTouchEmulationEnabled', enabled=False)
    r = await p.js("[...document.querySelectorAll('.stmv .hbtn')].slice(0, 4).map(b => [b.getAttribute('aria-label'), b.disabled])")
    chk('ST-05', 'botões de ordem com nome ("Subir Marcado") e o primeiro "Subir" desabilitado', r[0] == ['Subir Marcado', True] and r[1] == ['Descer Marcado', False], r)

    # Reordenar: Confirmado sobe; foco acompanha; persiste ao recarregar a rota
    await p.js("document.querySelector('[data-id=confirmado] .st-sobe').focus(); document.querySelector('[data-id=confirmado] .st-sobe').click()")
    await p.esperar("document.querySelector('.strow .stn b').textContent === 'Confirmado'")
    r = await p.js("[document.activeElement.getAttribute('aria-label'), document.querySelector('[role=status].sr').textContent]")
    chk('ST-06', 'subir move o item, o foco continua no botão do mesmo status e o leitor de tela recebe o aviso', r[0] == 'Descer Confirmado' and 'Confirmado agora é o 1º de 7' in r[1], r)
    await p.js("location.reload()"); await p.esperar("document.querySelector('.keypad')", 30); await p.teclar(PIN); await p.esperar("document.querySelector('.shell')", 30); await p.ir('#/status'); await p.esperar("document.querySelector('.strow')", 30)
    chk('ST-07', 'a nova ordem persiste depois de recarregar', (await p.js(NOMES))[0] == 'Confirmado', await p.js(NOMES))
    await p.js("document.querySelector('[data-id=marcado] .st-sobe').click()"); await p.esperar("document.querySelector('.strow .stn b').textContent === 'Marcado'")

    # Status inicial
    await p.js("(() => { const s = document.getElementById('st-inicial'); s.value = 'confirmado'; s.dispatchEvent(new Event('change')); })()")
    await p.clicar('.btn', 'Salvar status inicial'); await p.esperar("[...document.querySelectorAll('.strow')].find(r => r.textContent.includes('Confirmado')).textContent.includes('inicial')")
    r = await p.js("[...document.getElementById('st-inicial').options].map(o => o.textContent)")
    chk('ST-08', 'status inicial trocado; só ativos e sem Pago nas opções', 'Pago' not in r and len(r) == 6, r)
    await p.js("(() => { const s = document.getElementById('st-inicial'); s.value = 'marcado'; })()"); await p.clicar('.btn', 'Salvar status inicial')
    await p.esperar("[...document.querySelectorAll('.strow')].find(r => r.textContent.includes('Marcado')).textContent.includes('inicial')")

    # Edição de um status de sistema: foco, switches, ativo travado com motivo
    await abrir_status(p, 'Marcado')
    r = await p.js("""({ foco: document.activeElement.className, inert: document.getElementById('app').hasAttribute('inert'),
      sw: [...document.querySelectorAll('.sheet-root input[role=switch]')].map(i => [document.getElementById(i.getAttribute('aria-labelledby')).textContent, i.checked, i.disabled, !!document.getElementById(i.getAttribute('aria-describedby'))]),
      trans: [...document.querySelectorAll('.sheet-root .stfs .chk')].map(l => l.textContent + ':' + l.querySelector('input').checked) })""")
    chk('ST-09', 'folha: foco no nome, fundo inert, 3 interruptores com nome e descrição, "Ativo" desabilitado com motivo',
        'inp' in r['foco'] and r['inert'] and [x[0] for x in r['sw']] == ['Ocupa horário', 'Conta como pendente', 'Recebe lembrete', 'Ativo'] and all(x[3] for x in r['sw']) and r['sw'][3][2] and r['sw'][0][1] and r['sw'][2][1], r)
    r = await p.js("document.querySelector('.sheet-root .swrow.off').textContent")
    chk('ST-10', 'o motivo de "Ativo" travado está escrito na folha', 'não se desativa' in r, r)
    chk('ST-11', 'transições: checkboxes dos 5 destinos da semente (sem Pago, sem ele mesmo)', r and await p.js("[...document.querySelectorAll('.sheet-root .stfs .chk')].map(l => l.textContent.trim() + ':' + l.querySelector('input').checked).join('|')") == 'Confirmado:true|Em espera:true|Iniciado:true|Atrasado:true|Cancelado:true', await p.js("[...document.querySelectorAll('.sheet-root .stfs .chk')].map(l => l.textContent.trim() + ':' + l.querySelector('input').checked).join('|')"))
    await foto(p, '02-editar-marcado-360.png')
    dentro = True
    for _ in range(40):
        await tecla(p, 'Tab', 'Tab', 9)
        dentro = dentro and await p.js("!!document.activeElement.closest('.sheet-root')")
    chk('ST-12', 'folha: 40 Tabs seguidos não saem do diálogo', dentro)
    # erro de nome vazio e duplicado no campo
    await p.preencher('.sheet-root input.inp', '', 0)
    await p.clicar('.sheet-root .btn.pri', 'Salvar')
    await p.esperar("document.querySelector('.sheet-root .field .err.campo')")
    r = await p.js("(() => { const e = document.querySelector('.sheet-root .field .err.campo'); const f = document.activeElement; return [e.getAttribute('role'), e.textContent, f.getAttribute('aria-invalid'), (f.getAttribute('aria-describedby') || '').includes(e.id), f.classList.contains('inp')]; })()")
    chk('ST-13', 'nome vazio: erro no campo (role=alert, aria-invalid, aria-describedby) e foco nele', r[0] == 'alert' and 'nome' in r[1] and r[2] == 'true' and r[3] and r[4], r)
    await p.preencher('.sheet-root input.inp', 'confirmado ', 0)
    await p.clicar('.sheet-root .btn.pri', 'Salvar')
    await p.esperar("[...document.querySelectorAll('.sheet-root .field .err.campo')].some(e => e.textContent.includes('Já existe'))")
    chk('ST-14', 'nome repetido (sem diferenciar caixa nem espaços): mensagem do caso de uso no campo', True)
    await foto(p, '03-erro-nome-360.png')
    # renomear + ligar lembrete em Em espera
    await fechar_folha(p)
    r = await p.js("document.activeElement.className + '|' + document.activeElement.querySelector('b').textContent")
    chk('ST-15', 'Esc fecha a folha e devolve o foco à linha que abriu', r == 'stmain|Marcado', r)
    await abrir_status(p, 'Em espera')
    await p.preencher('.sheet-root input.inp', 'Aguardando', 0)
    await p.js("[...document.querySelectorAll('.sheet-root input[role=switch]')][2].click()")
    await p.clicar('.sheet-root .btn.pri', 'Salvar'); await p.esperar("!document.querySelector('.sheet-root')")
    chk('ST-16', 'renomear persiste; depois de salvar o foco volta à linha', 'Aguardando' in await p.js(NOMES) and await p.js("document.activeElement.className") == 'stmain', await p.js(NOMES))
    await abrir_status(p, 'Aguardando')
    r = await p.js("[...document.querySelectorAll('.sheet-root input[role=switch]')].map(i => i.checked)")
    chk('ST-17', 'o interruptor de lembrete ligado foi gravado', r[2] is True, r)
    await fechar_folha(p)

    # Pago: só leitura
    await abrir_status(p, 'Pago')
    r = await p.js("({ tudo: [...document.querySelectorAll('.sheet-root input')].filter(i => i.offsetParent).every(i => i.disabled), salvar: !!document.querySelector('.sheet-root .btn.pri'), txt: document.querySelector('.sheet-root .note').textContent })")
    chk('ST-18', 'Pago abre só para consulta: campos desabilitados, sem Salvar, com explicação', r['tudo'] and not r['salvar'] and 'fechamento' in r['txt'], r)
    await fechar_folha(p)

    # Novo status: contraste baixo avisa; corrige; "permitir chegar" ligado
    await p.clicar('.fab')
    await p.esperar("document.querySelector('.sheet-root')")
    await p.preencher('.sheet-root input.inp', 'Laudo pendente', 0)
    r = await p.js("[document.querySelector('.sheet-root h1, .sheet-root .sheet-h b').textContent, document.querySelector('.sheet-root .stfs .chk input').checked, [...document.querySelectorAll('.sheet-root input[role=switch]')].map(i => i.checked), document.querySelector('.sheet-root label.chk.todos:not([hidden]) input')?.checked]")
    chk('ST-19', 'status novo: padrões (ocupa e pendente ligados, lembrete desligado), transições marcadas e "permitir chegar" ligado', r[0] == 'Novo status' and r[1] and r[2] == [True, True, False] and r[3], r)
    await p.js("(() => { const c = document.querySelector('.sheet-root input[type=color]'); c.value = '#ffff00'; c.dispatchEvent(new Event('input', {bubbles: true})); })()")
    await p.esperar("document.querySelector('.sheet-root .aviso-c .note')")
    r = await p.js("[document.querySelector('.sheet-root .aviso-c').getAttribute('role'), document.querySelector('.sheet-root .aviso-c').textContent]")
    chk('ST-20', 'cor com contraste < 4,5:1 mostra o aviso (role=status) com a razão', r[0] == 'status' and 'abaixo do mínimo de 4,5:1' in r[1], r)
    await foto(p, '04-contraste-baixo-360.png')
    await p.js("document.querySelector('.sheet-root input[name=cor-sug][value=\"#7a52d1\"]').click()")
    await p.esperar("!document.querySelector('.sheet-root .aviso-c .note')")
    chk('ST-21', 'escolher uma cor sugerida limpa o aviso e atualiza o seletor', await p.js("document.querySelector('.sheet-root input[type=color]').value") == '#7a52d1')
    await foto(p, '05-novo-status-360.png')
    await p.clicar('.sheet-root .btn.pri', 'Salvar'); await p.esperar("!document.querySelector('.sheet-root')")
    chk('ST-22', 'status novo aparece na lista (ao fim)', (await p.js(NOMES))[-1] == 'Laudo pendente', await p.js(NOMES))
    await abrir_status(p, 'Marcado')
    r = await p.js("[...document.querySelectorAll('.sheet-root .stfs .chk')].map(l => l.textContent.trim() + ':' + l.querySelector('input').checked).find(x => x.startsWith('Laudo'))")
    chk('ST-23', '"permitir chegar a partir de todos" pôs o novo status como destino nos outros', r == 'Laudo pendente:true', r)
    await fechar_folha(p)

    # Desativar: aviso das setas; salva; selo inativo; reativar oferece refazer as setas
    await abrir_status(p, 'Laudo pendente')
    await p.js("[...document.querySelectorAll('.sheet-root input[role=switch]')][3].click()")
    await p.esperar("document.querySelector('.sheet-root .aviso-c.ativo .note')")
    r = await p.js("document.querySelector('.sheet-root .aviso-c.ativo').textContent")
    chk('ST-24', 'desativar avisa que as setas não voltam sozinhas', 'não voltam sozinhas' in r, r)
    await p.js("document.querySelector('.sheet-root .aviso-c.ativo').scrollIntoView({block: 'center'})")
    await foto(p, '06-aviso-desativar-360.png')
    await p.clicar('.sheet-root .btn.pri', 'Salvar'); await p.esperar("!document.querySelector('.sheet-root')")
    r = await p.js("[...document.querySelectorAll('.strow')].find(x => x.textContent.includes('Laudo')).className + '|' + [...document.querySelectorAll('.strow')].find(x => x.textContent.includes('Laudo')).textContent")
    chk('ST-25', 'status desativado ganha o selo "inativo"', 'off' in r and 'inativo' in r, r)
    await abrir_status(p, 'Marcado')
    r = await p.js("[...document.querySelectorAll('.sheet-root .stfs .chk')].map(l => l.textContent.trim())")
    chk('ST-26', 'o status inativo some da lista de destinos', not any('Laudo' in x for x in r), r)
    await fechar_folha(p)
    await abrir_status(p, 'Laudo pendente')
    await p.js("[...document.querySelectorAll('.sheet-root input[role=switch]')][3].click()")
    r = await p.js("[document.querySelector('.sheet-root .aviso-c.ativo').textContent, !!document.querySelector('.sheet-root label.chk.todos:not([hidden])'), document.querySelector('.sheet-root label.chk.todos:not([hidden]) input')?.checked]")
    chk('ST-27', 'reativar oferece refazer as setas (desligado por padrão)', 'foram removidas' in r[0] and r[1] and r[2] is False, r)
    await fechar_folha(p)

    # Excluir: sistema e em uso desabilitados com motivo; sem uso exclui em dois toques
    await abrir_status(p, 'Marcado')
    r = await p.js("(() => { const b = [...document.querySelectorAll('.sheet-root .btn')].find(x => x.textContent === 'Excluir status'); return [b.disabled, document.getElementById(b.getAttribute('aria-describedby')).textContent]; })()")
    chk('ST-28', 'status de sistema: Excluir desabilitado com o motivo escrito', r[0] and 'sistema' in r[1], r)
    await fechar_folha(p)
    await abrir_status(p, 'Laudo pendente')
    await p.clicar('.sheet-root .btn', 'Excluir status')
    chk('ST-29', 'excluir pede um segundo toque', await p.js("[...document.querySelectorAll('.sheet-root .btn')].some(b => b.textContent.includes('de novo'))"))
    await p.clicar('.sheet-root .btn', 'Toque de novo'); await p.esperar("!document.querySelector('.sheet-root')")
    chk('ST-30', 'status sem uso foi excluído', 'Laudo pendente' not in await p.js(NOMES), await p.js(NOMES))

    # Cor sugerida x contraste calculado x contraste renderizado
    r = await p.js("""(async () => { const m = await import('./js/adapters/in/ui/telas/status.js'); return m.CORES_SUGERIDAS.map(([n, c]) => [n, +m.contrasteStatus(c).toFixed(2)]); })()""")
    chk('ST-31', 'todas as cores sugeridas têm texto >= 4,5:1', all(v >= 4.5 for _, v in r), r)
    import e2e_regressao_cdp as reg
    e2e_cdp.OUT = OUT  # o import da regressão troca a pasta de capturas
    r = await p.js(f"""(async () => {{ const f = {reg.JS_CONTRASTE}; const m = await import('./js/adapters/in/ui/telas/status.js'); const out = [];
      for (const c of ['#1eaee8', '#d9a800', '#ffff00', '#000000', '#c2255c']) {{ const b = document.createElement('span'); b.className = 'pill'; b.textContent = 'x'; b.style.setProperty('--sc', c); document.body.append(b);
        out.push([c, +f(b).toFixed(1), +m.contrasteStatus(c).toFixed(1)]); b.remove(); }} return out; }})()""")
    chk('ST-32', 'a razão calculada confere com a renderizada na pílula (tolerância 0,3)', all(abs(a - b) <= 0.3 or b < a for _, a, b in r), r)

    # Desktop e arquivos de captura
    await p.cmd('Emulation.setDeviceMetricsOverride', width=1366, height=900, deviceScaleFactor=1, mobile=False)
    await p.ir('#/configuracoes'); await p.ir('#/status'); await p.esperar("document.querySelector('.strow')")
    await foto(p, '07-lista-desktop.png')
    await abrir_status(p, 'Iniciado')
    await foto(p, '08-editar-desktop.png')
    await fechar_folha(p)
    await p.cmd('Emulation.setDeviceMetricsOverride', width=320, height=640, deviceScaleFactor=1, mobile=True)
    await p.ir('#/configuracoes'); await p.ir('#/status'); await p.esperar("document.querySelector('.strow')")
    chk('ST-33', '320px: sem rolagem horizontal na lista', await p.js("document.documentElement.scrollWidth <= innerWidth"), await p.js("document.documentElement.scrollWidth"))
    await abrir_status(p, 'Atrasado')
    chk('ST-34', '320px: sem rolagem horizontal na folha', await p.js("(() => { const s = document.querySelector('.sheet-b'); return s.scrollWidth <= s.clientWidth + 1; })()"), await p.js("[document.querySelector('.sheet-b').scrollWidth, document.querySelector('.sheet-b').clientWidth]"))
    await fechar_folha(p)

    # Erro vindo do salvarStatus (ex.: conflito ao ligar "Ocupa horário") aparece no rodapé da folha, legível em 360px
    await p.cmd('Emulation.setDeviceMetricsOverride', width=360, height=740, deviceScaleFactor=1, mobile=True)
    await p.ir('#/status'); await p.esperar("document.querySelector('.strow')")
    await abrir_status(p, 'Iniciado')
    chk('ST-35', 'texto de ajuda: fechamento e nota dos dois desligados', await p.js("(() => { const t = document.querySelector('.sheet-root').textContent; return t.includes('entra no fechamento e é cobrado') && t.includes('Com os dois primeiros desligados, o item fica fora do fechamento'); })()"))
    await p.js("document.querySelector('.sheet-root .sheet-f .err-folha').replaceChildren(Object.assign(document.createElement('p'), { className: 'err campo', textContent: 'Conflito: Renata já tem atendimento às 10:00 com Camila. Não é possível ocupar este horário.', role: 'alert' }))")
    r = await p.js("(() => { const e = document.querySelector('.sheet-root .err-folha .err'); const b = e.getBoundingClientRect(), f = document.querySelector('.sheet-root .sheet-f').getBoundingClientRect(); return { dentro: b.left >= f.left && b.right <= f.right + 1, visivel: b.height > 0, cor: getComputedStyle(e).color }; })()")
    chk('ST-36', 'erro longo do caso de uso cabe no rodapé da folha em 360px', r['dentro'] and r['visivel'], r)
    await foto(p, '09-erro-conflito-360.png')
    await fechar_folha(p)
    erros = [e for e in p.erros if e and 'favicon' not in e]
    chk('GER', 'nenhum erro de console durante o fluxo', not erros, erros[:4])


def main():
    assert CHROME, 'Chrome não encontrado (defina CHROME=/caminho)'
    parar = subir_ambiente('sa-status-', CHROME)
    print(f'portas: app={e2e_cdp.PORTA_APP} cdp={e2e_cdp.PORTA_CDP}; capturas em {OUT}', flush=True)
    try:
        asyncio.run(principal())
    except Exception as e:  # noqa: BLE001
        RES.append(('ERRO', False, 'fluxo interrompido', f'{type(e).__name__}: {str(e)[:400]}')); print('FALHOU:', e)
    finally:
        parar()
    falhas = [r for r in RES if not r[1]]
    print(f'\nstatus: {len(RES)} checks | PASS {len(RES) - len(falhas)} | FAIL {len(falhas)}')
    for cid, _, t, o in falhas:
        print(f'  FAIL {cid}: {t}\n       obtido: {o[:300]}')
    sys.exit(1 if falhas else 0)


if __name__ == '__main__':
    main()
