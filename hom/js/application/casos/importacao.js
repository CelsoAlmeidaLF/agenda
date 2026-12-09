// Importação em massa (RN-72): planeja (prévia sem gravar) e aplica numa transação só. Aplicar replaneja com o estado de agora,
// então duplicidade criada entre a prévia e a confirmação não passa. Leitura de arquivo é do adaptador; aqui entram as linhas.
import { planejarImportacao as planejar } from '../../domain/importacao.js';
import { PERM_PROFISSIONAL } from '../../domain/permissoes.js';
import { CORES } from '../../domain/equipe.js';
import { initials } from '../../shared/texto.js';

export function casosImportacao(ctx, d) {
  const R = ctx.cofre;
  const { need, audit, uid, est } = ctx;
  const permissao = (tipo) => {
    if (tipo === 'clientes') need('cliente.criar', {}, 'Você não tem permissão para cadastrar clientes.');
    else if (tipo === 'servicos') need('gestao.itens', {}, 'Você não tem permissão para importar serviços.');
    else if (tipo === 'profissionais') need('gestao.equipe', {}, 'Você não tem permissão para importar profissionais.');
    else throw new Error('Tipo de importação inválido.');
  };
  const estado = () => ({ clientes: R.all('cli'), servicos: R.all('srv'), profs: R.all('prof'), agoraISO: ctx.agoraISO() });
  const porta = () => { if (!ctx.importacao) throw new Error('Importação de arquivos indisponível neste ambiente.'); return ctx.importacao; };
  return {
    // Arquivos e contatos: o navegador faz a leitura (adapters/out); a tela só chama estes atalhos.
    lerPlanilha: (file, tipo) => { permissao(tipo); return porta().lerArquivo(file, tipo); },
    modeloCsv: (tipo) => porta().modeloCsv(tipo),
    modeloXlsx: () => porta().modeloXlsx(),
    contatosDisponiveis: () => !!ctx.importacao?.contatosSuporta?.(),
    escolherContatos: () => porta().contatosSelecionar(),
    causaErroContatos: (err) => porta().contatosErro(err),
    planejarImportacao(tipo, linhas) { permissao(tipo); return planejar(tipo, linhas, estado()); },
    async importar(tipo, linhas) {
      permissao(tipo);
      const plano = planejar(tipo, linhas, estado());
      if (!plano.novos.length) return { importados: 0, plano };
      const ops = [];
      if (tipo === 'clientes') {
        for (const c of plano.novos) ops.push({ put: 'cli', obj: { id: uid(), favoritos: [], ativo: true, ...c } });
      } else if (tipo === 'servicos') {
        for (const s of plano.novos) ops.push({ put: 'srv', obj: { id: uid(), ativo: true, ...s } });
      } else {
        const srvs = new Map(R.all('srv').map((s) => [s.id, { ...s, profs: [...(s.profs || [])] }]));
        const tocados = new Set();
        for (const p of plano.novos) {
          const id = uid();
          const { servIds, ...resto } = p;
          const obj = { perm: { ...PERM_PROFISSIONAL }, id, sigla: initials(p.nome), area: 'Outros', ativo: true, comissaoServico: {}, ...resto, cor: CORES.includes(p.cor) ? p.cor : CORES[0] };
          ops.push({ put: 'prof', obj }, { keyLabel: obj });
          for (const sid of servIds) { const s = srvs.get(sid); if (s && !s.profs.includes(id)) { s.profs.push(id); tocados.add(sid); } }
        }
        for (const sid of tocados) ops.push({ put: 'srv', obj: srvs.get(sid) });
      }
      ops.push(audit('Importou ' + tipo, `${plano.novos.length} novo(s)`, `${plano.existentes} já existiam, ${plano.erros.length} com erro`));
      await R.commit(ops);
      return { importados: plano.novos.length, plano };
    },
  };
}
