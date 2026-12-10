# Studio Agenda — Requisitos Não Funcionais

> Versão 0.3 · 10/12/2026 (PWA v1.10.0; versão 0.2 de 26/11/2026; versão 0.1 de 22/10/2026) · Vale para a v1.9.x e a v1.10.0 (que não muda nenhum RNF): os status editáveis (1.8.0) não mudam nenhum RNF; a 1.9.x acrescenta a recuperação do PIN por código (RNF-15), a trava do dia fechado e o estorno parcial (RNF-21 e RNF-24), a importação de planilhas com limites (RNF-10) e as migrações de esquema versionadas (RNF-25 e RNF-26) · Cada requisito tem uma métrica verificável.
> Requisitos que supõem servidor ou nuvem estão marcados **Planejado, depende do ADR-002**: não valem para a versão local atual.

## Usabilidade e acessibilidade

| ID | Requisito | Métrica |
|---|---|---|
| RNF-01 | Interface responsiva para celular, tablet, notebook e telas grandes. | Sem rolagem horizontal da página de 360 px a 2560 px. Só a grade da agenda rola na horizontal. |
| RNF-02 | Agendar um cliente já cadastrado em poucos toques. | No máximo 6 toques do "+" até salvar. |
| RNF-03 | Alvos de toque confortáveis. | Mínimo de 44 × 44 px. |
| RNF-04 | Contraste legível. | Texto ≥ 4,5:1, texto grande ≥ 3:1 (WCAG 2.1 AA). |
| RNF-05 | Navegável por teclado e leitor de tela. | Todos os controles são `button`, `a` ou `input` reais, com rótulo e foco visível. |
| RNF-06 | Idioma e formatos brasileiros. | pt-BR em todos os textos, sem chave de tradução aparente; moeda R$ 1.234,56; datas dd/mm/aaaa; fuso America/Sao_Paulo. |
| RNF-07 | Mensagens de erro úteis. | Toda validação diz o que houve e como corrigir (ex.: "Ana já tem Renata às 10:00"). |

## Desempenho

| ID | Requisito | Métrica |
|---|---|---|
| RNF-08 | Abertura rápida. | Primeira tela utilizável em ≤ 2,5 s em 4G (LCP), ≤ 1 s com o app em cache. |
| RNF-09 | Resposta imediata às ações. | Troca de tela e salvar local em ≤ 200 ms. |
| RNF-10 | Escala de dados por estabelecimento. | Agenda do dia fluida com 30 profissionais e 300 itens; busca de cliente em ≤ 300 ms com 20 mil clientes. Importação: até 10 MB por arquivo e 50 mil linhas, com prévia antes de gravar (RN-72). |

## Disponibilidade e funcionamento offline

| ID | Requisito | Métrica |
|---|---|---|
| RNF-11 | Funcionar sem internet. | Agenda, comanda e fechamento funcionam offline (PWA + armazenamento local). |
| RNF-12 | Sincronizar ao voltar a conexão. | **Planejado, depende do ADR-002** (`.documents/AGENDAS/adr/ADR-002`; o app hoje é local, sem servidor e sem sincronização). Pendências enviadas automaticamente em ≤ 30 s após reconectar, com aviso de "sincronizando". |
| RNF-13 | Conflito de edição simultânea. | **Planejado, depende do ADR-002** (`.documents/AGENDAS/adr/ADR-002`; o app hoje é local, sem servidor e sem sincronização). Hoje o app trava uma segunda aba no mesmo aparelho. Dois aparelhos editando o mesmo item: o segundo salvamento é recusado e mostra a versão atual. Nunca sobrescrever em silêncio. |
| RNF-14 | Disponibilidade do serviço em nuvem. | **Planejado, depende do ADR-002** (`.documents/AGENDAS/adr/ADR-002`; o app hoje é local, sem servidor e sem sincronização). ≥ 99,5% ao mês. |

## Segurança e privacidade (LGPD)

| ID | Requisito | Métrica |
|---|---|---|
| RNF-15 | Autenticação obrigatória. | Nenhum dado acessível sem sessão (PIN ou biometria). Versão local (atual): bloqueio automático após 1 a 15 min sem uso (padrão 5), com aviso 30 s antes. As "12 h" eram do desenho com servidor. Desde a 1.9.0, quem esqueceu o PIN pode entrar com o **código de recuperação de 8 palavras** (RN-75, ADR-010): só gestor gera, 5 tentativas livres e depois espera de 30 s dobrando até 1 h, sem guardar o código nem verificador. |
| RNF-16 | Autorização no servidor. | Versão local (atual): permissões reaplicadas nos casos de uso (`application`), não só escondendo botões. Parte de servidor: **Planejado, depende do ADR-002** (`.documents/AGENDAS/adr/ADR-002`; o app hoje é local, sem servidor e sem sincronização). Permissões (RN-40) validadas no backend/regras do banco, não só escondendo botões. |
| RNF-17 | Isolamento entre estabelecimentos. | **Planejado, depende do ADR-002** (`.documents/AGENDAS/adr/ADR-002`; o app hoje é local, sem servidor e sem sincronização). Localmente, cada aparelho guarda um estabelecimento. Nenhuma consulta retorna dados de outro estabelecimento (teste automatizado obrigatório). |
| RNF-18 | Dados em trânsito e em repouso protegidos. | Versão local (atual): HTTPS do GitHub Pages e dados cifrados no IndexedDB (AES-256-GCM, ver `SEGURANCA.md`). Parte de servidor: **Planejado, depende do ADR-002** (`.documents/AGENDAS/adr/ADR-002`; o app hoje é local, sem servidor e sem sincronização). HTTPS/TLS 1.2+; banco com criptografia em repouso. |
| RNF-19 | Dados sensíveis de saúde. | Anamnese e fotos com acesso restrito por permissão própria e registro de quem acessou. |
| RNF-20 | Direitos do titular (LGPD). | Exportar e anonimizar os dados de um cliente a pedido, mantendo os valores financeiros. |
| RNF-21 | Trilha de auditoria. | Fechamento, anulação, estorno, mudança de preço e de permissão registram quem, quando e o valor antes/depois. Desde a 1.9.0 inclui a exclusão (RN-65), a reabertura do caixa com motivo (RN-70) e o uso do código de recuperação; desde a 1.9.1 o histórico de fechamentos do dia guarda valor contado, diferença, motivo, autor e hora, e o motivo vai à auditoria. |
| RNF-22 | Nenhum dado de cartão armazenado. | Pagamentos com cartão só por gateway ou maquininha certificada PCI. O sistema guarda apenas forma, valor e ID da transação. |

## Confiabilidade dos dados financeiros

| ID | Requisito | Métrica |
|---|---|---|
| RNF-23 | Precisão monetária. | Valores guardados em centavos (inteiros). Nunca usar ponto flutuante para dinheiro. |
| RNF-24 | Operações atômicas. | Fechamento + pagamento + caixa + comissões gravados juntos ou nenhum (transação). Vale também para estorno parcial (RN-71) e exclusão (RN-65); com o dia fechado (RN-70) nada disso grava. |
| RNF-25 | Backup. | Versão local (atual): backup manual, cifrado com senha própria, feito pelo usuário. Backup automático com retenção: **Planejado, depende do ADR-002** (`.documents/AGENDAS/adr/ADR-002`; o app hoje é local, sem servidor e sem sincronização). Backup diário com retenção de 30 dias; restauração testada a cada trimestre. Backup de esquema mais novo que o do app é recusado, e a migração de esquema (RT-28, ADR-009) roda ao entrar, é idempotente e falha fechada. |

## Manutenibilidade e portabilidade

| ID | Requisito | Métrica |
|---|---|---|
| RNF-26 | Arquitetura hexagonal. | Regras de negócio sem dependência de UI, banco ou framework (ver Regras Técnicas). |
| RNF-27 | Cobertura de testes. | ≥ 80% no domínio (agenda, fechamento, comissão, permissões). |
| RNF-28 | Portabilidade. | O mesmo núcleo atende o PWA e a versão empacotada (Capacitor, Kotlin ou MAUI), sem reescrever regras. |
| RNF-29 | Compatibilidade. | Chrome/Edge/Safari das 2 últimas versões; Android 9+; iOS 15+. |
