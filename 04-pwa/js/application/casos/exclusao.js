// Exclusão de verdade de cliente, serviço, profissional e produto, só quando NÃO há histórico (RN-65).
// Histórico = algum agendamento, item de comanda, fechamento ou lançamento ligado ao cadastro. Com histórico, a regra manda
// inativar (a exclusão apagaria dados que o caixa, as comissões e os relatórios ainda usam). Tudo grava numa transação só.
import { excede, ehGestorDePermissoes } from '../../domain/permissoes.js';
import { Denied } from '../erros.js';

const ROTULO = { cli: 'cliente', srv: 'serviço', prof: 'profissional', prod: 'produto' };

export function casosExclusao(ctx, d) {
  const R = ctx.cofre;
  const { need, audit, me } = ctx;

  const permissao = (tipo, id) => {
    if (tipo === 'cli') need('cliente.editar', { ehMeuCliente: d.ehMeuCliente(id) }, 'Você não tem permissão para excluir este cliente.');
    else if (tipo === 'prof') need('gestao.equipe', {}, 'Você não tem permissão para excluir profissionais.');
    else need('gestao.itens', {}, `Você não tem permissão para excluir ${tipo === 'srv' ? 'serviços' : 'produtos'}.`);
  };
  const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

  // Conta o que prende o cadastro. A leitura é do cofre inteiro, sem o filtro de visibilidade: a regra não pode depender de quem pergunta.
  function usoInterno(tipo, id) {
    const itens = R.all('item'), fechs = R.all('fech'), lancs = R.all('lanc');
    let agendamentos = 0, comandas = 0, fechamentos = 0, lancamentos = 0;
    if (tipo === 'cli') {
      agendamentos = itens.filter((i) => i.cliId === id).length;
      comandas = R.all('comanda').filter((c) => c.cliId === id).length;
      fechamentos = fechs.filter((f) => f.cliId === id).length;
      lancamentos = lancs.filter((l) => l.conta === 'cli:' + id).length;
    } else if (tipo === 'srv') {
      agendamentos = itens.filter((i) => i.srvId === id).length;
    } else if (tipo === 'prof') {
      agendamentos = itens.filter((i) => i.profId === id).length;
      // Quem fechou comandas ou lançou no caixa também tem histórico: o nome dele está gravado nesses registros (autor).
      fechamentos = fechs.filter((f) => f.autor === id || f.linhas.some((l) => l.profId === id) || f.gorjeta?.profId === id || (f.estornos || []).some((e) => e.por === id || (e.comissoes || []).some((c) => c.profId === id))).length;
      lancamentos = lancs.filter((l) => l.conta === 'prof:' + id || l.autor === id).length;
    } else if (tipo === 'prod') {
      agendamentos = itens.filter((i) => i.prodId === id).length;
      fechamentos = fechs.filter((f) => f.linhas.some((l) => l.prodId === id)).length;
    }
    const partes = [];
    if (agendamentos) partes.push(plural(agendamentos, tipo === 'cli' || tipo === 'prof' ? 'agendamento ou item de comanda' : 'item de comanda', tipo === 'cli' || tipo === 'prof' ? 'agendamentos ou itens de comanda' : 'itens de comanda'));
    if (comandas) partes.push(plural(comandas, 'comanda', 'comandas'));
    if (fechamentos) partes.push(plural(fechamentos, 'fechamento', 'fechamentos'));
    if (lancamentos) partes.push(plural(lancamentos, 'lançamento', 'lançamentos'));
    return { agendamentos, comandas, fechamentos, lancamentos, total: agendamentos + comandas + fechamentos + lancamentos, resumo: partes.join(', ') };
  }

  function exigeSemHistorico(tipo, id, nome) {
    const u = usoInterno(tipo, id);
    if (u.total) throw new Error(`Este ${ROTULO[tipo]} (${nome}) tem histórico (${u.resumo}) e não pode ser excluído. Inative-o: o histórico fica guardado.`);
  }
  const existe = (tipo, id) => { const o = R.get(tipo, id); if (!o) throw new Error(`${ROTULO[tipo][0].toUpperCase()}${ROTULO[tipo].slice(1)} não encontrado.`); return o; };

  return {
    // Para a tela decidir entre "Excluir" e "Inativar".
    usoDe(tipo, id) {
      if (!ROTULO[tipo]) throw new Error('Tipo inválido.');
      existe(tipo, id);
      permissao(tipo, id);
      return usoInterno(tipo, id);
    },

    async excluirCliente(id) {
      const c = existe('cli', id);
      permissao('cli', id);
      exigeSemHistorico('cli', id, c.nome);
      await R.commit([{ del: 'cli', id }, audit('Excluiu cliente', c.nome, 'sem histórico')]);
    },

    async excluirServico(id) {
      const s = existe('srv', id);
      permissao('srv', id);
      exigeSemHistorico('srv', id, s.nome);
      const ops = [{ del: 'srv', id }];
      // A regra de comissão por serviço morre com o serviço (RN-68).
      for (const p of R.all('prof')) if (p.comissaoServico && id in p.comissaoServico) { const { [id]: _, ...resto } = p.comissaoServico; ops.push({ put: 'prof', obj: { ...p, comissaoServico: resto } }); }
      ops.push(audit('Excluiu serviço', s.nome, 'sem histórico'));
      await R.commit(ops);
    },

    async excluirProduto(id) {
      const p = existe('prod', id);
      permissao('prod', id);
      exigeSemHistorico('prod', id, p.nome);
      await R.commit([{ del: 'prod', id }, audit('Excluiu produto', p.nome, 'sem histórico')]);
    },

    async excluirProfissional(id) {
      const p = existe('prof', id);
      permissao('prof', id);
      if (id === R.userId()) throw new Error('Você não pode excluir a si mesmo.');
      if (p.id !== R.userId() && excede(p.perm, me().perm) && !ctx.can('gestao.perm')) throw new Denied('Só quem gere permissões pode excluir um profissional com mais acesso do que você.');
      if (ehGestorDePermissoes(p.perm) && !d.profs().some((x) => x.id !== id && ehGestorDePermissoes(x.perm))) throw new Error('Não é possível excluir o último gestor de permissões.');
      exigeSemHistorico('prof', id, p.nome);
      const ops = [{ del: 'prof', id }];
      // Solta tudo o que apontava para ele, na mesma transação: vínculos em serviços, comissão de venda em produtos, favoritos e bloqueios.
      for (const s of R.all('srv')) if ((s.profs || []).includes(id)) ops.push({ put: 'srv', obj: { ...s, profs: s.profs.filter((x) => x !== id) } });
      for (const pr of R.all('prod')) if (pr.comissoes && id in pr.comissoes) { const { [id]: _, ...resto } = pr.comissoes; ops.push({ put: 'prod', obj: { ...pr, comissoes: resto } }); }
      for (const c of R.all('cli')) if ((c.favoritos || []).includes(id)) ops.push({ put: 'cli', obj: { ...c, favoritos: c.favoritos.filter((x) => x !== id) } });
      for (const b of R.all('bloq')) if (b.profId === id) ops.push({ del: 'bloq', id: b.id });
      if (await R.hasLogin(id)) ops.push({ delKey: id });
      ops.push(audit('Excluiu profissional', p.nome, 'sem histórico'));
      await R.commit(ops);
    },
  };
}
