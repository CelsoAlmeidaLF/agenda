---
tipo: adr
data: 2026-11-26
autor: Paulo (Tech Lead)
status: Aceito (retroativo; decisão do Celso de 22/10/2026)
---

# ADR-004: Visual próprio (template Studio Claro) em vez do design system canônico

**Data:** 2026-11-26 (registro retroativo)
**Autor:** Paulo
**Status:** Aceito (retroativo)
**Projeto:** Agenda genérica (Studio Agenda)

## Contexto

O `AGENTS.md` (§2) define o design system canônico: fundo escuro `#0E1210`, Space Grotesk e IBM Plex Mono, acento verde `#6FCF97`. A agenda nasceu do protótipo de telas (`02-prototipo-telas/`, padrão claro com marca rosa `#c2255c`), feito para salões e estúdios de beleza.

## Decisão (Celso, 22/10/2026)

O app usa o template **Studio Claro**, mantido em `FINANC/.designers/templates/studio-claro/`, com SCSS, vitrine, guia e `starter/`. O `04-pwa/css/app.css` é gerado de lá e conferido por `npm run check`. Os ícones continuam SVG no padrão Lucide, como pede o `AGENTS.md` §1.

## Alternativas consideradas

| Alternativa | Prós | Contras |
|---|---|---|
| Design system canônico (escuro, verde) | consistência com FINANC e BarGestão | estética de painel financeiro, longe do público de salão e do protótipo aprovado |
| **Studio Claro (escolhida)** | segue o protótipo; público de beleza; template reaproveitável | segunda linha visual para manter no workspace |

## Consequências

- O app não usa os tokens do `AGENTS.md` §2. Essa é uma exceção registrada, não um descuido.
- Mudança de visual se faz no template e depois é copiada para `css/app.css`, subindo a versão do cache (`04-pwa/README.md`, Visual).
