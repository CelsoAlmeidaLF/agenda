---
tipo: privacidade
data: 2026-12-09
autor: Paulo (Tech Lead)
status: vigente (v1.10.0); sem revisão jurídica
---

# Privacidade e LGPD — Agenda genérica (Studio Agenda)

Este texto explica, em linguagem simples, o que o app guarda, onde guarda, quem acessa e como apagar. Ele descreve só o que o app faz hoje (v1.10.0). A 1.8.0 acrescentou a configuração dos status dos agendamentos, que não é dado pessoal. A 1.9.x acrescentou: celular (obrigatório) e aniversário do cliente, celular e aniversário do profissional, importação de planilhas e contatos, histórico do fechamento do caixa e o **código de recuperação do PIN**. Tudo continua só no aparelho e cifrado.

> **Aviso:** este documento não passou por revisão jurídica. Onde ele cita a LGPD (Lei nº 13.709/2018), os trechos marcados **[interpretação]** são leitura do time técnico, não parecer de advogado. Antes de usar este texto com clientes, peça a revisão (fontes: Marly; validação: um advogado).

## 1. O que o app guarda

| Sobre | Dados |
|---|---|
| Clientes do salão | nome, celular, aniversário, e-mail, observações, favoritos, histórico de agendamentos, comandas, fechamentos e conta corrente |
| Equipe | nome, sigla, cor, área, celular, aniversário, folga e almoço, percentual de comissão (padrão e por serviço), permissões, conta corrente (comissões, gorjetas, recibos, adiantamentos) |
| Estabelecimento | nome, serviço principal, razão social, CNPJ, endereço, telefones, e-mail, horário |
| Operação | agenda, bloqueios, caixa do dia (com o histórico de fechamentos: quem fechou, quando, valor contado, diferença e motivo), produtos e serviços, e um registro de auditoria (quem fez o quê e quando) |

O **código de recuperação do PIN** (8 palavras) **não é guardado** em lugar nenhum: o app guarda só uma cópia da chave dos dados embrulhada por ele. Ele aparece uma vez, na tela e no PDF que o gestor imprime. Quem tiver o papel abre todos os dados; guarde longe do celular.

O app **não** guarda dado de cartão, não tira foto e não tem anamnese (ficha de saúde). Anamnese está fora do escopo.

## 2. Onde fica

- **Só no aparelho onde o app é usado**, no armazenamento do navegador (IndexedDB).
- **Cifrado:** o conteúdo de cada registro é cifrado com AES-256 e só abre com o PIN de um profissional cadastrado (ou com a biometria dele, se ativada). Detalhes técnicos em `SEGURANCA.md`.
- **O que fica legível sem o PIN:** o nome do estabelecimento e o nome, a sigla e a cor de cada profissional (aparecem na tela de entrada), além do tipo e da quantidade de registros. Nomes de clientes, telefones, valores e agenda ficam cifrados.
- **Nada vai para a internet.** O app não tem servidor, não envia dados para a Systekna nem para ninguém, e não tem propaganda, rastreamento nem telemetria. A única saída é o WhatsApp, quando alguém toca em "lembrete" ou "WhatsApp" e abre a conversa de propósito.
- **Backup:** é um arquivo que o próprio usuário baixa, cifrado com uma senha escolhida por ele. Onde esse arquivo é guardado (e-mail, nuvem, computador) é escolha e responsabilidade de quem baixou.

## 3. Quem acessa

| Quem | Acessa? |
|---|---|
| Profissionais com PIN no aparelho | Sim, conforme as permissões que o gestor definiu (por exemplo, alguém pode ver só os próprios clientes ou não ver contatos) |
| A Systekna (quem fez o app) | **Não.** Não recebe nenhum dado e não tem como abrir os dados do aparelho |
| Quem pegar o aparelho sem saber o PIN | Não vê os dados, mas consegue apagar tudo pelo navegador (limpar dados do site). Isso o app não consegue impedir |
| Quem tiver o código de recuperação (8 palavras, hash, QR ou PDF) | Abre todos os dados e redefine o PIN de um gestor. Por isso o código deve ficar impresso, em local seguro |
| Quem copiar o banco do aparelho | Só consegue abrir se descobrir um PIN ou o código de recuperação. Com PIN de 6 números, isso é possível com tempo e computador (ver `SEGURANCA.md`, risco residual) |

## 4. Quem é responsável

- **[interpretação]** Pela LGPD, o **salão ou estúdio** é o **controlador** dos dados dos seus clientes: é ele quem decide coletar e usar (art. 5º, VI). Como a Systekna não recebe, não guarda e não acessa nenhum dado, ela **não** atua como operadora (art. 5º, VII) no uso atual do app.
- Isso muda se um dia existir a "ponte" com servidor (ADR-002, ainda proposto). Nesse caso, a Systekna passaria a tratar parte dos dados e precisaria de termo de uso, política de privacidade e registro do tratamento.
- Cabe ao salão: informar os clientes de que guarda seus dados para agendar e cobrar; proteger o aparelho (bloqueio de tela); fazer e guardar os backups; e atender pedidos dos clientes (próxima seção).

## 5. Pedidos dos clientes do salão (direitos do titular)

A LGPD dá ao cliente o direito de saber quais dados o salão tem, corrigir e pedir a eliminação (art. 18). O que o app permite **hoje**:

| Pedido | Como fazer no app | Limite atual |
|---|---|---|
| Ver os dados | Abrir a ficha do cliente (visão geral, conta corrente, agendamentos, fechamentos) | Não há botão de exportar os dados de **um** cliente |
| Corrigir | Editar a ficha do cliente | — |
| Parar de usar | **Inativar** o cliente | Inativar não apaga: o histórico financeiro continua |
| Excluir de vez | **Excluir** o cliente (só quando ele **não tem histórico**; RN-65), em 2 toques, e fica na auditoria | Com histórico (agendamento, comanda, fechamento, lançamento), o app só oferece inativar |
| Anonimizar um cliente com histórico | **Não existe** no app | Requisito RNF-20, ainda não implementado (ver `DECISOES-PENDENTES.md`) |

**[interpretação]** Manter o histórico de valores pode ser justificado por obrigação legal ou para o exercício de direitos (art. 16 e art. 7º), mas isso deve ser confirmado na revisão jurídica.

## 6. Como apagar

- **Tudo do aparelho:** Configurações › Privacidade e segurança › Apagar dados. Também pela tela de entrada: "Esqueci o PIN" › digitar APAGAR TUDO. Não pode ser desfeito.
- **Pelo navegador:** limpar os dados do site ou desinstalar o app. O efeito é o mesmo.
- **Backups:** apagar o app não apaga os arquivos de backup já baixados. Eles precisam ser apagados à parte, onde foram guardados.

## 7. Referências

- Lei nº 13.709/2018 (LGPD), texto oficial: https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm (arts. 5º, 7º, 16 e 18).
- `SEGURANCA.md` (como os dados são protegidos) e `adr/ADR-001` (por que o app é local).
