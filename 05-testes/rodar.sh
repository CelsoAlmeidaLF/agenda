#!/usr/bin/env bash
# Roda toda a suíte da agenda genérica: unit (node) + autoteste da infra + e2e básico + e2e CRUD.
# Uso:  05-testes/rodar.sh [--so-unit | --so-e2e]
# Env:  CHROME=/caminho  SA_APP=/pasta/04-pwa (servir outra cópia do app)  SA_SAIDA=/pasta (capturas; padrão 05-testes/saida, ignorada pelo git)
# Portas livres são escolhidas na hora. Código de saída 0 só se tudo passar.
set -u
cd "$(dirname "$0")" || exit 2
modo="${1:-tudo}"
falhas=()
etapa() { # etapa "nome" comando...
  local nome="$1"; shift
  echo; echo "==== $nome ===="
  local t0=$SECONDS
  if "$@"; then echo "---- $nome: OK ($((SECONDS - t0))s)"; else echo "---- $nome: FALHOU"; falhas+=("$nome"); fi
}
if [ "$modo" != "--so-e2e" ]; then
  etapa "unit (node --test)" node --test unit/*.test.mjs
fi
if [ "$modo" != "--so-unit" ]; then
  etapa "infra e2e (portas e reconexão)" python3 infra_selftest.py
  etapa "e2e básico (PIN, agenda, comanda, biometria, 360/320px)" python3 e2e_cdp.py
  etapa "e2e backup v2 e Esqueci o PIN" python3 e2e_backup_cdp.py
  etapa "e2e regressão dos achados (U-01..U-17, S-11)" python3 e2e_regressao_cdp.py
  etapa "e2e tela de status (RN-06: lista, ordem, edição, contraste, a11y)" python3 e2e_status_cdp.py
  etapa "e2e QA 1.8.0: XSS no nome do status, 360px, service worker offline" python3 e2e_qa_status_cdp.py
  etapa "e2e QA 1.8.0: atualização sobre dados da 1.7.0 (mesma origem)" python3 e2e_qa_upgrade_cdp.py
  etapa "e2e QA 1.8.0: conflito ao ligar Ocupa horário (2 agendamentos sobrepostos, 360px)" python3 e2e_qa_conflito_cdp.py
  etapa "e2e v1.9.0 (Configurações, caixa, estorno, importação, folga e almoço, 360 px)" python3 e2e_v190_cdp.py
  etapa "e2e recuperação do PIN por 8 palavras (RN-75): telas cheias, câmera, Esc/Voltar, xlsx forjado" python3 e2e_recuperacao_cdp.py
  etapa "e2e v1.9.1 (texto longo sem rolagem em 360 px, CSV Windows-1252)" python3 e2e_v191_cdp.py
  etapa "e2e v1.10.0 layout (altura da agenda e do shell em 9 tamanhos, 9 colunas, dvh, teclado, menu)" python3 e2e_v1100_layout_cdp.py
  etapa "e2e v1.10.0 (Serviços no menu, ficha, vínculo nos dois sentidos, excluir e inativar, 360 px)" python3 e2e_v1100_servicos_cdp.py
  etapa "e2e v1.10.0 (PIN só no teclado da tela em todos os fluxos, biometria só do aparelho, 360 px)" python3 e2e_v1100_pin_cdp.py
  etapa "e2e QA 1.10.0: atualização 1.9.1 para 1.10.0 (mesmo PIN, código de recuperação, biometria, backup antigo)" python3 e2e_qa_upgrade_1910_cdp.py
  etapa "e2e QA 1.10.0: pedidos do Celso em 1280 px (Serviços, agenda, PIN no teclado físico, biometria sem PRF)" python3 e2e_qa_v1100_desktop_cdp.py
  etapa "e2e QA 1.10.0: cópia de homologação (título, banco, cache com os arquivos novos, offline)" python3 e2e_qa_hom_cdp.py
  etapa "e2e CRUD (serviços, profissionais, clientes, agendamentos)" python3 e2e_crud_cdp.py
fi
echo
if [ ${#falhas[@]} -eq 0 ]; then echo "RESULTADO: TUDO OK"; exit 0; fi
echo "RESULTADO: FALHOU -> ${falhas[*]}"; exit 1
