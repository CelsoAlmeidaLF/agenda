// Casos de uso de gestão: estabelecimento, horário, preferências, serviços e equipe (RN-44 a RN-47).
import { excede, normalizarPermissoes, ehGestorDePermissoes, PERM_PROFISSIONAL } from '../../domain/permissoes.js';
import { SLOTS } from '../../domain/agenda.js';
import { CORES, AREAS, SERVICO_PRINCIPAL, UFS } from '../../domain/equipe.js';
import { pinProblem } from '../../domain/pin.js';
import { isHora } from '../../domain/validacao.js';
import { servicoProblem, profissionalProblem, pctProblem, pctNumero, pctVazio, celularDigitos, aniversarioNormalizado } from '../../domain/cadastros.js';
import { clip, initials, onlyDigits } from '../../shared/texto.js';
import { money } from '../../shared/money.js';
import { Denied } from '../erros.js';

export function casosGestao(ctx, d) {
  const R = ctx.cofre;
  const { need, audit, uid, me, est } = ctx;

  const telefone = (s, rotulo) => {
    const t = onlyDigits(s);
    if (t && !/^\d{10,13}$/.test(t)) throw new Error(`${rotulo}: use DDD + número.`);
    return t;
  };

  // Quem não gere permissões não mexe em quem tem mais acesso do que ele (evita escalada de privilégio).
  function exigeNaoSuperar(alvo, msg) {
    if (alvo.id !== R.userId() && excede(alvo.perm, me().perm) && !ctx.can('gestao.perm')) throw new Denied(msg);
  }
  async function gestoresComAcesso(exceto) {
    const comPin = new Set((await R.listLogins()).map((l) => l.id));
    return d.profs().filter((p) => p.id !== exceto && comPin.has(p.id) && ehGestorDePermissoes(p.perm)).length;
  }
  function gestoresRestantes(exceptId, novaPerm) {
    return d.profs().filter((p) => ehGestorDePermissoes(p.id === exceptId ? novaPerm : p.perm)).length;
  }

  // Vínculo profissional x serviço (RN-47, RN-66): a única fonte é `srv.profs`. Devolve os serviços que o profissional passa a
  // executar e as gravações que faltam. Serviço desativado em que ele já está continua vinculado: a ficha não o remove em silêncio.
  function planoVinculo(profId, servIds, servicos) {
    const temAgora = new Set(servicos.filter((x) => (x.profs || []).includes(profId)).map((x) => x.id));
    const desejados = new Set((servIds || []).filter((sid) => servicos.some((x) => x.id === sid)));
    const vinculados = new Set(servicos.filter((x) => desejados.has(x.id) || (x.ativo === false && temAgora.has(x.id))).map((x) => x.id));
    const ops = servicos.filter((x) => vinculados.has(x.id) !== temAgora.has(x.id))
      .map((x) => ({ put: 'srv', obj: { ...x, profs: vinculados.has(x.id) ? [...(x.profs || []), profId] : (x.profs || []).filter((i) => i !== profId) } }));
    return { vinculados, ops, adicionados: ops.filter((o) => o.obj.profs.includes(profId)).length, removidos: ops.filter((o) => !o.obj.profs.includes(profId)).length };
  }

  return {
    // ---------- Estabelecimento (só campos conhecidos: nada de sobrescrever numeração ou segurança) ----------
    async salvarEstabelecimento(dados) {
      need('gestao.est');
      const nome = clip(dados.nome, 80);
      if (!nome) throw new Error('Informe o nome do estabelecimento.');
      const cnpj = onlyDigits(dados.cnpj);
      if (cnpj && cnpj.length !== 14) throw new Error('CNPJ deve ter 14 números.');
      const en = dados.endereco || {};
      const e = {
        ...est(),
        nome,
        servicoPrincipal: SERVICO_PRINCIPAL.includes(dados.servicoPrincipal) ? dados.servicoPrincipal : est().servicoPrincipal,
        razao: clip(dados.razao, 120), cnpj,
        endereco: { cep: clip(onlyDigits(en.cep), 8), rua: clip(en.rua, 120), num: clip(en.num, 10), comp: clip(en.comp, 40), bairro: clip(en.bairro, 60), cidade: clip(en.cidade, 60), uf: UFS.includes(en.uf) ? en.uf : 'SP' },
        tel1: telefone(dados.tel1, 'Número principal'), tel2: telefone(dados.tel2, 'Número secundário'),
        email: clip(dados.email, 120),
      };
      await R.commit([{ put: 'est', obj: e }, audit('Editou dados do estabelecimento', e.nome)]);
    },
    async salvarHorario(horario) {
      need('gestao.est');
      const novo = {};
      for (let dia = 0; dia < 7; dia++) {
        const ivs = Array.isArray(horario?.[dia]) ? horario[dia] : [];
        if (ivs.some((iv) => !Array.isArray(iv) || !isHora(iv[0]) || !isHora(iv[1]))) throw new Error('Use horários no formato HH:MM.');
        const sorted = ivs.map(([a, b]) => [a, b]).sort((a, b) => a[0].localeCompare(b[0]));
        for (let i = 0; i < sorted.length; i++) {
          if (sorted[i][0] >= sorted[i][1]) throw new Error('Em cada intervalo, o fim precisa ser depois do início.');
          if (i && sorted[i][0] < sorted[i - 1][1]) throw new Error('Há intervalos sobrepostos no mesmo dia.');
        }
        novo[dia] = sorted;
      }
      await R.commit([{ put: 'est', obj: { ...est(), horario: novo } }, audit('Alterou horário de funcionamento', '')]);
    },
    async salvarPreferencias({ slot, usaCaixa }) {
      need('gestao.est');
      if (!SLOTS.includes(Number(slot))) throw new Error('Intervalo da agenda inválido.');
      const p = { slot: Number(slot), usaCaixa: !!usaCaixa };
      await R.commit([{ put: 'est', obj: { ...est(), ...p } }, audit('Alterou preferências', '', JSON.stringify(p))]);
    },
    async salvarBloqueioAutomatico(lockMin) {
      need('seguranca');
      const m = Number(lockMin);
      if (!(Number.isInteger(m) && m >= 1 && m <= 15)) throw new Error('Escolha entre 1 e 15 minutos.');
      await R.commit([{ put: 'est', obj: { ...est(), lockMin: m } }, audit('Alterou bloqueio automático', '', `${m} min`)]);
    },

    // ---------- Serviços (RN-67) ----------
    // "Quem executa" (profs) vazio = NINGUÉM agenda este serviço (RN-47, esquema 2). O vínculo é o mesmo de "Serviços que faz"
    // do profissional e vale nos dois sentidos: a ficha do profissional lê e grava este mesmo campo.
    async salvarServico(s) {
      need('gestao.itens');
      const atual = s.id ? R.get('srv', s.id) : null;
      if (s.id && !atual) throw new Error('Serviço não encontrado.');
      const dados = { nome: String(s.nome ?? '').trim(), categoria: String(s.categoria ?? '').trim(), duracao: s.duracao, preco: s.preco, ativo: s.ativo !== false };
      const problema = servicoProblem(dados, R.all('srv').filter((x) => x.id !== s.id));
      if (problema) throw new Error(problema);
      const todos = new Set(d.profs(true).map((p) => p.id));
      const ofertaveis = new Set(d.profs().filter((p) => p.atende !== false).map((p) => p.id));
      // Quem a ficha não oferece (inativo ou que não atende) mantém o vínculo que já tinha: reativar o profissional restaura a lista.
      const preservados = (atual?.profs || []).filter((id) => todos.has(id) && !ofertaveis.has(id));
      const profs = [...new Set([...(s.profs || []).filter((id) => todos.has(id)), ...preservados])];
      const obj = { ...(atual || {}), id: s.id || uid(), ...dados, profs };
      await R.commit([{ put: 'srv', obj }, audit(s.id ? 'Editou serviço' : 'Criou serviço', dados.nome, money(obj.preco))]);
      return obj;
    },

    // Lado do profissional do mesmo vínculo (RN-66): grava só `srv.profs`, sem mexer no resto da ficha. Vale para qualquer
    // profissional ativo ou não; serviço desativado já vinculado é preservado.
    async vincularServicosDoProfissional(profId, servIds) {
      need('gestao.itens', {}, 'Você não tem permissão para alterar os serviços que o profissional executa (Configurações dos itens).');
      const prof = R.get('prof', profId);
      if (!prof) throw new Error('Profissional não encontrado.');
      if (!Array.isArray(servIds)) throw new Error('Lista de serviços inválida.');
      const r = planoVinculo(profId, servIds, R.all('srv'));
      if (!r.ops.length) return { adicionados: 0, removidos: 0 };
      // A regra de comissão de um serviço que ele deixou de fazer não fica solta (RN-68).
      const regras = Object.fromEntries(Object.entries(prof.comissaoServico || {}).filter(([sid]) => r.vinculados.has(sid)));
      const limpou = Object.keys(regras).length !== Object.keys(prof.comissaoServico || {}).length;
      await R.commit([...r.ops, ...(limpou ? [{ put: 'prof', obj: { ...prof, comissaoServico: regras } }] : []), audit('Alterou serviços do profissional', prof.nome, `+${r.adicionados} / -${r.removidos}`)]);
      return { adicionados: r.adicionados, removidos: r.removidos };
    },

    // ---------- Equipe ----------
    // Campos novos (RN-66, RN-68, RN-69) só mudam quando vêm no pedido; ausentes mantêm o que o cadastro já tem.
    // `servIds` (serviços que o profissional faz) é gravado junto, na mesma transação, nos serviços (RN-47).
    async salvarProfissional(p) {
      need('gestao.equipe');
      const atual = p.id ? R.get('prof', p.id) : null;
      if (p.id && !atual) throw new Error('Profissional não encontrado.');
      if (atual) exigeNaoSuperar(atual, 'Só quem gere permissões pode editar um profissional com mais acesso do que você.');
      const nome = String(p.nome ?? '').trim();
      const pick = (k, padrao) => (p[k] !== undefined ? p[k] : (atual?.[k] ?? padrao));
      // Comissão padrão vazia é recusada (B-02): valida o valor cru, antes de virar número.
      const comissao = pctNumero(p.comissao);
      const folga = [...new Set(pick('folga', []))].sort((a, b) => a - b);
      const almoco = pick('almoco', null);
      const problema = profissionalProblem({ nome, comissao: p.comissao, celular: pick('celular', ''), aniversario: pick('aniversario', ''), folga, almoco });
      if (problema) throw new Error(problema);
      const id = p.id || uid();
      const obj = { ...(atual || { perm: { ...PERM_PROFISSIONAL } }), id, nome, sigla: clip(p.sigla, 3).toUpperCase() || initials(nome), cor: CORES.includes(p.cor) ? p.cor : CORES[0], area: AREAS.includes(p.area) ? p.area : 'Outros', comissao, ativo: p.ativo !== false, atende: p.atende !== false,
        celular: celularDigitos(pick('celular', '')), aniversario: aniversarioNormalizado(pick('aniversario', '')), folga, almoco };
      if (obj.id === R.userId() && obj.ativo === false) throw new Error('Você não pode inativar a si mesmo.');
      if (atual && obj.ativo === false && gestoresRestantes(obj.id, { ...obj.perm, gestao_perm: false }) === 0) throw new Error('Não é possível inativar o último gestor de permissões.');
      const ops = [];
      // Vínculo com os serviços (dois sentidos) e comissão por serviço.
      const servicos = R.all('srv');
      const temAgora = new Set(servicos.filter((x) => (x.profs || []).includes(id)).map((x) => x.id));
      let vinculados = temAgora;
      if (p.servIds !== undefined) {
        const r = planoVinculo(id, p.servIds, servicos);
        vinculados = r.vinculados;
        if (r.ops.length) { need('gestao.itens', {}, 'Você não tem permissão para alterar os serviços que o profissional executa (Configurações dos itens).'); ops.push(...r.ops); }
      }
      const regras = {};
      for (const [sid, v] of Object.entries(p.comissaoServico !== undefined ? (p.comissaoServico || {}) : (atual?.comissaoServico || {}))) {
        if (pctVazio(v) || !vinculados.has(sid)) continue; // vazio = "usa a comissão padrão" (RN-68), nunca 0%; regra de serviço que ele não faz (mais) é descartada
        const pr = pctProblem(v, `A comissão de ${R.get('srv', sid)?.nome || 'serviço'}`);
        if (pr) throw new Error(pr);
        regras[sid] = pctNumero(v);
      }
      obj.comissaoServico = regras;
      ops.unshift({ put: 'prof', obj }, audit(atual ? 'Editou profissional' : 'Criou profissional', nome));
      // Inativar apaga o acesso por PIN: para voltar, o gestor cria um PIN novo.
      if (atual && obj.ativo === false && await R.hasLogin(obj.id)) ops.push({ delKey: obj.id }, audit('Removeu acesso por PIN (inativação)', nome));
      else ops.push({ keyLabel: obj });
      await R.commit(ops);
      return obj;
    },
    async salvarPermissoes(profId, perm) {
      need('gestao.perm', {}, 'Você não tem permissão para alterar permissões.');
      const prof = R.get('prof', profId);
      if (!prof) throw new Error('Profissional não encontrado.');
      const valid = normalizarPermissoes(perm);
      if (gestoresRestantes(profId, valid) === 0) throw new Error('Precisa existir pelo menos um profissional com gestão de permissões.');
      await R.commit([{ put: 'prof', obj: { ...prof, perm: valid } }, audit('Alterou permissões', prof.nome)]);
    },
    // PIN de outro profissional. O próprio PIN é trocado em trocarMeuPin (pede o PIN atual).
    async definirPin(profId, pin) {
      need('gestao.equipe');
      if (profId === R.userId()) throw new Error('Para trocar o seu PIN, use Gestão › Meu PIN.');
      const prof = R.get('prof', profId);
      if (!prof || prof.ativo === false) throw new Error('Escolha um profissional ativo.');
      exigeNaoSuperar(prof, 'Só quem gere permissões pode definir o PIN de alguém com mais acesso do que você.');
      const prob = pinProblem(pin);
      if (prob) throw new Error(prob);
      await R.commit([{ putKey: prof, pin }, audit('Definiu PIN de acesso', prof.nome)]);
    },
    async removerAcesso(profId) {
      need('gestao.equipe');
      if (profId === R.userId()) throw new Error('Você não pode remover o seu próprio acesso.');
      const prof = R.get('prof', profId);
      if (!prof) throw new Error('Profissional não encontrado.');
      exigeNaoSuperar(prof, 'Só quem gere permissões pode remover o acesso de alguém com mais acesso do que você.');
      if (ehGestorDePermissoes(prof.perm) && await gestoresComAcesso(profId) === 0) throw new Error('Não é possível remover o acesso do último gestor de permissões.');
      await R.commit([{ delKey: profId }, audit('Removeu acesso por PIN', prof.nome)]);
    },
  };
}
