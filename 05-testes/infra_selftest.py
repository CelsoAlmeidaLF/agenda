"""Autoteste da infraestrutura e2e: portas livres e reconexão do CDP quando o WebSocket cai (G-03).

Uso: python3 05-testes/infra_selftest.py
"""
import asyncio, os, shutil, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e_cdp  # noqa: E402

CHROME = os.environ.get('CHROME') or shutil.which('google-chrome') or shutil.which('chromium') or shutil.which('brave-browser')


async def teste():
    p = await e2e_cdp.conectar(e2e_cdp.abrir_aba('about:blank'), 360, 700, mobile=False)
    assert await p.js('1 + 1') == 2
    antes = await p.js('innerWidth')
    await p.ws.close()  # simula o ConnectionClosedError do Chrome
    larg = await p.js('innerWidth'); assert larg == antes == 360, f'reconexão deve restaurar o viewport: {larg} != {antes}'
    assert p.reconexoes == 1, p.reconexoes
    # queda no meio de um comando: o transporte morre enquanto o comando espera resposta
    espera = asyncio.create_task(p.js('new Promise(r => setTimeout(() => r("ok"), 300))'))
    await asyncio.sleep(0.05)
    p.ws.transport.abort()
    assert await espera == 'ok'
    assert p.reconexoes == 2, p.reconexoes


def main():
    assert CHROME, 'Chrome não encontrado (defina CHROME=/caminho)'
    a, b = e2e_cdp.porta_livre(), e2e_cdp.porta_livre()
    assert a != b and not {a, b} & e2e_cdp.RESERVADAS
    parar = e2e_cdp.subir_ambiente('sa-selftest-', CHROME)
    try:
        assert e2e_cdp.PORTA_CDP not in e2e_cdp.RESERVADAS
        asyncio.run(teste())
        print('INFRA OK: portas livres e reconexão do CDP')
    finally:
        parar()


if __name__ == '__main__':
    main()
