"""E2E da v1.10.0: Serviços no menu lateral, tela própria (lista por categoria, busca, ficha), criar, editar, excluir sem histórico,
inativar com histórico e vínculo serviço x profissional nos dois sentidos (RN-47, RN-65, RN-66, RN-67), tudo em 360 px.

Uso: python3 05-testes/e2e_v1100_servicos_cdp.py   (portas livres; capturas em 05-testes/saida/v1100)
     SA_CAPTURAS=/pasta  copia as 4 capturas principais (menu, lista, ficha do serviço, ficha do profissional) para essa pasta.
Cada check vira PASS/FAIL; o processo sai com 1 se algum falhar.
"""
import asyncio, json, os, shutil, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e_cdp  # noqa: E402
from e2e_cdp import abrir_aba, conectar, subir_ambiente, SAIDA  # noqa: E402
import e2e_crud_cdp as crud  # noqa: E402  (o main() de lá só roda como script)

CHROME = os.environ.get('CHROME') or shutil.which('google-chrome') or shutil.which('chromium') or shutil.which('brave-browser')
OUT = SAIDA / 'v1100'
e2e_cdp.OUT = OUT
RES = []


def chk(cid, titulo, ok, obtido=''):
    RES.append((cid, bool(ok), titulo, str(obtido)))
    print(f"  [{'PASS' if ok else 'FAIL'}] {cid} {titulo}" + ('' if ok else f'  -> {obtido}'), flush=True)


async def abrir_menu(p):
    await p.clicar('button[aria-label="Abrir menu"]')
    await p.esperar("document.querySelector('.drawer .nav')")


async def erro_visivel(p):
    return crud.nb(await p.js("[...document.querySelectorAll('.err.campo, .toast')].map(e => e.textContent).join(' ')"))


async def sem_rolagem(p):
    return await p.js("({ sw: document.documentElement.scrollWidth, w: innerWidth })")


async def linhas(p):
    return [crud.nb(x) for x in await p.js("[...document.querySelectorAll('#lista-servicos .srow')].map(e => e.innerText)")]


async def abrir_servico(p, nome):
    await p.ir('#/servicos')
    await p.esperar("document.querySelector('#lista-servicos .srow')")
    await p.clicar('#lista-servicos .srow', nome)
    await p.esperar("document.querySelector('#ficha-servico')")


async def preencher_ficha(p, nome=None, cat=None, dur=None, preco=None):
    for i, v in enumerate((nome, cat, dur, preco)):
        if v is not None:
            await p.preencher('.sheet-root input.inp', str(v), i)


async def salvar(p):
    await crud.toast_limpar(p)
    await p.clicar('#salvar-servico')
    await asyncio.sleep(0.6)


async def marcados_ficha(p):
    return await p.js("[...document.querySelectorAll('#ficha-servico .chip')].filter(c => c.querySelector('input').checked).map(c => c.textContent)")


async def principal():
    OUT.mkdir(parents=True, exist_ok=True)
    base = f'http://localhost:{e2e_cdp.PORTA_APP}/'
    p = await conectar(abrir_aba('about:blank'), 360, 740)
    await crud.setup(p, base)

    # ---------- Menu lateral
    await abrir_menu(p)
    nav = await p.js("[...document.querySelectorAll('.drawer .nav-i')].map(e => e.textContent.trim())")
    chk('MENU-01', 'o menu lateral tem "Serviços" entre Clientes e Equipe', 'Serviços' in nav and nav.index('Clientes') + 1 == nav.index('Serviços') and nav.index('Serviços') + 1 == nav.index('Equipe'), nav)
    svg = await p.js("[...document.querySelectorAll('.drawer .nav-i')].find(e => e.textContent.includes('Serviços'))?.querySelector('svg') !== null")
    emoji = await p.js("/\\p{Extended_Pictographic}/u.test(document.querySelector('.drawer .nav').textContent)")
    chk('MENU-02', 'o item tem ícone SVG e o menu não tem emoji', svg and not emoji, (svg, emoji))
    await crud.toast_limpar(p)
    await asyncio.sleep(0.6)  # fim da animação do menu
    await p.foto('01-menu.png')
    await p.clicar('.drawer .nav-i', 'Serviços')
    await p.esperar("location.hash === '#/servicos' && document.querySelector('#lista-servicos .srow')")
    chk('MENU-03', 'tocar em Serviços abre a tela própria', await p.js("document.querySelector('h1').textContent") == 'Serviços')
    await abrir_menu(p)
    atual = await p.js("document.querySelector('.drawer .nav-i[aria-current=page]')?.textContent.trim()")
    chk('MENU-04', 'o item Serviços fica marcado como página atual', atual == 'Serviços', atual)
    await p.js("document.querySelector('.drawer .scrim').click()")

    # ---------- Lista
    ls = await linhas(p)
    chk('LST-01', 'lista os 8 serviços de exemplo', len(ls) == 8, len(ls))
    grupos = await p.js("[...document.querySelectorAll('#lista-servicos h3.gtitle')].map(e => e.textContent)")
    chk('LST-02', 'agrupa por categoria em ordem alfabética', len(grupos) >= 3 and grupos == sorted(grupos, key=str.lower), grupos)
    chk('LST-03', 'a linha traz preço, duração e quantos profissionais executam', all('R$' in x and 'profissiona' in x for x in ls), ls[:2])
    info = await sem_rolagem(p)
    chk('LST-04', 'sem rolagem horizontal em 360 px', info['sw'] <= info['w'], info)
    novo = await p.js("(() => { const b = document.querySelector('#novo-servico'); const r = b.getBoundingClientRect(); return { txt: b.textContent.trim(), h: r.height, w: r.width, visivel: r.bottom <= innerHeight && r.top >= 0 }; })()")
    chk('LST-05', 'botão "Novo serviço" visível, com texto e alvo de toque de 44 px ou mais', novo['txt'] == 'Novo serviço' and novo['visivel'] and novo['h'] >= 44, novo)
    await crud.toast_limpar(p)
    await p.foto('02-lista.png')
    await p.preencher('#busca-servico', 'CILIOS')
    n = len(await linhas(p))
    chk('LST-06', 'busca sem acento e sem caixa filtra a lista ("CILIOS")', 0 < n < 8 and all('ílios' in x or 'Cílios' in x or 'cílios' in x.lower() for x in await linhas(p)) or n == 2, n)
    await p.preencher('#busca-servico', 'zzzzzz')
    vazio = await p.js("document.querySelector('#lista-servicos .empty')?.textContent || ''")
    chk('LST-07', 'busca sem resultado mostra estado vazio claro', 'Nenhum serviço encontrado' in vazio, vazio)
    await p.preencher('#busca-servico', '')
    chk('LST-08', 'limpar a busca volta aos 8', len(await linhas(p)) == 8)

    # ---------- Criar (RN-67)
    await p.clicar('#novo-servico')
    await p.esperar("document.querySelector('#ficha-servico')")
    await p.preencher('.sheet-root input.inp', '', 0); await p.preencher('.sheet-root input.inp', '', 1)
    await salvar(p)
    chk('NOV-01', 'sem nome: o erro aparece junto do campo', 'nome' in (await erro_visivel(p)).lower(), await erro_visivel(p))
    await preencher_ficha(p, nome='Spa dos pés E2E')
    await salvar(p)
    chk('NOV-02', 'sem categoria: erro de categoria', 'categoria' in (await erro_visivel(p)).lower(), await erro_visivel(p))
    await preencher_ficha(p, cat='Estética E2E', dur=7, preco='90,00')
    await salvar(p)
    chk('NOV-03', 'duração 7: recusada (5 a 720, de 5 em 5)', '5' in (await erro_visivel(p)) and 'dura' in (await erro_visivel(p)).lower(), await erro_visivel(p))
    await preencher_ficha(p, dur=45, preco='0')
    await salvar(p)
    chk('NOV-04', 'preço 0: recusado (maior que zero)', 'maior que zero' in await erro_visivel(p), await erro_visivel(p))
    await preencher_ficha(p, preco='90,00')
    aviso = await p.js("document.querySelector('#ficha-servico .note:not([hidden])')?.textContent || ''")
    chk('NOV-05', 'sem ninguém marcado, a ficha avisa que ninguém poderá agendar', 'ninguém' in aviso.lower(), aviso)
    # Marcar todos / Nenhum
    total = await p.js("document.querySelectorAll('#ficha-servico .chip input').length")
    await p.clicar('#ficha-servico [data-acao=todos]')
    chk('NOV-06', '"Marcar todos" marca todos os profissionais', len(await marcados_ficha(p)) == total > 1, (total, await marcados_ficha(p)))
    cont = await p.js("document.querySelector('#ficha-servico [role=status][aria-live]').textContent")
    chk('NOV-07', 'o contador anuncia quantos estão marcados', cont.startswith(f'{total} de {total}'), cont)
    await p.clicar('#ficha-servico [data-acao=nenhum]')
    chk('NOV-08', '"Nenhum" desmarca todos e o aviso volta', not await marcados_ficha(p) and 'ninguém' in (await p.js("document.querySelector('#ficha-servico .note:not([hidden])')?.textContent || ''")).lower())
    await p.js("[...document.querySelectorAll('#ficha-servico .chip')].find(c => c.textContent.includes('Camila')).querySelector('input').click()")
    chk('NOV-09', 'marcar só a Camila', (await marcados_ficha(p)) == ['Camila Rocha'], await marcados_ficha(p))
    await p.foto('03-ficha-servico.png')
    info = await sem_rolagem(p)
    chk('NOV-10', 'ficha do serviço sem rolagem horizontal em 360 px', info['sw'] <= info['w'], info)
    await salvar(p)
    ls = await linhas(p)
    linha = next((x for x in ls if x.startswith('Spa dos pés E2E')), '')
    chk('NOV-11', 'serviço criado aparece na lista com 1 profissional, 45 min e R$ 90,00', '1 profissional' in linha and '45 min' in linha and 'R$ 90,00' in linha, linha)
    cats = await p.js("[...document.querySelectorAll('#lista-servicos h3.gtitle')].map(e => e.textContent)")
    chk('NOV-12', 'a categoria nova virou um grupo', 'Estética E2E' in cats, cats)

    # Nome único entre os ativos
    await p.clicar('#novo-servico')
    await p.esperar("document.querySelector('#ficha-servico')")
    await preencher_ficha(p, nome='spa dos PES e2e', cat='Estética E2E', dur=30, preco='10,00')
    await salvar(p)
    chk('NOV-13', 'nome repetido entre os ativos é recusado, sem acento nem caixa', 'Já existe' in await erro_visivel(p), await erro_visivel(p))
    await p.js("document.querySelector('.sheet-root [aria-label=Fechar]').click()")

    # ---------- Editar
    await abrir_servico(p, 'Spa dos pés E2E')
    await preencher_ficha(p, preco='95,50', dur=60)
    await salvar(p)
    linha = next((x for x in await linhas(p) if x.startswith('Spa dos pés E2E')), '')
    chk('EDT-01', 'editar preço e duração reflete na lista', 'R$ 95,50' in linha and '1h' in linha, linha)
    await p.cmd('Page.reload'); await crud.entrar(p); await p.ir('#/servicos')
    await p.esperar("document.querySelector('#lista-servicos .srow')")
    linha = next((x for x in await linhas(p) if x.startswith('Spa dos pés E2E')), '')
    chk('EDT-02', 'persiste após recarregar', 'R$ 95,50' in linha, linha)

    # ---------- Vínculo: serviço -> profissional (ficha do profissional na Equipe)
    await p.ir('#/equipe')
    await p.esperar("document.querySelector('.prow')")
    await p.clicar('.prow', 'Camila')
    await p.esperar("location.hash.startsWith('#/profissional')")
    chk('VIN-01', 'a ficha do profissional tem a aba "Serviços"', await p.js("[...document.querySelectorAll('.tabs button')].some(b => b.textContent.trim() === 'Serviços')"))
    await p.clicar('.tabs button', 'Serviços')
    await p.esperar("document.querySelector('#servicos-do-prof')")
    marc = await p.js("[...document.querySelectorAll('#servicos-do-prof .chip')].filter(c => c.querySelector('input').checked).map(c => c.textContent)")
    chk('VIN-02', 'serviço -> profissional: o que marquei no serviço já aparece marcado na ficha da Camila', 'Spa dos pés E2E' in marc, marc)
    cabem = await p.js("(() => { const t = document.querySelector('.tabs'); return { sw: t.scrollWidth, cw: t.clientWidth }; })()")
    chk('VIN-02b', 'as 3 abas da ficha cabem em 360 px (a aba Serviços não fica escondida)', cabem['sw'] <= cabem['cw'] + 1, cabem)
    await p.foto('04-ficha-profissional-servicos.png')
    info = await sem_rolagem(p)
    chk('VIN-03', 'aba Serviços da ficha sem rolagem horizontal em 360 px', info['sw'] <= info['w'], info)
    await p.js("(document.querySelector('.tabs button[aria-current=page]'))?.focus()")

    # QA-01: categoria de 60+ caracteres sem espaço não estoura a aba Serviços da ficha do profissional (small.lbl)
    longa = 'Categoria' + 'Y' * 60
    await abrir_servico(p, 'Spa dos pés E2E')
    await preencher_ficha(p, cat=longa)
    await salvar(p)
    await p.ir('#/equipe'); await p.esperar("document.querySelector('.prow')")
    await p.clicar('.prow', 'Camila'); await p.esperar("location.hash.startsWith('#/profissional')")
    await p.clicar('.tabs button', 'Serviços'); await p.esperar("document.querySelector('#servicos-do-prof')")
    lbl = await p.js("(() => { const l = [...document.querySelectorAll('#servicos-do-prof small.lbl')].find(e => e.textContent.includes('YYYY')); return l ? { sw: l.scrollWidth, cw: l.clientWidth } : null; })()")
    info = await sem_rolagem(p)
    chk('QA-01', 'categoria de 69 caracteres sem espaço quebra dentro do small.lbl e a página não rola na horizontal em 360 px', lbl is not None and lbl['sw'] <= lbl['cw'] + 1 and info['sw'] <= info['w'], (lbl, info))

    # ---------- Vínculo: profissional -> serviço (a Bianca passa a fazer o Spa)
    await p.ir('#/equipe')
    await p.esperar("document.querySelector('.prow')")
    await p.clicar('.prow', 'Bianca')
    await p.esperar("location.hash.startsWith('#/profissional')")
    await p.clicar('.tabs button', 'Serviços')
    await p.esperar("document.querySelector('#servicos-do-prof')")
    ja = await p.js("[...document.querySelectorAll('#servicos-do-prof .chip')].some(c => c.textContent === 'Spa dos pés E2E' && c.querySelector('input').checked)")
    chk('VIN-04', 'a Bianca ainda não faz o Spa', not ja)
    await p.js("[...document.querySelectorAll('#servicos-do-prof .chip')].find(c => c.textContent === 'Spa dos pés E2E').querySelector('input').click()")
    await crud.toast_limpar(p)
    await p.clicar('#salvar-servicos-prof')
    await asyncio.sleep(0.7)
    chk('VIN-05', 'salvar os serviços da Bianca avisa "Serviços salvos"', 'Serviços salvos' in await erro_visivel(p), await erro_visivel(p))
    await abrir_servico(p, 'Spa dos pés E2E')
    marc = await marcados_ficha(p)
    chk('VIN-06', 'profissional -> serviço: a ficha do serviço mostra Camila e Bianca', sorted(marc) == ['Bianca Lopes', 'Camila Rocha'], marc)
    await p.js("document.querySelector('.sheet-root [aria-label=Fechar]').click()")
    # "Nenhum" na ficha da Bianca tira só ela
    await p.ir('#/equipe'); await p.esperar("document.querySelector('.prow')")
    await p.clicar('.prow', 'Bianca'); await p.esperar("location.hash.startsWith('#/profissional')")
    await p.clicar('.tabs button', 'Serviços'); await p.esperar("document.querySelector('#servicos-do-prof')")
    await p.clicar('#servicos-do-prof [data-acao=nenhum]')
    aviso = await p.js("document.querySelector('#servicos-do-prof .note:not([hidden])')?.textContent || ''")
    chk('VIN-07', '"Nenhum" na ficha avisa que o profissional não aparece para agendar', 'não aparece' in aviso, aviso)
    await p.clicar('#salvar-servicos-prof'); await asyncio.sleep(0.7)
    await abrir_servico(p, 'Spa dos pés E2E')
    marc = await marcados_ficha(p)
    chk('VIN-08', 'depois do "Nenhum" só a Camila continua no serviço', marc == ['Camila Rocha'], marc)
    await p.js("document.querySelector('.sheet-root [aria-label=Fechar]').click()")
    # A ficha do profissional na Configurações também lê a mesma fonte
    await p.ir('#/profissionais'); await p.esperar("document.querySelector('.prow')")
    await p.clicar('.prow', 'Camila'); await p.esperar("document.querySelector('.sheet-root .chip')")
    marc = await p.js("[...document.querySelectorAll('.sheet-root .chip')].filter(c => c.querySelector('input').checked).map(c => c.textContent)")
    chk('VIN-09', 'a edição em Configurações › Profissionais mostra o mesmo vínculo', 'Spa dos pés E2E' in marc, marc)
    await p.js("document.querySelector('.sheet-root [aria-label=Fechar]').click()")

    # ---------- Agendar com o vínculo
    d = crud.datas()['D']
    await crud.novo_form(p, d, 'Renata', '90000-1234')
    await crud.selecionar(p, 'form.stack', 0, 'Bianca')
    await asyncio.sleep(0.2)
    ops_bia = await crud.opcoes(p, 'form.stack', 1)
    chk('AGD-01', 'a Bianca (sem o vínculo) não oferece o Spa para agendar', not any('Spa dos pés E2E' in o for o in ops_bia), ops_bia)
    await crud.selecionar(p, 'form.stack', 0, 'Camila')
    await asyncio.sleep(0.2)
    ops_cam = await crud.opcoes(p, 'form.stack', 1)
    chk('AGD-02', 'a Camila (com o vínculo) oferece o Spa', any('Spa dos pés E2E' in o for o in ops_cam), ops_cam)
    await crud.preencher_agendamento(p, d, '10:00', crud.CAM, 'Spa dos pés E2E')
    ok, t, h = await crud.enviar_agendamento(p)
    chk('AGD-03', 'agendar o Spa com a Camila cria a comanda', ok, (t, h))

    # ---------- Excluir com histórico: inativar
    await abrir_servico(p, 'Spa dos pés E2E')
    nota = await p.js("document.querySelector('#ficha-servico .note[role=note]')?.textContent || ''")
    chk('HIS-01', 'com histórico: a ficha explica que não pode excluir', 'não pode ser excluído' in nota and 'histórico' in nota, nota)
    chk('HIS-02', 'com histórico não há botão Excluir, há "Inativar serviço"', not await p.js("[...document.querySelectorAll('#ficha-servico button')].some(b => b.textContent.includes('Excluir serviço'))") and await p.js("!!document.querySelector('#inativar-servico')"))
    await p.foto('05-ficha-com-historico.png')
    await crud.toast_limpar(p)
    await p.clicar('#inativar-servico')
    await asyncio.sleep(0.7)
    linha = next((x for x in await linhas(p) if x.startswith('Spa dos pés E2E')), '')
    chk('HIS-03', 'inativar mantém o serviço na lista, marcado como inativo', 'inativo' in linha, linha)
    await crud.novo_form(p, d, 'Renata', '90000-1234')
    await crud.selecionar(p, 'form.stack', 0, 'Camila')
    await asyncio.sleep(0.2)
    ops = await crud.opcoes(p, 'form.stack', 1)
    chk('HIS-04', 'serviço inativo some das opções de agendamento', not any('Spa dos pés E2E' in o for o in ops), ops)
    await abrir_servico(p, 'Spa dos pés E2E')
    chk('HIS-05', 'a ficha do inativo oferece "Reativar serviço"', await p.js("!!document.querySelector('#reativar-servico')"))
    await p.js("document.querySelector('.sheet-root [aria-label=Fechar]').click()")

    # ---------- Excluir sem histórico: 2 toques + auditoria
    await p.ir('#/servicos'); await p.clicar('#novo-servico'); await p.esperar("document.querySelector('#ficha-servico')")
    await preencher_ficha(p, nome='Descartável E2E', cat='Estética E2E', dur=15, preco='20,00')
    await salvar(p)
    await abrir_servico(p, 'Descartável E2E')
    chk('DEL-01', 'sem histórico a ficha oferece "Excluir serviço"', await p.js("[...document.querySelectorAll('#ficha-servico button')].some(b => b.textContent.includes('Excluir serviço'))"))
    await p.js("(() => { const b = [...document.querySelectorAll('#ficha-servico button')].find(e => e.textContent.includes('Excluir serviço')); window.__b = b; b.click(); })()")
    await asyncio.sleep(0.2)
    txt = await p.js("window.__b.textContent")
    chk('DEL-02', 'o 1º toque só pede confirmação (nada é excluído)', 'Toque de novo' in txt and any(x.startswith('Descartável E2E') for x in await linhas(p)), txt)
    await p.js("window.__b.click()")
    await asyncio.sleep(0.9)
    chk('DEL-03', 'o 2º toque exclui', not any(x.startswith('Descartável E2E') for x in await linhas(p)) and not await p.js("!!document.querySelector('.sheet-root')"))
    await p.ir('#/auditoria'); await p.esperar("document.body.innerText.includes('Excluiu serviço')")
    chk('DEL-04', 'a exclusão aparece na auditoria', True)

    # ---------- Atalho de Configurações e erros de console
    await p.ir('#/configuracoes'); await p.esperar("document.querySelector('.navrow')")
    await p.clicar('.navrow', 'Serviços')
    await p.esperar("location.hash.startsWith('#/servicos')")
    voltar = await p.js("!!document.querySelector('button[aria-label=Voltar]')")
    chk('CFG-01', 'o atalho em Configurações › Cadastros abre a mesma tela, com botão Voltar', voltar)
    await p.clicar('button[aria-label=Voltar]')
    await p.esperar("location.hash === '#/configuracoes'")
    chk('CFG-02', 'Voltar leva às Configurações', True)

    # ---------- Quem não tem a permissão dos itens vê em modo leitura
    await p.ir('#/profissionais'); await p.esperar("document.querySelector('.prow')")
    await p.clicar('.fab')
    await p.esperar("document.querySelector('.sheet-root input.inp')")
    await p.preencher('.sheet-root input.inp', 'Leitora E2E', 0)
    await p.clicar('#prof-pin')   # v1.10.0: o PIN do profissional é escolhido no teclado da tela cheia
    await e2e_cdp.digitar_na_tela(p, '135790')
    await p.esperar("(document.getElementById('pad-rotulo') || {textContent: ''}).textContent.includes('Repita')", 30)
    await p.teclar('135790')
    await p.esperar("!document.querySelector('.tela-cheia')", 30)
    await p.clicar('.sheet-root .sheet-f .btn.pri')   # 1º toque: avisa que ele não terá serviços
    await asyncio.sleep(0.4)
    await p.clicar('.sheet-root .sheet-f .btn.pri')   # 2º toque: salva mesmo assim
    await asyncio.sleep(1.0)
    await p.js("document.querySelector('.sheet-root [aria-label=Fechar]')?.click()")
    await p.ir('#/agenda'); await p.esperar("document.querySelector('button[aria-label=\"Abrir menu\"]')")
    await abrir_menu(p)
    await p.clicar('.drawer .nav-i.lock'); await asyncio.sleep(1.5)
    await p.esperar("document.querySelector('.who-b') || document.querySelector('.keypad')", 40)
    if not await p.js("!!document.querySelector('.who-b')"):
        await p.clicar('button.link', 'Trocar profissional')
        await p.esperar("document.querySelector('.who-b')", 20)
    await p.clicar('.who-b', 'Leitora')
    await p.esperar("document.querySelector('.keypad')", 40)
    await p.teclar('135790')
    await p.esperar("document.querySelector('.shell')", 40)
    await p.ir('#/servicos'); await p.esperar("document.querySelector('#lista-servicos .srow')")
    chk('LEI-01', 'sem a permissão dos itens: a lista aparece e não há botão "Novo serviço"', not await p.js("!!document.querySelector('#novo-servico')") and len(await linhas(p)) >= 8)
    chk('LEI-02', 'avisa que é só consulta', 'consultar' in await p.js("document.querySelector('.note')?.textContent || ''"))
    await p.clicar('#lista-servicos .srow')
    await p.esperar("document.querySelector('#ficha-servico-leitura')")
    chk('LEI-03', 'a ficha abre em modo leitura (sem campos nem Salvar)', not await p.js("!!document.querySelector('.sheet-root input.inp, #salvar-servico')"))
    await p.foto('06-leitura.png')
    await p.js("document.querySelector('.sheet-root [aria-label=Fechar]').click()")
    await p.ir('#/equipe')
    vis = await p.js("document.querySelectorAll('.prow').length")
    if vis:
        await p.clicar('.prow'); await p.esperar("location.hash.startsWith('#/profissional')")
    ok_aba = await p.js("[...document.querySelectorAll('.tabs button')].some(b => b.textContent.trim() === 'Serviços')") if vis else True
    chk('LEI-04', 'na ficha do profissional (se visível) a aba Serviços é só consulta, sem botão Salvar', ok_aba and not await p.js("!!document.querySelector('#salvar-servicos-prof')"))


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
    dest = os.environ.get('SA_CAPTURAS')
    if dest:
        Path(dest).mkdir(parents=True, exist_ok=True)
        for f in OUT.glob('0*.png'):
            shutil.copy(f, Path(dest) / f.name)
    falhas = [r for r in RES if not r[1]]
    print(f'\nv1.10.0 serviços: {len(RES)} checks | PASS {len(RES) - len(falhas)} | FAIL {len(falhas)}')
    for cid, _, t, o in falhas:
        print(f'  FAIL {cid}: {t}\n       obtido: {o[:300]}')
    sys.exit(1 if falhas else 0)


if __name__ == '__main__':
    main()
