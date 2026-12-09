"""E2E da v1.9.1 (correções da QA da 1.9.0): B-01 texto longo do usuário sem rolagem horizontal em 360 px (clientes, ficha, serviços,
profissionais), B-09 título de grupo de categoria longo (Serviços e Produtos) sem corte em 360 px, B-03 CSV em Windows-1252 importado com os acentos pelo navegador.

Uso: python3 05-testes/e2e_v191_cdp.py   (portas livres; capturas em 05-testes/saida/v191)
Cada check vira PASS/FAIL; o processo sai com 1 se algum falhar.
"""
import asyncio, json, os, shutil, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e_cdp  # noqa: E402
from e2e_cdp import abrir_aba, conectar, subir_ambiente, SAIDA  # noqa: E402

CHROME = os.environ.get('CHROME') or shutil.which('google-chrome') or shutil.which('chromium') or shutil.which('brave-browser')
PIN = '482916'
OUT = SAIDA / 'v191'
e2e_cdp.OUT = OUT
RES = []
LONGO = 'N' * 120          # nome de 120 caracteres sem espaço (limite do cadastro)
OBS_LONGA = 'y' * 300      # observação longa sem espaço


def chk(cid, titulo, ok, obtido=''):
    RES.append((cid, bool(ok), titulo, str(obtido)))
    print(f"  [{'PASS' if ok else 'FAIL'}] {cid} {titulo}" + ('' if ok else f'  -> {obtido}'), flush=True)


async def clicar_texto(p, seletor, texto):
    ok = await p.js(f"(() => {{ const b = [...document.querySelectorAll({json.dumps(seletor)})].find(e => e.textContent.includes({json.dumps(texto)})); if (!b) return false; b.click(); return true; }})()")
    assert ok, f'não achei {seletor} com "{texto}"'


async def importar(p, tipo, rotulo_botao, nome_arquivo, bytes_js):
    """Importa um arquivo montado em bytes (lista JS de números) pelo seletor de arquivo da tela de Importação."""
    await p.ir('#/importacao')
    await p.esperar(f"document.querySelector('#imp-{tipo}')")
    await clicar_texto(p, f'#imp-{tipo} .btn', rotulo_botao)
    await p.js(f"""(() => {{ const i = document.querySelector('#plan-arquivo'); const dt = new DataTransfer(); dt.items.add(new File([new Uint8Array({bytes_js})], {json.dumps(nome_arquivo)}, {{ type: 'text/csv' }})); i.files = dt.files; i.dispatchEvent(new Event('change')); }})()""")
    await p.esperar("document.querySelector('#imp-resumo')", 15)
    resumo = await p.js("document.querySelector('#imp-resumo').textContent")
    await p.clicar('#imp-confirmar')
    await asyncio.sleep(1)
    return resumo


def utf8(txt):
    return json.dumps(list(txt.encode('utf-8')))


async def rolagem(p):
    return await p.js("""(() => { const w = innerWidth, de = document.documentElement;
      const fora = [...document.body.querySelectorAll('*')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > w + 1; });
      return { sw: de.scrollWidth, w, fora: fora.slice(0, 4).map(e => e.tagName.toLowerCase() + '.' + String(e.className).split(' ')[0]) }; })()""")


async def sem_rolagem(p, rota, cid, titulo):
    await p.ir(rota)
    await asyncio.sleep(0.5)
    info = await rolagem(p)
    chk(cid, titulo, info['sw'] <= info['w'], info)
    await p.foto(f'{cid}.png')


async def principal():
    OUT.mkdir(parents=True, exist_ok=True)
    base = f'http://localhost:{e2e_cdp.PORTA_APP}/'
    p = await conectar(abrir_aba('about:blank'), 360, 740)
    await p.cmd('Page.navigate', url=base)
    await p.esperar("document.querySelector('form.auth-card')")
    await p.preencher('form.auth-card input.inp', 'Studio V191', 0)
    await p.preencher('form.auth-card input.inp', 'Patrícia Souza', 1)
    await p.preencher('form.auth-card input.inp', PIN, 2)
    await p.preencher('form.auth-card input.inp', PIN, 3)
    await p.clicar('button[type=submit]')
    await p.esperar("document.querySelector('.keypad')", 60)
    await p.teclar(PIN)
    await p.esperar("document.querySelector('.grid')", 60)
    await p.cmd('Page.setInterceptFileChooserDialog', enabled=True)

    # ---------- B-03: CSV em Windows-1252 (Excel BR). ã = 0xE3, Â = 0xC2: bytes soltos, UTF-8 inválido.
    cab = list('nome;celular\n'.encode('ascii'))
    linha = list('Jo'.encode('ascii')) + [0xE3] + list('o '.encode('ascii')) + [0xC2] + list('nima;11922220009\n'.encode('ascii'))
    resumo = await importar(p, 'clientes', 'Escolher arquivo', 'clientes-excel.csv', json.dumps(cab + linha))
    chk('B03-01', 'a prévia do CSV em Windows-1252 traz 1 cliente novo e nenhum erro', 'Novos 1' in resumo and 'Com erro 0' in resumo, resumo)
    await p.ir('#/clientes')
    await p.esperar("document.querySelector('.clirow')")
    ls = await p.js("[...document.querySelectorAll('.clirow .cn')].map(e => e.textContent)")
    chk('B03-02', 'o cliente importado do CSV cp1252 aparece como "João Ânima"', 'João Ânima' in ls, ls)
    chk('B03-03', 'nenhum caractere de substituição (U+FFFD) na lista', not any('�' in x for x in ls), ls)

    # ---------- B-01: texto longo do usuário sem espaço. Cadastros entram pela importação (mesmas regras dos cadastros).
    resumo = await importar(p, 'clientes', 'Escolher arquivo', 'longos.csv', utf8(f'nome;celular;observacoes\n{LONGO};11933330001;{OBS_LONGA}\n'))
    chk('B01-00', 'cliente de 120 caracteres e observação longa aceitos', 'Novos 1' in resumo, resumo)
    await importar(p, 'servicos', 'Escolher arquivo', 'servicos.csv', utf8(f'nome;categoria;preco;duracao;profissionais\n{LONGO};{"C" * 60};50,00;30;\n'))
    await importar(p, 'profissionais', 'Escolher arquivo', 'profs.csv', utf8(f'nome;comissao;cor;atende;folgas;almoco_inicio;almoco_fim;servicos;celular;aniversario\n{LONGO};40;#2a8ad6;sim;;;;;;\n'))

    await sem_rolagem(p, '#/clientes', 'B01-01', 'lista de clientes com nome de 120 e observação longa, sem rolagem horizontal')
    n = await p.js("[...document.querySelectorAll('.clirow')].filter(e => e.textContent.includes('NNNNNNNNNN')).length")
    chk('B01-02', 'o cliente longo está na lista', n == 1, n)
    await p.js("[...document.querySelectorAll('.clirow')].find(e => e.textContent.includes('NNNNNNNNNN')).click()")
    await p.esperar("location.hash.startsWith('#/cliente?')")
    await asyncio.sleep(0.5)
    info = await rolagem(p)
    chk('B01-03', 'ficha do cliente longo sem rolagem horizontal', info['sw'] <= info['w'], info)
    await p.foto('B01-03.png')
    await sem_rolagem(p, '#/servicos', 'B01-04', 'lista de serviços com nome de 120 e categoria longa')
    await sem_rolagem(p, '#/profissionais', 'B01-05', 'lista de profissionais com nome de 120')
    await p.ir('#/servicos')
    await asyncio.sleep(0.4)
    await p.js("[...document.querySelectorAll('.srow, .prow')].find(e => e.textContent.includes('NNNNNNNNNN')).click()")
    await asyncio.sleep(0.6)
    info = await rolagem(p)
    chk('B01-06', 'ficha do serviço longo sem rolagem horizontal', info['sw'] <= info['w'], info)
    await p.foto('B01-06.png')
    await p.js("document.querySelector('.sheet-root .sheet-x, .sheet-root [aria-label=Fechar]')?.click()")
    await p.ir('#/profissionais')
    await asyncio.sleep(0.4)
    await p.js("[...document.querySelectorAll('.prow')].find(e => e.textContent.includes('NNNNNNNNNN')).click()")
    await asyncio.sleep(0.6)
    info = await rolagem(p)
    chk('B01-07', 'ficha do profissional longo sem rolagem horizontal', info['sw'] <= info['w'], info)
    await p.foto('B01-07.png')

    # B-09: título do grupo de categoria (h3.gtitle) com categoria longa sem espaço não pode ser cortado na borda direita.
    await p.ir('#/produtos')
    await p.esperar("document.querySelector('.fab, [aria-label=\"Novo produto\"]')")
    await p.js("(document.querySelector('[aria-label=\"Novo produto\"]') || document.querySelector('.fab')).click()")
    await p.esperar("document.querySelectorAll('.sheet-root input').length >= 2")
    await p.preencher('.sheet-root input', 'Produto categoria longa', 0)
    await p.preencher('.sheet-root input', 'K' * 40, 1)  # limite do campo Categoria
    await clicar_texto(p, '.sheet-root .btn.pri', 'Salvar')
    await p.esperar("location.hash.startsWith('#/produto?')")
    for rota, cid in (('#/servicos', 'B09-01'), ('#/produtos', 'B09-02')):
        await p.ir(rota)
        await asyncio.sleep(0.5)
        r = await p.js("""(() => { const w = innerWidth; const g = [...document.querySelectorAll('h3.gtitle')];
          const ruim = g.filter(e => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > w + 1).map(e => e.textContent.slice(0, 20));
          return { n: g.length, longo: g.some(e => /(.)\\1{30}/.test(e.textContent)), ruim }; })()""")
        chk(cid, f'{rota}: título do grupo com categoria longa cabe em 360 px (sem corte)', r['n'] > 0 and r['longo'] and not r['ruim'], r)
        await p.foto(f'{cid}.png')

    # Comanda do cliente longo, com observação longa no item (o texto vem do usuário).
    import e2e_crud_cdp as crud  # noqa: E402  (o main() de lá só roda como script)
    hora = '10:00'
    d = crud.datas()['D']
    await crud.novo_form(p, d, 'NNNNNNNN', '93333-0001')  # escolhe pelo celular: o 1º "NNNN" da tela é a opção de criar cliente novo
    await crud.preencher_agendamento(p, d, hora, crud.CAM, 'Design de sobrancelha', nota=OBS_LONGA)
    ok, t, h = await crud.enviar_agendamento(p)
    chk('B01-08', 'agendamento do cliente longo cria a comanda', ok, (t, h))
    if ok:
        await p.esperar("document.querySelector('.card.item')")
        await asyncio.sleep(0.4)
        info = await rolagem(p)
        chk('B01-09', 'comanda com cliente de 120 caracteres e observação longa sem rolagem horizontal', info['sw'] <= info['w'], info)
        await p.foto('B01-09.png')
        await sem_rolagem(p, f'#/comandas?d={d}', 'B01-10', 'lista de comandas do dia com o cliente longo')
        await sem_rolagem(p, f'#/agenda?d={d}', 'B01-11', 'agenda do dia com o cliente longo')


def main():
    assert CHROME, 'Chrome não encontrado (defina CHROME=/caminho)'
    parar = subir_ambiente('sa-v191-', CHROME)
    print(f'portas: app={e2e_cdp.PORTA_APP} cdp={e2e_cdp.PORTA_CDP}; capturas em {OUT}', flush=True)
    try:
        asyncio.run(principal())
    except Exception as e:  # noqa: BLE001
        RES.append(('ERRO', False, 'fluxo interrompido', f'{type(e).__name__}: {str(e)[:500]}')); print('FALHOU:', e)
    finally:
        parar()
    falhas = [r for r in RES if not r[1]]
    print(f'\nv1.9.1: {len(RES)} checks | PASS {len(RES) - len(falhas)} | FAIL {len(falhas)}')
    for cid, _, t, o in falhas:
        print(f'  FAIL {cid}: {t}\n       obtido: {o[:300]}')
    sys.exit(1 if falhas else 0)


if __name__ == '__main__':
    main()
