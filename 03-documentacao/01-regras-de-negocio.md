# Studio Agenda — Regras de Negócio

> Versão 0.4 · 01/12/2026 (RN-06 reescrita: status editáveis em Configurações; RN-07 e RN-24 citam os papéis; seção 13) · Versão 0.3: 26/11/2026 · Versão 0.2: 22/10/2026 · Fonte: protótipo de telas (34 telas + 4 telas de produtos), MVP `agenda-studio.html` e PWA (hoje v1.7.0)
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
- **RN-02** Um profissional não pode ter dois itens que se sobreponham no tempo. Exceção: itens no status de papel `cancelado` (*Cancelado* na configuração padrão, RN-06.3).
- **RN-03** Não é permitido agendar dentro de um **bloqueio** do profissional nem fora do **horário de funcionamento** do estabelecimento. A agenda mostra esses períodos hachurados.
- **RN-04** O horário de funcionamento é definido por dia da semana e pode ter vários intervalos no mesmo dia (ex.: 09:00–12:00 e 13:00–19:00). Dia sem intervalo = estabelecimento fechado.
- **RN-05** A grade da agenda usa o intervalo configurado (15, 30 ou 60 min). O intervalo só afeta a exibição; a duração do serviço pode ser qualquer múltiplo de 5 min.
- **RN-06** Ciclo de status do item. **Os status são editáveis em Configurações** (decidido pelo Celso em 01/12/2026). A lista de status fica na configuração do estabelecimento, dentro do cofre cifrado, e vai junto no backup (ADR-008). Mudar o status de um item exige a comanda aberta.

  **RN-06.1 · Configuração padrão (semente).** É a tabela de `04-pwa/js/domain/agenda.js` (`STATUS` e `TRANS`) na v1.7.0. Quem já usa o app continua com ela até editar algo; nada muda sozinho.

  | Status (id) | Nome | Cor | Pode ir para | Papel fixo |
  |---|---|---|---|---|
  | `marcado` | Marcado | `#1eaee8` | Confirmado, Em espera, Atrasado, Iniciado, Cancelado | inicial |
  | `confirmado` | Confirmado | `#5b73c4` | Marcado, Em espera, Atrasado, Iniciado, Cancelado | destino da anulação e da venda de produto |
  | `espera` | Em espera | `#d9a800` | Confirmado, Iniciado, Atrasado, Cancelado | nenhum |
  | `atrasado` | Atrasado | `#f08a24` | Confirmado, Em espera, Iniciado, Cancelado | nenhum |
  | `iniciado` | Iniciado | `#7cb342` | Confirmado, Cancelado | nenhum |
  | `cancelado` | Cancelado | `#7d7f86` | Marcado | libera o horário |
  | `pago` | Pago | `#16a34a` | nenhum (só sai anulando o fechamento, RN-24) | resultado do fechamento |

  A tabela antiga desta regra (versão 0.2, 22/10/2026) não valia: o código sempre foi mais permissivo (Confirmado volta a Marcado, Em espera vai a Confirmado, Iniciado vai a Confirmado e a Cancelado). A semente é a do código.

  **RN-06.2 · Campos de um status.** `id` (gerado, nunca muda), `nome` (1 a 24 caracteres, único no estabelecimento), `cor`, `ordem` (posição na lista e no seletor da comanda), `ativo`, `transições` (para quais status pode ir) e `sistema` (sim para os 7 da semente).

  **RN-06.3 · Status de sistema.** Os 7 da semente podem ser renomeados, ter a cor trocada e ter as transições de saída editadas. **Não podem ser excluídos.** O papel de cada um é fixo e não depende do nome:

  | Status | Pode desativar? | Transições de saída | Papel |
  |---|---|---|---|
  | `marcado` | Não | editáveis | Status inicial de todo agendamento novo. A RN-07 continua: remarcar um item confirmado o devolve a este status. |
  | `confirmado` | Não | editáveis | Destino dos itens quando um fechamento é anulado (RN-24) e status de criação da venda de produto (RN-56). |
  | `cancelado` | Não | fixa: só para o inicial (`marcado`) | Libera o horário (RN-02). Reativar volta ao inicial e passa de novo pela validação de conflito. |
  | `pago` | Não | nenhuma, não editável | Só o fechamento põe e só a anulação tira (RN-24). Nunca é destino de mudança manual. |
  | `espera`, `atrasado`, `iniciado` | Sim | editáveis | Nenhum papel especial. |

  **RN-06.4 · Status novos.** Criados pelo estabelecimento, sem papel especial: comportam-se como status ativo comum, ou seja, **ocupam o horário** (RN-02) e **contam como pendentes** (atendimento ainda não pago). Só podem ser **excluídos se nenhum item usa**; se algum item usa, só podem ser desativados.

  **RN-06.5 · Status desativado.** Some das opções de destino (seletor da comanda e edição de transições). Itens que já estão nele continuam exibindo o nome e a cor, e podem sair dele pelas transições que ele tem.

  **RN-06.6 · Validação ao salvar a configuração.** A gravação é recusada, com mensagem, se:
  - um destino de transição não existe ou está desativado;
  - algum status tem `pago` como destino;
  - algum status (exceto `pago` e o próprio `cancelado`) fica sem saída para `cancelado`;
  - o nome está vazio, tem mais de 24 caracteres ou repete o de outro status (comparação sem diferenciar maiúsculas e minúsculas e sem os espaços das pontas);
  - tentam excluir um status de sistema, desativar `marcado`, `confirmado` ou `cancelado`, ou excluir um status em uso.

  **RN-06.7 · Quem edita.** Só quem pode mexer nas Configurações do estabelecimento (permissão "Configurações do estabelecimento", `gestao_est`, RN-40 a RN-44). A alteração entra na auditoria.

  **Exemplos e casos de borda**
  - Válido: renomear `atrasado` para "Chegou atrasado" e trocar a cor. Itens antigos com esse status passam a mostrar o nome novo.
  - Válido: criar "Aguardando sinal", com saída para Confirmado e Cancelado, e incluí-lo como destino de Marcado. Um item nele bloqueia o horário do profissional.
  - Válido: tirar Atrasado das saídas de Iniciado. Iniciado continua com saída para Cancelado.
  - Inválido: tirar Cancelado das saídas de Em espera ("todo status precisa poder ser cancelado").
  - Inválido: pôr Pago como destino de Iniciado ("Pago só pelo fechamento").
  - Inválido: excluir "Aguardando sinal" com três itens nele. O app oferece desativar.
  - Borda: desativar `espera` com itens nele. Os itens continuam "Em espera" na comanda; o status some das opções dos outros.
  - Borda: restaurar um backup feito antes da versão com status editáveis. Sem lista no backup, vale a semente (RN-06.1).

- **RN-07** Alterar data, hora ou profissional de um item no status de papel `confirmado` volta o item ao status inicial (`marcado`), seja qual for o nome configurado (RN-06.3), e marca o lembrete como pendente. Em qualquer outro status, só o lembrete volta a pendente.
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
- **RN-24** Anular um fechamento estorna o caixa, as comissões e os movimentos de conta corrente gerados por ele, e devolve os itens do status `pago` para o status de papel `confirmado` (RN-06.3). Só o fechamento põe um item em `pago` e só a anulação o tira. Exige a permissão "Realizar e anular fechamentos" e registra quem e quando.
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

> **Planejado, depende do ADR-002** (`.documents/AGENDAS/adr/ADR-002`, proposto). Cobrança, renovação e bloqueio por inadimplência precisam de servidor, e a versão atual (v1.7.0) é só local. As regras abaixo descrevem o desenho do protótipo e não estão implementadas.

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

## 13. Decisão de 01/12/2026 (decidido pelo Celso)

- **RN-06 · ciclo de status:** "Os status devem ser editáveis em Configurações." A tabela do código vira a configuração padrão (RN-06.1) e o estabelecimento edita a lista dentro das regras RN-06.2 a RN-06.7. RN-07 e RN-24 passam a citar os papéis fixos. Arquitetura em `adr/ADR-008-status-configuraveis-no-cofre.md`. Implementação: RF-75, em desenvolvimento.
