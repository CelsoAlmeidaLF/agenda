"""E2E da v1.10.0 (layout): altura da página e da grade da Agenda, em celulares, paisagem, tablet e desktop.

Verifica, em cada tamanho: sem rolagem horizontal da página; a grade ocupa a altura que sobra (sem espaço vazio e sem passar da tela);
um único contêiner de rolagem vertical (a grade); cabeçalho dos profissionais e coluna de horas fixos e alinhados; fim do expediente
alcançável e fora do botão flutuante; altura que acompanha a barra de endereço (100dvh) e o teclado; menu aberto; poucas e muitas
colunas; faixa de folga e almoço. Confere também que comandas, caixa, clientes e configurações não pioraram (sem rolagem horizontal,
fim da página alcançável e fora do botão flutuante).

Uso: python3 05-testes/e2e_v1100_layout_cdp.py   (portas livres; capturas em 05-testes/saida/v1100)
     SA_PREFIXO_FOTO=antes  -> nomes de captura com prefixo (para comparar antes/depois); SA_SO_MEDIR=1 -> só imprime, sai 0.
Cada check vira PASS/FAIL; o processo sai com 1 se algum falhar.
"""
import asyncio, json, os, shutil, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e_cdp  # noqa: E402
from e2e_cdp import abrir_aba, conectar, subir_ambiente, SAIDA  # noqa: E402

CHROME = os.environ.get('CHROME') or shutil.which('google-chrome') or shutil.which('chromium') or shutil.which('brave-browser')
PIN = '482916'
OUT = SAIDA / 'v1100'
e2e_cdp.OUT = OUT
PREF = os.environ.get('SA_PREFIXO_FOTO', '')
RES = []

# (nome, largura, altura, celular?)
TELAS = [
    ('360x640', 360, 640, True), ('360x800', 360, 800, True), ('390x844', 390, 844, True), ('412x915', 412, 915, True),
    ('paisagem-740x360', 740, 360, True), ('paisagem-844x390', 844, 390, True),
    ('tablet-768x1024', 768, 1024, False), ('desktop-1280x720', 1280, 720, False), ('desktop-1920x1080', 1920, 1080, False),
]
OUTRAS_ROTAS = ['#/comandas', '#/caixa', '#/clientes', '#/configuracoes']
EXTRAS = ['Ana Beatriz Lima', 'Carla Duarte', 'Dani Moreira', 'Elisa Prado', 'Fernanda Alves', 'Gabi Torres']


def chk(cid, titulo, ok, obtido=''):
    RES.append((cid, bool(ok), titulo, str(obtido)))
    print(f"  [{'PASS' if ok else 'FAIL'}] {cid} {titulo}" + ('' if ok else f'  -> {obtido}'), flush=True)


async def tela(p, w, h, mobile):
    await p.cmd('Emulation.setDeviceMetricsOverride', width=w, height=h, deviceScaleFactor=1, mobile=mobile)
    await asyncio.sleep(0.25)


async def quadros(p):
    await p.js("new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")


MEDIR = """(() => {
  const q = (s) => document.querySelector(s), R = (e) => { const r = e.getBoundingClientRect(); return { t: r.top, b: r.bottom, l: r.left, r: r.right, w: r.width, h: r.height }; };
  const de = document.documentElement, ih = innerHeight, iw = innerWidth;
  const gw = q('.gwrap'), fab = q('.fab'), grid = q('.grid');
  // contêineres que rolam na vertical (com conteúdo além da caixa)
  const rolam = [...document.querySelectorAll('#app *')].filter(e => { const o = getComputedStyle(e).overflowY; return (o === 'auto' || o === 'scroll') && e.scrollHeight > e.clientHeight + 1 && e.getBoundingClientRect().height > 0; })
    .map(e => e.tagName.toLowerCase() + '.' + String(e.className).split(' ')[0]);
  const paginaRola = de.scrollHeight > ih + 1;
  const o = { iw, ih, sw: de.scrollWidth, sh: de.scrollHeight, paginaRola, rolam, fab: fab ? R(fab) : null };
  if (gw) { o.gw = R(gw); o.gwSH = gw.scrollHeight; o.gwCH = gw.clientHeight; o.gwSW = gw.scrollWidth; o.gwCW = gw.clientWidth; o.cols = document.querySelectorAll('.gcol').length; }
  if (grid) o.grid = R(grid);
  return o; })()"""


FIM = """(() => {
  const gw = document.querySelector('.gwrap'); gw.scrollTop = gw.scrollHeight; gw.scrollLeft = gw.scrollWidth;
  return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => {
    const R = (e) => { const r = e.getBoundingClientRect(); return { t: r.top, b: r.bottom, l: r.left, r: r.right }; };
    const g = R(gw), gh = [...document.querySelectorAll('.gh:not(.corner)')].map(R), corner = R(document.querySelector('.gh.corner'));
    const tcol = R(document.querySelector('.tcol')), gcol = R(document.querySelector('.gcol'));
    const tl = [...document.querySelectorAll('.tl')].map(R), fab = document.querySelector('.fab');
    const slots = [...document.querySelectorAll('.gcol')].map(c => { const s = c.querySelectorAll('.slot'); return s.length ? R(s[s.length - 1]) : null; }).filter(Boolean);
    const gcols = [...document.querySelectorAll('.gcol')].map(R);
    r({ g, gh, corner, tcol, gcol, tlUlt: tl[tl.length - 1], slots, gcols, fab: fab ? R(fab) : null, sl: gw.scrollLeft, st: gw.scrollTop });
  })));
})()"""


def inter(a, b):
    return a and b and a['l'] < b['r'] and a['r'] > b['l'] and a['t'] < b['b'] and a['b'] > b['t']


async def criar_extras(p):
    for nome in EXTRAS:
        await p.ir('#/profissionais')
        await p.esperar("document.querySelector('.fab')")
        await p.clicar('.fab')
        await p.esperar("document.querySelector('.sheet-root input.inp')")
        await p.preencher('.sheet-root input.inp', nome, 0)
        await p.preencher('.sheet-root input.inp', nome[:2].upper(), 1)
        await p.preencher('.sheet-root input.inp', '30', 2)
        await p.js("(() => { const f = [...document.querySelectorAll('.sheet-root .field')].find(x => x.querySelector('label')?.textContent === 'Serviços que faz'); const c = f?.querySelector('input[type=checkbox]'); if (c && !c.checked) c.click(); })()")
        await p.clicar('.sheet-root .sheet-f .btn.pri')
        await p.esperar("!document.querySelector('.sheet-root')", 10)
        await asyncio.sleep(0.2)


async def folga_almoco(p):
    """Camila de folga num dia útil e Bianca com almoço próprio: devolve a data do dia útil."""
    dia = await p.js("""(() => { for (let i = 1; i < 8; i++) { const d = new Date(); d.setDate(d.getDate() + i); const w = d.getDay(); if (w >= 1 && w <= 5) return { iso: d.toISOString().slice(0, 10), nome: ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'][w] }; } })()""")
    await p.ir('#/profissionais')
    await p.esperar("document.querySelector('.prow')")
    await p.clicar('.prow', 'Camila')
    await p.esperar("document.querySelector('.sheet-root')")
    await p.js(f"(() => {{ const c = [...document.querySelectorAll('.sheet-root .chip')].find(e => e.textContent === {json.dumps(dia['nome'])}); c.querySelector('input').click(); }})()")
    await p.clicar('.sheet-root .sheet-f .btn.pri')
    await asyncio.sleep(0.9)
    await p.clicar('.prow', 'Bianca')
    await p.esperar("document.querySelector('.sheet-root')")
    await p.js("[...document.querySelectorAll('.sheet-root input[name=almoco]')].find(e => e.value === 'proprio').click()")
    await p.clicar('.sheet-root .sheet-f .btn.pri')
    await asyncio.sleep(0.9)
    return dia['iso']


async def esconder_prof(p, nome, ativo):
    """Liga/desliga 'Atende clientes' para variar a quantidade de colunas (poucos x muitos profissionais)."""
    await p.ir('#/profissionais')
    await p.esperar("document.querySelector('.prow')")
    await p.clicar('.prow', nome)
    await p.esperar("document.querySelector('.sheet-root')")
    await p.js(f"(() => {{ const l = [...document.querySelectorAll('.sheet-root label')].find(e => e.textContent.includes('Atende clientes')); const c = l.querySelector('input'); if (c.checked !== {str(ativo).lower()}) c.click(); }})()")
    await p.clicar('.sheet-root .sheet-f .btn.pri')
    await asyncio.sleep(0.8)


async def agenda_checks(p, rotulo, w, h, mobile, d, cid):
    await tela(p, w, h, mobile)
    await p.ir(f'#/agenda?d={d}')
    await p.esperar("document.querySelector('.grid')")
    await quadros(p)
    curta = h <= 520 and w > h  # celular deitado: a página rola até a grade, que então ocupa tudo sob o topo
    if curta:
        await p.js("window.scrollTo(0, document.documentElement.scrollHeight)")
        await quadros(p)
    m = await p.js(MEDIR)
    ok_h = m['sw'] <= m['iw']
    chk(f'{cid}-01', f'{rotulo}: sem rolagem horizontal da página', ok_h, {'sw': m['sw'], 'iw': m['iw']})
    gw = m['gw']
    folga = m['ih'] - gw['b']
    chk(f'{cid}-02', f'{rotulo}: a grade termina dentro da tela, sem sobra (folga {folga:.0f}px)', -1 <= folga <= 40, {'gwB': gw['b'], 'ih': m['ih']})
    chk(f'{cid}-03', f'{rotulo}: ' + ('a grade é o único contêiner com rolagem própria (a página só rola até chegar nela)' if curta else 'a página não rola na vertical (um só contêiner)'), (curta or not m['paginaRola']) and m['rolam'] == ['div.gwrap'], {'sh': m['sh'], 'ih': m['ih'], 'rolam': m['rolam']})
    if curta:
        chk(f'{cid}-03b', f'{rotulo}: a grade tem pelo menos 200px de altura', gw['h'] >= 200, gw['h'])
    chk(f'{cid}-04', f'{rotulo}: a grade rola por dentro (conteúdo maior que a caixa)', m['gwSH'] > m['gwCH'], {'sh': m['gwSH'], 'ch': m['gwCH']})
    fim = await p.js(FIM)
    g = fim['g']
    sticky_top = all(abs(x['t'] - g['t']) <= 1.5 for x in fim['gh'] if x['r'] > g['l'])
    chk(f'{cid}-05', f'{rotulo}: cabeçalho dos profissionais fica fixo no topo da grade com ela rolada ao fim', sticky_top, {'g.t': g['t'], 'gh.t': [x['t'] for x in fim['gh']][:3]})
    chk(f'{cid}-06', f'{rotulo}: coluna de horas fixa à esquerda e canto fixo (rolada ao fim)', abs(fim['tcol']['l'] - g['l']) <= 1.5 and abs(fim['corner']['l'] - g['l']) <= 1.5 and abs(fim['corner']['t'] - g['t']) <= 1.5, {'tcol.l': fim['tcol']['l'], 'corner': fim['corner'], 'g': g})
    # alinhamento: o último rótulo de hora (subido 11px, centrado na linha) coincide com a última faixa da coluna; as duas colunas têm a mesma altura
    ult = fim['slots'][0] if fim['slots'] else None
    alinhado = bool(ult) and abs(fim['tlUlt']['t'] + 11 - ult['t']) <= 1.5 and abs(fim['tcol']['b'] - fim['gcol']['b']) <= 1.5 and abs(fim['tcol']['t'] - fim['gcol']['t']) <= 1.5
    chk(f'{cid}-07', f'{rotulo}: horas alinhadas com as linhas das colunas', alinhado, {'tl': fim['tlUlt'], 'slot': ult, 'tcol': fim['tcol'], 'gcol': fim['gcol']})
    # fim do expediente alcançável: o último horário fica dentro da área visível da grade
    if ult:
        visivel = ult['b'] <= min(g['b'], m['ih']) + 1 and ult['t'] >= g['t']
        chk(f'{cid}-08', f'{rotulo}: fim do expediente alcançável (último horário visível na tela ao rolar até o fim)', visivel, {'ult': ult, 'g': g})
        fab = fim['fab']
        coberto = any(inter(s, fab) for s in fim['slots'] + [fim['tlUlt']]) if fab else False
        chk(f'{cid}-09', f'{rotulo}: nada do fim da grade fica atrás do botão flutuante', not coberto, {'fab': fab, 'slots': fim['slots'][-2:]})
    await p.foto(f'{PREF}{cid}-agenda-{rotulo}.png')
    return m, fim


async def principal():
    OUT.mkdir(parents=True, exist_ok=True)
    base = f'http://localhost:{e2e_cdp.PORTA_APP}/'
    p = await conectar(abrir_aba('about:blank'), 360, 740)
    await p.cmd('Page.navigate', url=base)
    await p.esperar("document.querySelector('form.auth-card')")
    await p.preencher('form.auth-card input.inp', 'Studio V1100', 0)
    await p.preencher('form.auth-card input.inp', 'Patrícia Souza', 1)
    await p.preencher('form.auth-card input.inp', PIN, 2)
    await p.preencher('form.auth-card input.inp', PIN, 3)
    await p.clicar('button[type=submit]')
    await p.esperar("document.querySelector('.keypad')", 60)
    await p.teclar(PIN)
    await p.esperar("document.querySelector('.grid')", 60)

    # ---------- poucos profissionais (3 do cadastro inicial) em todos os tamanhos
    dia = await folga_almoco(p)
    for i, (nome, w, h, mob) in enumerate(TELAS, 1):
        await agenda_checks(p, nome, w, h, mob, dia, f'AG{i:02d}')

    # ---------- barra de endereço do Android: a altura visível muda (100vh x 100dvh) sem recarregar
    await p.ir(f'#/agenda?d={dia}')
    for nome, h2 in (('barra visível 360x640', 640), ('barra recolhida 360x700', 700), ('barra visível de novo 360x640', 640)):
        await tela(p, 360, h2, True)
        await quadros(p)
        m = await p.js(MEDIR)
        folga = m['ih'] - m['gw']['b']
        chk('DVH-01', f'{nome}: a grade acompanha a altura visível (folga {folga:.0f}px)', -1 <= folga <= 40 and not m['paginaRola'], {'gwB': m['gw']['b'], 'ih': m['ih'], 'rola': m['paginaRola']})
    # ---------- teclado aberto (altura útil cai para ~300): grade continua usável e a página alcança o fim
    await tela(p, 360, 300, True)
    await quadros(p)
    m = await p.js(MEDIR)
    chk('TEC-01', 'teclado aberto (360x300): grade com pelo menos 150px e sem rolagem horizontal', m['gw']['h'] >= 150 and m['sw'] <= m['iw'], {'gw.h': m['gw']['h'], 'sw': m['sw']})
    await p.js("window.scrollTo(0, document.documentElement.scrollHeight)")
    await quadros(p)
    ult = await p.js("(() => { const g = document.querySelector('.gwrap').getBoundingClientRect(); return { b: g.bottom, ih: innerHeight }; })()")
    chk('TEC-02', 'teclado aberto: rolando a página até o fim a grade fica toda dentro da tela', ult['b'] <= ult['ih'] + 1, ult)
    await p.foto(f'{PREF}TEC-agenda-360x300.png')

    # ---------- menu (gaveta) aberto no celular: ocupa a tela toda e não desalinha a agenda
    await tela(p, 360, 640, True)
    await p.ir(f'#/agenda?d={dia}')
    await p.esperar("document.querySelector('.grid')")
    antes = await p.js(MEDIR)
    await p.clicar('.hbtn.only-mobile')
    await p.esperar("document.querySelector('.drawer .panel')")
    await asyncio.sleep(0.4)
    dr = await p.js("(() => { const r = document.querySelector('.drawer .panel').getBoundingClientRect(); const de = document.documentElement; return { t: r.top, b: r.bottom, ih: innerHeight, sw: de.scrollWidth, iw: innerWidth }; })()")
    chk('DRW-01', 'menu aberto: o painel vai do topo ao fim da tela e sem rolagem horizontal', dr['t'] <= 1 and abs(dr['b'] - dr['ih']) <= 1 and dr['sw'] <= dr['iw'], dr)
    await p.foto(f'{PREF}DRW-agenda-360x640.png')
    await p.js("document.querySelector('.drawer .scrim').click()")
    await asyncio.sleep(0.4)
    depois = await p.js(MEDIR)
    chk('DRW-02', 'ao fechar o menu a grade volta ao mesmo tamanho', abs(depois['gw']['h'] - antes['gw']['h']) <= 1, {'antes': antes['gw']['h'], 'depois': depois['gw']['h']})

    # ---------- muitos profissionais (9 colunas): a grade rola na horizontal por dentro, a página não
    await criar_extras(p)
    for i, (nome, w, h, mob) in enumerate(TELAS, 1):
        m, fim = await agenda_checks(p, nome + '-9prof', w, h, mob, dia, f'MP{i:02d}')
        chk(f'MP{i:02d}-10', f'{nome}-9prof: a rolagem horizontal fica dentro da grade (colunas: {m["cols"]})', m['sw'] <= m['iw'] and (m['gwSW'] > m['gwCW'] or w >= 1280), {'gwSW': m['gwSW'], 'gwCW': m['gwCW'], 'sw': m['sw'], 'iw': m['iw']})

    # ---------- um profissional só (uma coluna): a grade preenche a largura e a altura
    for nome in ['Camila Rocha', 'Bianca'] + EXTRAS:
        await esconder_prof(p, nome.split()[0] if nome != 'Camila Rocha' else 'Camila', False)
    await agenda_checks(p, '1-coluna-360x640', 360, 640, True, dia, 'UM01')
    await agenda_checks(p, '1-coluna-1280x720', 1280, 720, False, dia, 'UM02')

    # ---------- as outras telas do mesmo shell não pioram
    for rota in OUTRAS_ROTAS:
        for nome, w, h, mob in (('360x640', 360, 640, True), ('390x844', 390, 844, True), ('desktop-1280x720', 1280, 720, False)):
            await tela(p, w, h, mob)
            await p.ir(rota if rota != '#/comandas' else f'#/comandas?d={dia}')
            await asyncio.sleep(0.4)
            await quadros(p)
            m = await p.js("""(() => { const de = document.documentElement; window.scrollTo(0, de.scrollHeight);
              const c = document.querySelector('.content'), fab = document.querySelector('.fab'), foot = document.querySelector('.foot');
              const R = (e) => { const r = e.getBoundingClientRect(); return { t: r.top, b: r.bottom, l: r.left, r: r.right }; };
              const ult = [...c.querySelectorAll('*')].filter(e => e.getBoundingClientRect().height > 0).map(R).reduce((a, r) => (r.b > a.b ? r : a), { b: 0 });
              return { sw: de.scrollWidth, iw: innerWidth, ih: innerHeight, sh: de.scrollHeight, ult, fab: fab ? R(fab) : null, foot: foot ? R(foot) : null }; })()""")
            nm = rota.replace('#/', '') + ' ' + nome
            chk('OUT-01', f'{nm}: sem rolagem horizontal', m['sw'] <= m['iw'], {'sw': m['sw'], 'iw': m['iw']})
            fab, ult = m['fab'], m['ult']
            livre = ult['b'] <= m['ih'] + 1 and not (fab and ult['b'] > fab['t'] and ult['r'] > fab['l'] and ult['l'] < fab['r'] and ult['t'] < fab['b'])
            chk('OUT-02', f'{nm}: com a página rolada ao fim, o último item fica visível e fora do botão flutuante', livre, {'ult': ult, 'fab': fab, 'ih': m['ih']})
            await p.foto(f"{PREF}OUT-{rota.replace('#/', '')}-{nome}.png")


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
    print(f'\nv1.10.0 layout: {len(RES)} checks | PASS {len(RES) - len(falhas)} | FAIL {len(falhas)}')
    for cid, _, t, o in falhas:
        print(f'  FAIL {cid}: {t}\n       obtido: {o[:300]}')
    sys.exit(0 if os.environ.get('SA_SO_MEDIR') else (1 if falhas else 0))


if __name__ == '__main__':
    main()
