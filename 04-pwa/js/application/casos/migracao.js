// Migração do esquema ao entrar (RT-28): idempotente e atômica (tudo grava junto ou nada). Quem faz o primeiro login depois
// da atualização, ou de restaurar um backup antigo, migra os dados de todos. Não exige permissão: é manutenção do sistema.
// Falhou? A sessão é fechada (falha fechada) e a migração roda de novo na próxima entrada; nunca se opera dado pela metade.
import { ESQUEMA_ATUAL, esquemaDe, migrarV1paraV2 } from '../../domain/esquema.js';

export function criarEntrada(ctx) {
  const R = ctx.cofre;
  async function migrarEsquema() {
    const e = ctx.est();
    if (!e || esquemaDe(e) >= ESQUEMA_ATUAL) return;
    const { servicosAlterados, semProfissional } = migrarV1paraV2({ servicos: R.all('srv'), profs: R.all('prof') });
    const ops = servicosAlterados.map((obj) => ({ put: 'srv', obj }));
    ops.push({ put: 'est', obj: { ...e, esquema: ESQUEMA_ATUAL, usoDesde: e.usoDesde || ctx.agoraISO(), backupLembrete: e.backupLembrete ?? 7 } },
      ctx.audit('Migrou o esquema dos dados', `v${esquemaDe(e)} para v${ESQUEMA_ATUAL}`, `${servicosAlterados.length} serviço(s) ajustado(s); ${semProfissional} sem profissional que atenda`));
    await R.commit(ops);
  }
  return async (prof) => {
    try { await migrarEsquema(); } catch { R.lock(); throw new Error('Não foi possível atualizar os dados para esta versão. Nada foi alterado; tente entrar de novo.'); }
    return prof;
  };
}
