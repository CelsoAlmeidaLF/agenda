# Changelog — Agenda genérica (Studio Agenda)

Formato inspirado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/). Versão SemVer, escrita no código em dois lugares que precisam ser iguais: `VERSAO` em `04-pwa/js/versao.js` e `VERSION` em `04-pwa/sw.js`.
Os códigos entre parênteses (S-, T-, U-, B-, R-) são achados de revisões: os de 26/11/2026 estão em `.documents/AGENDAS/analise-2026-11-26/`, e os B/R de 18/11 em `03-documentacao/01-regras-de-negocio.md`, seção 12.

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
- **Gestão virou Configurações (RN-74)**, em seções: Estabelecimento, Cadastros, Backup, Importação, Instalar o app, Privacidade e segurança, Sobre. `#/gestao` segue como atalho. A recuperação do PIN por palavras é do Pedro e ficou como reserva de lugar.
- **Importação (RN-72):** Excel, CSV, vCard, CSV do Google Contatos, JSON do ZION Clientes e contatos do celular, com modelos para baixar e prévia antes de gravar. Sem dependência nova (zip, xlsx e csv próprios, portados do ZION).
- **Lembrete de backup (RN-73):** 7, 15 ou 30 dias, ou desligado.

### Atenção ao atualizar
- **Migração do esquema 1 para 2** (RT-28), na primeira entrada depois da atualização e idempotente: serviço sem categoria vira "Geral"; serviço com "Quem executa" vazio recebe todos os profissionais ativos que atendem (profissional criado depois não entra sozinho); grava `est.esquema`, `usoDesde` e `backupLembrete`. Backup de versão mais nova que esta é recusado na restauração.
- Dados antigos fora das regras novas (nome de serviço repetido, preço 0, cliente sem celular) continuam abrindo; a regra só é cobrada ao editar.
- `VERSAO` passou para `js/versao.js`; o service worker ganhou os arquivos novos e o cache `v1.9.0`.

### Testes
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
