---
tipo: adr
data: 2026-11-26
autor: Paulo (Tech Lead)
status: Aceito (retroativo; decisão do Celso de 22/10/2026)
---

# ADR-005: Escopo fechado nas telas do protótipo

**Data:** 2026-11-26 (registro retroativo)
**Autor:** Paulo
**Status:** Aceito (retroativo)
**Projeto:** Agenda genérica (Studio Agenda)

## Contexto

Os documentos de 22/10 listavam requisitos além das telas mapeadas (estoque, anamnese, recorrência, SMS). Sem limite, o produto crescia sem fim.

## Decisão (Celso, 22/10/2026)

As telas mapeadas no protótipo (34 + 4 de produtos) são o escopo completo. **O que não foi mapeado não será construído.** Ficam fora: pacotes, estoque, linhas, marcas e fornecedores, configurações gerais de produtos, anamnese, recorrência de agendamento, descontos pré-definidos, dados pessoais do usuário, vendas online, maquininha integrada e SMS/e-mail automático. A lista completa está em `01-regras-de-negocio.md` §11 e `02-requisitos-funcionais.md` §13.

## Consequências

- Positivas: escopo previsível; o produto ficou quase completo na v1.6 e na v1.7.
- Negativas: algumas regras antigas ainda contradizem o escopo (RN-08 e RF-09 de recorrência, RN-37 e RF-57 de SMS/e-mail, RF-27 com anamnese). Fechar essas contradições é decisão do Celso, listada em `DECISOES-PENDENTES.md`.
- Recursos que exigem rede (agendamento pelo cliente, lembrete automático) só voltam à mesa via ADR-002.
