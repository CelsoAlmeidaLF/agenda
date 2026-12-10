---
tipo: adr
data: 2026-12-10
autor: Pedro (Cyber Security)
status: Aceito (implementado na 1.10.0; falta validar a biometria em aparelho Android real)
---

# ADR-011: PIN só no teclado da tela e biometria que pede só o aparelho

**Projeto:** Agenda genérica (Studio Agenda), v1.10.0. Pedido do Celso: "O PIN está fora do padrão utilizado! Eu como usuário quero configurar o PIN pela tela de PIN e não pelo teclado do celular. Eu também não quero usar outros aplicativos para configurar a biometria."

## Contexto

1. A entrada (login) e a recuperação do PIN (1.9.1) já usam o teclado numérico da tela (6 pontos, `pin-pad.js`). Mas criar, trocar e confirmar o PIN ainda usavam `<input type=password inputmode=numeric maxlength=6>`: o teclado do celular abria, o PIN passava por campo de formulário (autofill, gerenciador de senhas, histórico do teclado) e o visual fugia do padrão.
2. A ativação da biometria criava uma **passkey descobrível** (`residentKey: 'required'`), porque no Android o Chrome só entrega o PRF para passkeys do Gerenciador de senhas. Efeito: o Android abria o seletor de passkeys e pedia para salvar a chave no Gerenciador de senhas do Google ou em outro provedor (Samsung Pass, 1Password...).

## Decisão

### PIN (RN-76)
- **Nenhum fluxo digita PIN em `<input>`.** Criar, trocar, confirmar e redefinir PIN usam `pin-pad.js` / `pin-tela.js` em tela cheia (`tela-cheia.js`, cartão `.auth-card`): primeiro acesso, Meu PIN, PIN de profissional novo, redefinição pelo gestor, restaurar backup, gerar e remover o código de recuperação, trocar a chave dos dados, apagar tudo e ativar a biometria. Senhas de backup continuam campo de texto com olho (não são PIN).
- O `pinInput` foi **removido**. Guarda estática (`unit/pin-so-teclado-tela.test.mjs`) e e2e (`e2e_v1100_pin_cdp.py`) quebram se um campo de PIN voltar.
- **Mantido:** teclado físico no desktop sem vazar para o login de trás, `aria-live` com a contagem de dígitos, recusa de PIN fraco (sequência, repetido, lista de comuns) na primeira fase, limite de tentativas do cofre (`verifyPin`, `unlockEntry`: 5 livres e espera crescente), expiração por inatividade e descarte do PIN ao concluir, cancelar ou expirar (só vive em variável de closure).
- **Meu PIN:** PIN atual (conferido na hora por `conferirPin`, que conta tentativas) e depois escolher e repetir o novo. **PIN de profissional:** a tela cheia abre por cima da folha (folha e menu ficam `inert`); o PIN escolhido só é gravado ao tocar em Salvar.
- Reabrir o caixa não usa PIN (usa motivo), então não muda.

### Biometria (RN-76, SEGURANÇA §2.1)
- **Ativar:** `authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'discouraged', requireResidentKey: false, userVerification: 'required' }`, `hints: ['client-device']`, `attestation: 'none'`, `extensions.prf.eval`. Credencial **não descobrível**.
- **Usar:** `allowCredentials` com o id e `transports: ['internal']` (sem `hybrid`, que é o celular ao lado por QR Code), `hints: ['client-device']`, `userVerification: 'required'`.
- **Segurança mantida:** o segredo PRF vira, por HKDF, a chave que embrulha a DEK; só neste aparelho; o PIN continua valendo; o segredo é apagado da memória após o uso. Ativar exige o PIN (agora no teclado da tela).
- **Sem queda silenciosa.** Se o aparelho não entregar o PRF nesse modo (`prf.enabled === false` ou sem `results.first`), o adaptador falha com `codigo = 'sem-prf-no-aparelho'` **depois de uma única tentativa**. A tela então explica, em linguagem simples, o que o Android vai mostrar e a pessoa escolhe: "Usar o Gerenciador de senhas" (cria a passkey descobrível, como na 1.9.1) ou "Continuar só com o PIN". Nada de passkey é criada sem essa escolha.
- **Resíduo aceito no modo passkey:** uma passkey do Gerenciador de senhas sincroniza com a conta Google, então o segredo PRF fica derivável em outro aparelho da mesma conta. Isso só vale para quem tiver a conta **e** o conteúdo do IndexedDB deste aparelho (a DEK embrulhada não sai daqui nem vai no backup). É o comportamento da 1.9.1, agora opcional e explicado na tela.

## O que o navegador permite (e o que não dá para evitar no PWA)

Fontes consultadas em 10/12/2026:

| Fato | Fonte |
|---|---|
| Em Android 14 ou mais novo, passkeys no Chrome podem ser criadas e guardadas em qualquer gerenciador que a pessoa escolheu como provedor nas configurações do sistema (pode não valer em alguns OEM). O app não escolhe nem esconde o provedor. | Google for Developers, [Passkey support on Android and Chrome](https://developers.google.com/identity/passkeys/supported-environments) |
| Sem `residentKey` (padrão "discouraged"), o Android cria uma credencial **ligada ao aparelho e não descobrível, fora do Gerenciador de senhas do Google**; em um caso relatado, outro provedor (Samsung Pass) assumiu a criação. | Relato de desenvolvedor: [rainbow-me/rainbow PR 7868](https://github.com/rainbow-me/rainbow/pull/7868) (não é documentação oficial) |
| Para salvar passkey, "preferred" ou "required" em `residentKey` é o que garante a criação; o exemplo do Android usa `required`. | [Matt's Headroom, "Previewing Google's version of passkeys"](https://blog.millerti.me/2022/10/14/previewing-googles-version-of-passkeys/); [FIDO-dev, Details on Google's implementation of passkeys](https://groups.google.com/a/fidoalliance.org/g/fido-dev/c/nhpxExcofb8/m/pd_SAJsnAwAJ) |
| `hints` (inclusive `client-device`) são só dicas de interface: **não restringem** o autenticador nem são política de segurança. | [passkeys.dev, Client Hints](https://passkeys.dev/docs/advanced/client-hints/); [W3C WebAuthn Level 3](https://www.w3.org/TR/webauthn-3/) |
| "Todas as passkeys guardadas no Gerenciador de senhas do Google têm suporte a PRF" (Chrome, Edge, Samsung Internet); provedores de terceiros podem ser plataforma e **não** devolver PRF (Bitwarden, 29% de sucesso no Android no levantamento da Corbado). | [Corbado, Passkeys & WebAuthn PRF](https://www.corbado.com/blog/passkeys-prf-webauthn) |
| Alguns provedores de passkey no Android 14 podem não suportar PRF. | [blink-dev, Intent to Ship: WebAuthn PRF](https://groups.google.com/a/chromium.org/g/blink-dev/c/iTNOgLwD2bI) |
| A extensão `prf` não é específica de credencial descobrível na especificação, mas o suporte varia por plataforma (no Windows, só descobríveis). | [w3c/webauthn issue 1830](https://github.com/w3c/webauthn/issues/1830) |
| Em 2022 o Google disse que as credenciais não descobríveis "ficam intocadas" no lançamento de passkeys no Android. | [Adam Langley, public-webauthn-adoption, jun/2022](https://lists.w3.org/Archives/Public/public-webauthn-adoption/2022Jun/0001.html) |

**Não consegui confirmar por fonte nem testar** (não há aparelho Android aqui) se o Chrome Android atual entrega PRF para credencial **não descobrível** da plataforma. As fontes só afirmam PRF para passkeys do Gerenciador de senhas do Google. Por isso o desenho trata os dois resultados: se entregar, a ativação pede só a digital ou o rosto; se não entregar, a pessoa vê a explicação e escolhe. O e2e usa o autenticador virtual do Chrome (CDP, `hasPrf: true`) e prova o formato exato das opções, que a credencial criada não é residente e a entrada pelo transporte interno; ele **não** prova o comportamento do Android. **Pendência de validação:** testar em Android 14+ com o Chrome atual (e com Samsung Pass ativo como provedor).

**O que é inevitável no PWA:**
1. O Android decide a interface: se o provedor padrão do sistema assumir a criação (ex.: Samsung Pass, 1Password), a tela do provedor aparece; o app só pode pedir "este aparelho" por `hints` (não vinculante) e por `authenticatorAttachment: 'platform'`.
2. No modo "Gerenciador de senhas" o Android mostra o pedido de salvar a passkey. A tela do app avisa antes, em linguagem simples.
3. Um PWA não consegue aplicar biometria "pura" do Android (BiometricPrompt) sem WebAuthn; o APK nativo poderia (decisão de plataforma: hoje é PWA).

## Alternativas descartadas

- Manter `residentKey: 'required'` sempre: é o que o Celso rejeitou.
- Cair sozinho no modo passkey se o PRF faltar: criaria passkey no Gerenciador de senhas sem a pessoa saber. Descartado.
- Biometria sem PRF (só atalho de tela, como no ZION): o ZION usa credencial `discouraged` e valida a assinatura para só liberar a tranca; aqui a biometria **abre a chave dos dados** (RN, SEGURANÇA §2.1), então precisa do PRF. Trocar isso seria rebaixar a criptografia.

## Consequências

- Menos superfície: o PIN nunca passa por campo de formulário nem pelo teclado do sistema.
- Se o Chrome Android não entregar PRF para credencial não descobrível, a maioria dos aparelhos cairá na tela de escolha na ativação (e não mais direto no pedido de salvar passkey). Quem já tinha biometria ativa na 1.9.x continua entrando (a credencial antiga é descobrível; o `get` só exige o id).
