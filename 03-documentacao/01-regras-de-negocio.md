# Studio Agenda — Regras de Negócio

> Versão 0.4 · 01/12/2026 (RN-06 reescrita: status editáveis em Configurações, com transições livres, flags de comportamento e status inicial configurável; RN-02, RN-07 e RN-24 ajustadas; seção 13) · Versão 0.3: 26/11/2026 · Versão 0.2: 22/10/2026 · Fonte: protótipo de telas (34 telas + 4 telas de produtos), MVP `agenda-studio.html` e PWA (hoje v1.10.0)
> Itens marcados **[A CONFIRMAR]** são decisões propostas que dependem do dono do produto.

## Glossário

| Termo | Significado |
|---|---|
| Estabelecimento | O salão/clínica que assina o sistema. Todo dado pertence a um estabelecimento. |
| Profissional | Pessoa da equipe que atende ou opera o sistema (inclui Recepção e Gerência). |
| Cliente | Pessoa atendida. Pode ser **cadastrado** ou **avulso** (passante, sem cadastro). |
| Item de comanda | Um serviço ou produto vendido, com profissional, horário e preço. |
| Comanda | Conjunto de itens de **um cliente em um dia**. É a unidade de fechamento. |
| Fechamento | Encerramento da comanda: soma, desconto, gorjeta e data de fechamento. |
| Pagamento | Registro de como o fechamento foi pago (Pix, dinheiro, débito, crédito, crédito do cliente). |
| Conta corrente | Extrato de créditos e débitos de um cliente, de um profissional ou do estabelecimento. |
| Caixa | Movimento financeiro diário do estabelecimento (entradas e saídas). |
| Bloqueio | Período em que um profissional não atende (ausência, almoço). |

---

## 1. Agenda e agendamentos

- **RN-01** Um item de comanda tem obrigatoriamente: cliente (ou avulso), profissional, serviço, data, hora de início e duração. A hora de término é `início + duração do serviço`.
- **RN-02** Um profissional não pode ter dois itens que se sobreponham no tempo. Exceção: itens em status com a flag `ocupaHorario` desligada (na configuração padrão, só *Cancelado*; RN-06.2). Ligar `ocupaHorario` num status que já tem itens confere os itens dele **de hoje em diante** contra os outros itens que ocupam horário; havendo conflito, a gravação é recusada, com a quantidade de conflitos e o primeiro (data, hora e profissional), e nada muda.
- **RN-03** Não é permitido agendar dentro de um **bloqueio** do profissional nem fora do **horário de funcionamento** do estabelecimento. A agenda mostra esses períodos hachurados.
- **RN-04** O horário de funcionamento é definido por dia da semana e pode ter vários intervalos no mesmo dia (ex.: 09:00–12:00 e 13:00–19:00). Dia sem intervalo = estabelecimento fechado.
- **RN-05** A grade da agenda usa o intervalo configurado (15, 30 ou 60 min). O intervalo só afeta a exibição; a duração do serviço pode ser qualquer múltiplo de 5 min.
- **RN-06** Ciclo de status do item. **Os status são editáveis em Configurações** (decisões do Celso de 01/12/2026, seção 13). A lista de status, as transições, as flags de comportamento e o status inicial ficam na configuração do estabelecimento, dentro do cofre cifrado, e vão junto no backup (ADR-008). Mudar o status de um item exige a comanda aberta.

  **RN-06.1 · Configuração padrão (semente).** Reproduz o comportamento da v1.7.0: nomes, cores e transições de `04-pwa/js/domain/agenda.js` (`STATUS` e `TRANS`) e as flags tiradas das regras que estavam espalhadas no código. Status inicial: `marcado`. Quem já usa o app continua com ela até editar algo; nada muda sozinho.

  | Status (id) | Nome | Cor | Pode ir para | Ocupa horário | Pendente | Lembrete |
  |---|---|---|---|---|---|---|
  | `marcado` | Marcado | `#1eaee8` | Confirmado, Em espera, Atrasado, Iniciado, Cancelado | sim | sim | sim |
  | `confirmado` | Confirmado | `#5b73c4` | Marcado, Em espera, Atrasado, Iniciado, Cancelado | sim | sim | sim |
  | `espera` | Em espera | `#d9a800` | Confirmado, Iniciado, Atrasado, Cancelado | sim | sim | não |
  | `atrasado` | Atrasado | `#f08a24` | Confirmado, Em espera, Iniciado, Cancelado | sim | sim | não |
  | `iniciado` | Iniciado | `#7cb342` | Confirmado, Cancelado | sim | sim | não |
  | `cancelado` | Cancelado | `#7d7f86` | Marcado | não | não | não |
  | `pago` | Pago | `#16a34a` | nenhum, travado (RN-24) | sim, travada | não, travada | não, travada |

  A tabela antiga desta regra (versão 0.2, 22/10/2026) não valia: o código sempre foi mais permissivo. A semente é a do código.

  **RN-06.2 · Campos de um status.** `id` (gerado, nunca muda), `nome` (1 a 24 caracteres, único no estabelecimento), `cor`, `ordem` (posição na lista e no seletor da comanda), `ativo`, `transições` (para quais status pode ir), `sistema` (sim para os 7 da semente) e as flags:
  - `ocupaHorario`: o item bloqueia o horário do profissional e entra na validação de conflito (RN-02, RN-03). Ligar a flag num status com itens confere os conflitos de hoje em diante (RN-02);
  - `pendente`: o item conta como atendimento em aberto, ainda não pago, nas consultas de pendências;

  **Cobrança.** O item **entra no fechamento** (é cobrado) se o status tiver `ocupaHorario` **ou** `pendente` ligado. Só fica fora quem tem as duas desligadas (na semente, só *Cancelado*). A **comissão prevista** do profissional é a dos itens que entram no fechamento, com data até hoje, e ainda não estão pagos.
  - `lembrete`: o item entra na lista de lembretes por WhatsApp (RN-37).

  O comportamento do app decide **pela flag**, nunca pelo id ou pelo nome do status. As únicas exceções são `pago` e `confirmado` (RN-06.5), e mesmo a anulação só usa `confirmado` enquanto ele entra no fechamento (RN-24).

  **RN-06.3 · Transições livres.** Qualquer status pode ter como destino qualquer outro status **ativo**, inclusive os de `cancelado`. Não há saída obrigatória para nenhum status. A **única trava** é `pago`: não é destino nem origem de mudança manual. Só o fechamento põe um item em `pago` e só a anulação o tira (RN-24). Mudar um item de um status que não ocupa horário para um que ocupa (ex.: reativar um cancelado) **valida o conflito de novo** (RN-02, RN-03). Sem horário livre, a mudança é recusada.

  **RN-06.4 · Status inicial.** O status inicial é configurável; o padrão é `marcado`. Tem que ser um status **ativo e diferente de `pago`**. Todo agendamento novo nasce nele, e a RN-07 volta o item para ele.

  **RN-06.5 · Status de sistema.** Os 7 da semente podem ser renomeados, ter a cor, as transições e as flags trocadas (menos `pago`, que é todo travado). **Não podem ser excluídos.** O que continua fixo:

  | Status | Pode desativar? | O que é fixo |
  |---|---|---|
  | `marcado` | Não | Nada além de não poder ser excluído nem desativado. Deixou de ser obrigatoriamente o inicial (RN-06.4). |
  | `confirmado` | Não | Destino dos itens quando um fechamento é anulado, enquanto entrar no fechamento (RN-24), e status de criação da venda de produto (RN-56). |
  | `cancelado` | Não | Nada além de não poder ser excluído nem desativado. As saídas e as flags são editáveis. |
  | `pago` | Não | Tudo: sem transições, flags travadas, só fechamento e anulação. |
  | `espera`, `atrasado`, `iniciado` | Sim, se não for o status inicial | Nada. |

  Também não pode ser desativado **o status que estiver como inicial**, seja de sistema ou novo.

  **RN-06.6 · Status novos.** Criados pelo estabelecimento, com as flags escolhidas na criação (sugestão da tela: ocupa horário e pendente ligados, lembrete desligado). Só podem ser **excluídos se nenhum item usa** e se não forem o status inicial; se algum item usa, só podem ser desativados.

  **RN-06.7 · Status desativado.** Some das opções de destino (seletor da comanda e edição de transições) e não pode ser escolhido como inicial. Itens que já estão nele continuam exibindo o nome e a cor, seguem as flags dele e podem sair dele pelas transições que ele tem.

  **RN-06.8 · Validação ao salvar a configuração.** A gravação é recusada, com mensagem, se:
  - um destino de transição não existe ou está desativado;
  - algum status tem `pago` como destino, ou `pago` ganha transições ou flags diferentes das travadas;
  - o status inicial não existe, está desativado ou é `pago`;
  - o nome está vazio, tem mais de 24 caracteres ou repete o de outro status (comparação sem diferenciar maiúsculas e minúsculas e sem os espaços das pontas);
  - tentam excluir um status de sistema, desativar `marcado`, `confirmado`, `cancelado`, `pago` ou o status inicial, ou excluir um status em uso;
  - ligam `ocupaHorario` num status cujos itens, de hoje em diante, conflitam com outros itens que ocupam horário (RN-02);
  - passam dos limites: identificador até 40 caracteres, até 60 status, até 60 transições por status.

  **RN-06.10 · Backup.** Restaurar um backup valida a configuração de status com as mesmas regras da RN-06.8 e exige os 7 status de sistema e um status inicial válido. Configuração inválida faz o backup ser **recusado inteiro**, com mensagem, sem alterar nada na base. Backup sem lista de status (anterior à v1.8.0) usa a semente.

  **RN-06.9 · Quem edita.** Só quem pode mexer nas Configurações do estabelecimento (permissão "Configurações do estabelecimento", `gestao_est`, RN-40 a RN-44). A alteração entra na auditoria.

  **Exemplos e casos de borda**
  - Válido: renomear `atrasado` para "Chegou atrasado" e trocar a cor. Itens antigos com esse status passam a mostrar o nome novo.
  - Válido: criar "Aguardando sinal" com ocupa horário ligado e pendente ligado, e torná-lo o status inicial. Agendamentos novos nascem nele e bloqueiam o horário.
  - Válido: tirar Cancelado das saídas de Iniciado. Um item iniciado deixa de poder ser cancelado até a configuração mudar.
  - Válido: dar a Cancelado as saídas Marcado e Confirmado. Reativar para Confirmado valida o conflito; se o profissional já tem outro item no horário, a mudança é recusada.
  - Válido: ligar o lembrete de Em espera. Itens em espera passam a entrar na lista de lembretes do dia.
  - Válido: desligar o "ocupa horário" de um status novo "Encaixe pendente". Itens nele não bloqueiam o horário, e mudar um deles para um status que ocupa valida o conflito.
  - Inválido: pôr Pago como destino de Iniciado ("Pago só pelo fechamento").
  - Inválido: desativar "Aguardando sinal" enquanto ele é o status inicial. Primeiro escolha outro inicial.
  - Inválido: excluir um status novo com três itens nele. O app oferece desativar.
  - Borda: desativar `espera` com itens nele. Os itens continuam "Em espera", com as flags dele; o status some das opções dos outros.
  - Borda: um status sem nenhuma saída é aceito. Itens nele só mudam pelo fechamento ou depois que a configuração ganhar uma saída.
  - Borda: restaurar um backup feito antes da versão com status editáveis. Sem lista no backup, vale a semente (RN-06.1).
  - Inválido: restaurar um backup em que falta o status `pago`, ou com o inicial apontando para um status inexistente. O backup inteiro é recusado e a base fica como estava (RN-06.10).
  - Borda: status novo com `ocupaHorario` desligado e `pendente` ligado. O item não bloqueia a agenda, mas entra no fechamento e na comissão prevista.
  - Inválido: ligar `ocupaHorario` em "Encaixe pendente" quando um item dele, amanhã às 10:00, cai em cima de outro do mesmo profissional. A tela diz quantos conflitos há e mostra o primeiro.
  - Borda: o gestor desliga as duas flags de Confirmado e anula um fechamento. Os itens voltam ao status inicial (ou ao primeiro status ativo que entre no fechamento), não a Confirmado.

- **RN-07** Alterar data, hora ou profissional de um item no status `confirmado` volta o item ao **status inicial configurado** (RN-06.4; padrão `marcado`) e marca o lembrete como pendente. Em qualquer outro status, só o lembrete volta a pendente.
- **RN-08** Agendamento recorrente ("Configurar repetição") gera itens independentes; editar um não altera os outros, salvo escolha explícita "este e os próximos". **[A CONFIRMAR]**
- **RN-09** Ao escolher um profissional, a lista de serviços mostra por padrão só os serviços que ele executa; o filtro pode ser desmarcado.
- **RN-10** O cliente pode ter **profissionais favoritos**; eles aparecem primeiro na escolha de profissional para esse cliente.

## 2. Clientes

- **RN-11** Busca de cliente por nome **ou** celular, ignorando acentos e maiúsculas; resultados a partir de 2 caracteres.
- **RN-12** Se a busca não achar o cliente, o operador pode: (a) criar um cliente com o nome digitado, ou (b) seguir como **cliente avulso**. O avulso não entra na lista de clientes nem em relatórios de clientes, mas o fechamento e o caixa o contabilizam.
- **RN-13** Celular é único por estabelecimento. Ao cadastrar um celular já existente, o sistema oferece abrir o cliente existente.
- **RN-14** A lista de clientes mostra os clientes dos últimos agendamentos (exclui avulsos), agrupados pela data do agendamento.
- **RN-15** Cliente com histórico (agendamentos, fechamentos ou movimentos de conta) não pode ser excluído; só **inativado**. Isso preserva a integridade financeira.
- **RN-16** Notas internas do item e observações do cliente são visíveis só para a equipe, nunca nas notificações ao cliente.

## 3. Comanda, fechamento e pagamento

- **RN-17** A comanda agrupa todos os itens do mesmo cliente na mesma data. Pode receber serviços e produtos.
- **RN-18** Total da comanda = Σ preço dos itens − descontos + gorjeta.
- **RN-19** O preço do item vem do cadastro do serviço no momento do agendamento. Alterar o preço exige a permissão "Editar o preço de todos os agendamentos" (ou dos próprios).
- **RN-20** Desconto pode ser em valor ou percentual, aplicado ao item ou à comanda, e nunca pode deixar o total negativo.
- **RN-21** A **gorjeta** vai integralmente para o profissional indicado e não entra na base de comissão.
- **RN-22** A **data de fechamento** padrão é hoje. Pode ser outra (ex.: fechar ontem); essa data define em que dia o valor entra no caixa e em que mês entra no faturamento.
- **RN-23** O pagamento pode ser dividido entre várias formas (ex.: R$ 50 Pix + R$ 85 crédito). A soma tem que ser igual ao total. "Continuar sem pagamento" deixa a comanda **fechada com saldo pendente**, lançado como débito na conta corrente do cliente. Se parte já foi paga, essa parte entra no caixa e só o restante vira débito.
- **RN-24** Anular um fechamento estorna o caixa, as comissões e os movimentos de conta corrente gerados por ele, e devolve os itens do status `pago` para o status `confirmado`, enquanto ele entrar no fechamento (`ocupaHorario` ou `pendente` ligado, RN-06.2). Se o gestor desligou as duas flags de `confirmado`, os itens voltam ao status inicial ou, se ele também não entrar, ao primeiro status ativo (pela ordem) que entre no fechamento, para poderem ser fechados de novo. Só o fechamento põe um item em `pago` e só a anulação o tira. Exige a permissão "Realizar e anular fechamentos" e registra quem e quando.
- **RN-25** Pagar com **crédito do cliente** só é possível até o saldo disponível na conta corrente do cliente.
- **RN-26** Todo fechamento recebe um número sequencial único por estabelecimento (ex.: nº 000521).

## 4. Comissões e conta corrente da equipe

- **RN-27** Cada profissional tem um percentual de comissão padrão, usado nos **serviços**. Nos **produtos** vale a comissão de venda definida no próprio produto para cada profissional (RN-58). **[A CONFIRMAR: percentual próprio por serviço]**
- **RN-28** Base de comissão = valor do item após desconto, sem gorjeta. Comissão = base × percentual, arredondada a 2 casas.
- **RN-29** A comissão é gerada **no fechamento** (não no agendamento) e lançada como crédito na conta corrente do profissional.
- **RN-30** Com fechamento sem pagamento, a comissão fica em **Comissões pendentes** até o pagamento. **[A CONFIRMAR]**
- **RN-31** Movimentos da conta corrente do profissional: comissões, gorjetas, adiantamentos, recibos (pagamento ao profissional), produtos e outros. Saldo = Σ créditos − Σ débitos.
- **RN-32** Um **recibo** quita total ou parcialmente o saldo do profissional e gera uma saída no caixa.

## 5. Caixa e financeiro

- **RN-33** Se a opção **Fechamento de caixa = Sim**, o caixa de cada dia precisa de um **valor inicial** antes do primeiro lançamento. Se = Não, o caixa é só um extrato.
- **RN-34** Saldo final do dia = valor inicial + entradas − saídas.
- **RN-35** Entram no caixa: pagamentos de fechamentos e entradas manuais. Saem: recibos de profissionais, despesas e retiradas.
- **RN-36** Lançamentos de dias já fechados não podem ser editados, só estornados com novo lançamento. **[A CONFIRMAR]**

## 6. Notificações ao cliente

- **RN-37** O lembrete do agendamento é enviado por WhatsApp (link com mensagem pronta no MVP) e, em fase posterior, por SMS/e-mail automático.
- **RN-38** A mensagem informa o nome do estabelecimento, o serviço, o profissional, a data e a hora, e o número principal do estabelecimento.
- **RN-39** Só envia notificação quem tem a permissão "Enviar notificações aos clientes".

## 7. Permissões

- **RN-40** Permissões são **por profissional**, organizadas nas áreas: Agenda (incluindo "Gestão dos produtos nos agendamentos"), Clientes, Contas e comissões, Financeiro, Relatórios, Gestão do estabelecimento e Segurança. Estoque e Anamnese estão fora do escopo (seção 11).
- **RN-41** Em cada grupo vale uma única opção (do menor ao maior acesso). As opções extras (caixas de marcar) só valem quando a opção que as contém está escolhida.
- **RN-42** "Apenas os seus próprios" quer dizer itens em que o profissional é o executante.
- **RN-43** Sem a permissão de contatos, o profissional vê o nome do cliente, mas não o telefone nem o e-mail.
- **RN-44** Só altera permissões quem tem "Configurações da equipe → Permitir gestão das permissões". Ninguém pode remover a própria permissão de gestão se for o último gestor. **[A CONFIRMAR]**

## 8. Gestão do estabelecimento

- **RN-45** Dados obrigatórios do estabelecimento: nome, serviço principal, número principal e endereço com CEP. CNPJ e razão social são opcionais (exigidos só para o módulo fiscal).
- **RN-46** O número principal e o e-mail do estabelecimento aparecem nas notificações aos clientes.
- **RN-47** Um serviço ou profissional usado em agendamentos não pode ser excluído; só inativado.

## 9. Assinatura do sistema (Plano e faturamento)

> **Planejado, depende do ADR-002** (`.documents/AGENDAS/adr/ADR-002`, proposto). Cobrança, renovação e bloqueio por inadimplência precisam de servidor, e a versão atual (v1.10.0) é só local. As regras abaixo descrevem o desenho do protótipo e não estão implementadas.

- **RN-48** A assinatura tem um limite de **agendas ativas** (profissionais com agenda). Ativar um profissional além do limite exige mudar de plano.
- **RN-49** A renovação é automática na periodicidade escolhida (mensal) e gera uma **nota de cobrança**.
- **RN-50** Serviços adicionais (vendas online, SMS, maquininha) só são cobrados se estiverem **ativos**, e são cobrados por uso em nota mensal.
- **RN-51** Status de nota de cobrança: Em aberto, Paga, Grátis (valor zero) e Vencida.
- **RN-52** Nota vencida há mais de X dias deixa o sistema em **modo somente leitura** até a quitação. **[A CONFIRMAR X]**
- **RN-53** Valores, taxas e limites do plano mostrados nas telas são **exemplos** até a definição comercial. **[A CONFIRMAR]**

## 10. Produtos

- **RN-54** O produto tem nome, categoria, código sequencial (#1, #2…) e situação Ativo/Inativo. Produto inativo não aparece para venda, mas continua nos fechamentos e relatórios antigos. Produto não é excluído, só inativado.
- **RN-55** **Consumo:** unidade de consumo (Unidades, Mililitros ou Gramas), preço para uso interno (custo do produto usado nos serviços) e preço para profissionais (valor cobrado quando o profissional compra para si). São valores de referência; não movimentam caixa nem estoque.
- **RN-56** **Venda:** o produto só pode ser lançado na comanda se a venda estiver **ativa** e com preço maior que zero. Produto vendido **não ocupa horário** na agenda e não entra no controle de conflitos.
- **RN-57** Na comanda, o produto entra pela aba **Produto** de "Adicionar à comanda", com quantidade (1 a 99) e o profissional que vendeu. Valor do item = preço de venda × quantidade, com o preço do momento da venda.
- **RN-58** **Comissão de venda** é definida por produto e por profissional (0% = sem comissão, que é o padrão). Base = valor do item depois do desconto. É lançada no fechamento, na conta do vendedor, na categoria "Comissão de venda", e estornada na anulação.
- **RN-59** Lançar produtos exige a permissão "Gestão dos produtos nos agendamentos" (sem acesso, apenas os seus próprios, ou todos). Cadastrar e editar produtos exige "Configurações dos itens (serviços e produtos)".
- **RN-60** Os relatórios separam **atendimentos** (só serviços) de **produtos vendidos** (soma das quantidades).

## 11. Escopo fechado (decisão de 22/10/2026)

As telas mapeadas no protótipo são o escopo completo do produto. **O que não foi mapeado não será construído.** Ficam fora:

| Fora do escopo | Observação |
|---|---|
| Pacotes de serviços | A aba "Pacote" em "Adicionar à comanda" não existe. |
| Estoque (entradas, saídas, posição, inventário) | O produto tem só os preços de consumo como referência de custo; não há controle de quantidade. |
| Linhas, marcas e fornecedores de produtos | Produto tem apenas nome e categoria. |
| Configurações gerais de produtos | — |
| Anamnese | A área de permissão "Anamnese" não é usada. |
| Recorrência de agendamento | Cada agendamento é criado individualmente. |
| Descontos pré-definidos | O desconto é digitado no fechamento, item a item. |
| Dados pessoais / perfil do usuário | O profissional é editado em Gestão › Profissionais. |
| Vendas online, maquininha integrada e SMS/e-mail automático | O lembrete continua por link de WhatsApp. |

## 12. Decisões de 18/11/2026 (decidido pelo Celso)

Resultado do e2e de CRUD e agendamentos. Registradas em 18/11/2026, **decidido pelo Celso**.

- **RN-61 (R1)** O preço do serviço é obrigatório. Vazio dá "Informe o preço". Serviço gratuito só digitando `0` de propósito (0 continua aceito). O mesmo vale para o campo de preço do agendamento.
- **RN-62 (R4)** Cliente inativado pode ser **reativado** pela ficha (botão "Reativar", confirmação em 2 toques). Não reativa se outro cliente ativo já usa o celular (RN-13).
- **RN-63 (R5)** Agendar ou remarcar para data/hora que já passou é aceito **só com confirmação** ("Este horário já passou. Registrar mesmo assim?"). Sem confirmar, não grava. Editar um agendamento sem mudar data/hora não pergunta.
- **RN-13 (complemento)** O celular é comparado sem o DDI 55 (`+55 11 98888-7777` e `(11) 98888-7777` são o mesmo número), inclusive contra clientes gravados antes.
- **RN-47 (complemento)** Editar um agendamento mantém serviço, profissional e cliente que já estão nele, mesmo inativados; "ativo" é exigido só para escolher outro. Agendamento de profissional inativado continua visível na agenda e nas comandas até ser cancelado.
- **Decidido NÃO mudar:** nome repetido de serviço/profissional continua aceito (R2); não há "Excluir" para serviço, profissional ou cliente sem uso, só inativar (R3); o mesmo cliente pode ficar com dois profissionais ao mesmo tempo (R6); homônimo com outro celular é aceito (R7).
- **Pendentes:** RN-30 segue sem decisão do Celso. A RN-06 foi decidida em 01/12/2026 (seção 13).

## 13. Decisões de 01/12/2026 (decidido pelo Celso)

- **RN-06 · ciclo de status (1ª decisão):** "Os status devem ser editáveis em Configurações." A tabela do código vira a configuração padrão (RN-06.1).
- **RN-06 · ciclo de status (2ª decisão, mesmo dia):** status mais flexíveis. Transições livres entre status ativos, com `pago` como única trava; comportamento por flags editáveis (`ocupaHorario`, `pendente`, `lembrete`); status inicial configurável (padrão `marcado`). Ficam **revogadas** três regras da primeira redação: saída obrigatória para `cancelado`, `cancelado` só voltando para `marcado` e lembrete fixo em `marcado` e `confirmado`. Regras em RN-06.1 a RN-06.10; RN-02, RN-07 e RN-24 ajustadas. Arquitetura em `adr/ADR-008-status-configuraveis-no-cofre.md`. Implementação: RF-75, feito na v1.8.0 (tela Gestão › Estabelecimento › Status dos agendamentos).
- **RN-06 · ajustes da validação da v1.8.0 (QA-01 a QA-03, Thiago, 01/12/2026):** cobrança por `ocupaHorario` OU `pendente`; anulação volta a Confirmado só enquanto ele entrar no fechamento; comissão prevista = item que entra no fechamento e não está pago; ligar `ocupaHorario` confere conflitos de hoje em diante; backup com configuração de status inválida é recusado inteiro (RN-02, RN-06.2, RN-06.8, RN-06.10, RN-24).

## 14. Paridade com o ZION Agenda (v1.9.0, decidido pelo Celso em 09/12/2026)

Onde o ZION e a agenda genérica divergem, valem as decisões do Celso abaixo. Valores em centavos; datas aaaa-mm-dd; o relógio de teste é fixo em 22/10/2026.

- **RN-64 · Cliente.** Nome de 3 a 120 caracteres. **Celular obrigatório**, no formato `(DDD) 9XXXX-XXXX` (DDD 11 a 99, nono dígito), com máscara na tela e **único entre os clientes ativos** (reforça RN-13). Aniversário opcional `dd/mm` ou `dd/mm/aaaa`, validado (29/02 só vale sem ano ou em ano bissexto). Observações até 5.000 caracteres. E-mail opcional e validado. Favoritos, cliente avulso, inativar e o botão de WhatsApp continuam. **Cliente antigo sem celular segue válido na leitura**: a agenda e a ficha abrem normalmente, mas o celular passa a ser exigido ao **editar** o cadastro. Contatos do celular e vCard entram pela importação (RN-72).
- **RN-65 · Exclusão.** Cliente, serviço, profissional e produto só são **excluídos de vez quando não têm histórico** (nenhum agendamento, item de comanda, fechamento ou lançamento ligado a eles; para o profissional contam também fechamentos, lançamentos e estornos feitos por ele). Com histórico, o botão explica o motivo e oferece **inativar**. O profissional **não exclui a si mesmo** nem o último gestor de permissões. A exclusão usa a confirmação em 2 toques e vai para a **auditoria**. Excluir serviço desfaz o vínculo com os profissionais e excluir profissional o vínculo com os serviços, na mesma transação.
- **RN-66 · Profissional.** Nome de 2 a 120. **Serviços que faz**, sincronizado nos dois sentidos com "Quem executa" do serviço (RN-47): a lista do profissional é derivada de `serviço.profs`, e a ficha grava os vínculos na mesma transação (alterar vínculos exige "Configurações dos itens"). **Desde a 1.10.0** a ficha do profissional na Equipe tem a aba **Serviços**, editável por quem tem essa permissão (com "Marcar todos" e "Nenhum"): grava só `serviço.profs` (caso de uso `vincularServicosDoProfissional`, com auditoria) e descarta a comissão por serviço dos serviços retirados; quem não tem a permissão só consulta. Os dois lados refletem um ao outro assim que se salva. **Comissão padrão** de 0 a 100 com até 2 casas decimais e **obrigatória**: campo vazio é recusado com "Informe a comissão padrão" (vazio **não** vale 0%; quem quer 0% digita 0; B-02, 1.9.1) e **comissão por serviço** (RN-68). **Folga semanal fixa** (um ou mais dias da semana) e **almoço fixo** (RN-69). Celular e aniversário opcionais (mesma validação de RN-64). PIN, permissões, cor e "atende" continuam como antes. Um serviço inativo em que o profissional já está vinculado mantém o vínculo; profissional inativo ou que não atende também preserva os vínculos (reativar devolve a lista).
- **RN-67 · Serviço.** Nome de 2 a 120, **único entre os serviços ativos** (sem diferenciar maiúsculas e acentos). **Categoria obrigatória** (serviço antigo sem categoria vira "Geral" na migração). Duração de 5 a 720 minutos, **de 5 em 5**. **Preço maior que zero** (revoga a aceitação de preço 0). **"Quem executa" vazio significa que ninguém agenda o serviço** (antes significava "todos"). A migração do esquema 2 (RT-28) dá a cada serviço antigo com a lista vazia **todos os profissionais ativos que atendem**, para nada deixar de ser agendável. **Tela própria (1.10.0):** "Serviços" no menu lateral (entre Clientes e Equipe) e em Configurações › Cadastros: lista por categoria com busca, ficha para criar e editar e botão "Novo serviço". **Todos veem a lista; sem a permissão dos itens ela abre em modo leitura** (sem criar, editar nem excluir). Exclusão como na RN-65 (só sem histórico, dois toques, auditoria); com histórico a ficha oferece **Inativar** (e **Reativar**). Os erros de nome, categoria, duração e preço aparecem junto do campo.
- **RN-47 (reforço).** Ao agendar, o domínio confere que o profissional executa o serviço. A conferência vale para item novo ou quando muda o par profissional/serviço; editar a nota de um item antigo não reabre a regra.
- **RN-68 · Comissão por serviço.** O profissional pode ter, para cada serviço que faz, um percentual que **substitui a comissão padrão** no cálculo da comanda. O percentual é **congelado na linha** do fechamento (`linha.pct`): mudar a regra depois não altera fechamentos feitos. Regra de serviço que o profissional não faz (ou deixou de fazer) é descartada ao salvar. **Campo vazio na comissão de um serviço significa "usa a comissão padrão"** (a regra não é gravada); não vira 0%. Para pagar 0% naquele serviço, digita-se 0 (B-02, 1.9.1).
- **RN-69 · Folga e almoço.** A grade mostra a folga e o almoço de cada profissional como faixas **bloqueadas**, sem horário clicável, e o "primeiro horário livre" os pula. O domínio **recusa** o agendamento que cai na folga ou sobrepõe o almoço, com mensagem clara. Soma-se ao horário do estabelecimento e aos bloqueios pontuais. Por padrão o almoço é o do estabelecimento (a pausa entre os intervalos do horário de funcionamento); o profissional pode ter um almoço próprio. A conferência vale para item novo ou quando mudam data, hora, profissional ou duração, e também ao reativar um agendamento cancelado.
- **RN-70 · Fechamento do caixa do dia.** Com o fechamento de caixa ligado e o dia aberto, quem tem acesso de edição ao caixa e permissão de abrir caixa **fecha o dia**. A tela mostra o **esperado por forma**: dinheiro = valor inicial + entradas − saídas em dinheiro; Pix, débito e crédito = líquido do dia. O usuário informa o **dinheiro contado**; a diferença (sobra ou falta) é calculada e, **se não for zero, o motivo é obrigatório** (3 a 200 caracteres). **Fechado, o dia fica travado**: nenhum lançamento no caixa, crédito ou débito de cliente, lançamento na conta do profissional, pagamento nem fechamento de comanda naquela data (a data do fechamento da comanda é a que vale). **Reabrir** exige ser gestor de permissões com acesso de edição ao caixa e um **motivo**; a reabertura fica no histórico do dia (`reaberturas`) e na auditoria, e o dia pode ser fechado de novo. **Histórico de fechamentos (B-07, 1.9.1):** cada fechamento do dia fica guardado em `fechamentos` (valor contado, diferença, motivo, autor, data e hora), então o motivo da diferença do 1º fechamento não se perde ao reabrir e fechar de novo; o histórico aparece no relatório (quando houve mais de um fechamento) e o motivo vai à auditoria no fechamento e na reabertura. Comanda ainda aberta com itens a cobrar no dia pede confirmação (**fechar mesmo assim** ou cancelar). O **relatório do fechamento** (abertura, esperado, contado, diferença, motivo, histórico de fechamentos, lançamentos, reaberturas) abre na tela para imprimir ou salvar em PDF pelo navegador. Não fecha dia futuro nem dia sem caixa aberto.
- **RN-71 · Estorno parcial.** Além da anulação total (RN-36, que reabre a comanda), o fechamento pago aceita **estorno parcial**, por **item** (devolve o líquido do item, sem a gorjeta) ou por **valor** (até o saldo ainda estornável = pago − já estornado). Exige **motivo** (3 a 200). A devolução é feita pela **forma escolhida** (dinheiro, Pix, débito, crédito ou crédito na conta do cliente, que não vale para cliente avulso) e **sai do caixa do dia do estorno** (hoje), com referência ao fechamento original; se o caixa de hoje está **fechado**, é bloqueado (RN-70). O gestor decide a **comissão**: **integral** (devolve toda a comissão ainda não devolvida), **proporcional** (comissão × estornado ÷ pago, com arredondamento acumulado; zerar o fechamento devolve o que faltar) ou **nenhuma**. A comissão devolvida nunca passa do que foi lançada; se já foi paga, o saldo do profissional fica negativo e é descontado depois. Fechamento anulado não estorna; **fechamento com estorno parcial não pode ser anulado por inteiro** (evita devolver duas vezes). O relatório do mês abate os estornos do faturamento e a comissão devolvida da comissão.
- **RN-72 · Importação.** Em Configurações › Importação: **Excel (.xlsx)**, **CSV**, **vCard (.vcf)**, **CSV do Google Contatos**, **JSON do ZION Clientes** e o seletor de **contatos do celular**, para clientes; Excel e CSV para serviços e profissionais. Modelos para baixar (Excel com as 3 abas e CSV por tipo). Sempre há **prévia** (novos, já existentes, com erro, avisos) e nada grava antes da confirmação; confirmar replaneja com o estado de agora. Cada registro passa pelas **mesmas regras dos cadastros**: cliente por RN-64 (celular repetido ou já existente é ignorado), serviço por RN-67 (nome já ativo é ignorado; profissional que não existe vira aviso e o serviço entra sem esse vínculo; sem profissional, aviso de que ninguém poderá agendar), profissional por RN-66 e RN-69. **Codificação do CSV:** UTF-8 (com ou sem BOM) ou Windows-1252, o formato do Excel BR; o app tenta UTF-8 estrito e, se houver byte inválido, lê como Windows-1252, então "João" não vira "Jo?o" (B-03, 1.9.1). Limites: 10 MB por arquivo, 50 mil linhas, proteção contra zip-bomb e neutralização de fórmulas (`=`, `+`, `-`, `@`) nas células. Sem dependência externa: leitura de xlsx, zip e csv é código próprio.
- **RN-73 · Lembrete de backup.** O estabelecimento escolhe lembrar a cada 7, 15 ou 30 dias, ou desligar (padrão 7). Passado o prazo desde o **último backup** (ou desde o primeiro uso, se nunca fez), a Agenda mostra um aviso com "Fazer backup" e "Depois" (adia na sessão). Só quem tem a permissão de segurança vê e altera.
- **RN-74 · Configurações.** O que antes era "Gestão" passa a **Configurações**, em seções: Estabelecimento (geral, horário e almoço, agenda e caixa, status), Cadastros (serviços, produtos, profissionais), Backup, Importação, Instalar o app, Privacidade e segurança (PIN, bloqueio, auditoria, recuperação do PIN) e Sobre. Todo ajuste do app mora aqui; as barras das telas ficam só com ações do dia a dia. A rota antiga `#/gestao` segue valendo como atalho. A recuperação do PIN por palavras é do Pedro e fica como reserva de lugar.
- **RN-75 · Recuperação do PIN por código de 8 palavras.** O estabelecimento tem **um código de recuperação** (8 palavras da lista BIP-39 em português, 88 bits), mostrado **uma vez**, anotado em papel e conferido pela digitação de 3 palavras sorteadas; só então vale. Em Configurações › Privacidade e segurança › Recuperação do PIN, e também em "Esqueci o PIN". **Interface (1.9.1):** gerar, conferir e usar o código rodam em **tela cheia** (cartão da tela do PIN, `role=dialog`, app de fundo `inert`), **sem rota**: nada de segredo em `location.hash`, storage ou histórico (o histórico guarda só uma marca booleana); Esc e o Voltar do aparelho fazem o mesmo que o botão Voltar da etapa, nunca reabrem uma etapa, e a etapa que mostra o código (e "Anote o código novo") não sai por Esc, Voltar do aparelho nem clique fora; ao voltar, trocar de rota, expirar (5 min; 15 min no código novo, que então bloqueia o app) ou bloquear, campos, código e câmera são apagados. A remoção do código continua inline em Configurações (só pede o PIN, não mostra segredo). **Quem gera:** só gestor (gere permissões), com o próprio PIN; gerar de novo **invalida o anterior na hora**; o gestor também pode remover o código. **Quem usa:** quem tiver as palavras (ou o hash SHA-256, ou o QR, ou o PDF) redefine o PIN de **um gestor** e entra; profissional comum não recupera por código (pede ao gestor, RN-41). **Os PINs e biometrias dos outros não mudam.** Usar o código **o consome**: o PIN novo e o código novo (mostrado em seguida) gravam juntos. Errar o código conta tentativa (5 livres, depois espera de 30 s dobrando, teto de 1 h), contada antes da verificação; palavra fora da lista é erro de digitação e não conta. Trocar a chave dos dados remove o código (ele guardava a chave antiga). O envelope do código vai dentro do backup cifrado. **Quem já usa o app sem código:** nada muda até gerar; o gestor vê um lembrete na Agenda ("Depois" vale só na sessão). A biometria do gestor recuperado é desligada e deve ser ativada de novo. Toda geração, remoção e uso fica na auditoria (sem o código). O PDF traz as palavras, o hash SHA-256, o QR Code e avisos; a tela não tem botão de copiar.
- **RN-76 · PIN só no teclado da tela; biometria só do aparelho (1.10.0, ADR-011).** O PIN **nunca** é digitado num campo de texto: criar (primeiro acesso, profissional novo), trocar (Meu PIN: PIN atual, depois escolher e repetir), redefinir (gestor) e confirmar ações sensíveis (restaurar backup, gerar e remover o código de recuperação, trocar a chave dos dados, apagar tudo, ativar a biometria) abrem uma **tela cheia** no cartão da tela do PIN, com os 6 pontos e o teclado numérico da tela (`aria-live` com a contagem, teclado físico no desktop, sem abrir o teclado do celular). PIN fraco (sequência, repetido, comum) é recusado ao escolher; o limite de tentativas do cofre vale em toda confirmação. O PIN escolhido para um profissional só é gravado ao salvar a folha. Senhas de backup seguem como campo de texto com olho. **Biometria:** a ativação pede só o autenticador do aparelho (credencial não descobrível, dica "este aparelho", sem celular por QR Code). Se o aparelho só entregar a chave pelo Gerenciador de senhas do Android, o app **não faz isso sozinho**: explica o que vai aparecer e a pessoa escolhe entre usar o Gerenciador de senhas ou ficar só com o PIN. A biometria continua sendo criptografia (PRF embrulha a chave dos dados), só neste aparelho, e o PIN continua valendo.
