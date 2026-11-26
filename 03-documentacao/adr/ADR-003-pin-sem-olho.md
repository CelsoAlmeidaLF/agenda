---
tipo: adr
data: 2026-11-26
autor: Paulo (Tech Lead)
status: Substituído em parte (26/11/2026, v1.7.0)
---

# ADR-003: Campo de PIN sem botão de mostrar e ocultar

**Data:** 2026-11-26 (registro retroativo)
**Autor:** Paulo
**Status:** Substituído em parte em 26/11/2026 pela v1.7.0 (campos com olho; teclado numérico da entrada segue sem)
**Projeto:** Agenda genérica (Studio Agenda)

## Contexto

O `AGENTS.md` (§3) exige um botão de olho (`eye` / `eye-off`) em todo campo de senha. Na revisão de 22/10/2026, o Celso decidiu **manter o PIN sem olho**: o PIN é digitado num teclado numérico próprio, e mostrar os dígitos no balcão do salão expõe o PIN a quem está ao lado.

## Decisão (22/10/2026)

O teclado de PIN fica sem olho, como exceção registrada ao `AGENTS.md`.

## Substituição (26/11/2026)

A análise de acessibilidade de 26/11 (U-05 e U-36) encontrou 8 campos `type=password` de PIN e senha sem o olho (troca de PIN, redefinição pelo gestor, backup e outros). Com a autorização do Celso para corrigir os achados, a v1.7.0 pôs o olho em todos esses campos (commit `be0a9de`), e o app voltou a cumprir o `AGENTS.md`. A entrada pelo **teclado numérico** (bolinhas, sem campo de texto) continua como era: os dígitos não aparecem, e a contagem é lida pelo leitor de tela ("3 de 6 dígitos").

## Consequências

- Positivas: conformidade com o `AGENTS.md` e acessibilidade.
- Negativas: nos campos com olho, alguém ao lado pode ver o PIN se a pessoa tocar no olho. O valor fica oculto por padrão.
