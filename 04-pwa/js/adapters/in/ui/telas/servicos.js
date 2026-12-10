// Serviços: tela própria (menu lateral), lista por categoria com busca e ficha do serviço (RN-47, RN-65, RN-67, RN-77).
// Quem não tem permissão dos itens (gestao.itens) vê a lista e a ficha em modo leitura.
import { h, icon, money, parseMoney, centsToInput } from '../base.js';
import { can } from '../../../../domain/permissoes.js';
import { filtrarServicos, agruparPorCategoria, rotuloDuracao, rotuloExecutores } from '../../../../domain/servicos-lista.js';
import { chipsProfissionais } from '../chips-selecao.js';
import { route, go, sheet, closeSheet, toast, erroCampo, run, field, input, emptyState, rerender, dangerBtn } from '../kit.js';

let S; // aplicação (casos de uso), injetada pela raiz de composição
let redesenhar = () => {}; // redesenha só a lista (mantém a busca e a rolagem)

export function registerServicos(app) {
  S = app;
  route('servicos', ({ de = '' }) => {
    const pode = can(S.me(), 'gestao.itens');
    const busca = input({ type: 'search', placeholder: 'Procurar serviço ou categoria', 'aria-label': 'Procurar serviço ou categoria', class: 'inp search', id: 'busca-servico' });
    const lista = h('div', { class: 'stack', id: 'lista-servicos' });
    const draw = () => {
      const ofertaveis = new Set(S.profs().filter((p) => p.atende !== false).map((p) => p.id));
      const todos = S.servicos(true);
      const vis = filtrarServicos(todos, busca.value);
      if (!todos.length) { lista.replaceChildren(emptyState('scissors', 'Nenhum serviço', pode ? 'Toque em "Novo serviço" para cadastrar o primeiro.' : 'Peça ao gestor para cadastrar os serviços.')); return; }
      if (!vis.length) { lista.replaceChildren(emptyState('search', 'Nenhum serviço encontrado', `Nada com "${busca.value.trim()}". Confira a grafia ou limpe a busca.`)); return; }
      lista.replaceChildren(...agruparPorCategoria(vis).map(({ categoria, servicos }) => h('section', { 'aria-label': categoria },
        h('h3', { class: 'gtitle' }, categoria),
        h('div', { class: 'card' }, servicos.map((s) => h('button', { class: 'srow' + (s.ativo === false ? ' off' : ''), type: 'button', 'data-srv': s.id, onclick: () => fichaServico(s.id) },
          h('span', null, h('b', null, s.nome), h('small', null, [money(s.preco), rotuloDuracao(s.duracao), rotuloExecutores(s, ofertaveis), s.ativo === false ? 'inativo' : null].filter(Boolean).join(' | '))),
          icon('right', 16, 'chev')))))));
    };
    redesenhar = draw;
    busca.addEventListener('input', draw);
    draw();
    return { title: 'Serviços', back: de === 'config' ? 'configuracoes' : null,
      body: h('div', { class: 'stack' },
        h('div', { class: 'searchbar' }, icon('search', 20), busca),
        pode ? null : h('p', { class: 'note', role: 'note' }, 'Você pode consultar os serviços. Para cadastrar ou alterar, peça ao gestor a permissão de configuração dos itens.'),
        lista),
      footer: pode ? h('button', { class: 'bar pri', type: 'button', id: 'novo-servico', onclick: () => fichaServico(null) }, icon('plus', 22), h('span', null, 'Novo serviço')) : null };
  });
}

// Mensagem do domínio -> campo certo da ficha (o erro fica junto do campo, não só num aviso que some).
function campoDoErro(msg, c) {
  if (/nome/i.test(msg)) return c.nome;
  if (/categoria/i.test(msg)) return c.categoria;
  if (/dura/i.test(msg)) return c.duracao;
  if (/pre[çc]o/i.test(msg)) return c.preco;
  return null;
}

function fichaServico(id) {
  const s = id ? S.servico(id) : null;
  if (id && !s) { toast('Serviço não encontrado.'); redesenhar(); return; }
  if (!can(S.me(), 'gestao.itens')) return fichaLeitura(s);
  const n = input({ value: s?.nome || '', maxlength: 120, autocomplete: 'off' });
  const cat = input({ value: s?.categoria || '', maxlength: 80, list: 'cats', placeholder: 'Ex.: Cílios', autocomplete: 'off' });
  const dl = h('datalist', { id: 'cats' }, [...new Set(S.servicos(true).map((x) => x.categoria))].map((c) => h('option', { value: c })));
  const dur = input({ type: 'number', min: 5, max: 720, step: 5, inputmode: 'numeric', value: s?.duracao || 30 });
  const pr = input({ inputmode: 'decimal', placeholder: '0,00', value: s ? centsToInput(s.preco) : '' });
  const profs = S.profs().filter((p) => p.atende !== false);
  const sel = new Set((s?.profs || []).filter((pid) => profs.some((p) => p.id === pid)));
  const aviso = h('p', { class: 'note', role: 'status', hidden: true }, 'Nenhum profissional marcado: ninguém poderá agendar este serviço até você escolher quem o executa.');
  const mostrarAviso = () => { aviso.hidden = sel.size > 0; };
  const quem = profs.length ? chipsProfissionais(profs, sel, { aoMudar: mostrarAviso }) : h('p', { class: 'muted small' }, 'Não há profissionais que atendam. Cadastre um em Configurações › Profissionais.');
  mostrarAviso();
  const at = h('input', { type: 'checkbox', checked: s?.ativo !== false, id: 'sat' });
  const campos = { nome: n, categoria: cat, duracao: dur, preco: pr };
  const salvar = async () => {
    try {
      await S.salvarServico({ id: s?.id, nome: n.value, categoria: cat.value, duracao: Number(dur.value), preco: pr.value.trim() ? parseMoney(pr.value) : null, profs: [...sel], ativo: at.checked });
    } catch (e) {
      const alvo = campoDoErro(e.message || '', campos);
      if (alvo) return erroCampo(alvo, e.message);
      return toast(e.message || 'Não foi possível salvar.');
    }
    closeSheet(); toast('Serviço salvo', true); redesenhar();
  };
  sheet(s ? 'Editar serviço' : 'Novo serviço', h('div', { class: 'stack', id: 'ficha-servico' },
    field('Nome', n), field('Categoria', cat, 'Escolha uma existente ou digite uma nova.'), dl,
    h('div', { class: 'row2' }, field('Duração (min)', dur, 'De 5 a 720, de 5 em 5.'), field('Preço (R$)', pr, 'Maior que zero.')),
    h('div', { class: 'field', role: 'group', 'aria-labelledby': 'lbl-quem' }, h('label', { id: 'lbl-quem' }, 'Quem executa'), quem,
      h('small', null, 'Só quem estiver marcado aparece para agendar este serviço. É o mesmo vínculo de "Serviços que faz" na ficha do profissional.')),
    aviso,
    h('label', { class: 'chk', for: 'sat' }, at, h('span', null, 'Serviço ativo')),
    s ? blocoRemocao(s) : null),
  h('button', { class: 'btn pri', type: 'button', id: 'salvar-servico', onclick: salvar }, 'Salvar'));
}

// Excluir só sem histórico, em dois toques e com auditoria (RN-65). Com histórico: explica e oferece inativar (ou reativar).
function blocoRemocao(s) {
  const uso = S.usoDe('srv', s.id);
  if (!uso.total) return h('div', { class: 'stack-s' }, h('p', { class: 'muted small' }, 'Este serviço nunca foi usado: pode ser excluído de vez.'),
    dangerBtn('Excluir serviço', () => run(() => S.excluirServico(s.id), 'Serviço excluído').then(() => { closeSheet(); redesenhar(); }).catch(() => {})));
  const alterna = (ativo) => run(() => S.salvarServico({ ...s, ativo }), ativo ? 'Serviço reativado' : 'Serviço inativado').then(() => { closeSheet(); redesenhar(); }).catch(() => {});
  return h('div', { class: 'stack-s' },
    h('div', { class: 'note', role: 'note' }, h('b', null, 'Este serviço não pode ser excluído. '), `Ele tem histórico (${uso.resumo}) que precisa ser mantido.`),
    s.ativo === false
      ? h('button', { class: 'btn', type: 'button', id: 'reativar-servico', onclick: () => alterna(true) }, 'Reativar serviço')
      : h('button', { class: 'btn', type: 'button', id: 'inativar-servico', onclick: () => alterna(false) }, 'Inativar serviço (some da agenda, o histórico fica)'));
}

// Modo leitura: sem permissão dos itens.
function fichaLeitura(s) {
  const nomes = S.profs(true).filter((p) => (s.profs || []).includes(p.id)).map((p) => p.nome);
  sheet('Serviço', h('div', { class: 'stack', id: 'ficha-servico-leitura' },
    h('div', { class: 'card pad stack-s' },
      h('b', { class: 'big' }, s.nome), h('small', { class: 'muted' }, s.categoria),
      h('div', { class: 'kv' }, h('span', null, 'Duração'), h('b', null, rotuloDuracao(s.duracao))),
      h('div', { class: 'kv' }, h('span', null, 'Preço'), h('b', null, money(s.preco))),
      h('div', { class: 'kv' }, h('span', null, 'Situação'), h('b', null, s.ativo === false ? 'Inativo' : 'Ativo'))),
    h('div', { class: 'field' }, h('label', null, 'Quem executa'), h('p', null, nomes.length ? nomes.join(', ') : 'Ninguém executa este serviço.')),
    h('p', { class: 'note', role: 'note' }, 'Somente leitura: alterar serviços exige a permissão de configuração dos itens.')));
}
