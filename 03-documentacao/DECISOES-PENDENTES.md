---
tipo: decisoes-pendentes
data: 2026-12-01
autor: Paulo (Tech Lead)
status: vigente
---

# Decisões pendentes — Agenda genérica (Studio Agenda)

Lista **única** do que depende de decisão do dono do produto (Celso). Uma pendência só sai daqui quando for decidida, e então a decisão vai para o documento de origem (RN, RF, RNF ou RT), com data, na seção 12 das regras de negócio ou numa nova seção de decisões.

Origens consolidadas aqui:
- marcas **[A CONFIRMAR]** em `01-regras-de-negocio.md`;
- itens em aberto da revisão de 22/10 (`05-revisao-2026-10-22.md`, que fica como registro histórico, sem alteração);
- a seção 4 da análise de 26/11/2026 (`.documents/AGENDAS/analise-2026-11-26/03-documentacao.md`).

Última revisão: 01/12/2026 (item 1, RN-06, decidido e movido para a seção 4; os números dos outros itens foram mantidos).

## 1. Regras de negócio

| # | Regra | O que decidir | Como o código faz hoje (v1.10.0) | Recomendação registrada (não é decisão) | Desde |
|---|---|---|---|---|---|
| 2 | RN-08 · recorrência | Fechar como "Fora do escopo"? O escopo fechado de 22/10 lista recorrência como fora, mas a RN ainda está [A CONFIRMAR]. Mesma pendência para o RF-09. | Não existe | Fechar como fora do escopo | 22/10 |
| 3 | RN-27 · percentual próprio por serviço | Comissão só por profissional ou também por serviço? | Só por profissional (produto tem a sua) | Manter só por profissional até um salão pedir | 22/10 |
| 4 | RN-30 · comissão de fechamento sem pagamento | A comissão sai no fechamento ou só no pagamento? | Sai no fechamento | Decisão de negócio: a do código é mais simples; a da regra protege o salão de pagar comissão de calote | 22/10 |
| 5 | RN-36 · lançamento de dia fechado | Só estorno, sem edição? | Não há edição de lançamento; a correção é por estorno | Confirmar como está | 22/10 |
| 6 | RN-44 · último gestor | Proteger o último gestor de permissões? | Implementado e testado (`seguranca.test.mjs`) | Confirmar e tirar a marca | 22/10 |
| 7 | RN-52 · dias de atraso para "somente leitura" | Valor de X | Assinatura não implementada | Adiar junto com o ADR-002 | 22/10 |
| 8 | RN-53 · valores do plano | Preços e limites comerciais | Telas de exemplo | Adiar; cálculo com o Daniel quando houver modelo comercial | 22/10 |
| 9 | Nova comanda após fechamento | Item novo para o mesmo cliente no mesmo dia, depois do fechamento: abre outra comanda em silêncio ou avisa? | Abre outra em silêncio | Avisar ("já existe comanda fechada hoje; abrir nova?") | 22/10 |

## 2. Escopo e documentação

| # | Decisão | Por que depende do Celso | Desde |
|---|---|---|---|
| 10 | RN-37 e RF-57 citam SMS/e-mail "em fase posterior", e o escopo fechado diz que isso está fora | Mexe no escopo do produto | 26/11 |
| 11 | RF-27 cita "anamnese", e o escopo fechado diz que anamnese está fora | Mexe no escopo do produto | 26/11 |
| 12 | RNF-27 · meta de 80% de cobertura no domínio | Medir (`node --test --experimental-test-coverage`) ou retirar a meta | 26/11 |
| 13 | RNF-20 · exportar e anonimizar os dados de um cliente (LGPD) | Não está implementado. Entra no roteiro? Ver `PRIVACIDADE-LGPD.md` | 26/11 |

## 3. Arquitetura e produto

| # | Decisão | Documento | Desde |
|---|---|---|---|
| 14 | Ficar só local ou criar uma ponte paga opcional (servidor) | `.documents/AGENDAS/adr/ADR-002-agenda-generica-local-ou-ponte-paga.md` (Proposto). Destrava RNF-12 a RNF-18, RT-05, RT-13, RT-15, RT-16, RT-27, RT-29, RF-58 a RF-61 e RN-48 a RN-53 | 26/11 |
| 15 | O ZION passa a ser instância configurada desta agenda? | `.documents/AGENDAS/adr/ADR-007-zion-instancia-configurada-da-generica.md` (Proposto) | 26/11 |
| 16 | Etapa 2 (Capacitor, Kotlin ou MAUI) ainda vale? | RT-30 e RNF-28; sem data nem decisão | 22/10 |
| 17 | Origem própria (domínio ou subdomínio) em vez de `celsoalmeidalf.github.io` dividido | S-10 da análise de 26/11; afeta privacidade e o antienquadramento | 26/11 |
| 18 | Nome comercial ("Studio Agenda" é fraco como marca) | Análise do Jeremias, 26/11 | 26/11 |

## 4. Fechadas (para histórico)

| Item | Como fechou | Quando |
|---|---|---|
| Cópia de `docs/` em `04-pwa/` (revisão de 22/10, "em aberto") | Removida: `03-documentacao/` é a fonte única | 26/11/2026 (v1.7.0) |
| PIN sem olho (22/10) | Substituída em parte: a v1.7.0 pôs o olho nos campos de PIN e senha (U-05, U-36); o teclado numérico da entrada segue sem olho. Ver ADR-003 | 26/11/2026 |
| R1, R4, R5 (decisões de 18/11) | Decididas pelo Celso; RN-61 a RN-63 | 18/11/2026 |
| 1 · RN-06, ciclo de status (22/10) | Celso, 01/12/2026: status editáveis em Configurações. No mesmo dia, mais flexíveis: transições livres (só `pago` travado), flags `ocupaHorario`/`pendente`/`lembrete` e status inicial configurável. A tabela do código vira a semente; RN-06 reescrita (RN-06.1 a RN-06.9), RF-17 revisto, RF-75 novo, ADR-008. Implementado na v1.8.0 | 01/12/2026 |
