# Studio Agenda — PWA (v1.8.0)

Sistema de agenda, comandas, caixa e comissões para salões e estúdios.
HTML + CSS + JavaScript puro (módulos ES), sem framework e sem dependências externas.
Funciona offline e guarda os dados **criptografados** no banco do navegador (IndexedDB).

## No ar

**https://celsoalmeidalf.github.io/agenda/** (GitHub Pages, branch `gh-pages` = conteúdo desta pasta).

O endereço `celsoalmeidalf.github.io` é dividido com outros apps (FINANC, BarGestão e a versão antiga `studio-agenda`). Por isso o service worker só apaga caches com o prefixo `studio-agenda-completo-`.

## Como rodar

O app precisa de **HTTPS ou localhost**, porque a criptografia do navegador (Web Crypto) e o service worker só funcionam em contexto seguro.

```bash
# na pasta do projeto
python3 -m http.server 8080
# abra http://localhost:8080
```

No celular, sirva a pasta pelo SHTTPS (ou outro servidor HTTPS) e use **Adicionar à tela inicial** para instalar como app.

### Primeiro acesso
1. Informe o nome do estabelecimento, o seu nome e crie um **PIN de 6 números**.
2. Se quiser, marque **Incluir equipe, serviços e clientes de exemplo**.
3. Entre com o PIN. Para dar acesso a outro profissional, vá em **Gestão › Lista de profissionais**, abra o profissional e crie o PIN dele.

## Estrutura (arquitetura hexagonal)

```
index.html                 shell + Content-Security-Policy
manifest.webmanifest       instalação PWA
sw.js                      cache offline dos arquivos do app (nunca dos dados)
css/app.css                design system (tokens + componentes)
js/
  main.js                  raiz de composição: cria os adaptadores, monta a aplicação e entrega às telas
  shared/                  núcleo compartilhado, puro: dinheiro em centavos, datas, texto
  domain/                  regras de negócio puras (sem DOM, sem banco)
    agenda.js              status, horário de funcionamento, conflitos
    financeiro.js          formas de pagamento, totais, comissão
    permissoes.js          catálogo, perfis, política can(), regra contra escalada
    equipe.js · pin.js · validacao.js
  application/             casos de uso (a interface só fala com esta camada)
    ports.js               contrato das portas: Cofre, Biometria (opcional), Relogio, GeradorId
    app.js                 createApp(portas): junta consultas e casos de uso num objeto congelado
    contexto.js · erros.js
    casos/                 consultas, sessao, gestao, agenda, financeiro, produtos (+ dados internos)
  adapters/
    out/                   webcrypto, indexeddb, cofre-cifrado (sessão + repositório cifrado), biometria-webauthn, relogio
    in/ui/                 dom (DOM seguro + ícones SVG), kit (roteador e componentes), telas/
```

Regras das camadas (conferidas por script): `domain` só importa `shared`; `application` importa `domain` e `shared`; `adapters/out` não conhece a aplicação; `adapters/in` não importa `adapters/out`. Só o `main.js` liga tudo.

A aplicação recebe os adaptadores por injeção e não é exportada por nenhum módulo. Assim, a sessão aberta (com a chave dos dados) não fica ao alcance de um `import()` feito pelo console.

## Visual (template Studio Claro)

O visual deste app é o template **`studio-claro`** em `FINANC/.designers/templates/studio-claro/`, mantido como padrão pelo Celso em 22/10/2026. Lá ficam a fonte em SCSS, a vitrine com todos os componentes, o guia de uso (README) e um `starter/` para projetos novos.
Na v1.3.0, o visual recebeu o acabamento do Studio Claro 1.1: cantos e sombras suaves, transições e foco rosa, com a mesma fonte e as mesmas cores. O `css/app.css` daqui é a origem conferida pelo `npm run check` (em `.designers`). Para mudar o visual: edite o SCSS do template, rode `npm run build` e `npm run check`, copie o dist para `css/app.css` e troque a versão do cache no `sw.js`.

## Testes

Rodar a partir da pasta `agenda` (raiz do repositório):

```bash
node --test 05-testes/unit/          # unitários: domínio, aplicação, cofre, backup v2, dinheiro, biometria e produtos (Node 20+, sem navegador); 55 em 26/11/2026
05-testes/rodar.sh                   # tudo: unit + autoteste da infra + e2e básico, backup v2, regressão e CRUD (Chrome headless via CDP)
05-testes/rodar.sh --so-unit         # só unitários   (--so-e2e: só ponta a ponta)
```

O e2e escolhe portas livres na hora e precisa de `python3`, Chrome (ou `CHROME=/caminho`) e do pacote `websockets`. As capturas vão para `05-testes/saida/`, que o git ignora.

## Telas e aparelhos

Funciona em celular, tablet, notebook e telas grandes. Medido no Chrome em 390, 844×390 (deitado), 768, 1024, 1366, 1920 e 2560 px, sem rolagem horizontal em nenhum.

| Aparelho | Como fica |
|---|---|
| Celular em pé | uma coluna, menu em gaveta, barras de ação fixas embaixo |
| Celular deitado | topo e controles compactos; agenda com linhas mais baixas (cabem umas 3 horas); PIN com o teclado ao lado |
| Tablet em pé (768) | menu fixo de 236 px |
| Tablet deitado (1024) | menu fixo de 272 px |
| Notebook e telas grandes (≥ 1200) | clientes e equipe com lista ao lado da ficha; comanda, fechamento, caixa, relatórios e gestão em duas colunas; comandas em grade; conteúdo de até 1240 px (1480 px a partir de 1700 px) |

As regras ficam no template Studio Claro 1.3 (parte `12-telas-e-orientacao`).

## Funcionalidades

| Área | O que faz |
|---|---|
| Entrada | Configuração inicial, escolha do profissional, teclado de PIN, **entrada com biometria** (digital ou rosto, WebAuthn PRF), bloqueio após erros, "Esqueci o PIN" (restaurar backup com a senha dele, ou apagar digitando APAGAR TUDO) |
| Agenda | Grade por profissional, horários fechados hachurados, linha da hora atual, bloqueios (almoço/ausência), lista de comandas do dia |
| Agendar / Vender | Busca por nome ou celular, novo cliente, cliente avulso, favoritos, filtro de serviços do profissional, validação de conflito e de horário de funcionamento |
| Produtos | Lista por categoria com busca (nome, categoria ou código), ficha com informações, consumo (unidade, preço de uso interno e para profissionais) e venda; ativar/desativar; comissão de venda por profissional. Venda na comanda pela aba **Produto** (quantidade e vendedor), sem ocupar horário na agenda. Relatório de produtos vendidos |
| Comanda | Itens do cliente no dia, status (Marcado, Confirmado, Em espera, Iniciado, Atrasado, Cancelado), notas internas, WhatsApp e ligação |
| Fechamento | Preço (com permissão), desconto por item, gorjeta, data de fechamento, numeração sequencial |
| Pagamento | Pix, dinheiro, débito, crédito e crédito do cliente, divisão entre formas, pagamento parcial ou "continuar sem pagamento" (o que falta vira débito do cliente) |
| Clientes | Lista, ficha com visão geral, conta corrente, agendamentos e fechamentos |
| Equipe | Saldo por profissional, conta corrente (comissões, gorjetas, recibos, adiantamentos), comissões pendentes |
| Financeiro | Caixa do dia com valor inicial, entradas/saídas, categorias e dinheiro na gaveta; relatórios do mês e evolução de 6 meses |
| Gestão | Estabelecimento, horário com vários intervalos, intervalo da agenda, fechamento de caixa, serviços, profissionais, PIN, permissões |
| Segurança | Meu PIN e biometria, bloqueio automático, armazenamento persistente, backup cifrado com senha própria (formato v2; importa também o v1 antigo), restauração, auditoria, apagar dados, aviso antes do bloqueio por inatividade |

## Versões

Versão atual: **1.8.0**. O histórico completo está em [`../CHANGELOG.md`](../CHANGELOG.md). A versão fica no código em `js/main.js` (`VERSAO`) e em `sw.js` (`VERSION`), e os dois precisam ser iguais.

## Testado (v1.8.0)

Números da validação do Thiago em 01/12/2026 e da suíte depois das correções QA-01 a QA-04:

- **Unitários:** 107 testes, todos passando, nenhum `todo` (antes das correções: 103 testes, 13 `todo` dos bugs abertos).
- **E2E:** regressão U-01 a U-17 38/38, tela de status 35/35, QA status (XSS, 360 px, service worker offline) 12/12, QA atualização 1.7.0 para 1.8.0 10/10, CRUD 156 checks (149 PASS, 0 BUG, 7 REGRA/dúvida conhecidos).
- `bash 05-testes/rodar.sh`: TUDO OK. Cobertura de código em % não é medida (sem ferramenta configurada).

Cobertura funcional herdada da 1.7.0:

- **Unitários (`05-testes/unit/`):**
  - a aplicação não expõe o cofre;
  - escalada de privilégio bloqueada;
  - troca do próprio PIN só com o PIN atual;
  - último gestor protegido;
  - inativar apaga o PIN;
  - campos fixos do estabelecimento;
  - edição de cliente com permissão;
  - visibilidade da comanda;
  - validações nos casos de uso;
  - tipo de registro autenticado;
  - uma tentativa de PIN por vez e bloqueio;
  - backup sem registros adulterados;
  - backup v2 com senha: ida e volta, senha errada, arquivo adulterado, custo do KDF fora da faixa e formato antigo;
  - troca da chave dos dados;
  - "1.500" lido como R$ 1.500,00;
  - pagamento parcial com o resto pendente;
  - item cancelado não volta a ativo em comanda fechada;
  - estorno só com o caixa do dia aberto;
  - produtos: CA-06 (venda com comissão, caixa, relatório e estorno), CA-07 (venda sem preço recusada), validações, permissões e convivência com serviços na mesma comanda;
  - biometria: ativar com PIN, entrar sem PIN, segredo errado, cancelamento, troca de PIN, PIN do gestor, desativação, backup e troca da chave.
- **E2E (`05-testes/e2e_cdp.py`, celular de 390 px):**
  - configuração inicial com PIN fraco recusado;
  - PIN errado;
  - agenda;
  - favorito e comanda;
  - venda de produto pela aba Produto (2 unidades, comissão de 10% mostrada), cartão na comanda, agenda sem o produto, lista e ficha de produtos;
  - item incluído depois de abrir o fechamento entra no total;
  - pagamento parcial com o resto pendente e abertura do caixa;
  - entrada de "1.500" no caixa e dinheiro na gaveta;
  - nenhum caractere usado como ícone;
  - console sem acesso à sessão;
  - tela de segurança;
  - biometria com o autenticador virtual do Chrome (WebAuthn PRF): ativar e entrar sem PIN;
  - layout: menu fixo no tablet em pé; no notebook, lista ao lado da ficha de cliente e relatórios em duas colunas;
  - segunda aba travada;
  - nenhuma tela com rolagem horizontal.
- **E2E backup (`05-testes/e2e_backup_cdp.py`):** exportar com senha (regras da senha, arquivo sem dados em claro), restaurar com sessão aberta, Esqueci o PIN (arquivo inválido, senha errada, senha certa) e APAGAR TUDO.
- **E2E regressão (`05-testes/e2e_regressao_cdp.py`):** achados U-01 a U-17 e S-11 (foco, contraste, toque, aviso de bloqueio, antienquadramento).
- **E2E CRUD (`05-testes/e2e_crud_cdp.py`):** serviços, profissionais, clientes e agendamentos, separando BUG de REGRA.

Detalhes de segurança em [`../03-documentacao/SEGURANCA.md`](../03-documentacao/SEGURANCA.md). Regras de negócio, requisitos e regras técnicas ficam só em `../03-documentacao/` (fonte única; não há mais cópia em `04-pwa/docs/`).
