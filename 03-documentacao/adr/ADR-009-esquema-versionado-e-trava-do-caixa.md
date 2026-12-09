---
tipo: adr
data: 2026-12-09
autor: Joao (Dev Pleno)
status: Proposto (revisão do Pedro e do Paulo pendente)
---

# ADR-009: Esquema de dados versionado e trava do caixa fechado

**Data:** 2026-12-09
**Projeto:** Agenda genérica (Studio Agenda), v1.9.0

## Contexto

A paridade com o ZION (decisões do Celso de 09/12/2026) muda regras que atingem dados já gravados: "Quem executa" vazio deixa de significar "todos", categoria passa a ser obrigatória e o dia com caixa fechado deixa de aceitar movimento. Até a 1.8.0 não havia versão de esquema (achado T-13).

## Decisão

1. **`est.esquema`** guarda a versão do esquema (ausente = 1; atual = 2). `domain/esquema.js` tem a migração pura (`migrarV1paraV2`); `casos/sessao.js` a executa depois de `entrar` e `entrarComBiometria`, numa transação, de forma idempotente. Backup de esquema mais novo que o do app é recusado na restauração.
2. **Esquema 2:** categoria vazia vira "Geral"; serviço com `profs` vazio recebe os profissionais ativos que atendem (para continuar agendável); cria `usoDesde` e `backupLembrete`. Nada é apagado.
3. **Trava do caixa:** `cx.fechado` (quem, quando, esperado por forma, contado, diferença, motivo) e `cx.reaberturas`. O auxiliar `exigeDiaAberto(data)` é chamado em todo caminho que grava movimento datado: lançamento no caixa, crédito e débito de cliente, conta do profissional, fechamento de comanda, anulação (data de hoje) e estorno (data de hoje).
4. **Estorno parcial** é um registro dentro do fechamento (`fech.estornos[]`), com os lançamentos de caixa e de comissão ligados por `estornoId` e `origem`. A anulação total fica bloqueada depois de estorno parcial.

## Consequências

- Profissional criado **depois** da migração não entra sozinho nos serviços que eram "todos". É o preço de "vazio = ninguém".
- Dados antigos fora das regras novas (nome repetido de serviço, preço 0, cliente sem celular) abrem; a regra só é cobrada ao editar.
- Reabrir é o único caminho para mexer num dia fechado; fica auditado.
- Pedro revisa: migração, exclusões e trava do caixa.
