# Studio Agenda — PWA (v1.10.0)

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
3. Entre com o PIN. Para dar acesso a outro profissional, vá em **Configurações › Profissionais**, abra o profissional e crie o PIN dele.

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
    servicos-lista.js      busca, agrupamento por categoria e rótulos da tela de Serviços
    equipe.js · pin.js · validacao.js
  application/             casos de uso (a interface só fala com esta camada)
    ports.js               contrato das portas: Cofre, Biometria (opcional), Relogio, GeradorId
    app.js                 createApp(portas): junta consultas e casos de uso num objeto congelado
    contexto.js · erros.js
    casos/                 consultas, sessao, gestao, agenda, financeiro, produtos (+ dados internos)
  adapters/
    out/                   webcrypto, indexeddb, cofre-cifrado (sessão + repositório cifrado), biometria-webauthn, relogio
    in/ui/                 dom (DOM seguro + ícones SVG), kit (roteador e componentes), chips-selecao (vínculo serviço x profissional), telas/ (inclui servicos.js)
```

Regras das camadas (conferidas por script): `domain` só importa `shared`; `application` importa `domain` e `shared`; `adapters/out` não conhece a aplicação; `adapters/in` não importa `adapters/out`. Só o `main.js` liga tudo.

A aplicação recebe os adaptadores por injeção e não é exportada por nenhum módulo. Assim, a sessão aberta (com a chave dos dados) não fica ao alcance de um `import()` feito pelo console.

## Visual (template Studio Claro)

O visual deste app é o template **`studio-claro`** em `FINANC/.designers/templates/studio-claro/`, mantido como padrão pelo Celso em 22/10/2026. Lá ficam a fonte em SCSS, a vitrine com todos os componentes, o guia de uso (README) e um `starter/` para projetos novos.
Na v1.3.0, o visual recebeu o acabamento do Studio Claro 1.1: cantos e sombras suaves, transições e foco rosa, com a mesma fonte e as mesmas cores. O `css/app.css` daqui é a origem conferida pelo `npm run check` (em `.designers`). Para mudar o visual: edite o SCSS do template, rode `npm run build` e `npm run check`, copie o dist para `css/app.css` e troque a versão do cache no `sw.js`.

## Testes

Rodar a partir da pasta `agenda` (raiz do repositório):

```bash
node --test 05-testes/unit/          # unitários: domínio, aplicação, cofre, backup v2, dinheiro, caixa, cadastros, serviços e vínculos, recuperação do PIN, importação e mais (Node 20+, sem navegador); 269 em 10/12/2026
05-testes/rodar.sh                   # tudo: unit + autoteste da infra + 17 e2e (básico, backup v2, regressão, status, QA, v1.9.0, recuperação, v1.9.1, v1.10.0, QA da 1.10.0 e CRUD), via Chrome headless por CDP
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
| Entrada | Configuração inicial, escolha do profissional, teclado de PIN, **entrada com biometria** (digital ou rosto, WebAuthn PRF), bloqueio após erros, "Esqueci o PIN" em tela cheia, sem rota (código de 8 palavras, restaurar backup com a senha dele, ou apagar digitando APAGAR TUDO) |
| Agenda | Grade por profissional, horários fechados hachurados, linha da hora atual, bloqueios (almoço/ausência), lista de comandas do dia |
| Agendar / Vender | Busca por nome ou celular, novo cliente, cliente avulso, favoritos, filtro de serviços do profissional, validação de conflito e de horário de funcionamento |
| Produtos | Lista por categoria com busca (nome, categoria ou código), ficha com informações, consumo (unidade, preço de uso interno e para profissionais) e venda; ativar/desativar; comissão de venda por profissional. Venda na comanda pela aba **Produto** (quantidade e vendedor), sem ocupar horário na agenda. Relatório de produtos vendidos |
| Comanda | Itens do cliente no dia, status (Marcado, Confirmado, Em espera, Iniciado, Atrasado, Cancelado), notas internas, WhatsApp e ligação |
| Fechamento | Preço (com permissão), desconto por item, gorjeta, data de fechamento, numeração sequencial |
| Pagamento | Pix, dinheiro, débito, crédito e crédito do cliente, divisão entre formas, pagamento parcial ou "continuar sem pagamento" (o que falta vira débito do cliente) |
| Clientes | Lista, ficha com visão geral, conta corrente, agendamentos e fechamentos |
| Equipe | Saldo por profissional, conta corrente (comissões, gorjetas, recibos, adiantamentos), comissões pendentes |
| Financeiro | Caixa do dia com valor inicial, entradas/saídas, categorias e dinheiro na gaveta; relatórios do mês e evolução de 6 meses |
| Configurações | Estabelecimento, horário com vários intervalos, intervalo da agenda, fechamento de caixa (com histórico de fechamentos do dia), serviços, profissionais (folga, almoço, comissão por serviço), PIN, permissões, importação de planilhas e contatos, lembrete de backup |
| Segurança | Meu PIN e biometria, **recuperação do PIN por código de 8 palavras com PDF**, bloqueio automático, armazenamento persistente, backup cifrado com senha própria (formato v2; importa também o v1 antigo), restauração, auditoria, apagar dados, aviso antes do bloqueio por inatividade |

## Versões

Versão atual: **1.10.0**. O histórico completo está em [`../CHANGELOG.md`](../CHANGELOG.md). A versão fica no código em `js/versao.js` (`VERSAO`) e em `sw.js` (`VERSION`), e os dois precisam ser iguais.

## Testado (v1.10.0, desta rodada)

Suíte completa (`bash 05-testes/rodar.sh`) em 10/12/2026: **TUDO OK** (19 etapas).

- **Unitários:** 269 testes em 24 arquivos, todos passando (1.9.1: 243; 1.9.0: 233; base da 1.8.0: 113).
- **E2E:** 1.10.0: layout 224/224, Serviços 56/56, PIN e biometria 70/70, atualização 1.9.1 para 1.10.0 21/21, desktop 1280 px 20/20, cópia hom 12/12; v1.9.1 17/17; v1.9.0 67/67; recuperação do PIN por 8 palavras 50/50 (`e2e_recuperacao_cdp.py`); básico OK; backup OK; regressão U-01 a U-17 39/39; status 37/37; QA status 12/12; atualização 1.7.0 para a versão atual (migração do esquema 2 sobre dados reais) 10/10; conflito 8/8; CRUD 157 checks (154 PASS, 0 BUG, 3 REGRA/dúvida conhecidos).
- Cobertura de código em % não é medida pela suíte; a ferramenta do Node (`node --test --experimental-test-coverage`) deu 97% de linhas nos módulos carregados pelos unitários na QA da 1.9.0.
