---
tipo: adr
data: 2026-12-01
autor: Paulo (Tech Lead)
status: Aceito (decisões do Celso de 01/12/2026; revisto no mesmo dia para status mais flexíveis)
---

# ADR-008: Status dos itens como configuração do estabelecimento, guardada no cofre

**Data:** 2026-12-01
**Autor:** Paulo
**Status:** Aceito
**Projeto:** Agenda genérica (Studio Agenda)

> Numeração: o ADR-007 já existe em `.documents/AGENDAS/adr/` (ZION como instância configurada). Este é o 008 para não repetir número.

## Contexto

O ciclo de status do item (RN-06) estava fixo em código (`STATUS` e `TRANS` em `04-pwa/js/domain/agenda.js`) e a regra escrita não batia com ele desde a revisão de 22/10. Em 01/12/2026 o Celso decidiu: "Os status devem ser editáveis em Configurações". Cada salão passa a ter a sua lista. No mesmo dia, o Celso pediu mais flexibilidade: transições livres, comportamento por flags editáveis e status inicial configurável.

Forças em jogo:
- o app é local-first, sem servidor (ADR-001): não há onde guardar configuração fora do aparelho;
- partes do sistema dependiam de status específicos por literal no código (fechamento põe `pago`, anulação volta a `confirmado`, `cancelado` libera horário, item novo nasce `marcado`, lembrete só para `marcado` e `confirmado`, lista fixa de pendentes);
- quem já usa o app não pode ver nada mudar sozinho.

## Decisão

1. A lista de status vira **dado de configuração do estabelecimento**, no mesmo registro cifrado do cofre que guarda horário e caixa. Vai no backup e volta na restauração. Nada de status em `localStorage` ou em claro.
2. O domínio passa a receber a lista como parâmetro (funções puras), em vez de ler constantes. `STATUS` e `TRANS` continuam no código só como **semente**: valem quando a configuração não tem lista (instalação nova, base antiga, backup antigo).
3. O comportamento é decidido por **flags do status**, nunca pelo id ou pelo nome: `ocupaHorario` (conflito de horário), `pendente` (pendências) e `lembrete` (lembretes por WhatsApp). A semente reproduz a v1.7.0. Só sobram dois ids com papel no código: `pago` (fechamento e anulação, todo travado) e `confirmado` (destino da anulação e da venda de produto).
4. O **status inicial** é um campo da configuração (padrão `marcado`; ativo e diferente de `pago`). Agendamento novo e a RN-07 usam esse campo.
5. As **transições são livres** entre status ativos. A única invariante de fluxo é `pago` fora de qualquer transição manual. Ir para um status que ocupa horário revalida o conflito. As travas restantes (não excluir os 7 de sistema; não desativar `marcado`, `confirmado`, `cancelado`, `pago` e o inicial) ficam no domínio e são checadas ao salvar a configuração (RN-06.8).
6. Editar exige a permissão `gestao_est` e gera registro de auditoria.

## Alternativas consideradas

| Alternativa | Prós | Contras |
|---|---|---|
| Manter fixo em código e só corrigir a tabela da RN-06 | zero risco, nada a migrar | contraria a decisão do Celso; cada salão pediria um release |
| Status com papéis fixos por id e transições amarradas (1ª redação de 01/12) | invariantes fortes (todo status cancelável, `cancelado` só volta ao inicial) | rígido demais para o salão; substituída no mesmo dia por decisão do Celso |
| Status totalmente livres, inclusive `pago` | máxima flexibilidade | fechamento e anulação deixam de ter um status garantido; risco de item pago editado à mão e de caixa inconsistente |
| Guardar em `localStorage` ou arquivo de configuração | simples de ler | fora do cofre (dado do estabelecimento em claro) e fora do backup; contraria ADR-001 |
| **Lista no cofre, comportamento por flags, só `pago` travado, semente no código (escolhida)** | atende as decisões; fluxo financeiro garantido; compatível com bases e backups antigos; código sem literais de status | o salão pode montar fluxos ruins (status sem saída, item iniciado que não se cancela); mais testes no domínio; a tela precisa explicar as flags |

## Consequências

- Positivas: cada salão nomeia e organiza os status do seu jeito sem release; a RN-06 deixa de divergir do código, porque a semente é o próprio código.
- Negativas: todo ponto que hoje compara status por literal (`'cancelado'`, `'marcado'`, a lista de pendentes em `consultas.js`, o filtro de lembretes da agenda) precisa passar a ler a flag ou o status inicial; um literal esquecido vira bug silencioso. Com transições livres, o app não impede fluxos ruins, e a responsabilidade passa a ser de quem configura.
- Renomear muda o nome exibido também nos itens antigos (o item guarda o id, não o nome). Isso é intencional.
- Backup feito com a lista restaura a lista; backup antigo restaura com a semente.

## Implementação

v1.8.0, 01/12/2026: domínio e casos de uso (commit `d4de8cc`, João) e tela Gestão › Estabelecimento › Status dos agendamentos, rota `#/status` (commit `93d7552`, Filipe).

## Critérios de revisão

- Pedido de comportamento que não caiba nas três flags (ex.: status que conta comissão, status que dispara cobrança).
- Decisão do ADR-002 (ponte ou servidor), se a configuração precisar ser compartilhada entre aparelhos.
