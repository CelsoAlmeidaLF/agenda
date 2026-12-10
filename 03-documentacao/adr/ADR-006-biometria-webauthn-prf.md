---
tipo: adr
data: 2026-11-26
autor: Paulo (Tech Lead)
status: Aceito (retroativo; v1.4.0, 22/10/2026)
---

# ADR-006: Biometria por WebAuthn com extensão PRF

> **1.10.0:** a forma de criar a credencial mudou (não descobrível, só o aparelho, escolha explícita do Gerenciador de senhas): ver ADR-011.

**Data:** 2026-11-26 (registro retroativo)
**Autor:** Paulo
**Status:** Aceito (retroativo)
**Projeto:** Agenda genérica (Studio Agenda)

## Contexto

Digitar o PIN várias vezes ao dia no balcão é lento e expõe o PIN. Biometria que seja "só uma tela" (liberar a interface sem abrir a chave) não protegeria os dados cifrados (ADR-001).

## Decisão

- WebAuthn com a extensão **PRF**, na mesma base do kit de segurança do FINANC. Ao ativar, o aparelho cria uma passkey do profissional. A cada entrada, o aparelho confere a pessoa e libera um segredo de 32 bytes, que por HKDF-SHA256 vira uma chave que embrulha a mesma DEK. **É criptografia, não só uma tela.**
- Ativar exige o PIN. A biometria vale só no aparelho onde foi ativada e fica fora do backup.
- A biometria deixa de valer quando: o profissional a desativa; um gestor redefine o PIN dele; ele é inativado; alguém troca a chave dos dados.
- Sem suporte a PRF (navegador antigo, endereço IP), a opção aparece como indisponível e o PIN continua sendo o caminho.
- Adaptador opcional: `adapters/out/biometria-webauthn.js`. Sem ele, o app segue só com PIN (há teste unitário para isso).

## Alternativas consideradas

| Alternativa | Prós | Contras |
|---|---|---|
| WebAuthn só como "porta" da interface | funciona em mais aparelhos | não abre a chave; quem tiver o banco não precisa da digital |
| Guardar o PIN no aparelho para a biometria preencher | simples | PIN em claro ou quase; anula o ADR-001 |
| **WebAuthn PRF (escolhida)** | segredo só sai com a pessoa presente; nunca é salvo | exige navegador com PRF; no Android, Chrome atualizado com bloqueio de tela |

## Consequências

- Entrada rápida sem enfraquecer a cifragem.
- Suporte desigual entre navegadores e aparelhos, documentado em `SEGURANCA.md` §2.1.
