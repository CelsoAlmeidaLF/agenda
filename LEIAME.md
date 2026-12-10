# Studio Agenda — Pacote completo do projeto

**No ar:** https://celsoalmeidalf.github.io/agenda/ · **Código:** https://github.com/CelsoAlmeidaLF/agenda

> Gerado em 22/10/2026, revisado em 10/12/2026 (v1.10.0). Contém todo o código e a documentação produzidos no projeto. Histórico de versões em [`CHANGELOG.md`](CHANGELOG.md).

| Pasta | Conteúdo | Como usar |
|---|---|---|
| `01-mvp/` | `agenda-studio.html`: primeiro MVP, em um único arquivo (visual Aero, dados no `localStorage`, sem PIN). | Abrir no navegador ou servir pelo SHTTPS. Fica como referência histórica. |
| `02-prototipo-telas/` | As 34 telas do protótipo (padrão visual ilove.me, marca própria) em formato `.dc.html`, mais o mapa `canvas.json` com a posição e a navegação entre as telas. | Fonte do canvas de design. Os arquivos dependem do `support.js` do editor de design, então a forma de ver é pelo link do canvas no Claude. |
| `03-documentacao/` | Regras de negócio (75, RN-01 a RN-75), requisitos funcionais (75 + 7 critérios de aceite), requisitos não funcionais (29), regras técnicas (31, RT-01 a RT-31), segurança e a revisão de 22/10. | Markdown. Os códigos RN, RF, RNF e RT ligam um documento ao outro. É a **fonte única**: não há cópia em `04-pwa/`. |
| `04-pwa/` | **Aplicação atual (v1.10.0):** HTML + CSS + JS com PWA, arquitetura hexagonal, IndexedDB criptografado, PIN e biometria por profissional, backup cifrado com senha própria, permissões, auditoria e produtos (lista, ficha, consumo, venda, comissão de venda e venda na comanda) e status dos agendamentos editáveis em Configurações. | `python3 -m http.server 8080` dentro da pasta e abrir `http://localhost:8080`, ou servir por HTTPS. Veja `04-pwa/README.md`. |
| `05-testes/` | Testes unitários (`unit/`, Node; 269 na 1.10.0, em 24 arquivos) e ponta a ponta via CDP, 17 scripts `e2e_*_cdp.py`: básico (`e2e_cdp`), backup v2 e Esqueci o PIN (`e2e_backup`), regressão dos achados de 26/11 (`e2e_regressao`), status (`e2e_status`, `e2e_qa_status`, `e2e_qa_upgrade`, `e2e_qa_conflito`), 1.9.0 (`e2e_v190`), recuperação do PIN por 8 palavras (`e2e_recuperacao`), 1.9.1 (`e2e_v191`), 1.10.0 (`e2e_v1100_layout`: altura da agenda; `e2e_v1100_servicos`: Serviços e vínculo nos dois sentidos; `e2e_v1100_pin`: PIN só no teclado da tela e biometria do aparelho), a QA da 1.10.0 (`e2e_qa_upgrade_1910`, `e2e_qa_v1100_desktop`, `e2e_qa_hom`) e CRUD (`e2e_crud`, separa BUG de REGRA); mais o autoteste da infra (`infra_selftest.py`) e capturas de tela. Os scripts antigos de Playwright da v1.0.0 estão em `legado/`. | `05-testes/rodar.sh` roda tudo (`--so-unit` ou `--so-e2e` para uma parte). O e2e sobe o servidor e o Chrome sozinho em portas livres e precisa do pacote `websockets`. |

## Para quem usa o app
- Manual (instalar, uso diário, backup com senha, Esqueci o PIN): `03-documentacao/usuario/MANUAL.md`
- Privacidade e LGPD: `03-documentacao/PRIVACIDADE-LGPD.md`

## Para o time
- Arquitetura: `03-documentacao/arquitetura.md` · Decisões registradas: `03-documentacao/adr/` · Pendências do dono do produto: `03-documentacao/DECISOES-PENDENTES.md` · Testes: `03-documentacao/TESTES.md`

## Ordem de leitura sugerida
1. `03-documentacao/01-regras-de-negocio.md`
2. `03-documentacao/02-requisitos-funcionais.md`
3. `04-pwa/README.md`
4. `03-documentacao/SEGURANCA.md`

## Escopo fechado
As telas mapeadas são o escopo completo do produto. Ficam **fora**: pacotes, estoque, linhas/marcas/fornecedores, configurações gerais de produtos, anamnese, recorrência de agendamento, descontos pré-definidos, dados pessoais do usuário, vendas online, maquininha e SMS/e-mail automático. Detalhes em `03-documentacao/01-regras-de-negocio.md`, seção 11.

## Pendências registradas
- As regras marcadas **[A CONFIRMAR]** nos documentos ainda dependem de decisão do dono do produto.
- Mapeado, mas ainda não na versão funcional: plano e faturamento da assinatura e sincronização em nuvem. Os dois precisam de servidor e estão **planejados, dependendo do ADR-002** (proposto, em `.documents/AGENDAS/adr/`).
- As 4 telas de produtos estão no app, mas ainda não foram desenhadas no canvas do protótipo.
