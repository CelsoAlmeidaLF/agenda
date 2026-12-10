# Studio Agenda — Segurança (v1.10.0; revisão de 26/11/2026 sobre a v1.7.0; atualizada em 10/12/2026 com a 1.10.0)

> v1.8.0: a lista de status fica cifrada no registro `est`, como o resto da configuração, e vai no backup. Editá-la exige a permissão `gestao.status`, que segue `gestao_est` (Configurações do estabelecimento), e gera auditoria. Sem mudança de criptografia, sessão ou PIN.

> **1.9.x (09/12/2026):** entrou a **recuperação do PIN por código de 8 palavras** (§2.2), a importação de planilhas (§4) e a trava do dia fechado no caixa (§5). A revisão de segurança da 1.9.0 (Pedro) não achou falha crítica nem alta; os achados e os abertos (A-01 a A-07) estão no `CHANGELOG.md`. A 1.9.1 só corrige achados menores de QA (comissão vazia, CSV em Windows-1252, histórico de fechamentos, PDF de recuperação e quebra de texto longo), sem mudar criptografia, sessão ou PIN.

## 1. Criptografia dos dados (em repouso)

| Item | Como é feito |
|---|---|
| Algoritmo dos dados | AES-256-GCM (Web Crypto API nativa do navegador). |
| Chave dos dados (DEK) | Aleatória, gerada na configuração, única por estabelecimento. Nunca é gravada em claro. |
| Chave do PIN (KEK) | Derivada do PIN com PBKDF2-SHA256, **600.000 iterações** e sal aleatório de 16 bytes por profissional. |
| Envelope | Cada profissional tem a sua cópia da DEK embrulhada com a própria KEK (store `keys`). |
| Verificação do PIN | Não existe hash de PIN salvo. PIN errado = falha de autenticação do AES-GCM ao abrir a DEK. |
| Registro | Cada registro é cifrado com IV aleatório de 12 bytes e o `id` (`tipo:uuid`) como dado autenticado (AAD). Trocar ou adulterar um registro é detectado ao decifrar e aparece em **Segurança › Registros com falha de integridade**. O tipo do registro é lido do `id` autenticado, nunca do campo em claro. |
| O que fica legível no banco | O tipo do registro (ex.: `cli`) e o id aleatório; em `keys`, nome, sigla e cor do profissional, mais sal, IV, custo do KDF e o contador de tentativas; em `meta`, o nome do estabelecimento (a tela de entrada o mostra). Desde a revisão de 26/11/2026 **não se grava mais** a data da última troca de PIN nem a de criação do cofre. Nomes de clientes, telefones, valores e agenda ficam cifrados. O que sobra em claro é risco residual (§8, item 7). |

## 2. PIN e sessão

- **PIN:** 6 números. São recusados números repetidos (111111), sequências (123456, 654321) e PINs muito comuns.
- **Bloqueio por tentativas:** depois de 5 erros, o acesso fica bloqueado por 30 s. O tempo dobra a cada novo erro, até 1 h. Durante o bloqueio, nem o PIN certo entra.
- **Bloqueio automático:** depois de 1 a 15 minutos sem uso (padrão: 5), configurável em Segurança. Bloquear apaga a chave e os dados da memória e recarrega a página.
- **Botão "Bloquear agora":** fica no menu.
- **Uma tentativa por vez:** o cofre não aceita duas verificações de PIN ao mesmo tempo, então o contador não é contornado com tentativas em paralelo.
- **Troca de PIN:** exige o PIN atual, e essa conferência conta tentativas como a entrada. Um gestor pode redefinir o PIN de outro profissional ou remover o acesso dele (ver §3).
- **Inativar um profissional apaga o acesso por PIN dele.** Para voltar, o gestor cria um PIN novo.
- **Troca da chave dos dados** (Segurança › Trocar a chave dos dados): depois de desligar alguém, recifra todos os registros com uma chave nova. Só quem fez a troca continua com acesso; os outros PINs são recriados pelo gestor. Cópias antigas do banco e backups antigos não abrem os dados novos.
- **Esqueci o PIN:** o PIN não é recuperável por si só (ele é a chave), mas há caminhos. **(1)** Outro gestor redefine o PIN. **(2)** O **código de recuperação de 8 palavras** (RN-75, ADR-010): quem tem as palavras (ou o hash SHA-256, o QR ou o PDF) redefine o PIN de **um gestor** e entra; usar o código o consome e mostra um novo (em tela cheia, sem rota e sem segredo em hash, storage ou histórico; câmera e memória limpas ao voltar, expirar ou bloquear). **(3)** Restaurar um backup (exige a **senha do backup**; backups antigos exigem o PIN da época). **(4)** Apagar tudo e começar do zero (é preciso digitar **APAGAR TUDO**). Com a sessão aberta, apagar e restaurar exigem também a permissão de segurança e o PIN de quem está logado (pedido numa tela cheia com o teclado da tela, desde a 1.10.0).

## 2.1 Biometria (digital ou rosto)

- **Como funciona:** WebAuthn com a extensão **PRF**, a mesma base do kit de segurança do FINANC. Ao ativar, o aparelho cria uma passkey do profissional. A cada entrada, o aparelho confere a pessoa e só então libera um segredo de 32 bytes, que vira por HKDF-SHA256 uma segunda chave. Essa chave abre a chave dos dados (DEK).
- **É criptografia, não só uma tela:** sem a digital, o segredo não sai do aparelho e os dados não abrem. O segredo nunca é salvo e é apagado da memória logo depois do uso.
- **Ativar exige o PIN** (conta tentativas como a entrada): quem pegar o aparelho desbloqueado não cadastra a própria digital. A ativação é por profissional e vale só neste aparelho.
- **Quando a biometria deixa de valer:**
  - quando o profissional a desativa;
  - quando um gestor redefine o PIN dele;
  - quando o profissional é inativado ou perde o acesso;
  - quando alguém usa **Trocar a chave dos dados**.

  Nesses casos, o app pede ao navegador para esquecer a passkey. Trocar o próprio PIN mantém a biometria.
- **Só o aparelho (1.10.0, ADR-011, RN-76):** a ativação cria uma credencial **não descobrível** (`residentKey: 'discouraged'`, `authenticatorAttachment: 'platform'`, `hints: ['client-device']`, `attestation: 'none'`) e a entrada usa `allowCredentials` com transporte `internal` (sem `hybrid`). O objetivo é o Android pedir só a digital ou o rosto, sem abrir o Gerenciador de senhas. `hints` são só dicas e o Android decide a interface (se o provedor padrão do sistema assumir a criação, a tela dele aparece). Se o aparelho não entregar o PRF assim, o app não cai sozinho: a tela explica o que o Android vai mostrar e a pessoa escolhe "Usar o Gerenciador de senhas" (passkey descobrível, como na 1.9.1) ou "Continuar só com o PIN". **No modo passkey o segredo PRF é derivável em outro aparelho da mesma conta Google**; só serve a quem tiver também o IndexedDB deste aparelho (a DEK embrulhada não sai daqui nem vai no backup). Fontes e a pendência de teste em Android real: ADR-011.
- **O PIN não tem campo (1.10.0):** todo fluxo de PIN (criar, trocar, redefinir, confirmar ações sensíveis, ativar a biometria) usa o teclado numérico da tela, em tela cheia: o PIN não passa por `<input>`, autofill nem teclado do sistema, e só vive numa variável da tela até concluir, cancelar ou expirar.
- **Fora do backup:** a passkey é deste aparelho. Num aparelho novo, a biometria é ativada de novo.
- **Sem PRF, sem biometria:** se o aparelho ou o navegador não oferece PRF (ou o endereço é um IP), a opção aparece como indisponível e o PIN continua sendo o caminho. No Android, use o Chrome atualizado com bloqueio de tela.
- **Testado:**
  - unitários com um autenticador falso: ativar, entrar, segredo errado, cancelamento, troca de PIN, PIN do gestor, desativação, backup e troca da chave;
  - e2e no Chrome com o autenticador virtual do CDP e PRF: ativar com PIN errado e com o certo, bloquear e entrar sem PIN.

## 2.2 Recuperação do PIN por código de 8 palavras (RN-75, ADR-010)

| Item | Como é feito |
|---|---|
| Código | 8 palavras da lista BIP-39 em português (88 bits), mostradas **uma vez**; só valem depois de conferir 3 palavras sorteadas. |
| Envelope | A DEK também fica embrulhada por uma chave derivada do código: SHA-256 das palavras, PBKDF2-SHA256 de **1.000.000 de iterações**, sal de 16 bytes e AES-256-GCM com os parâmetros como AAD. **Nem o código nem um verificador são gravados**: quem confere é o próprio GCM. Fica em `meta.recovery` e vai dentro do backup cifrado. |
| Quem gera | Só gestor (gere permissões), com o próprio PIN. Gerar de novo invalida o anterior; o gestor pode remover o código. |
| Quem usa | Quem tem o código redefine o PIN de **um gestor** (não de profissional comum) e entra. Usar **consome** o código e gera outro. Os PINs e biometrias dos outros não mudam; a biometria do gestor recuperado é desligada. |
| Tentativas | 5 livres, depois espera de 30 s dobrando até 1 h, contadas **antes** de derivar; nem o código certo entra durante a espera. Palavra fora da lista é erro de digitação e não conta. |
| Trocar a chave dos dados | Remove o código (ele guardava a chave antiga). |
| PDF | Gerado no navegador, com as palavras, o hash SHA-256, o QR e avisos. Quem tem as palavras abre **todos** os dados: guardar impresso, longe do celular. A tela não tem botão de copiar. |
| Auditoria | Gerar, remover e usar ficam registrados, sem o código. |

Risco residual: o código de 88 bits com 1 milhão de iterações é bem mais forte que o PIN de 6 números, mas quem o achar tem acesso total. Trate o papel como uma chave.

## 3. Autorização (permissões)

- As permissões são por profissional, com níveis por área: agenda, clientes, contas, caixa, relatórios, gestão e segurança.
- **A checagem fica nos casos de uso (`js/application/`)**, não só na tela. As consultas também filtram o que cada um vê: quem só vê os próprios atendimentos não abre a comanda de um colega nem vê os agendamentos dele na ficha do cliente.
- **A sessão não fica ao alcance do console.** A aplicação é montada por injeção de dependências em `main.js` e nenhum módulo exporta a instância com a chave. Importar os arquivos pelo console devolve só fábricas, e uma fábrica nova nasce bloqueada. (Testado no e2e.)
- **Sem escalada de privilégio:** quem gere a equipe mas não gere permissões não pode redefinir o PIN, remover o acesso nem editar o cadastro de alguém com mais acesso do que ele. Não é possível remover o acesso nem inativar o último gestor de permissões.
- **Campos fixos:** a tela do estabelecimento só grava os campos dela. A numeração dos fechamentos e o tempo de bloqueio automático (esse com permissão de segurança) não mudam por ali.
- **Validação nos casos de uso** (RT-20): PIN, datas, horas, formas de pagamento, tipos de lançamento, gorjeta, valores em centavos e celular são conferidos mesmo sem a tela.
- Sem a permissão de contatos, o profissional não vê telefone, e-mail nem os botões de WhatsApp e ligação.
- O sistema impede remover o último gestor de permissões e impede que alguém inative a si mesmo.

## 4. Proteções do navegador

- **Content-Security-Policy** (no `index.html`): `default-src 'self'`, sem scripts inline, sem `eval`, sem conexões externas (`connect-src 'self'`), `object-src 'none'`, `base-uri 'none'` e `form-action 'none'`.
- **Sem `innerHTML`:** toda a interface é montada com `textContent` e atributos (`h` de `04-pwa/js/adapters/in/ui/dom.js`). Nenhum dado digitado vira HTML, o que impede XSS.
- **Sem dependências externas:** nenhuma biblioteca de terceiros, nenhuma fonte ou CDN, então não há risco de cadeia de suprimentos.
- **`referrer: no-referrer`.** Links de WhatsApp abrem com `rel="noopener noreferrer"`.
- **Contexto seguro obrigatório:** fora de HTTPS ou localhost o app não abre.
- **Service worker:** guarda em cache apenas os arquivos do app. Os dados nunca passam por ele.
- **Importação de planilhas (RN-72):** xlsx, zip, csv e vCard são lidos por código próprio, no navegador, com limites (10 MB por arquivo, 50 mil linhas, 40 MB no total do zip, teto de 256 colunas), recusa de XML com `DOCTYPE`/`ENTITY`, neutralização de fórmulas (`=`, `+`, `-`, `@`) e remoção de caracteres de controle e de inversão de texto. A codificação do CSV é detectada (UTF-8 estrito, senão Windows-1252). Nada grava antes da confirmação na prévia.
- **Uma aba por vez:** a trava do navegador (`navigator.locks`) impede duas abas abertas ao mesmo tempo, que poderiam gravar uma por cima da outra (ex.: números de fechamento repetidos).

## 5. Integridade financeira

- Dinheiro é guardado em **centavos inteiros**; não há ponto flutuante em valores.
- **Fechamento atômico:** fechamento, pagamentos, caixa, comissões, gorjeta, numeração e auditoria são gravados em uma única transação do IndexedDB. Ou grava tudo, ou nada.
- Nada é apagado no financeiro: anular um fechamento gera lançamentos de **estorno**; o estorno parcial também (RN-71).
- **Dia fechado trava (RN-70):** com o caixa do dia fechado não entram lançamento, pagamento, fechamento de comanda, anulação nem estorno. Só um gestor reabre, com motivo, e tudo fica na auditoria. Desde a 1.9.1 cada fechamento do dia (valor contado, diferença, motivo, autor, data e hora) fica num histórico, e o motivo da diferença também vai para a auditoria.
- Operações de dinheiro passam por uma fila única, para que um duplo toque não leia o mesmo saldo duas vezes (S-190-05).
- **Auditoria** de todas as ações relevantes, com autor e data/hora: login de configuração, agendamentos, status, fechamentos, anulações, lançamentos, preços, permissões, PINs e backup.

## 6. Backup

- **Senha própria do backup (formato v2).** Ao exportar, a pessoa define uma senha de **no mínimo 12 caracteres** (uma frase com 4 palavras serve), digitada duas vezes, com o botão de olho para conferir. São recusadas senhas só numéricas, com poucos caracteres diferentes ou muito comuns. **Sem a senha o arquivo não abre e não existe recuperação**; a tela avisa isso. O PIN de 6 números **não** protege mais o arquivo.
- **Como é cifrado:** senha (normalizada em NFKC) → PBKDF2-SHA256 com **1.000.000 de iterações** e sal aleatório de 16 bytes → AES-256-GCM com IV aleatório de 12 bytes. Os parâmetros do KDF entram como dado autenticado (AAD): alterar sal ou custo no arquivo impede a abertura. Dentro do envelope vão os metadados, os registros (já cifrados com a DEK), as chaves por PIN da equipe e a DEK. Em claro no arquivo ficam só `formato`, `v`, data da geração, algoritmo, custo e sal. Nome do estabelecimento, nomes da equipe e tipos de registro **não** aparecem.
- **Formato antigo (v1, até a 1.6.2):** continua sendo **importado**, pedindo o PIN de um profissional da época, mas a tela avisa que é o formato antigo. Não é mais gerado. Um arquivo v1 já exportado continua com a proteção fraca do PIN: quem tem um deve exportar de novo com senha e apagar o antigo.
- Custo aceito na importação: 100 mil a 5 milhões de iterações; fora disso o arquivo é recusado antes de gastar CPU (evita travar o aparelho com um arquivo forjado).
- Antes de substituir, todos os registros do backup são verificados. Se algum estiver adulterado ou corrompido, a restauração é recusada. A substituição acontece numa única transação.
- **Restaurar na tela de bloqueio** ("Esqueci o PIN") só com a senha do backup (ou o PIN da época, no formato antigo). Não há atalho.
- Guarde o arquivo e a senha em lugares separados, fora do aparelho. Restaurar **substitui** os dados atuais.

## 7. Cabeçalhos do servidor e anti-enquadramento

**No GitHub Pages não é possível definir cabeçalhos HTTP.** Vale só a CSP em `<meta>` do `index.html`, que **não** aceita `frame-ancestors`, `X-Frame-Options` nem `sandbox`. Para não deixar a tela de PIN e os botões de apagar/restaurar enquadráveis por outro site (clickjacking), o `js/antiframe.js` (script externo, compatível com a CSP) esconde a página se ela estiver dentro de um frame e tenta sair dele. É uma mitigação, não um cabeçalho: HSTS, `X-Content-Type-Options`, `Permissions-Policy` e COOP **não existem** nesse hospedamento.

Se o app for publicado atrás de um servidor que permita cabeçalhos (Cloudflare, Netlify com `_headers`, Nginx), use:

```
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
Strict-Transport-Security: max-age=31536000; includeSubDomains
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()
Cross-Origin-Opener-Policy: same-origin
```

## 8. Limites conhecidos (seja transparente com o cliente)

1. **PIN de 6 números é curto, e isso foi medido.** Há 10^6 PINs possíveis. Medição nesta revisão (Node 20, OpenSSL, 1 núcleo de CPU): uma derivação PBKDF2-SHA256 de 600 mil iterações leva cerca de 115 ms e uma de 1 milhão, cerca de 187 ms; ou seja, uma CPU de 1 núcleo testa uns 9 PINs por segundo e esgotaria os 10^6 em ~1,3 dia, 16 núcleos em ~2 horas. Em GPU o número é muito maior: **estimativa (não medida aqui, hashcat não foi executado)**: a ordem de grandeza é de dezenas de milhares de tentativas por segundo por GPU de consumo (a partir da taxa publicada de SHA-256 dividida pelas 1,2 milhão de compressões de 600 mil iterações HMAC), o que esgota os 10^6 PINs em **cerca de 1 a 2 minutos**. Portanto "lento, mas não impossível" subestimava: com acesso offline a uma cópia do banco, o PIN protege pouco. Por isso o **backup, que é o arquivo que sai do aparelho, passou a ter senha própria longa** (§6). Para a cópia do banco no próprio aparelho, valem a senha/biometria do aparelho e a biometria do app (a chave PRF não depende do PIN). Quanto mais profissionais com PIN, mais alvos: o PIN mais fraco abre a chave dos dados de todos. Evolução natural: KDF resistente a GPU (Argon2id local) ou chave em hardware (WebAuthn/Android Keystore).
2. **O contador de tentativas fica no próprio aparelho.** Ele protege contra quem usa o app, não contra quem manipula o banco diretamente (ver item 1).
3. **Quem tem um PIN tem a chave dos dados.** As permissões valem para o uso pelo app e não podem ser contornadas importando os módulos pelo console. Mas uma pessoa com PIN e conhecimento técnico pode reescrever a decifragem fora do app e ler tudo. Por isso: dê PIN só para quem precisa e, ao desligar alguém, use **Trocar a chave dos dados**.
4. **Dados só neste aparelho.** Não há sincronização entre aparelhos nesta versão. Faça backups regulares. Sincronização em nuvem é **planejada e depende de decisão** (ADR-002, proposto, em `.documents/AGENDAS/adr/`); até lá, não existe.
5. **O navegador pode limpar os dados** se faltar espaço e o armazenamento não estiver como persistente. Instale o app na tela inicial e confirme o status em **Segurança › Armazenamento persistente**.
6. **Memória:** o JavaScript não permite zerar memória de verdade. Por isso, o bloqueio recarrega a página para descartar os dados.
7. **Dados em claro no IndexedDB e origem compartilhada (S-10).** Ficam legíveis no banco: tipo e id dos registros (a quantidade de clientes, agendamentos etc. é inferível), nome/sigla/cor da equipe e o nome do estabelecimento (necessários para a tela de entrada antes do PIN), o id da passkey e o sal da biometria. O app roda em `celsoalmeidalf.github.io`, origem compartilhada com outros apps do mesmo usuário do GitHub: IndexedDB, caches e escopo de passkeys são comuns. Um XSS em **qualquer** app dessa origem pode apagar ou sobrescrever o banco `studio-agenda`, ler esses metadados e induzir um pedido de biometria que pareça deste app (só decifra se a pessoa aprovar). A CSP deste app não protege contra isso. A correção estrutural é publicar o app em origem própria (domínio ou subdomínio); a decisão de **manter a origem** foi do Celso, então o risco fica aceito e depende de manter todos os apps da origem livres de XSS. Mitigações aplicadas: backup sem metadados em claro (§6), remoção das datas de PIN e de criação do cofre do banco, limite de custo do KDF na importação.
8. **Apagar e restaurar na tela de bloqueio.** Quem tem o aparelho e abre o navegador consegue apagar os dados do site de qualquer jeito (limpar dados do navegador); o app não pode impedir isso. O app exige a frase APAGAR TUDO (evita toque acidental) e, para restaurar, a senha do backup. Em ambos os casos, **backup recente e fora do aparelho é a única defesa contra perda**.
9. **Passkey sincronizada.** No Android, a passkey fica no Gerenciador de Senhas do Google (`residentKey: required`) e o segredo PRF pode ser sincronizado com a conta Google, o que desloca parte da confiança para essa conta.
