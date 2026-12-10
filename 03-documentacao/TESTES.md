---
tipo: guia-de-testes
data: 2026-12-09
autor: Paulo (Tech Lead)
status: vigente (v1.10.0)
---

# Testes — Agenda genérica (Studio Agenda)

Como rodar, o que cada suíte cobre e como ler o resultado. Os testes ficam em `05-testes/`, e todos os comandos abaixo rodam a partir da pasta `agenda/` (raiz do repositório).

## Pré-requisitos

| Para | Precisa de |
|---|---|
| Unitários | Node 20 ou mais novo. Sem navegador e sem `npm install` (zero dependências) |
| Ponta a ponta (e2e) | `python3`, o pacote Python `websockets` (`pip install websockets`) e Chrome, Chromium ou Brave |

## Comandos

```bash
05-testes/rodar.sh               # tudo: unit + autoteste da infra + 17 e2e (19 etapas no total); sai com 0 só se tudo passar
05-testes/rodar.sh --so-unit     # só unitários
05-testes/rodar.sh --so-e2e      # só infra + e2e
node --test 05-testes/unit/      # unitários direto (269 testes em 10/12/2026, 24 arquivos)
python3 05-testes/e2e_cdp.py     # um e2e isolado (vale para os outros arquivos e2e_*.py)
```

### Variáveis de ambiente

| Variável | Para quê | Padrão |
|---|---|---|
| `CHROME` | caminho do navegador | o primeiro que achar entre `google-chrome`, `chromium` e `brave-browser` (a ordem varia por arquivo) |
| `SA_APP` | servir outra cópia do app (ex.: uma versão congelada) | `04-pwa/` |
| `SA_SAIDA` | pasta das capturas de tela | `05-testes/saida/` (ignorada pelo git) |
| `SA_PORTA_APP`, `SA_PORTA_CDP` | fixar as portas | portas livres escolhidas na hora |
| `SA_SECOES` | rodar só algumas seções do e2e de CRUD (ex.: `agendamentos,clientes`) | todas |

Cada e2e sobe o próprio servidor estático e um Chrome headless com a CSP ativa. Nada fica rodando depois.

## O que cada suíte cobre

| Arquivo | Cobre | Como falha |
|---|---|---|
| `unit/seguranca.test.mjs` (14) | a aplicação não expõe o cofre; escalada de privilégio; troca de PIN; último gestor; inativar apaga o PIN; campos do estabelecimento; permissões de cliente e de comanda; validações nos casos de uso; integridade e tipo do registro; uma tentativa de PIN por vez; backup no formato antigo; troca da chave dos dados; regras puras do domínio | `node --test` padrão |
| `unit/agenda-vinculos.test.mjs` (13) | B1 a B8 de 18/11 (vínculos inativos, celular com DDI, e-mail, preço inválido) e T-11 (duração e nome congelados ao editar) | idem |
| `unit/backup-v2.test.mjs` (8) | regras da senha do backup; arquivo todo cifrado; ida e volta; senha errada; arquivo adulterado ou com custo fora da faixa; formato antigo; "Esqueci o PIN"; sem datas em claro | idem |
| `unit/biometria.test.mjs` (6) | ativar, entrar sem PIN, segredo errado, troca de PIN, desativar, backup e troca de chave, app sem biometria | idem |
| `unit/produtos.test.mjs` (6) | CA-06, CA-07, validações, permissões, produto e serviço na mesma comanda | idem |
| `unit/dinheiro.test.mjs` (5) | "1.500" como R$ 1.500,00; pagamento parcial; item cancelado em comanda fechada; estorno só com o caixa aberto | idem |
| `unit/decisoes-celso.test.mjs` (3) | R1 (preço obrigatório), R4 (reativar cliente), R5 (horário passado pede confirmação) | idem |
| `infra_selftest.py` | portas livres e reconexão do CDP quando o WebSocket cai | código 1 |
| `e2e_cdp.py` | fluxo básico em celular de 390 px: configuração com PIN fraco recusado, PIN errado, agenda, comanda, produto, pagamento parcial e caixa, biometria com autenticador virtual, layout em tablet e notebook, segunda aba travada, sem rolagem horizontal | para no primeiro erro |
| `e2e_backup_cdp.py` | exportar com senha, restaurar com sessão aberta, Esqueci o PIN em tela cheia (arquivo inválido, senha errada, senha certa) e APAGAR TUDO (subtela de confirmação) | para no primeiro erro |
| `e2e_regressao_cdp.py` | achados U-01 a U-17 e S-11 de 26/11 (foco, contraste, toque, aviso de bloqueio, antienquadramento) | PASS/FAIL por achado; código 1 se algum falhar |
| `e2e_status_cdp.py` | tela Status dos agendamentos (RN-06, v1.8.0): lugar no menu, lista, ordem por botões, status inicial, edição, contraste, transições, desativar, excluir, foco, 360 e 320px | PASS/FAIL por check; código 1 se algum falhar |
| `unit/cadastros-servico-prof.test.mjs` (22), `unit/cadastro-cliente.test.mjs` (9) | RN-64, RN-66, RN-67, RN-68, RN-69 e RN-47: validações de serviço, profissional e cliente, migração do esquema 2, comissão por serviço, folga e almoço | idem |
| `unit/servicos-v1100.test.mjs` (11) | 1.10.0: busca, agrupamento e rótulos da lista de Serviços; criar, editar, excluir e inativar; vínculo nos dois sentidos (`vincularServicosDoProfissional`, "marcar todos", "nenhum", inativo preservado, comissão do serviço retirado, permissão); agendar com o vínculo | idem |
| `unit/exclusao.test.mjs` (10) | RN-65: exclusão só sem histórico, profissional não exclui a si mesmo, auditoria, vínculos desfeitos | idem |
| `unit/caixa-fechamento.test.mjs` (18) | RN-70: esperado por forma, diferença com motivo, dia travado em lançamento, pagamento e fechamento, reabertura de gestor, comanda aberta, relatório, histórico de fechamentos do dia (B-07), motivo do fechamento que a reabertura leva ao histórico (B-10 e B-14) | idem |
| `unit/estorno-parcial.test.mjs` (16) | RN-71: estorno por item e por valor, comissão integral, proporcional e nenhuma, forma de devolução, dia fechado, anulação total, relatório do mês | idem |
| `unit/importacao.test.mjs` (6), `unit/planilhas-adaptador.test.mjs` (7), `unit/lembrete-backup.test.mjs` (3) | RN-72 e RN-73: planejar e importar clientes, serviços e profissionais, leitura de csv, vCard, JSON e Google, limites e defesas, lembrete de backup | idem |
| `e2e_v190_cdp.py` | v1.9.0 em 360 px: Configurações, cliente com máscara e exclusão, folga e almoço na grade, fechamento do caixa, relatório, reabertura, estorno parcial, importação, lembrete de backup e rolagem horizontal | PASS/FAIL por check; código 1 se algum falhar |
| `unit/recuperacao-pin.test.mjs` (19) | RN-75 e ADR-010: gerar e conferir o código, PDF com palavras, hash e QR (acentos e avisos dentro do cartão, B-08), usar o código, tentativas e espera, só gestor, troca de chave, backup | idem |
| `unit/revisao-seguranca-v190.test.mjs` (12), `unit/publicar-hom.test.mjs` (10) | S-190-01 a S-190-08 da revisão do Pedro; `tools/publicar-hom.mjs` (banco, trava, cache, título e recusa de destino perigoso) | idem |
| `unit/status-editaveis.test.mjs` (15), `unit/qa-status-v180.test.mjs` (43) | RN-06 e a QA da 1.8.0: status editáveis, transições, backup e restauração tudo ou nada, filas | idem |
| `e2e_recuperacao_cdp.py` | RN-75 em 360 px e desktop (50 checks): lembrete ao gestor, gerar e conferir o código em tela cheia (inert, sem rota, Esc e Voltar do aparelho, back/forward), "Esqueci o PIN" em etapas (saídas, câmera encerrada, gestor, PIN novo no teclado, "Anote o código novo" sem saída), código usado e substituído, PIN antigo cai, olho nos campos de senha, xlsx forjado | PASS/FAIL por check; código 1 se algum falhar |
| `e2e_qa_status_cdp.py`, `e2e_qa_upgrade_cdp.py`, `e2e_qa_conflito_cdp.py` | QA da 1.8.0: XSS no nome do status, 360 px, service worker offline; atualização da 1.7.0 sobre dados reais; conflito ao ligar "Ocupa horário" | idem |
| `e2e_v191_cdp.py` | v1.9.1 em 360 px: texto longo sem espaço (nome de 120 caracteres, observação, categoria) em clientes, ficha, serviços, profissionais e comanda sem rolagem horizontal (B-01); CSV em Windows-1252 importado com os acentos (B-03) | PASS/FAIL por check; código 1 se algum falhar |
| `e2e_v1100_servicos_cdp.py` | v1.10.0 em 360 px (56 checks): Serviços no menu (entre Clientes e Equipe, SVG, sem emoji), lista por categoria com busca, "Novo serviço" visível, criar com erros no campo (nome, categoria, duração, preço, nome repetido), "Marcar todos" e "Nenhum", editar e persistir, vínculo nos dois sentidos (aba Serviços da ficha do profissional x "Quem executa"), agendar com o vínculo, inativar com histórico, excluir sem histórico em 2 toques com auditoria, atalho de Configurações, modo leitura sem a permissão dos itens, sem rolagem horizontal | PASS/FAIL por check; código 1 se algum falhar |
| `unit/biometria-adaptador.test.mjs` (5), `unit/pin-so-teclado-tela.test.mjs` (3), `unit/camera-cancelamento.test.mjs` (3), `unit/biometria.test.mjs` (+2) | v1.10.0: opções WebAuthn exatas (não descobrível, platform, hints, attestation none, sem hybrid, sem queda silenciosa para passkey), guarda estática de que nenhuma tela monta campo de PIN, B-12 (trilha da câmera que chega depois da saída) e `conferirPin` | idem |
| `e2e_v1100_pin_cdp.py` | v1.10.0 em 360 px (70 checks): todos os fluxos de PIN (primeiro acesso, Meu PIN, profissional novo, redefinição pelo gestor, restaurar backup, gerar e remover o código, ativar a biometria, trocar a chave, apagar tudo) usam o pin-pad em tela cheia, sem `input` nem `inputmode`; PIN fraco e repetição diferente; biometria com autenticador virtual (credencial não residente) e a explicação do Gerenciador de senhas; varredura de 20 rotas e das fontes | PASS/FAIL por check; código 1 se algum falhar |
| `e2e_v1100_layout_cdp.py` | v1.10.0 (224 checks): a agenda ocupa a altura visível (`100dvh`) e só a grade rola, em 9 tamanhos de 360×640 a 1920×1080 e no celular deitado, com 3 e 9 profissionais, folga para o botão flutuante, teclado e menu | PASS/FAIL por check; código 1 se algum falhar |
| `e2e_qa_upgrade_1910_cdp.py` | QA da 1.10.0 (21 checks): atualização 1.9.1 para 1.10.0 sobre dados reais no mesmo navegador: mesmo PIN no teclado da tela, agendamento, biometria, código de recuperação e backup da 1.9.1 | PASS/FAIL por check; código 1 se algum falhar |
| `e2e_qa_v1100_desktop_cdp.py` | QA da 1.10.0 em 1280 px (20 checks): Serviços, agenda, PIN no teclado físico e biometria sem PRF | PASS/FAIL por check; código 1 se algum falhar |
| `e2e_qa_hom_cdp.py` | QA da 1.10.0 (12 checks): cópia de homologação gerada por `tools/publicar-hom.mjs` (título, banco `studio-agenda-hom`, cache com os arquivos novos, offline) | PASS/FAIL por check; código 1 se algum falhar |
| `e2e_crud_cdp.py` | CRUD de serviços, profissionais, clientes e agendamentos (criar, remarcar, cancelar, conflitos, vínculos, persistência) | ver abaixo |
| `legado/` | scripts Playwright da v1.0.0 | não rodam mais; só histórico |

### Como ler o e2e de CRUD

Cada verificação vira `PASS` ou `FAIL`, com um tipo:
- **BUG:** o código não cumpre o esperado. Um `FAIL` desse tipo faz o processo sair com código 1.
- **REGRA:** a regra de negócio é omissa ou ambígua. O check só documenta o comportamento atual e **não** reprova. A decisão é do Celso (ver `DECISOES-PENDENTES.md`).

## Rastreabilidade dos critérios de aceite

Os critérios CA-01 a CA-07 estão em `02-requisitos-funcionais.md`. Situação em 26/11/2026:

| CA | O que exige | Coberto por | Situação |
|---|---|---|---|
| CA-01 · agendar sem conflito | recusar sobreposição e dizer com quem | `e2e_crud_cdp.py`, checks AGD-07 a AGD-10 (sobreposição, mesmo horário, encaixe colado permitido) | Coberto (a mensagem do app é "já tem um atendimento", não o texto literal do CA) |
| CA-02 · fechar e pagar | caixa +R$ 100 em Pix, comissões de R$ 16,00 e R$ 24,00, itens Pago | nenhum teste com estes valores | **Sem teste automatizado** |
| CA-03 · pagamento dividido | "Faltam R$ 5,00" e confirmar desabilitado | regra no código (`casos/financeiro.js` e `telas/comanda.js`); nenhum teste confere | **Sem teste automatizado** |
| CA-04 · permissão de contatos | profissional sem acesso a contatos vê só o nome | `seguranca.test.mjs` cobre permissão de cliente e de comanda, mas não os contatos | **Sem teste automatizado** |
| CA-05 · caixa com valor inicial | pedir o valor inicial antes de receber | `e2e_cdp.py` (pagamento parcial com abertura do caixa); `dinheiro.test.mjs` (estorno só com caixa aberto) | Parcial |
| CA-06 · venda de produto com comissão | caixa, "Comissão de venda" de R$ 4,00, relatório, fora da grade | `produtos.test.mjs` (CA-06) e `e2e_cdp.py` (produto fora da agenda) | Coberto |
| CA-07 · venda inativa | recusar ativar a venda sem preço | `produtos.test.mjs` (CA-07) | Coberto |

Próximo passo sugerido para o QA: um teste unitário por CA descoberto (CA-02, CA-03, CA-04), com os valores literais do critério.

## Antes de publicar

1. `05-testes/rodar.sh` com `RESULTADO: TUDO OK`.
2. Versão igual em `04-pwa/js/versao.js` (`VERSAO`) e `04-pwa/sw.js` (`VERSION`), com a entrada no `CHANGELOG.md`.
3. Arquivo novo em `04-pwa/js/` precisa entrar no `SHELL` do `sw.js`, senão funciona online e quebra offline. O teste `unit/publicar-hom.test.mjs` ("a cópia é completa") confere isso e falha com o nome do arquivo que faltou.
