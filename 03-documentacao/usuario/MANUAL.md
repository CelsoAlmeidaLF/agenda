---
tipo: manual-do-usuario
data: 2026-12-09
autor: Paulo (Tech Lead)
status: vigente (v1.10.0)
---

# Manual do Studio Agenda

Para quem usa o app no dia a dia do salão ou estúdio. Endereço: **https://celsoalmeidalf.github.io/agenda/**

> **Importante:** os dados ficam **só no aparelho** onde o app é usado. Se o aparelho quebrar ou for trocado, só um **backup** traz tudo de volta. Leia a parte 4.

---

## 1. Instalar

O app é um site que vira aplicativo (PWA). Não precisa de loja.

- **Android (Chrome):** abra o endereço, toque no menu de três pontos e depois em **Instalar app** (ou "Adicionar à tela inicial"). Use o Chrome atualizado; a biometria precisa dele e do bloqueio de tela ligado.
- **iPhone (Safari):** abra o endereço, toque em **Compartilhar** e depois em **Adicionar à Tela de Início**. Use sempre pelo ícone. O Safari pode apagar dados de sites que ficam muitos dias sem uso.
- **Computador (Chrome ou Edge):** abra o endereço e clique no ícone de instalar, na barra de endereço.

Depois de instalar, entre em **Configurações › Segurança › Bloqueio, backup e dados** e ative o **Armazenamento persistente**. Isso pede ao navegador para não apagar os dados quando faltar espaço.

**Atualizações** chegam sozinhas, na próxima abertura com internet. Os dados não são apagados. O app funciona sem internet depois da primeira abertura.

Use **um aparelho só** para o estabelecimento (o do balcão ou o do dono). O app não sincroniza entre aparelhos.

---

## 2. Primeiro acesso

1. Informe o nome do estabelecimento e o seu nome, e crie um **PIN de 6 números**. PINs fáceis (111111, 123456) são recusados.
2. Se quiser treinar, marque **Incluir equipe, serviços e clientes de exemplo**. Não marque se for usar com dados reais.
3. Entre com o PIN.
4. Em **Gestão**, cadastre: horário de funcionamento, serviços (com preço e duração), profissionais e, para cada um, o PIN e as permissões.

**Guarde o PIN.** Ele não pode ser recuperado sozinho, mas o gestor pode gerar um **código de recuperação de 8 palavras** (veja "Esqueci o PIN", na parte 5).

---

## 3. Uso diário

### Entrar e sair
- Escolha o seu nome e digite o PIN, ou use a **digital ou o rosto**, se você ativou em **Configurações › Meu PIN e biometria**.
- O app **bloqueia sozinho** depois de alguns minutos sem uso (padrão: 5), com um aviso 30 segundos antes e o botão **Continuar**. Para bloquear na hora, use **Bloquear agora**, no menu.
- Depois de 5 PINs errados, o acesso trava por um tempo que vai aumentando.

### Agenda
- A agenda do dia mostra uma coluna por profissional. Toque num horário livre ou em **Novo horário**, na coluna do profissional.
- Busque o cliente pelo nome ou celular, ou crie um novo ou siga como avulso. Escolha o serviço e salve.
- O app não deixa marcar por cima de outro atendimento do mesmo profissional, fora do horário de funcionamento ou num bloqueio (almoço, ausência).
- Um horário que já passou só é aceito com confirmação.
- **Lembretes por WhatsApp:** abre o WhatsApp com a mensagem pronta para cada cliente do dia que está na tela (abra a agenda de amanhã para avisar os de amanhã). Você envia e o app marca como avisado.

### Comanda, fechamento e pagamento
- A comanda junta tudo do cliente no dia. Nela você muda o status (de fábrica: Marcado, Confirmado, Em espera, Iniciado, Atrasado, Cancelado) e adiciona produtos pela aba **Produto**. *Pago* aparece sozinho quando a comanda é fechada.
- **Editar os status:** em **Configurações › Estabelecimento › Status dos agendamentos** (aparece para quem tem acesso às configurações do estabelecimento). A lista mostra cor, nome e os selos *sistema*, *inicial*, *inativo* e *em uso: N* (quantos itens estão nele). Para mudar a ordem, use os botões de subir e descer de cada linha. Toque em um status para renomear, trocar a cor (o app avisa quando o texto fica difícil de ler), ligar ou desligar três opções, escolher para quais status ele pode ir e ativar ou desativar. As três opções são: **ocupa horário** (bloqueia a agenda do profissional), **pendente** (conta como atendimento em aberto) e **lembrete** (entra nos lembretes por WhatsApp). Um status com **ocupa horário** ou **pendente** ligado é cobrado no fechamento e entra na comissão prevista; só fica de fora o status com as duas desligadas (de fábrica, Cancelado). Ao ligar **ocupa horário** num status que já tem agendamentos, o app confere se algum deles, de hoje em diante, bate com outro do mesmo profissional; se bater, não salva e mostra o primeiro conflito. Se você desligar as duas opções de Confirmado, a anulação de um fechamento devolve os itens ao status inicial em vez de Confirmado. No topo da tela, **Status inicial** define como todo agendamento novo começa (de fábrica, Marcado); o botão **+ Novo status** cria um status, e por padrão ele já pode ser escolhido a partir de todos os outros. Cuidados: ao desativar um status, ele some dos destinos dos outros e, se você o reativar, as setas não voltam sozinhas (a tela oferece refazê-las). *Pago* só pode ser visto, não editado: aparece no fechamento e só sai anulando o fechamento. Os status de fábrica não podem ser excluídos; Marcado, Confirmado, Cancelado e o status inicial também não podem ser desativados; um status em uso não pode ser excluído, só desativado (o botão Excluir fica desabilitado e diz o motivo).
- **Fechamento:** confira os itens, aplique desconto por item e gorjeta (indicando o profissional) e veja o total.
- **Pagamento:** Pix, dinheiro, débito, crédito ou crédito do cliente, podendo dividir entre formas. O app só confirma quando o valor fecha ("Faltam R$ ..."). Também é possível pagar só uma parte ou **continuar sem pagamento**: o que falta vira débito na conta do cliente.

- **Folga e almoço:** na agenda, a folga semanal e o almoço de cada profissional aparecem como faixas bloqueadas, e o app não deixa marcar nelas. Configure em **Configurações › Profissionais**.
- **Estorno parcial:** na comanda fechada e paga, toque em **Estornar (parcial)**. Escolha por valor ou por item, a forma de devolução, o **motivo** e o que fazer com a comissão (integral, proporcional ou nenhuma). O valor sai do caixa de hoje. A **anulação total** continua, mas não vale depois de um estorno parcial.

### Caixa
- Se o fechamento de caixa estiver ligado, abra o caixa do dia com o **valor inicial** antes de receber.
- Em **Financeiro › Caixa** você lança entradas e saídas e vê o dinheiro na gaveta.
- **Fechar o caixa do dia:** toque em **Fechar o caixa do dia**. O app mostra o esperado em dinheiro, Pix, débito e crédito; conte o dinheiro da gaveta e digite. Se não bater, o app mostra a diferença e pede o **motivo**. Se ainda houver comanda aberta, ele avisa e você escolhe **Fechar mesmo assim** ou **Cancelar**.
- **Depois de fechado, o dia fica travado:** sem lançamentos, pagamentos nem fechamento de comandas naquela data. Só um **gestor** reabre, com motivo (**Reabrir caixa**), e a reabertura fica registrada. Se o dia for fechado mais de uma vez, o relatório do fechamento mostra o **histórico de fechamentos** (valor contado, diferença, motivo, quem e quando).
- **Ver relatório** abre o resumo do fechamento; use **Imprimir ou salvar em PDF**.

### Cadastros
- **Cliente:** nome (3 a 120 letras), **celular obrigatório** no formato (DDD) 9XXXX-XXXX e único, aniversário opcional (dd/mm ou dd/mm/aaaa), observações. Cliente antigo sem celular abre normalmente, mas precisa de um celular para salvar.
- **Serviço:** nome, categoria obrigatória, duração de 5 em 5 minutos, preço maior que zero e **Quem executa**. Sem ninguém marcado, ninguém consegue agendar o serviço. (Veja a seção **Serviços**, logo abaixo.)
- **Profissional:** comissão padrão (**obrigatória**: vazio não vale 0%; para 0% digite 0), comissão por serviço (campo vazio = usa a padrão), **Serviços que faz** (é o mesmo vínculo de "Quem executa"), folga semanal, almoço, celular e aniversário.
- **Excluir:** só dá para excluir de vez quem **nunca foi usado**. Com histórico, o app explica e você **inativa**.

### Serviços
O menu lateral tem a opção **Serviços** (entre Clientes e Equipe). Ela também está em Configurações › Cadastros.
- **Lista:** os serviços aparecem **agrupados por categoria**, cada um com preço, duração e quantos profissionais o executam ("Ninguém executa" avisa que ele não aparece para agendar). Use a **busca** para achar por nome ou categoria (sem diferenciar maiúsculas nem acentos).
- **Cadastrar:** toque em **Novo serviço** (botão rosa no rodapé). Informe nome, categoria (escolha uma que já existe ou digite uma nova), duração (5 a 720 minutos, de 5 em 5) e preço (maior que zero). O nome não pode repetir entre os serviços ativos.
- **Editar:** toque no serviço, altere e toque em **Salvar**.
- **Quem executa:** marque os profissionais que fazem o serviço. **Marcar todos** e **Nenhum** agilizam. Sem ninguém marcado, ninguém agenda o serviço.
- **Pelo lado do profissional:** em **Equipe**, abra a ficha do profissional e toque na aba **Serviços**. Marque o que ele faz e toque em **Salvar serviços**. É o **mesmo vínculo**: o que você marca aqui aparece em "Quem executa" do serviço, e vice-versa. Em Configurações › Profissionais, "Serviços que faz" também grava o mesmo vínculo.
- **Excluir:** na ficha do serviço, **Excluir serviço** (dois toques para confirmar) só aparece se ele **nunca foi usado**; a exclusão fica na auditoria. Se já tem agendamento, comanda ou fechamento, o app explica e oferece **Inativar serviço**: ele some da agenda e o histórico fica guardado. Dá para **Reativar** depois.
- **Sem permissão:** quem não tem "Configurações dos itens" vê a lista e a ficha **só para consulta** (sem Novo serviço nem Salvar).

### Configurações
Tudo o que é ajuste do app fica em **Configurações** (antes, Gestão): Estabelecimento, Cadastros, Backup, Importação, Instalar o app, Privacidade e segurança e Sobre.
- **Importação:** baixe o modelo (Excel ou CSV), preencha e escolha o arquivo. Arquivos CSV do Excel (Windows-1252) ou em UTF-8 são lidos com os acentos. Clientes também vêm de contatos do celular, vCard (.vcf), CSV do Google Contatos e JSON do ZION. O app mostra uma **prévia** (novos, já existentes, erros) e só grava quando você confirma.
- **Lembrete de backup:** em **Configurações › Backup**, escolha lembrar a cada 7, 15 ou 30 dias, ou desligar. O aviso aparece na Agenda.

### Equipe e relatórios
- **Equipe:** saldo e conta corrente de cada profissional (comissões, gorjetas, recibos, adiantamentos).
- **Relatórios:** faturamento do mês, atendimentos, comissões, serviços e produtos mais vendidos, evolução de 6 meses.

---

## 4. Backup e restauração (com senha)

O backup é a **única** forma de recuperar os dados se o aparelho quebrar, for trocado ou o navegador apagar o site.

### Fazer backup
1. **Configurações › Segurança › Bloqueio, backup e dados › Backup.**
2. Crie uma **senha do backup**: no mínimo 12 caracteres (uma frase com 4 palavras serve). **Não é o seu PIN.** Repita a senha.
3. Toque em **Baixar backup criptografado**. O arquivo `studio-agenda-backup-AAAA-MM-DD.json` vai para os downloads.
4. Guarde o arquivo **fora do aparelho** (e-mail para si mesmo, Google Drive, computador).
5. Anote a senha num lugar seguro e **separado do arquivo**. **Sem a senha, o arquivo não abre, e não há como recuperá-la.**

Sugestão: faça backup **toda semana** e sempre antes de trocar de aparelho.

### Restaurar
- **Com o app aberto:** Configurações › Segurança › Bloqueio, backup e dados › escolha o arquivo, digite a senha do backup (e o seu PIN) e toque em **Restaurar backup**. **Os dados atuais são substituídos** pelos do backup.
- **Num aparelho novo ou sem PIN:** na tela de entrada, toque em **Esqueci o PIN** › **Restaurar backup** › escolha o arquivo e digite a senha do backup.
- Depois de restaurar, entre com o PIN que cada profissional tinha **na data do backup**.
- Se o arquivo tiver uma configuração de status com defeito (por exemplo, faltando um dos status de fábrica), o app **recusa o backup inteiro** e avisa; nada dos dados atuais é alterado.
- **Backup antigo** (feito até a versão 1.6.2): ele não tem senha. O app pede o PIN de um profissional da época. Depois de restaurar, faça um backup novo, com senha, e apague o antigo, que é menos protegido.

---

## 5. Esqueci o PIN

O PIN é a chave dos dados e **não pode ser recuperado por si só**. Há quatro caminhos:

1. **Outro gestor redefine o seu PIN**, em Configurações › Profissionais. É o caminho mais simples.
2. **Usar o código de recuperação de 8 palavras**, pela tela de entrada (**Esqueci o PIN** › **Recuperar com o código**, que abre em tela cheia, em etapas: o código, o gestor, o PIN novo e o código novo; em qualquer etapa, **Voltar** sai e apaga o que você digitou; a etapa do código novo só fecha no botão **Anotei, entrar**). Vale para o PIN de um gestor. O gestor gera o código em **Configurações › Privacidade e segurança › Recuperação do PIN**: ele aparece uma vez, deve ser anotado em papel (ou impresso no PDF) e guardado longe do celular. Usar o código o consome, e o app mostra um novo. Quem tiver o código abre todos os dados. Para gerar, o app abre uma tela cheia: você digita o PIN no teclado, anota as 8 palavras e digita 3 delas para conferir.
3. **Restaurar um backup**, pela tela de entrada (**Esqueci o PIN**). Precisa do arquivo e da senha do backup.
4. **Apagar tudo e começar do zero**, pela tela de entrada (**Esqueci o PIN** › **Apagar tudo…**, destacado em vermelho; abre uma tela de confirmação), digitando **APAGAR TUDO**. Não pode ser desfeito. Os dados só voltam se houver backup e senha.

---

## 6. Segurança no dia a dia

- Cada profissional usa o próprio PIN. Não compartilhe.
- Quando alguém sair da equipe: **inative** a pessoa (o PIN dela deixa de valer) e, se quiser garantia total, use **Trocar a chave dos dados** (Segurança). Depois disso, os outros PINs são recriados pelo gestor, e backups e cópias antigas não abrem os dados novos.
- Deixe o bloqueio de tela do aparelho ligado.
- Privacidade e responsabilidades: veja `PRIVACIDADE-LGPD.md`.
