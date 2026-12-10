# Studio Agenda — Regras Técnicas

> Versão 0.2 · 26/11/2026 (retrato da PWA v1.7.0; versão 0.1 de 22/10/2026) · Atualizado em 01/12/2026 para a v1.8.0 (RT-02 e RT-06b) em 09/12/2026 para a v1.9.1 (RT-06b, RT-12, RT-27, RT-28, RT-29 e RT-31) e em 10/12/2026 para a v1.10.0 (RT-06b, RT-12, RT-26 e RT-28) · Processo previsto: **1)** PoC em HTML + PWA → **2)** escolha da tecnologia final (Capacitor, Kotlin ou MAUI) → **3)** homologação → **4)** produção → **5)** Play Store.
> Situação em 26/11/2026: a PWA está publicada no GitHub Pages (v1.7.0). Em 10/12/2026 a v1.10.0 (Serviços no menu, PIN só no teclado da tela, biometria do aparelho e agenda na altura visível) está pronta no branch `feat/v1.10.0`, para homologação em `/agenda/hom/`. As etapas 2 a 5 não têm data nem decisão. Regras que supõem servidor estão marcadas **Planejado, depende do ADR-002**.

## 1. Arquitetura

- **RT-01 · Hexagonal (Ports & Adapters).** O núcleo de domínio não importa nada de UI, banco, rede ou framework.

  Desenho-alvo de 22/10/2026 (a árvore real está na nota logo abaixo):

  ```
  src/
    domain/            entidades, value objects, regras (RN-xx) — JS puro
      agenda/          Agendamento, Bloqueio, HorarioFuncionamento, ConflitoPolicy
      comanda/         Comanda, ItemComanda, Fechamento, Pagamento
      financeiro/      Caixa, Lancamento, ContaCorrente
      equipe/          Profissional, Comissao, Permissao
      cliente/         Cliente
    application/       casos de uso (AgendarItem, FecharComanda, ...)
      ports/           interfaces: Repositorios, Notificador, Relogio, GeradorId
    adapters/
      in/ui/           telas (HTML/JS no PoC)
      out/persistence/ LocalStorageRepo (PoC), IndexedDbRepo, FirestoreRepo
      out/notify/      WhatsAppLinkNotifier, SmsNotifier (futuro)
  ```

  > **No código atual (v1.10.0)** a separação está em `04-pwa/js/`: `shared/` (dinheiro, datas, texto), `domain/` (agenda, status, financeiro, estorno, cadastros, permissões, equipe, pin, senha-backup, validação, importação, contatos-externos, esquema, `recuperacao/`), `application/` (`ports.js`, `app.js`, `contexto.js`, `casos/`), `adapters/out/` (webcrypto, indexeddb, cofre-cifrado, biometria-webauthn, relógio, `planilhas/`, contatos-celular, pdf-recuperacao, qrcode-matriz, leitor-recuperacao) e `adapters/in/ui/` (telas). Não existe `src/` nem `FirestoreRepo`; `LocalStorageRepo` foi só do MVP. A raiz de composição é `main.js`, que injeta os adaptadores em `createApp()`. As regras de dependência entre camadas são conferidas por script.

- **RT-02 · Casos de uso explícitos.** Cada ação de negócio é um caso de uso com entrada e saída tipadas, por exemplo `AgendarItem`, `AlterarStatusItem`, `FecharComanda`, `RegistrarPagamento`, `AnularFechamento`, `LancarCaixa`, `PagarRecibo` e `AtualizarPermissoes`. A UI só chama casos de uso; nunca grava no repositório diretamente.
- **RT-03 · Permissão como política de domínio.** `PermissaoPolicy.pode(profissional, acao, recurso)` é chamada dentro de cada caso de uso, e, quando houver servidor, repetida nas regras do banco (RNF-16; parte de banco: planejado, depende do ADR-002).
- **RT-04 · Relógio e IDs injetáveis.** `Relogio.agora()` e `GeradorId.novo()` são portas, para testes determinísticos (fuso America/Sao_Paulo).

## 2. Modelo de dados

- **RT-05 · Multiestabelecimento.** **Planejado, depende do ADR-002** (`.documents/AGENDAS/adr/ADR-002`; o app hoje é local, sem servidor). Hoje cada aparelho guarda um estabelecimento. Toda coleção fica sob `estabelecimentos/{estId}/...`. Nenhum documento existe fora de um estabelecimento.
- **RT-06 · Entidades principais** (desenho-alvo de 22/10/2026; os nomes reais do código v1.10.0 estão na tabela "RT-06b" logo abaixo):

  | Entidade | Campos-chave |
  |---|---|
  | Estabelecimento | id, nome, servicoPrincipal, cnpj?, endereco, contatos, horario[diaSemana][{ini,fim}], usaFechamentoCaixa, plano |
  | Profissional | id, nome, sigla, cor, area, comissaoPct, ativo, permissoes{}, favoritoDe[] |
  | Cliente | id, nome, celular (único), email?, obs, ativo, criadoEm |
  | Servico | id, nome, categoria, duracaoMin, precoCentavos, comissaoPct?, profissionais[], ativo |
  | Produto | id, codigo (seq.), nome, categoria, ativo, consumo{unidade, precoInterno, precoProf}, venda{ativo, preco}, comissoes{profissionalId: pct}, criadoEm/Por, alteradoEm/Por |
  | Comanda | id, clienteId \| avulsoNome, data, status (aberta/fechada/anulada), fechamentoId? |
  | ItemComanda | id, comandaId, tipo (servico/produto), refId (srvId ou prodId), qtd, precoUnit, profissionalId, inicio, fimCalc, precoCentavos, descontoCentavos, status, notaInterna, notificado |
  | Fechamento | id, numero (seq.), comandaId, dataFechamento, totalCentavos, gorjetas[], pagamentos[], criadoPor, anuladoPor? |
  | Lancamento | id, conta (caixa \| cliente:{id} \| profissional:{id}), tipo, valorCentavos (+/−), origem (fechamentoId…), data, autor |
  | Bloqueio | id, profissionalId, inicio, fim, motivo |
  | Auditoria | id, acao, entidade, antes, depois, autor, em |

- **RT-06b · Registros reais (v1.10.0).** Cada registro é guardado cifrado no IndexedDB com id `tipo:uuid`. Os tipos e os campos são os gravados pelos casos de uso em `04-pwa/js/application/casos/`:

  | Tipo | Entidade | Campos no código | Diferenças em relação ao RT-06 |
  |---|---|---|---|
  | `est` | Estabelecimento (registro único `est`) | nome, servicoPrincipal, razao, cnpj, endereco{cep, rua, num, comp, bairro, cidade, uf}, tel1, tel2, email, horario, slot, usaCaixa, lockMin, seqFech, seqProd, statuses[{id, nome, cor, ordem, ativo, transicoes[], sistema, ocupaHorario, pendente, lembrete}], statusInicial | `usaFechamentoCaixa` vira `usaCaixa`; sem `plano`; `slot` é o intervalo da agenda; contadores `seqFech`/`seqProd`; `statuses` e `statusInicial` desde a v1.8.0 (RN-06, ADR-008), ausentes = semente |
  | `prof` | Profissional | nome, sigla, cor, area, comissao, ativo, atende, perm{} | `comissaoPct` vira `comissao`; `permissoes` vira `perm`; `atende` (atende clientes); favoritos ficam no cliente |
  | `cli` | Cliente | nome, cel, email, obs, ativo, criadoEm, favoritos[] | `celular` vira `cel` (normalizado sem DDI 55) |
  | `srv` | Serviço | nome, categoria, duracao, preco, profs[], ativo | `duracaoMin` vira `duracao`; `precoCentavos` vira `preco` (já em centavos); sem `comissaoPct` por serviço (RN-27 [A CONFIRMAR]) |
  | `prod` | Produto | codigo, nome, categoria, ativo, consumo{unidade, precoInterno, precoProf}, venda{ativo, preco}, comissoes{profId: pct}, criadoEm, criadoPor, alteradoEm, alteradoPor | igual ao RT-06 |
  | `comanda` | Comanda | cliId, avulso, data, status (aberta/fechada), fechId, criadaEm | `clienteId` vira `cliId`; `avulsoNome` vira `avulso`; `fechamentoId` vira `fechId` |
  | `item` | Item da comanda | comandaId, tipo (`produto`; ausente = serviço), prodId, qtd, unit (só produto), cliId, avulso, data, hora, duracao, profId, srvId, nome, preco, nota, status, notificado, criadoPor, criadoEm | `inicio` vira `hora`; `notaInterna` vira `nota`; `duracao` e `nome` congelados no agendamento (T-11) |
  | `fech` | Fechamento | numero, comandaId, cliId, avulso, data, linhas[], gorjeta{profId, valor}, bruto, desconto, total, pagamentos[{forma, valor}], pendente, autor, em, anulado{por, em} | gorjeta única com profissional, não lista; `dataFechamento` vira `data` |
  | `lanc` | Lançamento | conta, tipo, valor, forma, origem, autor, em (e campos de contexto) | `valorCentavos` vira `valor` |
  | `cx` | Caixa do dia (id = data) | data, inicial, abertoPor, em, `fechado` (por, em, contado, esperado, diferença, motivo, comandasAbertas), `fechamentos[]` (histórico de todos os fechamentos do dia: por, em, contado, diferença, motivo; desde a 1.9.1), `reaberturas[]` (por, em, motivo, dados do fechamento reaberto) | não estava no RT-06 |
  | `bloq` | Bloqueio | profId, data, inicio, fim, motivo | `profissionalId` vira `profId`; dia em `data` |
  | `audit` | Auditoria | em, autor, acao, alvo, detalhe | sem `antes`/`depois`: o detalhe é texto curto |
  | `keys` (store à parte) | Chave por profissional | chave dos dados embrulhada pelo PIN e, se houver, pela biometria | ver `SEGURANCA.md` §1 |

- **RT-07 · Dinheiro em centavos inteiros** (RNF-23). Formatação só na borda, com `Intl.NumberFormat('pt-BR', {style:'currency', currency:'BRL'})`.
- **RT-08 · Datas.** Persistir em ISO 8601 com fuso. A "data de negócio" (dia do caixa, dia da agenda) é `yyyy-mm-dd` calculada em America/Sao_Paulo.
- **RT-09 · Saldo é derivado.** O saldo de uma conta corrente é a soma dos lançamentos. Se houver cache de saldo, ele é recalculável e nunca a fonte da verdade.
- **RT-10 · Nada é apagado no financeiro.** Anulação gera lançamentos de estorno com a mesma origem (RN-24, RN-36). O status para onde os itens voltam na anulação segue a RN-24 (Confirmado enquanto entrar no fechamento).
- **RT-10b · Restauração de backup tudo ou nada (v1.8.0, QA-03).** `restaurarBackup` valida `est.statuses` e `est.statusInicial` (RN-06.8, RN-06.10) **antes** de gravar qualquer registro; inválido, recusa com mensagem e a base não muda. Escritas na configuração de status (`salvarStatus`, `excluirStatus`, `definirStatusInicial`, `reordenarStatus`) passam por uma fila: cada uma lê a lista gravada pela anterior e uma falha não trava as seguintes (QA-04).
- **RT-11 · Numeração de fechamento** por contador transacional por estabelecimento (sem lacunas em condições normais).

## 3. Persistência e sincronização

- **RT-12 · Atual (v1.10.0):** IndexedDB cifrado (`adapters/out/indexeddb.js` + `cofre-cifrado.js`, AES-256-GCM por registro, ver `SEGURANCA.md`). O `localStorage` ficou só no MVP (`01-mvp/`).
- **RT-13 · Produção:** **Planejado, depende do ADR-002** (`.documents/AGENDAS/adr/ADR-002`; o app hoje é local, sem servidor). Firestore com cache offline (mesmo padrão do app Despesas da Casa), ou API própria. A escolha fica isolada no adapter `out/persistence`.
- **RT-14 · Escrita atômica:** `FecharComanda` + `RegistrarPagamento` + lançamentos de caixa/comissão em uma única transação ou batch (RNF-24).
- **RT-15 · Concorrência otimista:** **Planejado, depende do ADR-002** (`.documents/AGENDAS/adr/ADR-002`; o app hoje é local, sem servidor). Hoje uma segunda aba no mesmo aparelho é travada (`navigator.locks`). cada documento editável tem `versao`; uma atualização com versão desatualizada é recusada (RNF-13).
- **RT-16 · Regras de segurança do banco** **Planejado, depende do ADR-002** (`.documents/AGENDAS/adr/ADR-002`; o app hoje é local, sem servidor). espelham as permissões. Exemplo: só grava em `lancamentos` com `conta == caixa` quem tem "Caixa: criação e edição".

## 4. Frontend (PoC)

- **RT-17 · HTML + CSS + JS sem framework obrigatório**, em módulos ES. PWA com `manifest.webmanifest` e service worker só para o shell (cache-first). Os dados nunca passam pelo service worker: ficam no IndexedDB, cifrados.
- **RT-18 · Design system:** tokens CSS (cores, tipografia, espaçamento) em um único arquivo. O visual segue o padrão aprovado no protótipo de telas (cabeçalho cinza, cartões brancos, uma cor de destaque). Desde 22/10/2026 esse visual é o template **Studio Claro** (`FINANC/.designers/templates/studio-claro`), com SCSS, vitrine, guia e `starter/` para projetos novos.
- **RT-19 · Grade da agenda:** posicionamento absoluto por `(inicio − abertura) / intervalo × alturaLinha`. Só a área da grade rola na horizontal, com a coluna de horas e o cabeçalho fixos.
- **RT-20 · Validação dupla:** a UI valida para dar resposta rápida e o caso de uso valida de novo (fonte da verdade).
- **RT-21 · Sem `alert/confirm/prompt`:** confirmações destrutivas usam o padrão "toque de novo para confirmar" ou um modal próprio.

## 5. Integrações

- **RT-22 · WhatsApp (MVP):** link `https://wa.me/55DDDNUMERO?text=` com a mensagem codificada; o telefone é normalizado para E.164. Não é envio automático.
- **RT-23 · SMS/e-mail (futuro):** atrás da porta `Notificador`, com fila e reenvio; registrar custo por mensagem (RN-50).
- **RT-24 · Pix:** hoje, só registro manual. Cobrança via PSP (**Planejado, depende do ADR-002** (`.documents/AGENDAS/adr/ADR-002`; o app hoje é local, sem servidor).) com webhook de confirmação. QR estático/dinâmico conforme o PSP escolhido.
- **RT-25 · Maquininha/cartão:** apenas registra forma, valor, bandeira e NSU/ID (RNF-22).

## 6. Qualidade e entrega

- **RT-26 · Testes:** unitários no `domain` e no `application` (sem DOM); testes de contrato para cada adapter de repositório; E2E dos fluxos CA-01 a CA-05 (ver Requisitos Funcionais). Rastreabilidade dos critérios de aceite em [`TESTES.md`](TESTES.md#rastreabilidade-dos-critérios-de-aceite): hoje CA-01, CA-05 (parcial), CA-06 e CA-07 têm teste automatizado; CA-02, CA-03 e CA-04 ainda não. Em 10/12/2026 (v1.10.0): 269 unitários (24 arquivos) e 17 e2e (19 etapas), todos passando em `bash 05-testes/rodar.sh`.
- **RT-27 · Ambientes:** Hoje: desenvolvimento (localhost/SHTTPS), **homologação em `/agenda/hom/`** (mesma origem da produção, gerada por `node tools/publicar-hom.mjs <pasta>`, com banco, trava, cache e título próprios) e produção no GitHub Pages. Homologação em projeto Firebase: **Planejado, depende do ADR-002** (`.documents/AGENDAS/adr/ADR-002`; o app hoje é local, sem servidor). Texto original: desenvolvimento (localhost/SHTTPS), homologação (projeto Firebase separado) e produção.
- **RT-29 · Recuperação do PIN:** ver ADR-010 e RN-75; `meta.recovery`, `casos/recuperacao.js`, `domain/recuperacao/`. O PDF do código sai de `adapters/out/pdf-recuperacao.js` (PDF 1.4 próprio, fontes padrão com WinAnsiEncoding, para os acentos; avisos quebrados em linhas dentro do cartão). *(O número RT-29 aparece duas vezes por herança de edições; a observabilidade segue logo abaixo.)*
- **RT-31 · Texto de importação:** CSV, vCard e JSON lidos por `decodificarTexto` (`adapters/out/planilhas/planilhas.js`): BOM UTF-16 manda; senão UTF-8 em modo estrito (`fatal: true`, o BOM UTF-8 é descartado) e, se houver byte inválido, `windows-1252` (o CSV do Excel BR).
- **RT-28 · Versionamento:** SemVer no app, hoje em **1.10.0** (`04-pwa/js/versao.js`, lido pelo `main.js`, e `04-pwa/sw.js`, histórico no `CHANGELOG.md`). **Esquema de dados versionado desde a 1.9.0:** `est.esquema` (ausente = 1; atual = 2, `domain/esquema.js`). A migração roda em `casos/sessao.js` depois de `entrar` e `entrarComBiometria`, é idempotente e grava numa transação. O esquema 2 corrige categoria vazia ("Geral"), dá aos serviços sem "Quem executa" os profissionais ativos que atendem, e cria `usoDesde` e `backupLembrete`. Backup de esquema mais novo é recusado ao restaurar. Resolve o achado T-13.
- **RT-29 · Observabilidade:** **Planejado, depende do ADR-002** (`.documents/AGENDAS/adr/ADR-002`; o app hoje é local, sem servidor). Hoje não há telemetria nem envio de log. registrar erros não tratados e falhas de sincronização com o ID do estabelecimento, sem dados pessoais no log.
- **RT-30 · Escolha da tecnologia final (etapa 2):**

  | Opção | Quando escolher |
  |---|---|
  | Capacitor | Reaproveitar 100% do PWA. Caminho mais curto para a Play Store. |
  | Kotlin nativo | Se precisar de integração profunda com Android (maquininha via SDK, notificações locais avançadas). |
  | .NET MAUI | Se o backend for .NET 9 e houver interesse em Windows desktop para a recepção. |
