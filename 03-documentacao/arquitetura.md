---
tipo: arquitetura
data: 2026-12-09
autor: Paulo (Tech Lead)
status: vigente (retrato da v1.10.0)
---

# Arquitetura — Agenda genérica (Studio Agenda) v1.10.0

Retrato do código como ele é, em `04-pwa/`. O desenho-alvo de 22/10 continua em `04-regras-tecnicas.md` (RT-01); o que ainda não existe está marcado como planejado lá.

## Visão geral

PWA local-first, **sem servidor**: HTML, CSS e JavaScript em módulos ES, sem framework, sem build e sem dependências externas. Os dados ficam só no aparelho, cifrados no IndexedDB. O site estático é publicado no GitHub Pages (`celsoalmeidalf.github.io/agenda/`).

## Camadas (hexagonal)

```mermaid
flowchart TB
  subgraph Navegador
    HTML["index.html<br/>CSP em meta + antiframe.js"]
    SW["sw.js<br/>cache só do shell (prefixo studio-agenda-completo-)"]
  end

  subgraph IN["adapters/in/ui (adaptador de entrada)"]
    TELAS["telas/: auth, agenda, comanda, clientes,<br/>equipe, financeiro, gestao, produtos, status,<br/>configuracoes, recuperacao"]
    KIT["kit.js (roteador, componentes) · dom.js (DOM seguro h(), ícones SVG)<br/>campo-senha.js · base.js"]
  end

  MAIN["main.js<br/>raiz de composição: cria adaptadores, chama createApp,<br/>guarda de rotas, bloqueio por inatividade, instância única, SW"]

  subgraph APP["application"]
    CREATE["app.js: createApp(portas) → objeto congelado"]
    CASOS["casos/: consultas, sessao, gestao, agenda,<br/>financeiro, produtos, dados, status,<br/>exclusao, importacao, recuperacao"]
    PORTS["ports.js: Cofre, Biometria (opcional), Relogio, GeradorId"]
  end

  subgraph DOM["domain (puro)"]
    REGRAS["agenda, status, financeiro, estorno, cadastros,<br/>permissoes, equipe, pin, senha-backup, validacao,<br/>importacao, contatos-externos, esquema,<br/>recuperacao/ (código de 8 palavras)"]
  end

  SHARED["shared: money (centavos), datas, texto"]

  subgraph OUT["adapters/out (adaptadores de saída)"]
    COFRE["cofre-cifrado.js<br/>sessão + repositório cifrado"]
    WC["webcrypto.js<br/>PBKDF2, AES-GCM, HKDF"]
    IDB["indexeddb.js"]
    BIO["biometria-webauthn.js (PRF)"]
    PLAN["planilhas/ (xlsx, zip, csv próprios)<br/>contatos-celular.js"]
    PDF["pdf-recuperacao.js · qrcode-matriz.js<br/>leitor-recuperacao.js"]
    REL["relogio.js (relógio e ids)"]
  end

  HTML --> MAIN
  MAIN --> CREATE
  MAIN --> TELAS
  TELAS --> CREATE
  TELAS -. "só rótulos e visibilidade (T-16)" .-> REGRAS
  CREATE --> CASOS
  CASOS --> REGRAS
  CASOS --> PORTS
  REGRAS --> SHARED
  CASOS --> SHARED
  MAIN --> COFRE
  MAIN --> BIO
  MAIN --> PLAN
  MAIN --> PDF
  MAIN --> REL
  COFRE --> WC
  COFRE --> IDB
  PORTS -. "implementadas por" .-> COFRE
  PORTS -. .-> BIO
  PORTS -. .-> REL
```

## Regras de dependência

Conferidas por script (ver `04-pwa/README.md`):
- `domain` só importa `shared`;
- `application` importa `domain` e `shared`, nunca adaptadores;
- `adapters/out` não conhece a aplicação;
- `adapters/in` não importa `adapters/out`;
- só o `main.js` liga tudo. A aplicação montada não é exportada por nenhum módulo, então a sessão (com a chave dos dados) não fica ao alcance de um `import()` feito pelo console.

Dívida conhecida: as telas importam o domínio direto para rótulos e visibilidade (T-16). A segurança não é afetada, porque os casos de uso reaplicam a permissão.

## Fluxo de uma operação

Exemplo: fechar uma comanda.

1. A tela `comanda.js` chama `app.fechar(comandaId, {...})`.
2. O caso de uso em `application/casos/financeiro.js` checa a permissão (`need(...)`), valida os valores com o `domain` e monta os registros: `fech`, `item` (status Pago), `lanc` (caixa, cliente e comissões), `comanda` (fechada) e `audit`.
3. `R.commit([...])` grava tudo numa transação do IndexedDB, cada registro cifrado pelo `cofre-cifrado.js` (AES-256-GCM, IV aleatório, AAD = id). Ou grava tudo, ou nada (RNF-24).

## Dados e chaves

- **Registros:** um store com `tipo:uuid` como id e o conteúdo cifrado. Tipos e campos estão em `04-regras-tecnicas.md`, RT-06b.
- **Chaves:** a DEK é aleatória por estabelecimento. Cada profissional guarda uma cópia dela embrulhada pela KEK do próprio PIN (PBKDF2-SHA256, 600 mil iterações) e, opcionalmente, pela chave da biometria (WebAuthn PRF + HKDF). Desde a 1.9.0 há também o **envelope de recuperação** (`meta.recovery`): a DEK embrulhada por uma chave derivada do código de 8 palavras (SHA-256 das palavras, PBKDF2-SHA256 de 1 milhão de iterações, AES-256-GCM), sem guardar o código nem verificador (RN-75, ADR-010).
- **Backup v2:** envelope cifrado com uma senha própria (PBKDF2-SHA256, 1 milhão de iterações) com tudo dentro, inclusive as chaves por PIN e o envelope de recuperação.
- Detalhes e ameaças: `SEGURANCA.md`. Decisões: `adr/ADR-001`, `adr/ADR-006`, `adr/ADR-009` (esquema versionado e trava do caixa) e `adr/ADR-010` (recuperação do PIN).

## Fronteiras com o mundo de fora

| Saída | Situação |
|---|---|
| Rede | Nenhuma. CSP `connect-src 'self'`; o único endereço externo é o `https://wa.me/`, aberto por clique do usuário |
| Service worker | Guarda só o shell (lista `SHELL` em `sw.js`). Nunca toca nos dados. Só apaga caches com o próprio prefixo, porque a origem é dividida com outros apps |
| Outras abas | Instância única por `navigator.locks`; a segunda aba fica travada |
| Enquadramento | `antiframe.js`, porque o GitHub Pages não aceita `frame-ancestors` |
| Importação e PDF | Leitura de xlsx, zip, csv e vCard e geração do PDF de recuperação são código próprio, no navegador, sem dependência nova (RN-72, RN-75) |
| Homologação | `tools/publicar-hom.mjs` gera a cópia de `/hom/` com banco, trava, cache e título próprios |

## O que não existe (planejado)

Servidor, sincronização entre aparelhos, assinatura e cobrança, notificações automáticas. Todos dependem do ADR-002 ou de trabalho futuro. As migrações de esquema versionadas (T-13) existem desde a 1.9.0 (`domain/esquema.js`, RT-28, ADR-009). Ver `DECISOES-PENDENTES.md`.
