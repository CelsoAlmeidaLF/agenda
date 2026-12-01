---
tipo: adr
data: 2026-12-01
autor: Paulo (Tech Lead)
status: Aceito (decisão do Celso de 01/12/2026)
---

# ADR-008: Status dos itens como configuração do estabelecimento, guardada no cofre

**Data:** 2026-12-01
**Autor:** Paulo
**Status:** Aceito
**Projeto:** Agenda genérica (Studio Agenda)

> Numeração: o ADR-007 já existe em `.documents/AGENDAS/adr/` (ZION como instância configurada). Este é o 008 para não repetir número.

## Contexto

O ciclo de status do item (RN-06) estava fixo em código (`STATUS` e `TRANS` em `04-pwa/js/domain/agenda.js`) e a regra escrita não batia com ele desde a revisão de 22/10. Em 01/12/2026 o Celso decidiu: "Os status devem ser editáveis em Configurações". Cada salão passa a ter a sua lista.

Forças em jogo:
- o app é local-first, sem servidor (ADR-001): não há onde guardar configuração fora do aparelho;
- partes do sistema dependem de status específicos (fechamento põe `pago`, anulação volta a `confirmado`, `cancelado` libera horário, item novo nasce `marcado`);
- quem já usa o app não pode ver nada mudar sozinho.

## Decisão

1. A lista de status vira **dado de configuração do estabelecimento**, no mesmo registro cifrado do cofre que guarda horário e caixa. Vai no backup e volta na restauração. Nada de status em `localStorage` ou em claro.
2. O domínio passa a receber a lista como parâmetro (funções puras), em vez de ler constantes. `STATUS` e `TRANS` continuam no código só como **semente**: valem quando a configuração não tem lista (instalação nova, base antiga, backup antigo).
3. O comportamento depende do **id** do status de sistema, nunca do nome. Os 7 ids da semente são fixos e têm papéis (RN-06.3); status criados pelo salão são status ativos comuns.
4. As invariantes ficam no domínio e são checadas ao salvar a configuração e ao mudar o status de um item (RN-06.6): ninguém vai para `pago` manualmente, todo status (exceto `pago` e `cancelado`) tem saída para `cancelado`, destino precisa existir e estar ativo.
5. Editar exige a permissão `gestao_est` e gera registro de auditoria.

## Alternativas consideradas

| Alternativa | Prós | Contras |
|---|---|---|
| Manter fixo em código e só corrigir a tabela da RN-06 | zero risco, nada a migrar | contraria a decisão do Celso; cada salão pediria um release |
| Status totalmente livres, sem papéis fixos | máxima flexibilidade | fechamento, anulação, conflito de horário e venda de produto deixam de ter um status garantido; risco de travar comanda ou liberar horário errado |
| Guardar em `localStorage` ou arquivo de configuração | simples de ler | fora do cofre (dado do estabelecimento em claro) e fora do backup; contraria ADR-001 |
| **Lista no cofre, 7 status de sistema com papel fixo, semente no código (escolhida)** | atende a decisão; regras do fluxo financeiro continuam garantidas; compatível com bases e backups antigos | mais código e testes no domínio; a tela precisa explicar o que não pode ser alterado |

## Consequências

- Positivas: cada salão nomeia e organiza os status do seu jeito sem release; a RN-06 deixa de divergir do código, porque a semente é o próprio código.
- Negativas: todo ponto que hoje compara status por literal (`'cancelado'`, `'pago'`, `'confirmado'`, `'marcado'`, lista de pendentes em `consultas.js`) precisa ler da configuração ou usar o id de papel; um status novo esquecido fora dessas regras vira bug silencioso.
- Renomear muda o nome exibido também nos itens antigos (o item guarda o id, não o nome). Isso é intencional.
- Backup feito com a lista restaura a lista; backup antigo restaura com a semente.

## Critérios de revisão

- Pedido de status novo com papel especial (ex.: "não conta como pendente", "não ocupa horário").
- Decisão do ADR-002 (ponte ou servidor), se a configuração precisar ser compartilhada entre aparelhos.
