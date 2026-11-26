---
tipo: adr
data: 2026-11-26
autor: Paulo (Tech Lead)
status: Aceito (retroativo; decisão aplicada desde a v1.1.0, 22/10/2026)
---

# ADR-001: Local-first, sem servidor, com IndexedDB cifrado por PIN

**Data:** 2026-11-26 (registro retroativo)
**Autor:** Paulo
**Status:** Aceito (retroativo)
**Projeto:** Agenda genérica (Studio Agenda)

> ADR retroativo: registra uma decisão que já está no código desde a v1.1.0. Não decide nada novo.

## Contexto

O MVP (`01-mvp/agenda-studio.html`) gravava tudo em claro no `localStorage`, dividido com outros apps da mesma origem e limitado a cerca de 5 MB. O produto guarda dados pessoais de clientes de salão (nome, celular, e-mail, observações) e dinheiro (caixa, comissões). A diretriz do workspace (`AGENTS.md` §4) é "Zero-Knowledge Local-First".

## Decisão

1. **Sem servidor:** o app é um site estático, e os dados ficam só no aparelho.
2. **IndexedDB** como armazenamento, atrás da porta `Cofre` (`application/ports.js`), implementada por `adapters/out/cofre-cifrado.js` + `indexeddb.js`.
3. **Envelope de chaves:** a DEK (AES-256-GCM) é aleatória por estabelecimento e nunca é gravada em claro. Cada profissional tem a sua cópia embrulhada por uma KEK derivada do PIN (PBKDF2-SHA256, 600.000 iterações, sal de 16 bytes). A DEK é `extractable` de propósito, para poder ser embrulhada para cada profissional.
4. **Por registro:** AES-256-GCM, IV aleatório de 12 bytes, e o id `tipo:uuid` como AAD. O tipo é lido do id autenticado, nunca de um campo em claro.
5. Gravação atômica (`commit` numa transação) e `navigator.storage.persist()`.

## Alternativas consideradas

| Alternativa | Prós | Contras |
|---|---|---|
| `localStorage` em claro (MVP) | simples | cerca de 5 MB dividido com a origem; legível por qualquer página da origem; sem transação |
| Servidor (Firestore ou API) | multi-aparelho | contraria o `AGENTS.md`; operador de dados na LGPD; custo. Hoje é o ADR-002, ainda proposto |
| Chave presa ao aparelho (`extractable: false`, "selo") | cópia do banco inútil fora do navegador | impede embrulhar a mesma DEK para vários profissionais e impede o backup portátil |
| **IndexedDB + DEK/KEK por PIN (escolhida)** | cifrado em repouso; vários profissionais; backup portátil; sem servidor | a força depende do PIN de 6 dígitos: cópia do banco permite força bruta fora do aparelho (ver `SEGURANCA.md`) |

## Consequências

- Positivas: nenhum dado sai do aparelho; o salão é o único controlador (LGPD); zero custo de operação.
- Negativas: sem sincronização entre aparelhos; perda do aparelho sem backup é perda total; força bruta offline do PIN se alguém copiar o banco.
- Mitigações aplicadas depois: backup com senha própria (CHANGELOG 1.7.0, S-08) e troca da chave dos dados.

## Critérios de revisão

- Decisão do ADR-002 (ponte ou servidor).
- Necessidade de migração de esquema (T-13).
