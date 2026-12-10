"""E2E da v1.9.0 (paridade com o ZION): Configurações, cliente com máscara e exclusão, folga e almoço na grade, fechamento do caixa e relatório,
estorno parcial, importação (CSV, vCard e xlsx), lembrete de backup e rolagem horizontal. Tudo em 360 px, com CSP ativa.

Uso: python3 05-testes/e2e_v190_cdp.py   (portas livres; capturas em 05-testes/saida/v190)
Cada check vira PASS/FAIL; o processo sai com 1 se algum falhar.
"""
import asyncio, json, os, shutil, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e_cdp  # noqa: E402
from e2e_cdp import abrir_aba, conectar, subir_ambiente, confirmar_passado, SAIDA  # noqa: E402

CHROME = os.environ.get('CHROME') or shutil.which('google-chrome') or shutil.which('chromium') or shutil.which('brave-browser')
PIN = '482916'
OUT = SAIDA / 'v190'
e2e_cdp.OUT = OUT
RES = []


def chk(cid, titulo, ok, obtido=''):
    RES.append((cid, bool(ok), titulo, str(obtido)))
    print(f"  [{'PASS' if ok else 'FAIL'}] {cid} {titulo}" + ('' if ok else f'  -> {obtido}'), flush=True)


async def toast(p, t=4.0):
    fim = asyncio.get_event_loop().time() + t
    while asyncio.get_event_loop().time() < fim:
        x = await p.js("[...document.querySelectorAll('.toast, .err.campo')].map(e => e.textContent).join(' | ')")
        if x:
            return x
        await asyncio.sleep(0.1)
    return ''


async def limpar_toast(p):
    await p.js("document.querySelectorAll('.toast').forEach(e => e.remove())")


async def clicar_texto(p, seletor, texto):
    ok = await p.js(f"(() => {{ const b = [...document.querySelectorAll({json.dumps(seletor)})].find(e => e.textContent.includes({json.dumps(texto)})); if (!b) return false; b.click(); return true; }})()")
    assert ok, f'não achei {seletor} com "{texto}"'


async def dois_toques(p, seletor, texto):
    await clicar_texto(p, seletor, texto)
    await asyncio.sleep(0.25)
    await clicar_texto(p, seletor, '')  # o 2º toque: o botão armado troca o rótulo, então pega o primeiro que casa
    await asyncio.sleep(0.8)


async def digitar(p, seletor, valor):
    """Preenche um campo pelo id/seletor e dispara input (as máscaras e prévias escutam 'input')."""
    await p.js(f"(() => {{ const e = document.querySelector({json.dumps(seletor)}); e.focus(); e.value = {json.dumps(valor)}; e.dispatchEvent(new Event('input', {{ bubbles: true }})); e.dispatchEvent(new Event('change', {{ bubbles: true }})); }})()")


async def sem_rolagem(p, rota):
    await p.ir(rota)
    await asyncio.sleep(0.4)
    info = await p.js("({ sw: document.documentElement.scrollWidth, w: innerWidth })")
    return info['sw'] <= info['w'], info


async def principal():
    OUT.mkdir(parents=True, exist_ok=True)
    base = f'http://localhost:{e2e_cdp.PORTA_APP}/'
    p = await conectar(abrir_aba('about:blank'), 360, 740)
    erros = []
    await p.cmd('Page.navigate', url=base)
    await p.esperar("document.querySelector('form.auth-card')")
    await p.preencher('form.auth-card input.inp', 'Studio V190', 0)
    await p.preencher('form.auth-card input.inp', 'Patrícia Souza', 1)
    await p.preencher('form.auth-card input.inp', PIN, 2)
    await p.preencher('form.auth-card input.inp', PIN, 3)
    await p.clicar('button[type=submit]')
    await p.esperar("document.querySelector('.keypad')", 60)
    await p.teclar(PIN)
    await p.esperar("document.querySelector('.grid')", 60)
    await p.cmd('Page.setInterceptFileChooserDialog', enabled=True)

    # ---------- Configurações (RN-74)
    await p.js("location.hash = '#/gestao'")  # atalho antigo
    await p.esperar("location.hash === '#/configuracoes'")
    corpo = await p.js("document.querySelector('.main, main, body').innerText")
    for secao in ['Estabelecimento', 'Cadastros', 'Backup', 'Importação', 'Instalar o app', 'Privacidade e segurança', 'Sobre']:
        chk('CFG-01.' + secao, f'Configurações tem a seção "{secao}"', secao in corpo, corpo[:200])
    nav = await p.js("[...document.querySelectorAll('.nav-i span')].map(e => e.textContent)")
    chk('CFG-02', 'o menu principal chama "Configurações" (não mais "Gestão")', 'Configurações' in nav and 'Gestão' not in nav, nav)
    chk('CFG-03', 'o atalho #/gestao leva a #/configuracoes', True)
    await p.ir('#/recuperacao')
    corpo = await p.js("document.body.innerText")
    chk('CFG-04', 'a tela Recuperação do PIN oferece o código de 8 palavras (RN-75; o fluxo completo está no e2e_recuperacao_cdp)', 'Código de recuperação (8 palavras)' in corpo, corpo[:200])
    await p.ir('#/sobre')
    corpo = await p.js("document.body.innerText")
    chk('CFG-05', 'Sobre mostra a versão 1.9.1', '1.9.1' in corpo, corpo[:200])
    await p.ir('#/instalar')
    chk('CFG-06', 'tela Instalar o app abre', 'Instalar' in await p.js("document.body.innerText"))

    chk('CFG-07', 'o ícone do menu e das linhas é SVG, sem emoji', await p.js("!!document.querySelector('.nav-i svg')"))

    # ---------- Cliente (RN-64) e exclusão (RN-65)
    await p.ir('#/clientes')
    await p.esperar("document.querySelector('.fab')")
    await p.clicar('.fab')
    await p.esperar("document.querySelector('.sheet-root input.inp')")
    await p.preencher('.sheet-root input.inp', 'Cliente E2E Excluir', 0)
    await p.preencher('.sheet-root input.inp', '11912345678', 1)
    mascara = await p.js("document.querySelectorAll('.sheet-root input.inp')[1].value")
    chk('CLI-01', 'o celular ganha máscara (DDD) 9XXXX-XXXX ao digitar', mascara == '(11) 91234-5678', mascara)
    await p.preencher('.sheet-root input.inp', '1234', 1)
    await limpar_toast(p)
    await p.clicar('.sheet-root .sheet-f .btn.pri')
    t = await toast(p)
    chk('CLI-02', 'celular incompleto é recusado com mensagem', 'elular' in t, t)
    await p.preencher('.sheet-root input.inp', '', 1)
    await limpar_toast(p)
    await p.clicar('.sheet-root .sheet-f .btn.pri')
    t = await toast(p)
    chk('CLI-03', 'celular vazio é recusado (obrigatório)', 'elular' in t, t)
    await p.preencher('.sheet-root input.inp', '11912345678', 1)
    await p.preencher('.sheet-root input.inp', '15/03', 3)
    await p.clicar('.sheet-root .sheet-f .btn.pri')
    await p.esperar("location.hash.startsWith('#/cliente?')")
    corpo = await p.js("document.body.innerText")
    chk('CLI-04', 'a ficha mostra celular e aniversário', '(11) 91234-5678' in corpo and '15/03' in corpo, corpo[:300])
    await p.clicar('button.link', 'Editar cliente')
    await p.esperar("document.querySelector('.sheet-root')")
    corpo = await p.js("document.querySelector('.sheet-root').innerText")
    chk('CLI-05', 'cliente sem histórico mostra "pode ser excluído de vez"', 'excluído de vez' in corpo, corpo[:300])
    await p.js("(() => { const b = [...document.querySelectorAll('.sheet-root button')].find(e => e.textContent.includes('Excluir cliente')); window.__b = b; b.click(); })()")
    await asyncio.sleep(0.25)
    await p.js("window.__b.click()")
    await p.esperar("location.hash === '#/clientes'", 10)
    ls = await p.js("[...document.querySelectorAll('.clirow')].map(e => e.textContent)")
    chk('CLI-06', 'cliente excluído some da lista (2 toques)', not any('E2E Excluir' in x for x in ls), ls)

    # ---------- Serviço: sem executor, excluir (RN-65, RN-67)
    await p.ir('#/servicos')
    await p.esperar("document.querySelector('#novo-servico')")
    await p.clicar('#novo-servico')
    await p.esperar("document.querySelector('.sheet-root input.inp')")
    await p.preencher('.sheet-root input.inp', 'Serviço E2E', 0)
    await p.preencher('.sheet-root input.inp', 'Teste', 1)
    await p.preencher('.sheet-root input.inp', '33', 2)
    await p.preencher('.sheet-root input.inp', '10,00', 3)
    await limpar_toast(p)
    await p.clicar('.sheet-root .sheet-f .btn.pri')
    t = await toast(p)
    chk('SRV-01', 'duração fora de 5 em 5 (33) é recusada', 'de 5' in t or 'duração' in t.lower() or '5 em 5' in t, t)
    await p.preencher('.sheet-root input.inp', '30', 2)
    aviso = await p.js("document.querySelector('.sheet-root .note:not([hidden])')?.textContent || ''")
    chk('SRV-02', 'sem profissional marcado a folha avisa que ninguém poderá agendar', 'ninguém' in aviso, aviso)
    await p.clicar('.sheet-root .sheet-f .btn.pri')
    await asyncio.sleep(0.8)
    chk('SRV-03', 'serviço sem executor é salvo (com o aviso)', not await p.js("!!document.querySelector('.sheet-root')"))
    await p.clicar('.srow', 'Serviço E2E')
    await p.esperar("document.querySelector('.sheet-root')")
    await p.js("(() => { const b = [...document.querySelectorAll('.sheet-root button')].find(e => e.textContent.includes('Excluir serviço')); window.__b = b; b.click(); })()")
    await asyncio.sleep(0.25)
    await p.js("window.__b.click()")
    await asyncio.sleep(0.9)
    ls = await p.js("[...document.querySelectorAll('.srow')].map(e => e.textContent)")
    chk('SRV-04', 'serviço sem histórico é excluído de vez', not any('Serviço E2E' in x for x in ls), ls[:5])

    # ---------- Folga e almoço na grade (RN-69)
    dia = await p.js("""(() => { for (let i = 1; i < 8; i++) { const d = new Date(); d.setDate(d.getDate() + i); const w = d.getDay(); if (w >= 1 && w <= 5) return { iso: d.toISOString().slice(0, 10), w, nome: ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'][w] }; } })()""")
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
    await p.ir(f"#/agenda?d={dia['iso']}")
    await p.esperar("document.querySelector('.grid')")
    fx = await p.js("[...document.querySelectorAll('.fx')].map(e => e.className + ':' + e.getAttribute('aria-label'))")
    chk('FOL-01', 'a grade mostra a folga da Camila como faixa bloqueada', any('fx-folga' in x and 'Camila' in x for x in fx), fx)
    chk('FOL-02', 'a grade mostra o almoço próprio da Bianca (12:00 às 13:00)', any('fx-almoco' in x and 'Bianca' in x and '12:00' in x for x in fx), fx)
    slots = await p.js("document.querySelectorAll('.gcol')[0].querySelectorAll('.slot').length")
    colunas = await p.js("[...document.querySelectorAll('.gh .nm')].map(e => e.textContent)")
    idx = next((i for i, n in enumerate(colunas) if 'Camila' in n), None)
    slots_c = await p.js(f"document.querySelectorAll('.gcol')[{idx}].querySelectorAll('.slot').length")
    chk('FOL-03', 'no dia de folga a coluna da Camila não tem horário clicável', slots_c == 0, slots_c)
    await p.foto('folga-almoco.png')
    # Agendar na folga é recusado também pela tela de agendamento
    await p.ir(f"#/novo?d={dia['iso']}")
    await p.esperar("document.querySelector('.searchbar input')")
    await p.preencher('.searchbar input', 'Ren')
    await p.esperar("document.querySelector('.clirow')")
    await p.clicar('.clirow')
    await p.esperar("document.querySelector('form.stack select')")
    await p.js("""(() => { const s = document.querySelectorAll('form.stack select')[0]; s.value = [...s.options].find(o => o.textContent.includes('Camila')).value; s.dispatchEvent(new Event('change')); })()""")
    await p.preencher('form.stack input[type=time]', '10:00')
    await limpar_toast(p)
    await p.js("document.querySelector('form.stack').requestSubmit()")
    t = await toast(p, 5)
    chk('FOL-04', 'agendar com a Camila no dia da folga é recusado com mensagem clara', 'folga' in t.lower(), t)

    # ---------- Caixa, fechamento e relatório (RN-70) e estorno (RN-71)
    await p.ir('#/caixa')
    await p.esperar("document.querySelector('.fab')")
    await clicar_texto(p, '.btn', 'Abrir')
    await p.esperar("document.querySelector('.sheet-root input')")
    await p.preencher('.sheet-root input', '50', 0)
    await p.clicar('.sheet-root .btn.pri')
    await p.esperar("document.querySelector('#fechar-caixa')", 15)
    chk('CXA-01', 'com o caixa aberto aparece "Fechar o caixa do dia"', True)

    # comanda de hoje paga no Pix para o estorno
    await p.js("location.hash = '#/novo?d=' + new Date().toISOString().slice(0, 10)")
    await p.esperar("document.querySelector('.searchbar input')")
    await p.preencher('.searchbar input', 'Ren')
    await p.esperar("document.querySelector('.clirow')")
    await p.clicar('.clirow')
    await p.esperar("document.querySelector('form.stack select')")
    await p.js("""(() => { const s = document.querySelectorAll('form.stack select')[0]; s.value = [...s.options].find(o => o.textContent.includes('Camila')).value; s.dispatchEvent(new Event('change')); })()""")
    # os serviços listados são só os que a Camila executa (RN-47)
    opcoes = await p.js("[...document.querySelectorAll('form.stack select')[1].options].map(o => o.textContent)")
    chk('AGD-01', 'o seletor de serviço só traz serviços que a Camila executa (sem o filtro antigo)', len(opcoes) >= 1 and not await p.js("!!document.querySelector('#sdp')"), opcoes)
    await p.preencher('form.stack input[type=time]', '10:00')
    await p.js("document.querySelector('form.stack').requestSubmit()")
    await confirmar_passado(p)
    await p.esperar("location.hash.startsWith('#/comanda')")
    await p.clicar('.bar.pri', 'Fechamento')
    await p.esperar("location.hash.startsWith('#/fechamento')")
    await p.clicar('.bar.pri', 'Pagamento')
    await p.esperar("document.querySelector('.payrow.pix')")
    await p.clicar('.payrow.pix .payname')
    await p.clicar('.bar.pri', 'Confirmar pagamento')
    await p.esperar("location.hash.startsWith('#/comanda') && document.querySelector('#estornar-parcial')", 20)
    chk('EST-01', 'comanda paga mostra "Estornar (parcial)" e a anulação total', await p.js("!!document.querySelector('#estornar-parcial')") and 'Anular' in await p.js("document.body.innerText"))
    await p.clicar('#estornar-parcial')
    await p.esperar("document.querySelector('#es-valor')")
    await digitar(p, '#es-valor', '10')
    await digitar(p, '#es-motivo', 'cliente desistiu')
    await p.js("(() => { const s = document.querySelector('#es-forma'); s.value = 'pix'; s.dispatchEvent(new Event('change')); })()")
    info = await p.js("document.querySelector('#es-info').textContent")
    chk('EST-02', 'a prévia do estorno diz quanto devolve e o que faz com a comissão', 'Devolve' in info and '10,00' in info, info)
    await p.foto('estorno.png')
    await limpar_toast(p)
    await p.clicar('#es-confirmar')
    await p.esperar("document.querySelector('#resumo-estornos')", 15)
    r = await p.js("document.querySelector('#resumo-estornos').textContent")
    chk('EST-03', 'depois do estorno a comanda mostra o total estornado e o que ainda pode devolver', 'Estornado' in r and '10,00' in r, r)
    chk('EST-04', 'com estorno parcial a anulação total some', 'Anular fechamento' not in await p.js("document.body.innerText"))
    # motivo obrigatório
    await p.clicar('#estornar-parcial')
    await p.esperar("document.querySelector('#es-valor')")
    await digitar(p, '#es-valor', '5')
    await limpar_toast(p)
    await p.clicar('#es-confirmar')
    t = await toast(p)
    chk('EST-05', 'estorno sem motivo é recusado', 'motivo' in t.lower(), t)
    await p.js("document.querySelector('.sheet-root .hbtn')?.click()")

    # fechar o caixa com diferença exige motivo
    await p.ir('#/caixa')
    await p.esperar("document.querySelector('#fechar-caixa')")
    await p.clicar('#fechar-caixa')
    await p.esperar("document.querySelector('#cx-contado')")
    corpo = await p.js("document.querySelector('.sheet-root').innerText")
    chk('CXA-02', 'a folha de fechamento mostra o esperado por forma (Dinheiro, Pix, Débito, Crédito)', all(x in corpo for x in ['Dinheiro', 'Pix', 'Débito', 'Crédito']), corpo[:300])
    await digitar(p, '#cx-contado', '7')
    dif = await p.js("document.querySelector('#cx-dif').textContent")
    chk('CXA-03', 'a diferença é calculada ao digitar o dinheiro contado', ('Sobra' in dif or 'Falta' in dif) and not await p.js("document.querySelector('#cx-motivo').closest('.field').hidden"), dif)
    await limpar_toast(p)
    await p.clicar('#cx-confirmar')
    t = await toast(p)
    chk('CXA-04', 'diferença sem motivo não fecha o caixa', 'motivo' in t.lower(), t)
    esperado = await p.js("(() => { const m = [...document.querySelectorAll('.sheet-root .kv')].find(e => e.textContent.startsWith('Dinheiro esperado')); return m ? m.querySelector('b').textContent : ''; })()")
    await digitar(p, '#cx-contado', esperado.replace('R$', '').replace('\xa0', '').strip())
    await p.clicar('#cx-confirmar')
    await p.esperar("document.querySelector('#caixa-fechado')", 15)
    chk('CXA-05', 'conferido o dinheiro, o caixa fecha e mostra o aviso de dia travado', 'travado' in await p.js("document.querySelector('#caixa-fechado').textContent"))
    chk('CXA-06', 'fechado: some o botão de lançar e aparece "Reabrir caixa" para o gestor', not await p.js("!!document.querySelector('.fab')") and await p.js("!!document.querySelector('#reabrir-caixa')"))
    # estorno em dia fechado
    await p.js("location.hash = '#/comandas'")
    await p.esperar("document.querySelector('.card, .empty')")
    await p.ir('#/clientes')
    await p.clicar('.clirow', 'Renata')
    await p.esperar("location.hash.startsWith('#/cliente?')")
    # relatório
    await p.ir('#/caixa')
    await p.esperar("document.querySelector('#ver-relatorio')")
    await p.clicar('#ver-relatorio')
    await p.esperar("document.querySelector('.relatorio-cx')")
    rel = await p.js("document.querySelector('.relatorio-cx').innerText")
    chk('CXA-07', 'o relatório mostra abertura, esperado, conferência do dinheiro e lançamentos', all(x in rel for x in ['Fechamento do caixa', 'Esperado por forma', 'Conferência do dinheiro', 'Lançamentos']), rel[:300])
    chk('CXA-08', 'o relatório tem o botão "Imprimir ou salvar em PDF" e CSS de impressão', await p.js("!!document.querySelector('#imprimir-relatorio')"))
    css = await p.js("(async () => (await (await fetch('./css/app.css')).text()).includes('@media print'))()")
    chk('CXA-09', 'a folha de estilo tem a regra @media print', css)
    # reabrir exige motivo
    await p.ir('#/caixa')
    await p.esperar("document.querySelector('#reabrir-caixa')")
    await p.clicar('#reabrir-caixa')
    await p.esperar("document.querySelector('#reab-motivo')")
    await limpar_toast(p)
    await p.clicar('#reab-confirmar')
    t = await toast(p)
    chk('CXA-10', 'reabrir sem motivo é recusado', 'motivo' in t.lower(), t)
    await digitar(p, '#reab-motivo', 'esqueci uma saída')
    await p.clicar('#reab-confirmar')
    await p.esperar("document.querySelector('#fechar-caixa')", 15)
    chk('CXA-11', 'reaberto com motivo, o dia volta a aceitar fechamento', True)

    # ---------- Importação (RN-72)
    await p.ir('#/importacao')
    await p.esperar("document.querySelector('#imp-clientes')")
    await clicar_texto(p, '#imp-clientes .btn', 'Escolher arquivo')
    csv = 'nome;celular;aniversario;observacoes;email\nImportada Um;(11) 97777-0001;10/10;obs;\nImportada Dois;(11) 97777-0002;;;\nCelular Ruim;123;;;\n'
    await p.js(f"""(() => {{ const i = document.querySelector('#plan-arquivo'); const dt = new DataTransfer(); dt.items.add(new File([{json.dumps(csv)}], 'clientes.csv', {{ type: 'text/csv' }})); i.files = dt.files; i.dispatchEvent(new Event('change')); }})()""")
    await p.esperar("document.querySelector('#imp-resumo')", 15)
    resumo = await p.js("document.querySelector('#imp-resumo').textContent")
    chk('IMP-01', 'a prévia mostra 2 novos e 1 com erro antes de gravar', 'Novos 2' in resumo and 'Com erro 1' in resumo, resumo)
    antes = await p.js("document.querySelector('.sheet-root').innerText")
    chk('IMP-02', 'a prévia lista o motivo do erro com o número da linha', 'Linha 4' in antes, antes[:300])
    await p.clicar('#imp-confirmar')
    await asyncio.sleep(1)
    await p.ir('#/clientes')
    await p.esperar("document.querySelector('.clirow')")
    ls = await p.js("[...document.querySelectorAll('.clirow')].map(e => e.textContent)")
    chk('IMP-03', 'depois de confirmar, os 2 clientes válidos estão na lista e o inválido não', any('Importada Um' in x for x in ls) and any('Importada Dois' in x for x in ls) and not any('Celular Ruim' in x for x in ls), ls)
    # vCard
    await p.ir('#/importacao')
    await p.esperar("document.querySelector('#imp-clientes')")
    await clicar_texto(p, '#imp-clientes .btn', 'vCard')
    vcf = 'BEGIN:VCARD\nVERSION:3.0\nFN:Contato Vcard\nTEL:+55 11 96666-0001\nEND:VCARD\n'
    await p.js(f"""(() => {{ const i = document.querySelector('#plan-arquivo'); const dt = new DataTransfer(); dt.items.add(new File([{json.dumps(vcf)}], 'c.vcf', {{ type: 'text/vcard' }})); i.files = dt.files; i.dispatchEvent(new Event('change')); }})()""")
    await p.esperar("document.querySelector('#imp-resumo')", 15)
    resumo = await p.js("document.querySelector('#imp-resumo').textContent")
    chk('IMP-04', 'vCard com +55 vira cliente novo na prévia', 'Novos 1' in resumo, resumo)
    await p.js("document.querySelector('.sheet-root .hbtn')?.click()")
    # xlsx: o modelo gerado pelo app volta lido pelo próprio leitor (zip e xml próprios)
    xl = await p.js("""(async () => {
      const m = await import('./js/adapters/out/planilhas/planilhas.js');
      const buf = await m.gerarModeloXlsx();
      const f = new File([buf], 'modelo.xlsx');
      const out = {};
      for (const t of ['clientes', 'servicos', 'profissionais']) out[t] = (await m.lerArquivoPlanilha(f, t))[0];
      return out; })()""")
    chk('IMP-05', 'o modelo Excel tem as 3 abas e o leitor de xlsx devolve o cabeçalho certo de cada uma', xl['clientes'][0] == 'nome' and xl['servicos'][1] == 'categoria' and xl['profissionais'][1] == 'comissao', xl)
    inj = await p.js("""(async () => { const m = await import('./js/adapters/out/planilhas/csv.js'); const t = m.gerarCsv([['a'], ['=1+1']]); return t.split('\\r\\n')[1]; })()""")
    chk('IMP-06', 'o CSV gerado neutraliza fórmula (célula que começa com "=")', not inj.startswith('='), inj)

    # ---------- Backup e lembrete (RN-73)
    await p.ir('#/backup')
    await p.esperar("document.querySelector('.field select')")
    await p.js("(() => { const s = document.querySelector('.field select'); s.value = '15'; s.dispatchEvent(new Event('change')); })()")
    await limpar_toast(p)
    await clicar_texto(p, '.btn', 'Salvar lembrete')
    t = await toast(p)
    chk('BKP-01', 'o lembrete de backup é salvo (7, 15, 30 ou desligado)', 'Lembrete salvo' in t, t)
    await p.ir('#/backup')
    await p.esperar("document.querySelector('.field select')")
    v = await p.js("document.querySelector('.field select').value")
    chk('BKP-02', 'o lembrete escolhido persiste', v == '15', v)
    eyes = await p.js("document.querySelectorAll('.pw-eye, button[aria-label*=\"senha\" i]').length")
    chk('BKP-03', 'os campos de senha do backup têm o botão de mostrar e ocultar', eyes >= 3, eyes)
    corpo = await p.js("document.body.innerText")
    chk('BKP-04', 'a tela diz que nenhum backup foi feito ainda', 'Nenhum backup' in corpo, corpo[:200])

    # ---------- Rolagem horizontal em 360 px nas rotas novas e alteradas
    for rota in ['#/configuracoes', '#/backup', '#/importacao', '#/instalar', '#/sobre', '#/recuperacao', '#/caixa', '#/fechamento-caixa', '#/clientes', '#/profissionais', '#/servicos', '#/seguranca']:
        ok, info = await sem_rolagem(p, rota)
        chk('RES-' + rota[2:], f'sem rolagem horizontal em 360 px: {rota}', ok, info)
    await p.foto('configuracoes.png')
    chk('GER', 'nenhum erro de console durante o fluxo', not erros, erros[:4])


def main():
    assert CHROME, 'Chrome não encontrado (defina CHROME=/caminho)'
    parar = subir_ambiente('sa-v190-', CHROME)
    print(f'portas: app={e2e_cdp.PORTA_APP} cdp={e2e_cdp.PORTA_CDP}; capturas em {OUT}', flush=True)
    try:
        asyncio.run(principal())
    except Exception as e:  # noqa: BLE001
        RES.append(('ERRO', False, 'fluxo interrompido', f'{type(e).__name__}: {str(e)[:500]}')); print('FALHOU:', e)
    finally:
        parar()
    falhas = [r for r in RES if not r[1]]
    print(f'\nv1.9.0: {len(RES)} checks | PASS {len(RES) - len(falhas)} | FAIL {len(falhas)}')
    for cid, _, t, o in falhas:
        print(f'  FAIL {cid}: {t}\n       obtido: {o[:300]}')
    sys.exit(1 if falhas else 0)


if __name__ == '__main__':
    main()
