// Casos de uso de sessão e segurança: configuração inicial, entrada, PIN, backup, troca de chave e exclusão.
import { pinProblem } from '../../domain/pin.js';
import { senhaBackupProblem } from '../../domain/senha-backup.js';
import { DEFAULT_HORARIO } from '../../domain/agenda.js';
import { semente as statusSemente, configStatusProblem } from '../../domain/status.js';
import { PERM_ADMIN, PERM_PROFISSIONAL, PERM_RECEPCAO } from '../../domain/permissoes.js';
import { CORES } from '../../domain/equipe.js';
import { ESQUEMA_ATUAL, esquemaDe, migrarV1paraV2 } from '../../domain/esquema.js';
import { clip, initials } from '../../shared/texto.js';

// Traduz os erros do navegador (DOMException) para mensagens de tela.
function erroBiometria(e) {
  if (e?.name === 'NotAllowedError') return new Error('Biometria cancelada ou não reconhecida. Use o PIN.');
  if (e?.name === 'InvalidStateError') return new Error('Esta biometria já está cadastrada neste aparelho.');
  if (e?.name === 'SecurityError') return new Error('A biometria só funciona com o app aberto em HTTPS ou em localhost.');
  return e instanceof Error ? e : new Error('Não foi possível usar a biometria. Use o PIN.');
}

export const FRASE_APAGAR = 'APAGAR TUDO';

export function casosSessao(ctx) {
  const R = ctx.cofre;
  const B = ctx.biometria;
  const { need, audit, uid, agoraISO } = ctx;

  function registrosIniciais(estNome, adminNome, comExemplos) {
    const admin = { id: uid(), nome: clip(adminNome, 60), sigla: initials(adminNome), cor: CORES[0], area: 'Gerência', comissao: 0, ativo: true, perm: { ...PERM_ADMIN } };
    const recs = [
      { type: 'est', obj: { id: 'est', nome: clip(estNome, 80), servicoPrincipal: 'Estética', razao: '', cnpj: '', endereco: { cep: '', rua: '', num: '', comp: '', bairro: '', cidade: '', uf: 'SP' }, tel1: '', tel2: '', email: '', horario: DEFAULT_HORARIO, slot: 30, usaCaixa: true, lockMin: 5, seqFech: 0, statuses: statusSemente(), statusInicial: 'marcado', esquema: ESQUEMA_ATUAL, usoDesde: agoraISO(), backupLembrete: 7 } },
      { type: 'prof', obj: admin },
      { type: 'audit', obj: { id: uid(), em: agoraISO(), autor: admin.id, acao: 'Configuração inicial', alvo: 'Estabelecimento', detalhe: '' } },
    ];
    if (comExemplos) {
      const p1 = { id: uid(), nome: 'Camila Rocha', sigla: 'CR', cor: CORES[1], area: 'Estética', comissao: 40, ativo: true, perm: { ...PERM_PROFISSIONAL } };
      const p2 = { id: uid(), nome: 'Bianca Lopes', sigla: 'BL', cor: CORES[2], area: 'Manicure', comissao: 40, ativo: true, perm: { ...PERM_PROFISSIONAL } };
      const p3 = { id: uid(), nome: 'Recepção', sigla: 'RE', cor: CORES[3], area: 'Recepção', comissao: 0, ativo: true, atende: false, perm: { ...PERM_RECEPCAO } };
      recs.push({ type: 'prof', obj: p1 }, { type: 'prof', obj: p2 }, { type: 'prof', obj: p3 });
      const srv = [
        ['Sobrancelha', 'Design de sobrancelha', 40, 5000, [p1.id]], ['Sobrancelha', 'Design + Buço - COMBO', 60, 7000, [p1.id]],
        ['Cílios', 'Alongamento de cílios - Fio a fio', 120, 14000, [p1.id]], ['Cílios', 'Lash lifting', 120, 15000, [p1.id]],
        ['Unhas', 'Mão', 30, 4000, [p2.id]], ['Unhas', 'Pé', 30, 4500, [p2.id]], ['Unhas', 'Esmaltação tradicional', 30, 2500, [p2.id]], ['Unhas', 'Mão & Pé - COMBO', 90, 7500, [p2.id]],
      ];
      for (const [categoria, nome, duracao, preco, profIds] of srv) recs.push({ type: 'srv', obj: { id: uid(), categoria, nome, duracao, preco, profs: profIds, ativo: true } });
      const prods = [
        ['Maquiagem', 'Gel de sobrancelha', 1500, 2000, 2000, { [p1.id]: 10 }], ['Saúde e bem-estar', 'Colágeno', 6000, 7500, 8900, {}],
        ['Saúde e bem-estar', 'Creme hidratante', 2800, 3500, 4500, { [p2.id]: 5 }], ['Unhas', 'Óleo de cutícula', 900, 1200, 1800, { [p2.id]: 10 }],
      ];
      prods.forEach(([categoria, nome, precoInterno, precoProf, preco, comissoes], i) => recs.push({ type: 'prod', obj: { id: uid(), codigo: i + 1, categoria, nome, ativo: true, consumo: { unidade: 'Unidades', precoInterno, precoProf }, venda: { ativo: true, preco }, comissoes, criadoEm: agoraISO(), criadoPor: admin.id, alteradoEm: agoraISO(), alteradoPor: admin.id } }));
      recs[0].obj.seqProd = prods.length;
      for (const [nome, cel] of [['Renata Oliveira', '11900001234'], ['Mariana Luz', '11900000102'], ['Ana Paula Prado', '11900000103']])
        recs.push({ type: 'cli', obj: { id: uid(), nome, cel, email: '', obs: '', ativo: true, criadoEm: agoraISO(), favoritos: [] } });
    }
    return { admin, recs };
  }

  // Migração do esquema ao entrar (RT-28): idempotente e atômica (tudo grava junto ou nada). Quem faz o primeiro login depois
  // da atualização, ou de restaurar um backup antigo, migra os dados de todos. Não exige permissão: é manutenção do sistema.
  async function migrarEsquema() {
    const e = ctx.est();
    if (!e || esquemaDe(e) >= ESQUEMA_ATUAL) return;
    const { servicosAlterados, semProfissional, categoriasCorrigidas } = migrarV1paraV2({ servicos: R.all('srv'), profs: R.all('prof') });
    const ops = servicosAlterados.map((obj) => ({ put: 'srv', obj }));
    ops.push({ put: 'est', obj: { ...e, esquema: ESQUEMA_ATUAL, usoDesde: e.usoDesde || agoraISO(), backupLembrete: e.backupLembrete ?? 7 } },
      audit('Migrou o esquema dos dados', `v${esquemaDe(e)} para v${ESQUEMA_ATUAL}`, `${servicosAlterados.length} serviço(s) ajustado(s); ${semProfissional} sem profissional que atenda`));
    await R.commit(ops);
  }
  const entrada = async (prof) => { await migrarEsquema(); return prof; };

  return {
    estaConfigurado: () => R.isSetup(),
    infoCofre: () => R.vaultInfo(),
    listarAcessos: () => R.listLogins(),
    desbloqueado: () => R.isUnlocked(),
    bloquear: () => R.lock(),

    // Devolve o id do gestor criado, para a tela de entrada já abrir nele.
    async configurar({ estNome, adminNome, pin, comExemplos }) {
      if (!clip(estNome, 80) || !clip(adminNome, 60)) throw new Error('Preencha o nome do estabelecimento e o seu nome.');
      const prob = pinProblem(pin);
      if (prob) throw new Error(prob);
      const { admin, recs } = registrosIniciais(estNome, adminNome, comExemplos);
      await R.setup(clip(estNome, 80), admin, pin, recs);
      return admin.id;
    },
    entrar: async (profId, pin) => entrada(await R.login(profId, pin)),

    // ---------- Biometria (WebAuthn PRF) ----------
    biometriaDisponivel: () => B.disponivel(),
    async entrarComBiometria(profId) {
      const info = await R.bioInfo(profId);
      if (!info) throw new Error('A biometria não está ativada para este profissional.');
      let segredo;
      try { segredo = await B.liberar(info.credentialId, info.prfSalt); } catch (e) { throw erroBiometria(e); }
      try { return await entrada(await R.loginBio(profId, segredo)); } finally { segredo.fill(0); }
    },
    async minhaBiometria() { return R.isUnlocked() ? !!(await R.bioInfo(R.userId())) : false; },
    // O PIN confirma a ativação: quem pegou o aparelho desbloqueado não cadastra a própria digital.
    async ativarBiometria(pin) {
      if (!R.isUnlocked()) throw new Error('Sessão bloqueada.');
      if (!/^\d{6}$/.test(pin || '')) throw new Error('Digite o seu PIN de 6 números para ativar.');
      if (!(await B.disponivel())) throw new Error('Este aparelho não oferece biometria com criptografia. Continue usando o PIN.');
      await R.verifyPin(pin); // confere antes de abrir o cadastro do aparelho (e conta tentativas)
      const me = ctx.me();
      let cred;
      try { cred = await B.cadastrar(me); } catch (e) { throw erroBiometria(e); }
      try {
        const anterior = await R.enableBio(pin, cred);
        if (anterior && anterior !== cred.credentialId) B.esquecer(anterior);
      } finally { cred.secret.fill(0); }
      await R.commit([audit('Ativou a biometria', me.nome)]);
    },
    async desativarBiometria() {
      if (!R.isUnlocked()) throw new Error('Sessão bloqueada.');
      const anterior = await R.disableBio();
      if (anterior) B.esquecer(anterior);
      await R.commit([audit('Desativou a biometria', ctx.me().nome)]);
    },

    async trocarMeuPin(atual, novo) {
      if (!R.isUnlocked()) throw new Error('Sessão bloqueada.');
      const prob = pinProblem(novo);
      if (prob) throw new Error(prob);
      await R.verifyPin(atual);
      const me = ctx.me();
      await R.commit([{ putKey: me, pin: novo, manterBiometria: true }, audit('Trocou o próprio PIN', me.nome)]);
    },

    // O backup tem senha própria (não o PIN): é o que protege o arquivo fora do aparelho. Sem ela, ele não abre.
    async exportarBackup(senha, confirmacao) {
      need('seguranca');
      const prob = senhaBackupProblem(senha);
      if (prob) throw new Error(prob);
      if (senha !== confirmacao) throw new Error('As duas senhas do backup não são iguais.');
      const texto = await R.exportBackup(senha);
      await R.commit([{ put: 'est', obj: { ...ctx.est(), ultimoBackup: agoraISO() } }, audit('Exportou backup', '')]);
      return texto;
    },
    // RN-73: lembrete de backup. 0 = desligado; senão avisa quando passam N dias do último backup (ou do primeiro uso, se nunca fez).
    async salvarLembreteBackup(dias) {
      need('seguranca');
      if (![0, 7, 15, 30].includes(Number(dias))) throw new Error('Escolha desligado, 7, 15 ou 30 dias.');
      await R.commit([{ put: 'est', obj: { ...ctx.est(), backupLembrete: Number(dias) } }, audit('Alterou lembrete de backup', '', Number(dias) ? `${dias} dias` : 'desligado')]);
    },
    lembreteBackup() {
      const e = ctx.est();
      const dias = e.backupLembrete ?? 7;
      const base = e.ultimoBackup || e.usoDesde;
      if (!dias || !base || !ctx.can('seguranca')) return { vencido: false, dias, ultimoBackup: e.ultimoBackup || null };
      const passados = Math.floor((ctx.relogio.agora().getTime() - new Date(base).getTime()) / 86400000);
      return { vencido: passados >= dias, dias, passados, ultimoBackup: e.ultimoBackup || null, nunca: !e.ultimoBackup };
    },
    // 0 = não é backup, 1 = formato antigo (pede o PIN da época), 2 = formato atual (pede a senha do backup).
    tipoBackup: (texto) => R.formatoBackup(texto),
    // Na tela "Esqueci o PIN" vale só o segredo do próprio backup: ninguém restaura sem a senha (ou, no formato
    // antigo, o PIN da época). Com a sessão aberta exige também a permissão de segurança e o PIN de quem está logado.
    async restaurarBackup(texto, segredo, pinAtual) {
      const fmt = R.formatoBackup(texto);
      if (!fmt) throw new Error('O arquivo não é um backup do Studio Agenda.');
      if (fmt === -1) throw new Error('Versão de backup não suportada. Atualize o Studio Agenda.');
      if (fmt === 1 && !/^\d{6}$/.test(segredo || '')) throw new Error('Este backup é do formato antigo: informe o PIN de 6 números usado na época do backup.');
      if (fmt === 2 && (typeof segredo !== 'string' || !segredo)) throw new Error('Informe a senha do backup.');
      if (R.isUnlocked()) { need('seguranca'); await R.verifyPin(String(pinAtual || '')); }
      // A configuração de status do backup passa pela mesma validação da edição: backup inválido é recusado sem tocar na base.
      await R.importBackup(texto, segredo, (get) => {
        // Backup de um app mais novo pode ter dados que esta versão não entende: recusa em vez de abrir pela metade.
        if (esquemaDe(get('est', 'est')) > ESQUEMA_ATUAL) return 'Este backup foi gerado por uma versão mais nova do Studio Agenda. Atualize o app antes de restaurar.';
        const p = configStatusProblem(get('est', 'est'));
        return p ? `O backup tem uma configuração de status inválida (${p.replace(/\.$/, '')}).` : null;
      });
    },
    // Apagar é irreversível: exige digitar a frase inteira e, com a sessão aberta, a permissão e o PIN de quem está logado.
    async apagarTudo(confirmacao, pinAtual) {
      if (String(confirmacao || '').trim().toUpperCase() !== FRASE_APAGAR) throw new Error(`Digite ${FRASE_APAGAR} para confirmar.`);
      if (R.isUnlocked()) { need('seguranca'); await R.verifyPin(String(pinAtual || '')); }
      await R.wipe();
    },
    // Depois de desligar alguém da equipe: chave nova, acesso só para quem fez a troca; os outros PINs são recriados.
    async trocarChaveDosDados(pin) {
      need('seguranca');
      need('gestao.equipe', {}, 'Só quem gere a equipe pode trocar a chave, porque os PINs da equipe precisam ser recriados.');
      const bioAntiga = await R.bioInfo(R.userId());
      const removidos = await R.rotateDEK(pin);
      if (bioAntiga) B.esquecer(bioAntiga.credentialId); // a chave antiga sumiu; a biometria precisa ser ativada de novo
      await R.commit([audit('Trocou a chave dos dados', '', `${removidos} acesso(s) por PIN removido(s)`)]);
      return removidos;
    },
  };
}
