// Versão do esquema dos dados (RT-28). Fica em `est.esquema`; dado sem o campo é o esquema 1 (até a 1.8.0).
//   2 (1.9.0): "Quem executa" vazio passa a significar NINGUÉM (antes: todos). Serviço antigo sem executor recebe os
//              profissionais ativos que atendem, para nada mudar para quem já usa. Cadastros ganham os campos novos
//              (folga, almoço, comissão por serviço, aniversário, caixa fechado) como opcionais: ler dado antigo continua válido.
export const ESQUEMA_ATUAL = 2;
export const esquemaDe = (est) => (Number.isInteger(est?.esquema) ? est.esquema : 1);

// Migração 1 -> 2, pura: recebe cópia dos registros e devolve só o que mudou.
//   { est, servicos, profs } -> { servicosAlterados: srv[], semProfissional: n, categoriasCorrigidas: n }
export function migrarV1paraV2({ servicos, profs }) {
  const executores = profs.filter((p) => p.ativo !== false && p.atende !== false).map((p) => p.id);
  const servicosAlterados = [];
  let semProfissional = 0, categoriasCorrigidas = 0;
  for (const s of servicos) {
    let novo = s;
    if (!Array.isArray(s.profs) || s.profs.length === 0) {
      if (executores.length) novo = { ...novo, profs: [...executores] };
      else semProfissional++;
    }
    if (!String(s.categoria ?? '').trim()) { novo = { ...novo, categoria: 'Geral' }; categoriasCorrigidas++; }
    if (novo !== s) servicosAlterados.push(novo);
  }
  return { servicosAlterados, semProfissional, categoriasCorrigidas };
}
