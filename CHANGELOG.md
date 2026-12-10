# Changelog — Agenda genérica (Studio Agenda)

Formato inspirado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/). Versão SemVer, escrita no código em dois lugares que precisam ser iguais: `VERSAO` em `04-pwa/js/versao.js` e `VERSION` em `04-pwa/sw.js`.
Os códigos entre parênteses (S-, T-, U-, B-, R-) são achados de revisões: os de 26/11/2026 estão em `.documents/AGENDAS/analise-2026-11-26/`, e os B/R de 18/11 em `03-documentacao/01-regras-de-negocio.md`, seção 12.

## [1.10.0] — 2026-12-10

Serviços no menu, PIN só no teclado da tela, biometria só do aparelho e agenda na altura visível. **Sem migração de dados.** O cache do service worker passa a `v1.10.0`. QA: Thiago, MSG-0146 (GO para homologação).

### Adicionado
- **Serviços no menu lateral (João):** tela própria, entre Clientes e Equipe, com a lista por categoria e busca, "Novo serviço" e a ficha para criar, editar, inativar, reativar e excluir (RN-47, RN-65, RN-67).
- **Modo leitura** na lista e na ficha para quem não tem a permissão dos itens.
- **Vínculo nos dois sentidos:** "Quem executa" na ficha do serviço e aba **Serviços** na ficha do profissional, com "Marcar todos" e "Nenhum" (RN-66).
- **Abas da ficha do profissional** cabendo em 360 px.

### Alterado
- **PIN sem campo de texto (Pedro, RN-76, ADR-011):** primeiro acesso, Meu PIN, profissional novo e redefinido, e as confirmações por PIN usam o teclado da tela, em tela cheia.
- **Biometria só do aparelho (Pedro):** pede apenas a digital ou o rosto (credencial não descobrível, sem hybrid). Se o aparelho só entregar pelo Gerenciador de senhas, o app explica e a pessoa escolhe.

### Corrigido
- **Altura da agenda (Filipe):** a agenda ocupa a altura visível (`100dvh`) e só a grade rola. Antes passava até 148 px da borda, com rolagem dupla e o fim do dia atrás do "+". Há folga para o botão flutuante e, no celular deitado, a página rola até a grade.
- **B-12:** a câmera do QR ficava ligada se a pessoa saía da etapa com o `getUserMedia` pendente.
- **B-13:** os números de teste da documentação voltaram a ficar velhos (D-01 da QA); conferidos de novo.
- **B-14:** o motivo do fechamento do caixa se perdia ao reabrir um dia fechado na 1.9.0.
- **QA-01 (CSS):** categoria de serviço com 60 ou mais caracteres sem espaço estourava, em 360 px, a aba Serviços da ficha do profissional (`small.lbl`). Mesma regra do B-09 (`overflow-wrap:anywhere; min-width:0`).

### Testes
- **269 unitários em 24 arquivos** e **17 e2e (19 etapas no `rodar.sh`)**.
- e2e novos: layout (224 checks), Serviços (56, com o QA-01), PIN (70), atualização 1.9.1 para 1.10.0 (21), desktop 1280 px (20) e cópia hom (12).
- O e2e de atualização deixa de depender da hora do dia.
- Documentação: versão atual 1.10.0 em README, LEIAME, MANUAL, TESTES, arquitetura, SEGURANCA, PRIVACIDADE, RNF, RF e regras técnicas.

## [1.9.1] — 2026-12-09

Correção dos achados menores da QA da 1.9.0 (Thiago, MSG-0141). **Sem migração de dados.** O cache do service worker passa a `v1.9.1`.

### Corrigido
- **B-01 (UI):** nome (até 120 caracteres sem espaço), categoria e observação longos do usuário estouravam a tela em 360 px (rolagem horizontal de até ~1900 px). Quebra com `overflow-wrap:anywhere` em listas e fichas de clientes, profissionais, serviços e produtos e nas comandas; a observação na lista de clientes aparece em no máximo 2 linhas.
- **B-02 (regra, RN-66 e RN-68):** comissão padrão do profissional **vazia** era salva como 0%. Agora é recusada com "Informe a comissão padrão" (0 só se digitado). Na comissão **por serviço**, vazio continua significando "usa a comissão padrão" (não grava regra), agora explícito no código (`pctVazio`) e nas RNs.
- **B-03 (importação, RN-72):** CSV em Windows-1252 (o "CSV" do Excel BR) perdia os acentos ("Jo?o"). A leitura tenta UTF-8 em modo estrito e, se houver byte inválido, lê como `windows-1252`; respeita o BOM UTF-8 e UTF-16.
- **B-07 (caixa, RN-70):** o motivo da diferença do 1º fechamento se perdia ao reabrir e fechar de novo. Cada fechamento do dia fica num histórico (`fechamentos`: valor contado, diferença, motivo, autor, data e hora), mostrado no relatório do fechamento e com o motivo na auditoria (fechamento e reabertura). Caixa gravado pela 1.9.0 reconstrói o histórico das reaberturas.
- **B-08 (PDF de recuperação):** o PDF saía sem acentos (exceto no nome) e a caixa amarela de avisos encostava na borda direita. Os textos passaram a ter acentos (a codificação WinAnsi já os suportava) e os avisos são quebrados em linhas dentro do cartão.
- **B-09 (UI):** o título do grupo de categoria (`h3.gtitle`) sem espaços era cortado na borda direita em 360 px, em Produtos e Serviços. Passa a quebrar com `overflow-wrap:anywhere`.
- **B-10 (caixa, RN-70):** caixa gravado pela 1.9.0 (sem `fechamentos`), reaberto e fechado de novo na 1.9.1, perdia o histórico. Ao fechar, o histórico é semeado com o que o relatório já reconstrói, trazendo o motivo do fechamento antigo quando a auditoria o guardou.

### Alterado
- **Recuperação do PIN em tela cheia (não mais folha):** "Esqueci o PIN" (4 saídas em blocos; "Apagar tudo" destacado como perigo, com subtela de confirmação), "Recuperar com o código" (etapas: código por texto, hash, PDF, foto ou câmera > gestor > PIN novo no teclado numérico > "Anote o código novo") e, em Configurações › Recuperação do PIN, gerar > anotar > conferir 3 palavras. Mesmo cartão e largura da tela do PIN, como no ZION: `role=dialog`, fundo `inert`, foco gerenciado, **sem rota** e sem segredo em hash, storage ou histórico; Esc e o Voltar do Android/`popstate` fazem o mesmo que o botão Voltar da etapa e nunca reabrem uma etapa com segredo; "Anote o código novo" e a etapa que mostra o código não fecham por Esc, Voltar do aparelho nem clique fora. Câmera, campos e código são apagados ao voltar, trocar de rota, expirar ou bloquear. Novos módulos `tela-cheia.js`, `pin-pad.js` e `cartao-tela.js`; ícones Lucide novos (arquivo, alerta, câmera, QR). RN-75, ADR-010, SEGURANCA, MANUAL e TESTES atualizados.
- **Teclado do PIN sob a tela cheia:** com um modal por cima, os dígitos do teclado físico não vão mais para o teclado da tela de entrada (antes poderiam gastar tentativas de PIN).
- **Câmera do QR:** `video.muted` passa a ser propriedade (o atributo não basta em elemento criado por script e o `play()` era barrado).

### Documentação (B-05)
- `SEGURANCA.md` reflete a recuperação do PIN (RN-75, ADR-010), a importação e o dia fechado; `PRIVACIDADE-LGPD.md`, `arquitetura.md`, `03-requisitos-nao-funcionais.md`, `04-regras-tecnicas.md` e o `MANUAL.md` refletem a 1.9.x; README do `04-pwa` e `TESTES.md` com os números certos (241 unitários e o e2e de recuperação).
- **B-11:** RF-64 segue a RN-75 e o ADR-010 (há recuperação do PIN pelo código de 8 palavras); a versão atual aparece como 1.9.1 em `01-regras-de-negocio.md`, `02-requisitos-funcionais.md`, `DECISOES-PENDENTES.md` e `04-regras-tecnicas.md`; `LEIAME.md` com os números de teste e os 11 e2e.

### Testes
- 241 unitários (eram 233): B-02 (2), B-03 (2), B-07 (2), B-08 (2). Novo `05-testes/e2e_v191_cdp.py` (15 checks: B-01 em 360 px e B-03 no navegador), incluído no `rodar.sh`.
- Depois do B-09, B-10 e B-11: 243 unitários (+2 do B-10) e `e2e_v191_cdp.py` com 17 checks (+2 do B-09, categoria longa em Serviços e Produtos).

### Fora desta versão
- **B-04** (SW 1.7.0 já publicado grava arquivos de `/hom/` no cache da produção): só some quando a produção subir para a 1.9.x.
- **B-06** (relatório do mês não abate Atendimentos, Serviços mais vendidos e Recebido por forma após estorno total): aguarda decisão do Celso.

## [1.9.0] — 2026-12-09

Paridade com o ZION Agenda, pelas decisões do Celso (regras RN-64 a RN-74 em `03-documentacao/01-regras-de-negocio.md`, seção 14). **Há migração de esquema (1 para 2)**: ver "Atenção ao atualizar".

### Cadastros
- **Cliente no modelo do ZION (RN-64):** nome de 3 a 120, celular obrigatório `(DDD) 9XXXX-XXXX` com máscara e único, aniversário opcional `dd/mm[/aaaa]`, observações até 5.000. Cliente antigo sem celular continua abrindo; o celular é exigido ao editar.
- **Serviço (RN-67):** nome de 2 a 120 e único entre os ativos, categoria obrigatória, duração de 5 a 720 de 5 em 5, preço maior que zero (e até R$ 1.000.000,00). **"Quem executa" vazio agora significa ninguém** (antes, todos).
- **Profissional (RN-66, RN-68, RN-69):** "Serviços que faz" sincronizado com "Quem executa", comissão com 2 casas, comissão por serviço (congelada em `linha.pct`), folga semanal fixa, almoço fixo, celular e aniversário.
- **Vínculo no agendar (RN-47):** o domínio confere que o profissional executa o serviço. O formulário de agendamento deixou de ter o filtro "Mostrar só os serviços deste profissional".
- **Folga e almoço na grade (RN-69):** faixas bloqueadas por profissional, sem horário clicável; o domínio recusa o agendamento nelas, com mensagem clara.
- **Exclusão de verdade (RN-65):** cliente, serviço, profissional e produto só sem histórico; com histórico, explica e oferece inativar. Em 2 toques e na auditoria.

### Financeiro
- **Fechamento do caixa do dia (RN-70):** esperado por forma, dinheiro contado, diferença com motivo, dia travado, reabertura só de gestor com motivo (auditada), relatório para imprimir ou salvar em PDF, aviso de comanda aberta.
- **Estorno parcial (RN-71):** por item ou valor, motivo, forma de devolução, comissão integral, proporcional ou nenhuma por decisão do gestor; sai do caixa do dia do estorno e é bloqueado em dia fechado. A anulação total continua e não vale depois de estorno parcial. O relatório do mês abate os estornos.

### Configurações e dados
- **Gestão virou Configurações (RN-74)**, em seções: Estabelecimento, Cadastros, Backup, Importação, Instalar o app, Privacidade e segurança, Sobre. `#/gestao` segue como atalho. A recuperação do PIN por 8 palavras entrou na mesma release (abaixo).
- **Importação (RN-72):** Excel, CSV, vCard, CSV do Google Contatos, JSON do ZION Clientes e contatos do celular, com modelos para baixar e prévia antes de gravar. Sem dependência nova (zip, xlsx e csv próprios, portados do ZION).
- **Lembrete de backup (RN-73):** 7, 15 ou 30 dias, ou desligado.

### Atenção ao atualizar
- **Migração do esquema 1 para 2** (RT-28), na primeira entrada depois da atualização e idempotente: serviço sem categoria vira "Geral"; serviço com "Quem executa" vazio recebe todos os profissionais ativos que atendem (profissional criado depois não entra sozinho); grava `est.esquema`, `usoDesde` e `backupLembrete`. Backup de versão mais nova que esta é recusado na restauração.
- Dados antigos fora das regras novas (nome de serviço repetido, preço 0, cliente sem celular) continuam abrindo; a regra só é cobrada ao editar.
- `VERSAO` passou para `js/versao.js`; o service worker ganhou os arquivos novos e o cache `v1.9.0`.

### Segurança (revisão do Pedro, 09/12/2026)
Nenhum achado crítico ou alto. Corrigidos (CVSS 3.1, estimativa do Pedro):
- **S-190-01 (baixa, 3.3):** célula xlsx forjada em coluna absurda (`ZZZZZZZ1`) travava a aba no preenchimento da linha. Teto de 256 colunas.
- **S-190-02 (baixa, 3.3):** o zip tinha teto por arquivo (15 MB) mas não no total (200 entradas × 15 MB na memória). Teto de 40 MB no total.
- **S-190-03 (baixa, 3.3):** XML do xlsx com `DOCTYPE`/`ENTITY` agora é recusado (sem expansão de entidades).
- **S-190-04 (média, 4.2):** hom e produção dividem a origem; o SW de produção (escopo `/agenda/`) interceptava `/hom/` antes do SW de hom registrar e lia `caches.match` de TODOS os caches da origem. Agora só lê o próprio cache e ignora `/hom/`.
- **S-190-05 (média, 4.2):** operações de dinheiro sem fila: duplo toque em "Estornar" lia o mesmo saldo duas vezes e devolvia mais do que foi pago. Todas as gravações de caixa, fechamento, estorno, anulação e contas passam por uma fila única.
- **S-190-06 (baixa, 3.4):** migração que falhava deixava a sessão aberta sobre dados não migrados. Agora falha fechada: bloqueia, não grava nada e tenta de novo na próxima entrada.
- **S-190-07 (baixa, 2.3):** excluir um profissional sem histórico apagava o nome do autor nas linhas da auditoria. A auditoria nova grava `autorNome`.
- **S-190-08 (baixa, 3.1):** nome/observação importados aceitavam caracteres de controle e de inversão de texto (bidi). São removidos.
Conferidos e sem falha: idempotência da migração e backup mais novo recusado; exclusão só sem histórico, auditada, sem excluir a si mesmo nem o último gestor; trava do dia fechado em lançar, pagar, fechar, anular e estornar; reabertura só por gestor com motivo; estorno sem valor negativo, zero, fracionado ou acima do pago, comissão limitada ao lançado; fórmula/CSV injection (modelos e leitura), XSS (a UI só usa `textContent`), tamanho de arquivo (10 MB), vCard (sem foto, limite de linhas).
**Abertos (backlog, nenhum bloqueia a release):**
- **A-01 (média, 4.4):** restaurar um backup mais antigo reabre dias fechados e reescreve o histórico sem passar por `caixa.reabrir` (exige permissão de segurança, PIN e a senha do backup, e a auditoria vem junto do backup). Sugestão: restauração só de gestor e registro da restauração fora do cofre.
- **A-02 (baixa, 3.1):** `fechar` aceita qualquer data com caixa aberto (fechamento retroativo). Sugestão: limitar à data do item.
- **A-03 (baixa, 3.3):** estorno em dinheiro de pagamento feito com crédito do cliente (quem tem `comanda.anular`, auditado). Regra de negócio a decidir.
- **A-04 (baixa, 2.4):** o "hoje" vem do relógio do aparelho: quem muda a data lança em dia aberto anterior. Limite de app local-first.
- **A-05 (baixa, 2.7):** importar profissionais vincula serviços (altera `srv.profs`) com só `gestao.equipe`.
- **A-06 (baixa, 2.3):** reabrir o caixa não pede o PIN de novo (step-up).
- **A-07 (informativa, 4.7, anterior à 1.9.0):** o PIN de 6 dígitos com PBKDF2 de 600 mil iterações é o elo mais fraco contra quem copia o banco do aparelho (10^6 combinações). O código de 8 palavras e a senha do backup (12+ caracteres) são mais fortes que o PIN.

### Recuperação do PIN por 8 palavras (RN-75, ADR-010)
- **Envelope de chaves:** a chave dos dados (DEK) é embrulhada também por uma chave derivada do código (SHA-256 das 8 palavras, PBKDF2-SHA256 de 1.000.000 de iterações, sal de 16 bytes, AES-256-GCM com os parâmetros como AAD). Nenhum verificador nem o código ficam gravados: quem confere é o GCM.
- **Quem gera:** só gestor, com o PIN, e só vale depois de conferir 3 palavras. **Quem usa:** quem tem o código redefine o PIN de um gestor e entra; usar consome o código e mostra um novo. **Os PINs dos outros não mudam.** Gerar de novo invalida o anterior; "Trocar a chave dos dados" remove o código.
- **Telas:** Configurações › Privacidade e segurança › Recuperação do PIN (gerar, PDF com as palavras, hash SHA-256 e QR Code, remover) e "Esqueci o PIN" › código (palavras, hash, texto do QR, PDF ou foto do QR). Lembrete na Agenda para o gestor que ainda não gerou (quem já usa o app sem código). Olho nos campos de PIN, ícones Lucide, sem botão de copiar. Lista de palavras do BIP-39 em português (MIT, `LICENSAS.md`).
- **Tentativas:** 5 livres, depois 30 s dobrando até 1 h, contadas antes de derivar. O envelope vai dentro do backup cifrado.

### Homologação segura
- Novo `tools/publicar-hom.mjs <pasta>`: gera a cópia de `/hom/` com banco (`studio-agenda-hom`), trava de instância, prefixo de cache (`studio-agenda-hom-completo-`) e título HOMOLOGAÇÃO próprios, escopo do SW relativo a `/hom/`, `noindex`; recusa destino perigoso (raiz do sistema, pasta pessoal, raiz do repositório e ancestrais, dentro de `04-pwa`, projeto com `.git`, pasta alheia sem o marcador `.agenda-hom-gerado`); gera num temporário e só move se nada falhou; falha se sobrar literal de produção, import fora do SHELL, `localStorage` sem prefixo, manifest ou SW por caminho absoluto. Não publica nada. O prefixo isola por engano, não é fronteira de segurança (mesma origem).

### Testes
- Revisão de segurança, recuperação do PIN e publicar-hom: `revisao-seguranca-v190`, `recuperacao-pin`, `publicar-hom` (unitários) e `e2e_recuperacao_cdp.py` (18 checks).
- Unitários: suítes novas de cadastros (serviço e profissional), cliente, exclusão, caixa, estorno, importação, planilhas e lembrete de backup. E2E novo `e2e_v190_cdp.py`; e2e antigos ajustados às regras novas (celular obrigatório, serviço precisa de executor, Configurações).

## [1.8.0] — 2026-12-01

### Agenda
- **Status editáveis em Configurações (RN-06):** a lista de status fica no cofre cifrado (`est.statuses`) e vai no backup. A semente é a tabela antiga; base ou backup sem a lista usa a semente. Cada status tem nome (1 a 24 caracteres, único), cor, ordem, ativo, transições e os comportamentos `ocupaHorario`, `pendente` e `lembrete`. Os 7 de sistema não são excluídos; `marcado`, `confirmado`, `cancelado`, `pago` e o status inicial não são desativados.
- Transições livres entre status ativos. `pago` só vem do fechamento e só sai pela anulação.
- Status inicial configurável (`statusInicial`, padrão `marcado`), também destino da RN-07.
- Novos casos de uso: `listarStatus`, `salvarStatus`, `excluirStatus`, `reordenarStatus`, `definirStatusInicial` (permissão `gestao.status` = Configurações do estabelecimento).
- Telas passam a ler nome, cor e comportamento da configuração.
- **Tela Status dos agendamentos** (Gestão › Estabelecimento): lista com selos (sistema, inicial, inativo, em uso), reordenação por botões subir e descer com aviso ao leitor de tela, escolha do status inicial, folha de edição (nome, cor com aviso de contraste abaixo de 4,5:1, três interruptores de comportamento, transições em checkboxes, ativar e desativar com aviso das setas, excluir desabilitado com o motivo) e "Novo status" com a opção de permitir chegar a ele a partir de todos. Estilos em `.designers/templates/studio-claro/scss/partes/_14-status.scss`. E2E novo `05-testes/e2e_status_cdp.py` (35 checks).

### Correções da validação (QA-01 a QA-04, Thiago)
- **QA-01, fechamento e cobrança (alta):** o fechamento e a prévia passam a incluir os itens cujo status **ocupa horário OU conta como pendente**. Só fica de fora quem tem as duas flags desligadas (o Cancelado da semente, então nada muda na configuração padrão). Antes, um status com "Ocupa horário" desligado e "Pendente" ligado deixava o item sem cobrança, preso em Comissões previstas. A anulação devolve o item a Confirmado enquanto ele entra no fechamento; se o gestor desligou as duas flags do Confirmado, volta para o status inicial (ou o primeiro status ativo que entre), para o item poder ser fechado de novo.
- **Comissões previstas** passam a listar o item que entra no fechamento e ainda não está pago (mesmo critério da cobrança), em vez de seguir só a flag `pendente`.
- **QA-05, status deixando de ser cobrável (média, dinheiro):** `salvarStatus` recusa desligar `ocupaHorario` e `pendente` juntos num status que tem itens abertos, dizendo quantos são e o primeiro (data, hora, profissional), com "Mova-os para outro status antes.". Desligar só uma das flags, ou desativar, segue livre.
- **QA-02, conflito ao ligar "Ocupa horário" (média):** ligar a flag num status que já tem itens confere os itens de hoje em diante com os demais que ocupam horário. Havendo conflito, recusa e diz quantos são e o primeiro (data, hora e profissional); nada é gravado.
- **QA-03, restauração de backup (média/baixa):** `restaurarBackup` valida `est.statuses` e `statusInicial` com a mesma validação da edição (os 7 status de sistema, cores, transições, inicial) e recusa o backup inválido com mensagem clara, sem tocar na base. Limites novos: nome até 24 caracteres (já valia), identificador até 40, até 60 status, até 60 transições por status, ordem limitada.
- **QA-04, escritas simultâneas (baixa):** `salvarStatus`, `excluirStatus`, `definirStatusInicial` e `reordenarStatus` passam por uma fila: cada uma lê a lista já gravada pela anterior e uma falha não trava as seguintes.
- **Service worker:** o `install` usa `new Request(url, { cache: 'reload' })` no `addAll`, para o cache novo nunca guardar arquivo velho do cache HTTP do Pages (max-age=600). Versão segue 1.8.0, ainda não publicada.
- Texto dos interruptores da tela Status: pendente de ajuste pelo Filipe (as duas flags agora também decidem a cobrança).

## [1.7.0] — 2026-11-26

Versão de correção após a análise das agendas: segurança do backup, acessibilidade e testes estáveis.

### Segurança
- **Backup v2 com senha própria:** senha de no mínimo 12 caracteres, PBKDF2-SHA256 com 1.000.000 de iterações, sal aleatório e AES-256-GCM com os parâmetros do KDF como AAD. Metadados, chaves por PIN e a chave dos dados ficam dentro do envelope. O backup deixa de depender só do PIN de 6 dígitos (S-08, T-12).
- Importação aceita o formato novo (pede a senha) e o antigo v1 (pede o PIN de um profissional da época). O custo do KDF de um arquivo é limitado a 100 mil a 5 milhões de iterações.
- **"Esqueci o PIN" protegido:** apagar exige digitar `APAGAR TUDO`, e restaurar exige a senha do backup. Com sessão aberta, apagar e restaurar pedem também o PIN de quem está logado (S-09).
- O cofre deixa de gravar `pinEm` e `criadoEm` em claro (S-12).
- **Antienquadramento** por script próprio (`js/antiframe.js`), já que o GitHub Pages não aceita `frame-ancestors` (S-11).
- `SEGURANCA.md` atualizado: backup com senha, número real de força bruta do PIN, limites do Pages e risco residual da origem compartilhada (S-08 a S-12).

### Agenda
- **Duração e nome do serviço congelados** no agendamento: editar não recalcula mais a partir do cadastro. Só mudam se o usuário trocar o serviço. Agendamentos antigos, sem o campo, continuam usando o cadastro (T-11).

### Acessibilidade e interface
- Olho de mostrar e ocultar em todos os campos de PIN e de senha (U-05, U-36).
- Modais com foco preso e `inert`, erro de campo junto ao campo, título e foco por tela, abas como navegação (U-01, U-07, U-08, U-09, U-11, U-17).
- Aviso 30 s antes do bloqueio por inatividade, com botão Continuar (U-14).
- Agenda com os atendimentos antes dos horários vazios, "Novo horário" por coluna, status acessível, contraste AA e profissional inativo em segunda linha (U-02, U-03, U-04, U-06, U-10, U-12, U-13, U-16).

### Testes
- **E2E estável:** `05-testes/rodar.sh` roda tudo com portas livres escolhidas na hora, mais o autoteste da infraestrutura. Há e2e novos do backup v2 e do Esqueci o PIN (`e2e_backup_cdp.py`) e da regressão dos achados U-01 a U-17 e S-11 (`e2e_regressao_cdp.py`).
- Saíram duas falhas intermitentes dos testes unitários (espera por relógio e busca de "bio" em base64 aleatório).
- 55 testes unitários (eram 44 na 1.6.2).

## [1.6.2] — 2026-11-26
- Removidos o apoio PIX/BTC, a avaliação e as sugestões (pasta `04-pwa/apoio/`).
- A CSP volta a não permitir conexão externa: sem `frame-src` para a ponte e sem `'unsafe-inline'` de estilo.

## [1.6.1] — 2026-11-18
Correções do e2e de CRUD e agendamentos:
- Editar agendamento mantém o serviço, o profissional e o cliente que já estavam nele, mesmo inativados. O select mostra "(inativo)", e ativo só é exigido para escolher outro (B1, B3, B4).
- Agendamento de profissional inativado ou sem "Atende clientes" continua na grade e na lista de comandas até ser cancelado (B2).
- Celular normalizado sem DDI 55, e duplicado (RN-13) detectado também com "+55" (B5). Celular com letras dá "Celular inválido" (B7). E-mail com formato inválido é recusado (B8).
- Preço com texto sem número dá "Preço inválido" (B6). Promises sem tratamento nos botões de status, exclusão, bloqueio e lembrete (B9).
- Decisões do Celso: preço do serviço obrigatório, com 0 só se digitado (R1); botão Reativar no cliente inativo (R4); agendar em horário passado pede confirmação (R5).

## [1.6.0] — 2026-10-22
- Produtos: lista, ficha (informações, consumo, venda, ativar e desativar), comissões de venda por profissional, aba Produto na comanda e relatório de produtos vendidos.

## [1.5.1] — 2026-10-22
- O service worker só limpa os caches com o próprio prefixo (`studio-agenda-completo-`). Preparo para o GitHub Pages.

## [1.5.0] — 2026-10-22
- Multiplataforma: celular deitado, tablet com menu fixo, notebook e telas grandes com lista ao lado da ficha e duas colunas.

## [1.4.0] — 2026-10-22
- Entrar com biometria (WebAuthn PRF), com a chave dos dados também embrulhada por uma chave derivada do segredo PRF, por profissional.

## [1.3.0] — 2026-10-22
- Acabamento do visual (Studio Claro 1.1): cantos, sombras, transições e foco.

## [1.2.0] — 2026-10-22
- Correções de dinheiro e de regra: "1.500" lido como R$ 1.500,00, pagamento parcial, item cancelado em comanda fechada, estorno só com o caixa do dia aberto, dinheiro na gaveta.

## [1.1.0] — 2026-10-22
- Arquitetura hexagonal (`domain`, `application`, `adapters`), IndexedDB cifrado, correções de segurança da revisão de 22/10, ícones SVG, testes unitários (`node --test`) e e2e via CDP.

## [1.0.0] — 2026-10
- Primeira PWA a partir do MVP de arquivo único (`01-mvp/`). Os testes da época, em Playwright, estão em `05-testes/legado/`.
