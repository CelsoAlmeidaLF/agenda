// Configurações › Estabelecimento › Status dos agendamentos (RN-06): lista, ordem, status inicial e edição de cada status.
// Toda a regra mora em application/casos/status.js; aqui só há interface. Erros do caso de uso aparecem no campo ou na folha.
import { h, icon } from '../base.js';
import { can } from '../../../../domain/permissoes.js';
import { PAPEL, NOME_MAX } from '../../../../domain/status.js';
import { route, sheet, closeSheet, toast, erroCampo, field, input, select, emptyState, dangerBtn } from '../kit.js';

let S; // aplicação (casos de uso), injetada pela raiz de composição

// Cores sugeridas: todas passam de 4,5:1 na forma como o app mostra o texto do status (ver contrasteStatus).
export const CORES_SUGERIDAS = [['Azul', '#1eaee8'], ['Índigo', '#5b73c4'], ['Roxo', '#7a52d1'], ['Rosa', '#c2255c'], ['Vermelho', '#c62828'],
  ['Laranja', '#f08a24'], ['Amarelo', '#d9a800'], ['Verde', '#16a34a'], ['Verde-limão', '#7cb342'], ['Cinza', '#7d7f86']];

// ---------- Contraste (WCAG 2.2, 1.4.3) ----------
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (a, b, pa) => a.map((v, i) => Math.round(v * pa + b[i] * (1 - pa))); // mistura em sRGB, igual ao color-mix do CSS
const lum = ([r, g, b]) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const razao = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const BRANCO = [255, 255, 255], PRETO = [0, 0, 0];
// O app não escreve texto branco sobre a cor: a cor é marcador (ponto e borda) e o texto é a própria cor escurecida (50% com preto),
// sobre branco (sigla do cartão) ou sobre a cor clareada a 18% (pílula e botão de status). Mede os dois e devolve o pior.
export function contrasteStatus(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex || '')) return null;
  const c = rgb(hex), texto = mix(c, PRETO, 0.5);
  return Math.min(razao(texto, BRANCO), razao(texto, mix(c, BRANCO, 0.18)));
}
const fmtRazao = (r) => r.toFixed(1).replace('.', ',') + ':1';

const MOTIVO_FIXO = { [PAPEL.INICIAL]: 'Marcado', [PAPEL.CONFIRMADO]: 'Confirmado', [PAPEL.CANCELADO]: 'Cancelado' };
let uid = 0;
const novoId = (p) => `${p}${++uid}`;

export function registerStatus(app) {
  S = app;
  route('status', () => {
    if (!can(S.me(), 'gestao.status')) return { title: 'Status dos agendamentos', back: 'configuracoes', body: emptyState('lock', 'Sem acesso', 'Peça ao gestor para liberar as Configurações do estabelecimento.') };
    const lista = h('ul', { class: 'card stlist' });
    const inicialBox = h('div', { class: 'card pad stack-s' });
    const aviso = h('p', { class: 'sr', role: 'status', 'aria-live': 'polite' });
    const body = h('div', { class: 'stack' },
      h('p', { class: 'muted' }, 'Os status marcam em que ponto está cada atendimento. Mude nome, cor e ordem, escolha para onde cada um pode ir e o que ele faz na agenda.'),
      inicialBox,
      h('div', null, h('h3', { class: 'gtitle' }, 'Status'), lista),
      h('p', { class: 'muted small' }, 'Os status de fábrica podem ser renomeados, mas não excluídos. Um status em uso só pode ser desativado.'),
      aviso);

    const desenhar = (foco) => {
      const todos = S.listarStatus();
      const ini = S.statusInicial();
      desenharInicial(inicialBox, todos, ini, () => desenhar());
      lista.replaceChildren(...todos.map((s, i) => linha(s, i, todos, ini, { desenhar, aviso })));
      if (foco) (lista.querySelector(foco) || document.querySelector('.fab'))?.focus();
    };
    desenhar();
    return { title: 'Status dos agendamentos', sub: S.est().nome, back: 'configuracoes', body, fab: { label: 'Novo status', onclick: () => editarStatus(null, () => desenhar('.nada')) } };
  });
}

function desenharInicial(box, todos, ini, aposSalvar) {
  const opcoes = todos.filter((s) => s.ativo && s.id !== PAPEL.PAGO).map((s) => [s.id, s.nome]);
  const sel = select(opcoes, ini.id, { id: 'st-inicial' });
  const btn = h('button', { class: 'btn', type: 'button', onclick: async () => {
    btn.disabled = true;
    try { await S.definirStatusInicial(sel.value); toast('Status inicial salvo', true); aposSalvar(); }
    catch (e) { erroCampo(sel, e.message); btn.disabled = false; }
  } }, 'Salvar status inicial');
  box.replaceChildren(field('Status inicial dos agendamentos novos', sel, 'Todo agendamento novo começa neste status, e é para ele que o item volta ao mudar data, hora ou profissional de um agendamento Confirmado. Pode ser qualquer status ativo, menos Pago.'), btn);
}

function linha(s, i, todos, ini, { desenhar, aviso }) {
  const ehIni = s.id === ini.id;
  const marcas = [s.sistema ? 'sistema' : null, ehIni ? 'inicial' : null, s.ativo ? null : 'inativo', s.emUso ? `em uso: ${s.emUso}` : null].filter(Boolean);
  const mover = async (delta) => {
    const ids = todos.map((x) => x.id);
    const j = i + delta;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    try {
      await S.reordenarStatus(ids);
      aviso.textContent = `${s.nome} agora é o ${j + 1}º de ${ids.length}.`;
      // O foco acompanha o status movido; no limite da lista, passa para o botão oposto (o desabilitado não recebe foco).
      const alvo = delta < 0 ? (j === 0 ? 'desce' : 'sobe') : (j === ids.length - 1 ? 'sobe' : 'desce');
      desenhar(`[data-id="${s.id}"] .st-${alvo}`);
    } catch (e) { toast(e.message); }
  };
  const botao = (cls, nome, ic, delta, off) => h('button', { class: 'hbtn ' + cls, type: 'button', 'aria-label': `${nome} ${s.nome}`, disabled: off, onclick: () => mover(delta) }, icon(ic, 20));
  return h('li', { class: 'strow' + (s.ativo ? '' : ' off'), 'data-id': s.id },
    h('i', { class: 'stdot', style: { '--sc': s.cor }, 'aria-hidden': 'true' }),
    h('button', { class: 'stmain', type: 'button', 'aria-label': `Editar o status ${s.nome}${marcas.length ? '. ' + marcas.join(', ') : ''}`, onclick: () => editarStatus(s, () => desenhar(`[data-id="${s.id}"] .stmain`)) },
      h('span', { class: 'stn' }, h('b', null, s.nome), marcas.length ? h('span', { class: 'tags' }, marcas.map((m) => h('span', { class: 'tag' + (m.startsWith('em uso') ? ' uso' : '') }, m))) : null),
      icon('right', 16, 'chev')),
    h('div', { class: 'stmv' }, botao('st-sobe', 'Subir', 'up', -1, i === 0), botao('st-desce', 'Descer', 'down', 1, i === todos.length - 1)));
}

// Interruptor acessível: caixa com role=switch, nome pelo título e explicação ligada por aria-describedby.
function interruptor(titulo, desc, marcado, { desabilitado = false } = {}) {
  const id = novoId('sw'), t = id + '-t', d = id + '-d';
  const inp = h('input', { type: 'checkbox', role: 'switch', id, checked: marcado, disabled: desabilitado, 'aria-labelledby': t, 'aria-describedby': d });
  const el = h('label', { class: 'swrow' + (desabilitado ? ' off' : ''), for: id }, h('span', { class: 'swt' }, h('b', { id: t }, titulo), h('small', { id: d }, desc)), inp);
  return { el, inp };
}

function editarStatus(s, aposSalvar) {
  const novo = !s;
  const travado = s?.id === PAPEL.PAGO; // Pago é todo travado (RN-06.5): a folha só mostra
  const todos = S.listarStatus();
  const ini = S.statusInicial();
  const outros = todos.filter((x) => x.id !== s?.id && x.ativo && x.id !== PAPEL.PAGO);
  let cor = s?.cor || '#1eaee8';
  const estavaAtivo = s ? s.ativo : true;

  // Nome
  const nome = input({ value: s?.nome || '', maxlength: NOME_MAX, disabled: travado, autocomplete: 'off' });
  const fNome = field('Nome', nome, `Até ${NOME_MAX} caracteres. Não pode repetir o nome de outro status.`);

  // Cor: sugeridas (radio) + seletor livre
  const picker = h('input', { type: 'color', class: 'colorpick', id: novoId('cor'), value: cor, disabled: travado, 'aria-label': 'Escolher outra cor' });
  const hex = h('code', { class: 'hex' }, cor);
  const sugeridas = CORES_SUGERIDAS.map(([n, c]) => {
    const r = h('input', { type: 'radio', name: 'cor-sug', value: c, checked: c === cor, disabled: travado, 'aria-label': `${n} ${c}`, onchange: () => setCor(c) });
    return h('label', { class: 'sw' }, r, h('i', { style: { '--c': c } }));
  });
  const fCor = h('div', { class: 'field' }, h('label', { for: picker.id }, 'Cor'),
    h('div', { class: 'chips', role: 'radiogroup', 'aria-label': 'Cores sugeridas' }, sugeridas),
    h('div', { class: 'corpick' }, picker, h('span', { class: 'muted small' }, 'Outra cor:'), hex));

  // Prévia e contraste
  const previa = h('span', { class: 'pill', style: { '--sc': cor } }, s?.nome || 'Novo status');
  const razaoTxt = h('small', { class: 'muted' });
  const caixaContraste = h('div', { class: 'aviso-c', role: 'status' });
  let tc;
  const medir = () => {
    const r = contrasteStatus(cor);
    razaoTxt.textContent = r ? `Contraste do texto: ${fmtRazao(r)}` : '';
    if (r && r < 4.5) caixaContraste.replaceChildren(h('p', { class: 'note' }, h('b', null, 'Contraste baixo. '), `O texto deste status fica com ${fmtRazao(r)}, abaixo do mínimo de 4,5:1, e pode ser difícil de ler. Escolha uma cor mais escura ou mais viva.`));
    else caixaContraste.replaceChildren();
  };
  function setCor(c) {
    cor = c.toLowerCase();
    picker.value = cor; hex.textContent = cor;
    previa.style.setProperty('--sc', cor);
    for (const r of sugeridas) { const i = r.querySelector('input'); i.checked = i.value === cor; }
    clearTimeout(tc); tc = setTimeout(medir, 350); // o seletor dispara a cada movimento: o leitor de tela só ouve o fim
  }
  picker.addEventListener('input', () => setCor(picker.value));
  nome.addEventListener('input', () => { previa.textContent = nome.value.trim() || 'Novo status'; });
  medir();

  // Comportamento
  const bloq = travado;
  const swOcupa = interruptor('Ocupa horário', 'Bloqueia a agenda do profissional e confere conflito de horário, entra no fechamento e é cobrado. Ao ligar num status que já tem itens, o app confere os conflitos.', s ? s.ocupaHorario : true, { desabilitado: bloq });
  const swPend = interruptor('Conta como pendente', 'Atendimento em aberto: entra no fechamento e na comissão prevista.', s ? s.pendente : true, { desabilitado: bloq });
  const swLemb = interruptor('Recebe lembrete', 'Entra na lista de lembretes por WhatsApp.', s ? s.lembrete : false, { desabilitado: bloq });

  // Transições
  const marcados = new Set(s ? s.transicoes : outros.map((x) => x.id));
  const checks = outros.map((x) => ({ x, inp: h('input', { type: 'checkbox', checked: marcados.has(x.id), disabled: travado }) }));
  const fTrans = travado
    ? h('p', { class: 'muted small' }, 'Pago é definido só pelo fechamento da comanda e só sai anulando o fechamento. Por isso não tem para onde ir nem pode ser editado.')
    : h('fieldset', { class: 'pg stfs' }, h('legend', null, 'Pode ir para'),
      h('p', { class: 'muted small' }, 'Os status que podem ser escolhidos a partir deste. Status desativados e Pago não aparecem aqui.'),
      checks.length ? checks.map(({ x, inp }) => h('label', { class: 'chk' }, inp, h('span', null, h('i', { class: 'stdot sm', style: { '--sc': x.cor }, 'aria-hidden': 'true' }), x.nome))) : h('p', { class: 'muted' }, 'Não há outros status ativos.'));

  // Ativo
  const fixo = s && (travado || s.id in MOTIVO_FIXO || s.id === ini.id);
  const motivoFixo = !s ? '' : travado ? 'Pago não se desativa.' : s.id in MOTIVO_FIXO ? `${MOTIVO_FIXO[s.id]} é um status de sistema e não se desativa.` : s.id === ini.id ? `${s.nome} é o status inicial. Escolha outro status inicial para poder desativá-lo.` : '';
  const swAtivo = novo ? null : interruptor('Ativo', fixo ? motivoFixo : 'Um status inativo some das opções de destino e não pode ser o status inicial. Os itens que já estão nele continuam mostrando nome e cor.', estavaAtivo, { desabilitado: fixo });
  const avisoAtivo = h('div', { class: 'aviso-c ativo', role: 'status' });
  // Opção de dar acesso a este status a partir dos outros (padrão ligada ao criar; desligada ao reativar)
  const chkTodos = h('input', { type: 'checkbox', checked: novo });
  const boxTodos = h('label', { class: 'chk todos', hidden: !novo }, chkTodos, h('span', null, h('b', null, 'Permitir chegar a este status a partir de todos'), h('small', { class: 'muted bloco' }, 'Marca este status como destino em cada status ativo (menos Pago). Sem isto, os outros status não terão seta para ele.')));
  const reflete = () => {
    if (!swAtivo) return;
    const ativo = swAtivo.inp.checked;
    if (estavaAtivo && !ativo) {
      const uso = s.emUso ? ` ${s.emUso === 1 ? '1 item continua' : s.emUso + ' itens continuam'} neste status e segue com ele.` : '';
      avisoAtivo.replaceChildren(h('p', { class: 'note' }, h('b', null, 'Ao salvar, ' + s.nome + ' sai dos destinos de todos os outros status. '), 'Se você reativá-lo depois, as setas não voltam sozinhas: será preciso marcá-lo de novo em cada status.' + uso));
    } else avisoAtivo.replaceChildren();
    boxTodos.hidden = !(!estavaAtivo && ativo);
    if (!estavaAtivo && ativo) avisoAtivo.replaceChildren(h('p', { class: 'note' }, 'As setas que levavam a este status foram removidas quando ele foi desativado. Marque a opção abaixo para refazê-las.'));
  };
  swAtivo?.inp.addEventListener('change', reflete);

  // Excluir (só status criado por você, sem uso e que não seja o inicial)
  let excluir = null;
  if (s) {
    const motivo = s.sistema ? `${s.nome} é um status de sistema e não pode ser excluído.` : s.id === ini.id ? `${s.nome} é o status inicial. Escolha outro status inicial antes de excluir.`
      : s.emUso ? `${s.emUso === 1 ? '1 item usa' : s.emUso + ' itens usam'} este status. Desative-o em vez de excluir.` : '';
    const dId = novoId('ex');
    const btn = motivo
      ? h('button', { class: 'btn danger', type: 'button', disabled: true, 'aria-describedby': dId }, 'Excluir status')
      : dangerBtn('Excluir status', async () => {
        try { await S.excluirStatus(s.id); closeSheet(false); toast('Status excluído', true); aposSalvar(true); } catch (e) { erroFolha(e.message); }
      });
    if (!motivo) btn.setAttribute('aria-describedby', dId);
    excluir = h('div', { class: 'stack-s exclui' }, h('h3', { class: 'gtitle sm' }, 'Excluir'), btn, h('small', { id: dId, class: 'muted' }, motivo || 'Sem nenhum item usando, pode ser excluído. Não dá para desfazer.'));
  }

  // Erro da folha (fica no rodapé, sempre visível) e erro de campo
  const erroBox = h('div', { class: 'err-folha' });
  function erroFolha(msg) { erroBox.replaceChildren(h('p', { class: 'err campo', role: 'alert' }, msg)); }
  const roteia = (msg) => {
    if (/Informe o nome|nome do status|Já existe um status chamado/.test(msg)) return erroCampo(nome, msg);
    if (/^Cor inválida/.test(msg)) return erroCampo(picker, msg);
    return erroFolha(msg);
  };

  const salvar = async (ev) => {
    const b = ev.currentTarget;
    erroBox.replaceChildren();
    document.querySelectorAll('.sheet-root .field .err.campo').forEach((e) => e.remove());
    b.disabled = true;
    try {
      const dados = { id: s?.id, nome: nome.value, cor, transicoes: checks.filter((c) => c.inp.checked).map((c) => c.x.id),
        ocupaHorario: swOcupa.inp.checked, pendente: swPend.inp.checked, lembrete: swLemb.inp.checked };
      if (swAtivo) dados.ativo = swAtivo.inp.checked;
      const salvo = await S.salvarStatus(dados);
      if (chkTodos.checked && !boxTodos.hidden) {
        for (const o of S.listarStatus()) {
          if (o.id === salvo.id || !o.ativo || o.id === PAPEL.PAGO || o.transicoes.includes(salvo.id)) continue;
          await S.salvarStatus({ id: o.id, transicoes: [...o.transicoes, salvo.id] });
        }
      }
      closeSheet(false); toast('Status salvo', true); aposSalvar(true);
    } catch (e) { roteia(e.message || 'Não foi possível salvar.'); b.disabled = false; }
  };

  const corpo = h('div', { class: 'stack' },
    travado ? h('p', { class: 'note' }, 'Pago é um status do sistema, definido só pelo fechamento da comanda. Aqui ele é só para consulta.') : null,
    fNome, fCor,
    h('div', { class: 'stack-s' }, h('div', { class: 'previa' }, h('span', { class: 'muted small' }, 'Como aparece:'), previa), razaoTxt, caixaContraste),
    h('fieldset', { class: 'pg stfs' }, h('legend', null, 'O que este status faz'), swOcupa.el, swPend.el, swLemb.el, h('p', { class: 'muted small' }, 'Com os dois primeiros desligados, o item fica fora do fechamento, como o Cancelado.')),
    fTrans,
    swAtivo ? swAtivo.el : null, avisoAtivo, boxTodos,
    novo ? h('small', { class: 'muted' }, 'Sugestão para status novo: ocupa horário e conta como pendente ligados, lembrete desligado.') : null,
    excluir);

  sheet(novo ? 'Novo status' : travado ? s.nome : 'Editar status', corpo, travado ? null : [erroBox, h('button', { class: 'btn pri', type: 'button', onclick: salvar }, 'Salvar')]);
}
