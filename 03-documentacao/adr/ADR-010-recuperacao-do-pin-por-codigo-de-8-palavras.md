---
tipo: adr
data: 2026-12-09
autor: Pedro (Cyber Security)
status: Aceito (implementado na 1.9.0)
---

# ADR-010: Recuperação do PIN por código de 8 palavras (envelope de chaves)

**Projeto:** Agenda genérica (Studio Agenda), v1.9.0. Inspirado na SPEC-002 do ZION (0.15 a 0.17).

## Contexto

Aqui o PIN de cada profissional **abre a cifra dos dados** (PIN, PBKDF2, KEK, DEK). Esquecer o PIN do último gestor significava perder tudo, salvo backup. No ZION o PIN é só trava de tela; na genérica a recuperação precisa devolver **a chave**, não só trocar um verificador.

## Decisão

1. **Envelope:** a DEK é embrulhada, além de pelo PIN de cada profissional, por uma chave derivada do código: `segredo = SHA-256(8 palavras canônicas)`, `KEK_rec = PBKDF2-SHA256(segredo, salt 16 B, 1.000.000 iterações)`, AES-256-GCM com os parâmetros do KDF como AAD. Guardado em `meta.recovery` (`adapters/out/cofre-cifrado.js`, `webcrypto.js`). **Não há verificador separado:** a autenticação do GCM é a verificação; nada do código fica gravado.
2. **Um código por estabelecimento,** gerado só por gestor (`gestao.perm`) com o PIN; é uma chave-mestra (abre todos os dados), então não existe "código por profissional". O código só entra em vigor depois da conferência de 3 palavras.
3. **Quem usa:** quem tiver o código redefine o PIN de **um gestor** (alvo validado depois de abrir a DEK). Profissional comum continua com a redefinição pelo gestor.
4. **Outros PINs:** intactos. A DEK não muda na recuperação, então PINs e (quando existem) biometrias dos demais seguem valendo. Suspeita de vazamento do código ou do papel: gerar outro (invalida o anterior) e, se a chave já pode ter sido copiada, "Trocar a chave dos dados", que **remove** o envelope (guardava a DEK antiga).
5. **Consumo e regeneração:** usar o código o consome; PIN novo e envelope do código novo gravam na mesma transação. Gerar de novo substitui o envelope (o anterior deixa de abrir na hora).
6. **Tentativas:** 5 livres, depois 30 s dobrando até 1 h, contadas e gravadas **antes** de derivar (fechar a aba no meio não zera), `meta.recovery.fails/until`.
7. **Migração:** sem mudança de esquema nem de versão do IndexedDB. Sem `meta.recovery` = "sem código"; gestor vê lembrete (`est.recuperacaoEm` vazio). O envelope viaja no backup cifrado e é descartado, sem erro, se ilegível.
8. **Entradas aceitas:** 8 palavras (acento, caixa e prefixo de 4 letras), hash SHA-256 (64 hex, equivalente ao segredo), texto do QR (`STUDIOREC1:`), PDF ou foto do QR. PDF gerado localmente (palavras, hash, QR, avisos); sem botão de copiar; sem armazenamento do código.
9. **Interface em tela cheia, sem rota (1.9.1):** tudo o que mostra ou pede segredo (gerar, conferir, usar o código, "Anote o código novo") roda numa tela cheia (`tela-cheia.js`) no cartão da tela do PIN, como o `#recScr` do ZION (ZA-SEC-01). `role=dialog`, `aria-modal`, fundo `#app` `inert`, foco no título (ou no campo da etapa) e armadilha de Tab; **sem rota**: nada em `location.hash`, storage ou histórico (a única entrada de histórico tem só uma marca booleana, na mesma URL). Esc e o Voltar do aparelho (`popstate`) executam o "Voltar" da etapa; etapas sem Voltar (as que mostram o código) os ignoram, e o clique fora não existe. Nenhuma etapa é recriada a partir do histórico: elas só existem na memória da tela. Ao voltar, trocar de rota (`hashchange`), `pagehide`, expirar (5 min; 15 min em "Anote o código novo", que então bloqueia o app) ou bloquear (recarrega a página), a tela zera campos e código, encerra a câmera (também ao ir para segundo plano) e cancela o código pendente. O PIN novo e o PIN atual usam o teclado numérico da tela do PIN, e o PIN só vive numa variável local. Rejeitado: sheet (bottom sheet) por cima do teclado do PIN, por misturar o fundo com o segredo e abrir foco e teclado do celular fora de controle.

## Consequências e limites

- Quem tem o papel tem **todos os dados**: o aviso está na tela, no PDF e na RN-75. Não há como recuperar um código perdido.
- 88 bits com PBKDF2 de 1 milhão: inviável de quebrar mesmo com cópia do banco, **mais forte que o PIN de 6 dígitos**, cuja cifra offline já é o elo mais fraco (achado informativo da revisão; ver CHANGELOG).
- Mesma origem em hom e produção: prefixo do banco isola por engano, não por segurança (ver `tools/publicar-hom.mjs`).
- Não há WebAuthn/biometria como via de recuperação (decisão consciente: a digital já abre o app, mas trocar PIN ficaria aberto a qualquer digital cadastrada).
