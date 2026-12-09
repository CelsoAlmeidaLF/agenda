"""E2E de regressão dos achados corrigidos em 26/11 (acessibilidade U-01..U-17 e S-11) na agenda genérica.

Uso: python3 05-testes/e2e_regressao_cdp.py   (portas livres, CSP ativa; capturas em 05-testes/saida/regressao)
Cada check vira PASS/FAIL com o id do achado; o processo sai com 1 se algum falhar. T-11 e S-08/S-09/S-12 estão nos
testes unitários (agenda-vinculos, backup-v2) e no e2e_backup_cdp.py.
"""
import asyncio, json, os, shutil, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e_cdp  # noqa: E402
from e2e_cdp import abrir_aba, conectar, confirmar_passado, subir_ambiente, SAIDA  # noqa: E402

CHROME = os.environ.get('CHROME') or shutil.which('google-chrome') or shutil.which('chromium') or shutil.which('brave-browser')
PIN = '482916'
OUT = SAIDA / 'regressao'
e2e_cdp.OUT = OUT
RES = []


def chk(cid, titulo, ok, obtido=''):
    RES.append((cid, bool(ok), titulo, str(obtido)))
    print(f"  [{'PASS' if ok else 'FAIL'}] {cid} {titulo}" + ('' if ok else f'  -> {obtido}'), flush=True)


async def tab(p, shift=False):
    for t in ('rawKeyDown', 'keyUp'):
        await p.cmd('Input.dispatchKeyEvent', type=t, key='Tab', code='Tab', windowsVirtualKeyCode=9, modifiers=8 if shift else 0)


async def esc(p):
    for t in ('rawKeyDown', 'keyUp'):
        await p.cmd('Input.dispatchKeyEvent', type=t, key='Escape', code='Escape', windowsVirtualKeyCode=27)


# Razão de contraste WCAG entre o texto e o primeiro fundo opaco do elemento (ou de seus ancestrais).
JS_CONTRASTE = """(el) => {
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = (css) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = '#000'; cv.fillStyle = css; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return { r: d[0], g: d[1], b: d[2], a: d[3] / 255 }; };
  const lum = ({ r, g, b }) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const camadas = []; for (let n = el; n; n = n.parentElement) camadas.unshift(rgba(getComputedStyle(n).backgroundColor));
  let f = { r: 255, g: 255, b: 255 };  // compõe do fundo da página até o elemento, com o alfa de cada camada
  for (const c of camadas) f = { r: c.r * c.a + f.r * (1 - c.a), g: c.g * c.a + f.g * (1 - c.a), b: c.b * c.a + f.b * (1 - c.a) };
  const t = rgba(getComputedStyle(el).color);
  const [a, b] = [lum(t), lum(f)];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}"""


LIGADAS = """[...document.querySelectorAll('.field')].filter(f => f.querySelector('small:not(.err)')).map(f => { const c = f.querySelector('input,select,textarea');
  const d = (c.getAttribute('aria-describedby') || '').split(' ').filter(Boolean); return { campo: f.querySelector('label').textContent, ok: d.length > 0 && d.every(i => document.getElementById(i)) }; })"""


async def contraste(p, seletor):
    r = await p.js(f"""(() => {{ const f = {JS_CONTRASTE}; return [...document.querySelectorAll({json.dumps(seletor)})].filter(e => e.offsetParent !== null && e.textContent.trim()).map(e => +f(e).toFixed(2)); }})()""")
    return r


async def principal():
    OUT.mkdir(parents=True, exist_ok=True)
    base = f'http://localhost:{e2e_cdp.PORTA_APP}/'
    p = await conectar(abrir_aba('about:blank'), 390, 844)
    await p.cmd('Page.navigate', url=base)
    await p.esperar("document.querySelector('form.auth-card')")

    # U-05: todo campo de senha tem o olho (já na tela de configuração)
    async def olhos(escopo='document'):
        return await p.js(f"""(() => {{ const ins = [...{escopo}.querySelectorAll('input[type=password]')];
          return {{ n: ins.length, sem: ins.filter(i => !i.parentElement.querySelector('button[aria-pressed]')).length }}; }})()""")
    r = await olhos()
    chk('U-05a', 'setup: campos de PIN têm botão de olho', r['n'] >= 2 and r['sem'] == 0, r)
    await p.js("document.querySelector('form.auth-card input[type=password]').parentElement.querySelector('button[aria-pressed]').click()")
    r = await p.js("(() => { const i = document.querySelector('form.auth-card input'); const b = [...document.querySelectorAll('form.auth-card button[aria-pressed]')][0]; return [b.getAttribute('aria-pressed'), b.getAttribute('aria-label'), b.querySelector('svg') !== null, b.getBoundingClientRect().width]; })()")
    chk('U-05b', 'olho alterna (aria-pressed), tem rótulo, ícone SVG e alvo >= 24px', r[0] == 'true' and r[1] and r[2] and r[3] >= 24, r)

    # Configuração e acesso
    await p.preencher('form.auth-card input.inp', 'Studio Regressão', 0)
    await p.preencher('form.auth-card input.inp', 'Patrícia Souza', 1)
    await p.preencher('form.auth-card input.inp', PIN, 2)
    await p.preencher('form.auth-card input.inp', PIN, 3)
    await p.clicar('button[type=submit]')
    await p.esperar("document.querySelector('.keypad')", 60)
    await p.teclar(PIN)
    await p.esperar("document.querySelector('.grid')", 60)

    # U-08: título por tela, foco no h1, sem aria-live no #app
    r = await p.js("[document.title, document.activeElement.tagName, document.querySelector('main').tabIndex, document.getElementById('app').hasAttribute('aria-live'), document.querySelector('header h1').tabIndex]")
    chk('U-08a', 'agenda: título da página, foco no h1 e #app sem aria-live', r[0].endswith('Studio Agenda') and r[0] != 'Studio Agenda' and r[1] == 'H1' and r[3] is False, r)
    t1 = r[0]
    await p.ir('#/clientes'); await p.esperar("document.querySelector('.clirow')")
    r = await p.js("[document.title, document.activeElement.tagName]")
    chk('U-08b', 'clientes: o título muda com a tela e o foco vai ao h1', r[0] != t1 and r[1] == 'H1', r)

    # Cria um atendimento para a grade (hoje, 10:00 com Camila)
    await p.js("location.hash = '#/novo?d=' + new Date().toISOString().slice(0, 10)")
    await p.esperar("document.querySelector('.searchbar input')")
    await p.preencher('.searchbar input', 'Ren'); await p.esperar("document.querySelector('.clirow')"); await p.clicar('.clirow')
    await p.esperar("document.querySelector('form.stack select')")
    await p.js("""(() => { const s = document.querySelectorAll('form.stack select')[0];
      s.value = [...s.options].find(o => o.textContent.includes('Camila')).value; s.dispatchEvent(new Event('change')); })()""")
    await p.preencher('form.stack input[type=time]', '10:00')
    await p.js("document.querySelector('form.stack').requestSubmit()")
    await confirmar_passado(p)
    await p.esperar("location.hash.startsWith('#/comanda')")

    # U-09: Serviço/Produto são botões com aria-current, sem role=tab
    await p.js("location.hash = '#/novo'"); await p.esperar("document.querySelector('.searchbar input')")
    await p.preencher('.searchbar input', 'Mari'); await p.esperar("document.querySelector('.clirow')"); await p.clicar('.clirow', 'Mariana')
    await p.esperar("document.querySelector('.seg button')")
    r = await p.js("({ tabs: document.querySelectorAll('.seg [role=tab]').length, botoes: document.querySelectorAll('.seg button').length, atual: [...document.querySelectorAll('.seg button[aria-current]')].map(b => b.textContent) })")
    chk('U-09', 'abas Serviço/Produto: botões com aria-current e sem role=tab', r['tabs'] == 0 and r['botoes'] == 2 and len(r['atual']) == 1, r)

    # U-17: dica ligada ao campo (aria-describedby aponta para um elemento existente)
    await p.ir('#/backup'); await p.esperar("document.querySelector('input[type=password]')")  # 1.9.0: o backup saiu de Segurança
    r = await p.js(LIGADAS)
    chk('U-17b', 'campo de senha do backup: a dica está ligada ao campo (aria-describedby)', len(r) >= 1 and all(x['ok'] for x in r), r)
    r = await olhos()
    chk('U-05c', 'Backup: todos os campos de senha/PIN têm olho', r['n'] >= 4 and r['sem'] == 0, r)
    await p.ir('#/seguranca'); await p.esperar("document.querySelector('input[type=password]')")
    r = await olhos()
    chk('U-05c2', 'Segurança: todos os campos de PIN têm olho', r['n'] >= 2 and r['sem'] == 0, r)
    await p.ir('#/meupin'); await p.esperar("document.querySelector('input[type=password]')")
    r = await olhos()
    chk('U-05d', 'Meu PIN: todos os campos têm olho', r['n'] >= 1 and r['sem'] == 0, r)

    # U-01: folha com foco preso, fundo inert, Esc fecha e devolve o foco
    await p.ir('#/agenda'); await p.esperar("document.querySelector('.gnovo')")
    await p.js("(() => { const b = document.querySelector('.gnovo'); b.focus(); b.click(); })()")
    await p.esperar("document.querySelector('.sheet-root')")
    r = await p.js("[!!document.activeElement.closest('.sheet-root'), document.getElementById('app').hasAttribute('inert'), document.querySelector('.sheet-root').getAttribute('aria-modal')]")
    chk('U-01a', 'folha: foco entra no diálogo, fundo inert, aria-modal', r == [True, True, 'true'], r)
    dentro = True
    for _ in range(14):
        await tab(p)
        dentro = dentro and await p.js("!!document.activeElement.closest('.sheet-root')")
    chk('U-01b', 'folha: 14 Tabs seguidos nunca saem do diálogo', dentro)
    await p.foto('u01-folha.png')
    await esc(p)
    await p.esperar("!document.querySelector('.sheet-root')")
    r = await p.js("[document.activeElement.className, document.getElementById('app').hasAttribute('inert')]")
    chk('U-01c', 'Esc fecha a folha, tira o inert e devolve o foco a quem abriu', 'gnovo' in r[0] and r[1] is False, r)
    await p.js("document.querySelector('.hbtn.only-mobile').click()")
    await p.esperar("document.querySelector('.drawer')")
    dentro = await p.js("!!document.activeElement.closest('.drawer')")
    for _ in range(16):
        await tab(p)
        dentro = dentro and await p.js("!!document.activeElement.closest('.drawer')")
    chk('U-01d', 'menu: foco entra no menu e 16 Tabs não saem dele', dentro)
    await esc(p)
    await p.esperar("!document.querySelector('.drawer')")

    # U-02 / U-04 / U-12 / U-13: grade
    r = await p.js("""(() => { const col = [...document.querySelectorAll('.gcol')].find(c => c.querySelector('.ap'));
      const kids = [...col.children]; const iAp = kids.findIndex(k => k.classList.contains('ap')), iSlot = kids.findIndex(k => k.classList.contains('slot'));
      const slots = [...document.querySelectorAll('.slot')];
      const tabula = [...document.querySelectorAll('.grid button, .grid a')].filter(b => b.tabIndex >= 0 && !b.classList.contains('slot'));
      return { iAp, iSlot, slots: slots.length, slotsNoTab: slots.filter(s => s.tabIndex === -1).length, paradas: tabula.length,
        gh: [...document.querySelectorAll('.gh[role=heading]')].length, grupos: document.querySelectorAll('.gcol[role=group][aria-labelledby]').length }; })()""")
    chk('U-02a', 'grade: atendimentos vêm antes dos horários vazios no DOM', r['iAp'] >= 0 and r['iAp'] < r['iSlot'], r)
    chk('U-02b', 'grade: os horários vazios saem do Tab (tabindex -1) e sobram poucas paradas', r['slots'] > 0 and r['slotsNoTab'] == r['slots'] and r['paradas'] <= 12, r)
    chk('U-02c', 'grade: cabeçalhos com role heading e colunas em grupo rotulado', r['gh'] >= 2 and r['grupos'] >= 2, r)
    r = await p.js("(() => { const a = document.querySelector('.ap'); return [a.getAttribute('aria-label'), a.querySelector('.stt')?.textContent]; })()")
    chk('U-02d', 'atendimento: aria-label com horário, cliente, serviço, profissional e status', all(x in r[0] for x in ('às', 'com Camila', 'status')), r[0])
    chk('U-04', 'atendimento mostra o status por texto (sigla) além da cor', bool(r[1]) and r[1] != '', r[1])
    r = await p.js("[...document.querySelectorAll('.gnovo')].map(b => b.textContent)")
    chk('U-12', 'um botão "Novo horário" por coluna (sem folha intermediária de uma opção só)', len(r) >= 2 and all('Novo horário' in x for x in r), r)
    await p.js("document.querySelector('.slot').click()")
    await p.esperar("document.querySelector('.sheet-root')")
    r = await p.js("[document.querySelector('.sheet-root .sheet-h b').textContent, !!document.querySelector('.sheet-root input[type=time]'), !!document.querySelector('.sheet-root label[for]')]")
    chk('U-12b', 'folha do horário: "Novo horário · Profissional" com campo Horário', r[0].startswith('Novo horário ·') and r[1] and r[2], r)
    await esc(p); await p.esperar("!document.querySelector('.sheet-root')")
    r = []
    for dia in range(6, 13):  # primeiro dia aberto (sem atendimento) de uma semana futura
        await p.js(f"location.hash = '#/agenda?d=2031-01-{dia:02d}'"); await p.esperar("document.querySelector('.grid, .note, .empty')")
        await p.js("new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")
        r = await p.js("[...document.querySelectorAll('.note')].map(n => n.textContent)")
        if any('Toque em um horário' in x for x in r):
            break
    chk('U-13', 'dia aberto sem atendimentos mostra o convite "Toque em um horário" (sem depender de hover)', any('Toque em um horário' in x for x in r), r)

    # U-15: hora do topo não fica sob o cabeçalho; U-06 abaixo
    await p.ir('#/agenda'); await p.esperar("document.querySelector('.tl')")
    r = await p.js("""(() => { const g = document.querySelector('.gwrap'); g.scrollTop = 0; const c = document.querySelector('.corner, .gh').getBoundingClientRect();
      const t = [...document.querySelectorAll('.tl')].find(x => x.textContent.trim()); const tb = t.getBoundingClientRect(); return [Math.round(c.bottom), Math.round(tb.top), Math.round(tb.bottom)]; })()""")
    chk('U-15', 'o primeiro rótulo de hora começa abaixo do cabeçalho (não fica cortado)', r[1] >= r[0] - 1, r)

    # U-06: profissional inativo com atendimento: estado em linha própria, sem corte, com title/aria-label
    await p.ir('#/profissionais'); await p.esperar("document.querySelector('.prow')")
    await p.clicar('.prow', 'Camila'); await p.esperar("document.querySelector('.sheet-root #pav')")
    await p.js("document.querySelector('#pav').click()")
    await p.clicar('.sheet-root .sheet-f .btn.pri')
    await p.esperar("!document.querySelector('.sheet-root')", 15)
    await p.ir('#/agenda'); await p.esperar("document.querySelector('.gh .est')")
    r = await p.js("""(() => { const g = [...document.querySelectorAll('.gh')].find(x => x.querySelector('.est')); const e = g.querySelector('.est'), n = g.querySelector('.nm');
      return { est: e.textContent, estCortado: e.scrollWidth > e.clientWidth + 1, aria: g.getAttribute('aria-label'), title: g.getAttribute('title'), linhaPropria: e.getBoundingClientRect().top >= n.getBoundingClientRect().bottom - 1 }; })()""")
    chk('U-06', 'inativo aparece em linha própria, sem corte e com nome acessível completo', r['est'] == 'inativo' and not r['estCortado'] and r['linhaPropria'] and 'inativo' in (r['aria'] or ''), r)
    await p.foto('u06-inativo-390.png')

    # U-03 / U-10: contraste de status, pílulas, contador e verdes
    ap = await contraste(p, '.ap .stt')
    chk('U-10a', 'sigla de status no cartão >= 4,5:1', ap and min(ap) >= 4.5, ap)
    await p.js("document.querySelector('.ap').click()"); await p.esperar("location.hash.startsWith('#/comanda')")
    await p.esperar("document.querySelector('.stbtn')")
    st = await contraste(p, '.stbtn, .pill')
    chk('U-03', 'botão de status e pílulas: texto >= 4,5:1 sobre o fundo', st and min(st) >= 4.5, st)
    await p.foto('u03-comanda.png')
    await p.clicar('.bar.pri', 'Fechamento'); await p.esperar("location.hash.startsWith('#/fechamento')")
    r = await p.js(LIGADAS)
    chk('U-17a', 'fechamento: a dica "Define em que dia..." está ligada ao campo', len(r) >= 1 and all(x['ok'] for x in r), r)
    await p.js("history.back()"); await p.esperar("location.hash.startsWith('#/comanda')")
    # Os 7 status: o botão de status muda de cor; confere cada cor de fundo contra o texto pelo próprio CSS
    r = await p.js(f"""(async () => {{ const f = {JS_CONTRASTE}; const {{ STATUS }} = await import('./js/domain/agenda.js'); const out = {{}};
      for (const [k, v] of Object.entries(STATUS)) {{ const b = document.createElement('button'); b.className = 'stbtn'; b.textContent = v.nome; b.style.setProperty('--sc', v.cor);
        document.body.append(b); out[k] = +f(b).toFixed(2); b.remove(); }} return out; }})()""")
    chk('U-03b', 'os 7 status no botão de status: >= 4,5:1', all(v >= 4.5 for v in r.values()), r)
    await p.ir('#/agenda'); await p.esperar("document.querySelector('.gh .qt, .gh')")
    # contador da coluna (aria-hidden): decorativo, mas medido
    ct = await contraste(p, '.gh small.qt')
    chk('U-10b', 'contador da coluna >= 4,5:1', not ct or min(ct) >= 4.5, ct)
    ok = await p.js(f"""(() => {{ const f = {JS_CONTRASTE}; const e = document.createElement('span'); e.className = 'pos'; e.textContent = '1'; document.body.append(e); const a = +f(e).toFixed(2);
      const b = document.createElement('button'); b.className = 'btn ok'; b.textContent = 'ok'; document.body.append(b); const c = +f(b).toFixed(2); e.remove(); b.remove(); return [a, c]; }})()""")
    chk('U-10c', 'verdes (.pos, .btn.ok) >= 4,5:1', min(ok) >= 4.5, ok)

    # U-16: alvos de toque >= 44px nos botões pequenos
    await p.cmd('Emulation.setTouchEmulationEnabled', enabled=True, maxTouchPoints=5)  # tela de toque: pointer coarse
    r = await p.js("[...document.querySelectorAll('.btn.sm, .hbtn, .fab')].filter(b => b.offsetParent !== null).map(b => { const r = b.getBoundingClientRect(); return [b.className, Math.round(r.width), Math.round(r.height)]; })")
    chk('U-16', 'botões pequenos, ícones e FAB têm alvo >= 44px no celular', r and all(w >= 44 and h >= 44 for _, w, h in r), [x for x in r if x[1] < 44 or x[2] < 44])

    await p.cmd('Emulation.setTouchEmulationEnabled', enabled=False)

    # U-07: erro de campo inline (role=alert), aria-invalid, foco no campo e não some sozinho
    await p.js("location.hash = '#/novo'"); await p.esperar("document.querySelector('.searchbar input')")
    await p.preencher('.searchbar input', 'Zzz Cliente Novo'); await p.esperar("[...document.querySelectorAll('button, .clirow')].some(e => e.textContent.includes('Criar novo cliente'))")
    await p.clicar('button, .clirow', 'Criar novo cliente'); await p.esperar("document.querySelector('.sheet-root input.inp')")
    await p.preencher('.sheet-root input.inp', '', 0)  # nome vazio
    await p.clicar('.sheet-root .btn.pri', 'Continuar')
    await p.esperar("document.querySelector('.err.campo')")
    r = await p.js("({ role: document.querySelector('.err.campo').getAttribute('role'), inv: document.activeElement.getAttribute('aria-invalid'), desc: document.activeElement.getAttribute('aria-describedby'), id: document.querySelector('.err.campo').id })")
    chk('U-07a', 'erro de validação inline: role=alert, aria-invalid, aria-describedby e foco no campo', r['role'] == 'alert' and r['inv'] == 'true' and r['id'] in (r['desc'] or ''), r)
    await asyncio.sleep(7)  # um toast comum já teria sumido (3,2 s)
    chk('U-07b', 'o erro continua na tela depois de 7 s', await p.js("!!document.querySelector('.err.campo')"))
    await p.preencher('.sheet-root input.inp', 'Cli', 0)
    chk('U-07c', 'o erro some ao corrigir o campo', await p.js("!document.querySelector('.err.campo') && !document.activeElement.hasAttribute('aria-invalid')"))
    await esc(p)

    # U-14: aviso 30 s antes do bloqueio, Continuar adia, e depois do prazo bloqueia (relógio da página adiantado)
    await p.ir('#/agenda'); await p.esperar("document.querySelector('.grid')")
    await p.js("window.dispatchEvent(new Event('keydown'))")  # zera o contador de inatividade (o teste mexe pela CDP, sem eventos de toque)
    await p.js("window.__real = Date.now.bind(Date); window.__avanco = 4 * 60000 + 40000; Date.now = () => window.__real() + window.__avanco")
    await p.esperar("document.querySelector('.toast.idle')", 15)
    r = await p.js("[document.querySelector('.toast.idle').getAttribute('role'), document.querySelector('.toast.idle').textContent, !!document.querySelector('.shell')]")
    chk('U-14a', 'aviso "bloqueado em 30 segundos" (role=alert) aparece com o app ainda aberto', r[0] == 'alert' and '30 segundos' in r[1] and r[2], r)
    await p.clicar('.toast.idle button', 'Continuar')
    r = await p.js("!!document.querySelector('.toast.idle')")
    await asyncio.sleep(6)
    chk('U-14b', 'Continuar fecha o aviso e não deixa bloquear', r is False and await p.js("!!document.querySelector('.shell') && !document.querySelector('.toast.idle')"))
    await p.js("window.__avanco += 6 * 60000")
    await p.esperar("document.querySelector('.keypad') || document.querySelector('.who-b')", 20)
    chk('U-14c', 'sem ação, passado o prazo o app bloqueia', True)
    await p.js("Date.now = window.__real")

    erros = [e for e in p.erros if e and 'favicon' not in e]
    chk('GER', 'nenhum erro de console durante o fluxo', not erros, erros[:4])

    # S-11: página enquadrada por outro site fica oculta (anti-frame externo, compatível com a CSP)
    csp = await p.js("document.querySelector('meta[http-equiv=Content-Security-Policy]').content")
    chk('S-11a', 'a meta CSP não finge frame-ancestors; o anti-enquadramento é script externo', 'frame-ancestors' not in csp and "script-src 'self'" in csp and await p.js("!!document.querySelector('script[src$=\"antiframe.js\"]')"), csp)
    await p.cmd('Page.navigate', url=base + 'js/antiframe.js')  # documento sem CSP, mesma origem: serve de página hospedeira
    await p.esperar("document.readyState === 'complete' && document.body")
    await p.js(f"(() => {{ const f = document.createElement('iframe'); f.id = 'enq'; f.setAttribute('sandbox', 'allow-scripts allow-same-origin'); f.src = '{base}'; document.body.append(f); }})()")
    await asyncio.sleep(2.5)
    arvore = (await p.cmd('Page.getFrameTree'))['frameTree']
    filhos = arvore.get('childFrames', [])
    assert filhos, f'iframe não carregou (top agora: {await p.js("location.href")})'
    mundo = await p.cmd('Page.createIsolatedWorld', frameId=filhos[0]['frame']['id'])
    r = await p.cmd('Runtime.evaluate', expression="getComputedStyle(document.documentElement).display", contextId=mundo['executionContextId'], returnByValue=True)
    chk('S-11b', 'enquadrado em outro site (sem permissão de navegar o topo) o app fica com display:none', r['result'].get('value') == 'none', r)


def main():
    assert CHROME, 'Chrome não encontrado (defina CHROME=/caminho)'
    parar = subir_ambiente('sa-regr-', CHROME)
    print(f'portas: app={e2e_cdp.PORTA_APP} cdp={e2e_cdp.PORTA_CDP}; capturas em {OUT}', flush=True)
    try:
        asyncio.run(principal())
    except Exception as e:  # noqa: BLE001 - registra e segue para o resumo
        RES.append(('ERRO', False, 'fluxo interrompido', f'{type(e).__name__}: {str(e)[:300]}')); print('FALHOU:', e)
    finally:
        parar()
    falhas = [r for r in RES if not r[1]]
    print(f'\nregressão: {len(RES)} checks | PASS {len(RES) - len(falhas)} | FAIL {len(falhas)}')
    for cid, _, t, o in falhas:
        print(f'  FAIL {cid}: {t}\n       obtido: {o[:300]}')
    (OUT / 'resultado.json').write_text(json.dumps([dict(id=a, ok=b, titulo=c, obtido=d) for a, b, c, d in RES], ensure_ascii=False, indent=1))
    sys.exit(1 if falhas else 0)


if __name__ == '__main__':
    main()
