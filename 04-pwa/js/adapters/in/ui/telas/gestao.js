// Configurações: ajustes do estabelecimento, horário, caixa, serviços, equipe, permissões e segurança.
import { confirmarComPin, definirPinNovo } from '../pin-tela.js';
import { trocarMeuPinTela, ativarBiometriaTela } from './pin-fluxos.js';
import { h, icon, money, parseMoney, centsToInput, fmtDateTime, onlyDigits, fmtPhone, DIAS } from '../base.js';
import { can, PERM_CATALOG } from '../../../../domain/permissoes.js';
import { CORES, AREAS, SERVICO_PRINCIPAL, UFS } from '../../../../domain/equipe.js';
import { route, go, sheet, closeSheet, toast, erroCampo, run, field, input, celularInput, select, avatar, emptyState, navRow, rerender, dangerBtn, pill } from '../kit.js';

let S; // aplicação (casos de uso), injetada pela raiz de composição

export function registerGestao(app) {
  S = app;
  route('estabelecimento', () => {
    if (!can(S.me(), 'gestao.est')) return deny('Estabelecimento');
    const e = S.est();
    const f = {
      nome: input({ value: e.nome, maxlength: 80 }), servicoPrincipal: select(SERVICO_PRINCIPAL.map((x) => [x, x]), e.servicoPrincipal),
      razao: input({ value: e.razao, maxlength: 120 }), cnpj: input({ value: e.cnpj, maxlength: 18, inputmode: 'numeric', placeholder: '00.000.000/0000-00' }),
      cep: input({ value: e.endereco.cep, maxlength: 9, inputmode: 'numeric' }), rua: input({ value: e.endereco.rua, maxlength: 120 }), num: input({ value: e.endereco.num, maxlength: 10 }), comp: input({ value: e.endereco.comp, maxlength: 40, placeholder: 'Opcional' }),
      bairro: input({ value: e.endereco.bairro, maxlength: 60 }), cidade: input({ value: e.endereco.cidade, maxlength: 60 }), uf: select(UFS.map((x) => [x, x]), e.endereco.uf),
      tel1: input({ value: fmtPhone(e.tel1), inputmode: 'tel', maxlength: 20 }), tel2: input({ value: fmtPhone(e.tel2), inputmode: 'tel', maxlength: 20, placeholder: 'Opcional' }), email: input({ value: e.email, type: 'email', maxlength: 120, placeholder: 'Opcional' }),
    };
    const salvar = () => {
      const cnpj = onlyDigits(f.cnpj.value);
      if (cnpj && cnpj.length !== 14) return erroCampo(f.cnpj, 'O CNPJ deve ter 14 números.');
      run(() => S.salvarEstabelecimento({ nome: f.nome.value, servicoPrincipal: f.servicoPrincipal.value, razao: f.razao.value.trim(), cnpj: f.cnpj.value.trim(),
        endereco: { cep: f.cep.value.trim(), rua: f.rua.value.trim(), num: f.num.value.trim(), comp: f.comp.value.trim(), bairro: f.bairro.value.trim(), cidade: f.cidade.value.trim(), uf: f.uf.value },
        tel1: onlyDigits(f.tel1.value), tel2: onlyDigits(f.tel2.value), email: f.email.value.trim() }), 'Dados salvos').catch(() => {});
    };
    return { title: 'Estabelecimento', back: 'configuracoes', body: h('div', { class: 'stack' },
      h('div', { class: 'card pad stack' }, field('Nome', f.nome, 'Nome ou marca pela qual o estabelecimento é conhecido.'), field('Serviço principal', f.servicoPrincipal), field('Razão social', f.razao), field('CNPJ', f.cnpj)),
      h('h3', { class: 'gtitle' }, 'Endereço'),
      h('div', { class: 'card pad stack' }, h('div', { class: 'row2' }, field('CEP', f.cep), field('Estado', f.uf)), field('Rua', f.rua), h('div', { class: 'row2' }, field('Número', f.num), field('Complemento', f.comp)), h('div', { class: 'row2' }, field('Bairro', f.bairro), field('Cidade', f.cidade))),
      h('h3', { class: 'gtitle' }, 'Contatos'),
      h('div', { class: 'card pad stack' }, h('p', { class: 'muted small' }, 'O número principal e o e-mail aparecem nas mensagens enviadas aos clientes.'), h('div', { class: 'row2' }, field('Número principal', f.tel1), field('Número secundário', f.tel2)), field('E-mail', f.email))),
      footer: h('button', { class: 'bar pri', onclick: salvar }, h('span', null, 'Salvar alterações')) };
  });

  route('horario', () => {
    if (!can(S.me(), 'gestao.est')) return deny('Horário de funcionamento');
    const hor = structuredClone(S.est().horario);
    const box = h('div', { class: 'stack' });
    const draw = () => {
      box.replaceChildren(...[1, 2, 3, 4, 5, 6, 0].map((d) => h('div', null, h('h3', { class: 'gtitle' }, DIAS[d]), h('div', { class: 'card' },
        hor[d].length ? hor[d].map((iv, i) => h('div', { class: 'ivrow' },
          input({ type: 'time', value: iv[0], step: 300, 'aria-label': `${DIAS[d]} início`, onchange: (e) => { iv[0] = e.target.value; } }), h('span', null, 'até'),
          input({ type: 'time', value: iv[1], step: 300, 'aria-label': `${DIAS[d]} fim`, onchange: (e) => { iv[1] = e.target.value; } }),
          h('button', { class: 'hbtn', 'aria-label': 'Remover intervalo', onclick: () => { hor[d].splice(i, 1); draw(); } }, icon('close', 18)))) : h('div', { class: 'ivrow muted' }, 'Estabelecimento fechado'),
        h('button', { class: 'link right block', onclick: () => { hor[d].push(hor[d].length ? ['13:00', '19:00'] : ['08:00', '19:00']); draw(); } }, '+ Adicionar intervalo')))));
    };
    draw();
    return { title: 'Horário de funcionamento', back: 'configuracoes', body: h('div', { class: 'stack' }, h('p', { class: 'muted' }, 'Indique os dias e horários de atendimento. Use mais de um intervalo para marcar pausas, como o almoço.'), box),
      footer: h('button', { class: 'bar pri', onclick: () => run(() => S.salvarHorario(hor), 'Horário salvo').catch(() => {}) }, h('span', null, 'Salvar horário')) };
  });

  route('preferencias', () => {
    if (!can(S.me(), 'gestao.est')) return deny('Agenda e caixa');
    const e = S.est();
    const slot = select([[15, '15 minutos'], [30, '30 minutos'], [60, '60 minutos']], e.slot);
    const opt = (val, t, d) => h('label', { class: 'radio' }, h('input', { type: 'radio', name: 'cx', value: val, checked: e.usaCaixa === (val === 'sim') }), h('span', null, h('b', null, t), h('small', null, d)));
    const body = h('div', { class: 'stack' },
      h('div', { class: 'card pad' }, field('Intervalo da grade da agenda', slot)),
      h('h3', { class: 'gtitle' }, 'Fechamento de caixa'),
      h('p', { class: 'muted' }, 'O estabelecimento usa fechamento de caixa para controlar entradas e saídas?'),
      h('div', { class: 'card' }, opt('nao', 'Não', 'O estabelecimento não usa fechamento de caixa.'), opt('sim', 'Sim', 'É preciso informar todo dia o valor inicial do caixa.')));
    return { title: 'Agenda e caixa', back: 'configuracoes', body,
      footer: h('button', { class: 'bar pri', onclick: () => run(() => S.salvarPreferencias({ slot: Number(slot.value), usaCaixa: body.querySelector('input[name=cx]:checked')?.value === 'sim' }), 'Preferências salvas').catch(() => {}) }, h('span', null, 'Salvar')) };
  });

  route('servicos', () => {
    if (!can(S.me(), 'gestao.itens')) return deny('Serviços');
    const all = S.servicos(true);
    const cats = new Map();
    for (const s of all) { if (!cats.has(s.categoria)) cats.set(s.categoria, []); cats.get(s.categoria).push(s); }
    return { title: 'Serviços', back: 'configuracoes',
      body: all.length ? h('div', { class: 'stack' }, [...cats].map(([c, ss]) => h('div', null, h('h3', { class: 'gtitle' }, c), h('div', { class: 'card' }, ss.map((s) => h('button', { class: 'srow' + (s.ativo === false ? ' off' : ''), onclick: () => editarServico(s) }, h('span', null, h('b', null, s.nome), h('small', null, `${money(s.preco)} | ${s.duracao >= 60 ? Math.floor(s.duracao / 60) + 'h' + (s.duracao % 60 ? ' ' + (s.duracao % 60) + 'm' : '') : s.duracao + ' min'}${s.ativo === false ? ' · inativo' : ''}`)), icon('right', 16, 'chev'))))))) : emptyState('scissors', 'Nenhum serviço', 'Toque em + para cadastrar.'),
      fab: { label: 'Novo serviço', onclick: () => editarServico(null) } };
  });

  route('profissionais', async () => {
    if (!can(S.me(), 'gestao.equipe')) return deny('Equipe');
    const logins = new Set((await S.acessos()).map((l) => l.id));
    return { title: 'Profissionais', back: 'configuracoes',
      body: h('div', { class: 'card' }, S.profs(true).map((p) => h('button', { class: 'prow' + (p.ativo === false ? ' off' : ''), onclick: () => editarProf(p, logins.has(p.id)) }, avatar(p, 46),
        h('span', { class: 'pn' }, h('b', null, p.nome), h('small', null, `${p.area} · comissão ${p.comissao}%${p.ativo === false ? ' · inativo' : ''}`)),
        logins.has(p.id) ? pill('Com PIN', '#16a34a') : pill('Sem acesso', '#7d7f86')))),
      fab: { label: 'Novo profissional', onclick: () => editarProf(null, false) } };
  });

  route('permissoes', ({ id }) => {
    const me = S.me();
    if (!can(me, 'gestao.perm')) return deny('Permissões');
    const p = S.prof(id);
    if (!p) return deny('Permissões');
    const perm = { ...p.perm };
    const box = h('div', { class: 'stack' });
    const draw = () => box.replaceChildren(...PERM_CATALOG.map((area) => h('details', { class: 'card perm', open: true },
      h('summary', null, h('b', null, area.area), icon('down', 18, 'chev')),
      area.grupos.map((g) => h('fieldset', { class: 'pg' }, h('legend', null, g.t),
        g.ops.map((txt, lvl) => [
          h('label', { class: 'radio' + (perm[g.k] === lvl ? ' on' : '') }, h('input', { type: 'radio', name: g.k, checked: perm[g.k] === lvl, onchange: () => { perm[g.k] = lvl; draw(); } }), h('span', null, txt)),
          perm[g.k] === lvl ? (g.extras?.[lvl] || []).map(([ek, et]) => h('label', { class: 'chk sub' }, h('input', { type: 'checkbox', checked: !!perm[ek], onchange: (e) => { perm[ek] = e.target.checked; } }), h('span', null, et))) : null,
        ]))))));
    draw();
    return { title: 'Permissões', sub: p.nome, back: 'profissionais', body: box,
      footer: h('button', { class: 'bar pri', onclick: () => run(() => S.salvarPermissoes(p.id, perm), 'Permissões salvas').then(() => go('profissionais')).catch(() => {}) }, h('span', null, 'Salvar permissões')) };
  });

  route('meupin', async () => ({ title: 'Meu PIN e biometria', back: 'configuracoes', body: h('div', { class: 'stack' },
    h('div', { class: 'card pad stack-s' }, h('h3', { class: 'ch' }, icon('lock', 22), 'PIN'),
      h('p', { class: 'muted' }, 'O PIN é a chave que abre os dados criptografados neste aparelho. Use 6 números, sem sequências. Você digita no teclado da tela, igual na entrada.'),
      h('button', { class: 'btn pri with-ic', type: 'button', id: 'meupin-trocar', onclick: (ev) => trocarMeuPinTela(S, { abriu: ev.currentTarget }) }, icon('lock', 18), 'Trocar o PIN')),
    await cartaoBiometria()) }));

  route('seguranca', async () => {
    if (!can(S.me(), 'seguranca')) return deny('Segurança');
    const e = S.est();
    const lock = select([[1, '1 minuto'], [3, '3 minutos'], [5, '5 minutos'], [10, '10 minutos'], [15, '15 minutos']], e.lockMin || 5);
    const persisted = await navigator.storage?.persisted?.().catch(() => false);
    const est = await navigator.storage?.estimate?.().catch(() => null);
    const conf = input({ placeholder: 'Digite APAGAR TUDO', maxlength: 20, 'aria-label': 'Confirmação' });
    return { title: 'Segurança', back: 'configuracoes', body: h('div', { class: 'stack' },
      h('div', { class: 'card pad stack-s' }, h('h3', { class: 'ch' }, icon('shield', 22), 'Proteção dos dados'),
        h('p', { class: 'small' }, 'Os dados ficam no banco do navegador (IndexedDB), cifrados com AES-256-GCM. A chave é aberta pelo PIN de cada profissional (PBKDF2-SHA256, 600 mil iterações).'),
        h('div', { class: 'kv' }, h('span', null, 'Armazenamento persistente'), h('b', null, persisted ? 'Ativado' : 'Não garantido')),
        est ? h('div', { class: 'kv' }, h('span', null, 'Espaço usado'), h('b', null, `${(est.usage / 1048576).toFixed(1)} MB`)) : null,
        h('div', { class: 'kv' }, h('span', null, 'Registros com falha de integridade'), h('b', { class: S.integridade() ? 'neg' : '' }, String(S.integridade()))),
        !persisted ? h('button', { class: 'btn sm', onclick: async () => { const ok = await navigator.storage?.persist?.(); toast(ok ? 'Armazenamento persistente ativado' : 'O navegador não liberou. Instale o app na tela inicial.', ok); rerender(); } }, 'Pedir armazenamento persistente') : null),
      h('div', { class: 'card pad stack-s' }, field('Bloquear automaticamente após inatividade', lock),
        h('button', { class: 'btn', onclick: () => run(() => S.salvarBloqueioAutomatico(Number(lock.value)), 'Bloqueio automático salvo').catch(() => {}) }, 'Salvar')),
      can(S.me(), 'seguranca') ? h('div', { class: 'card' }, navRow('Backup e restauração', () => go('backup'))) : null,
      can(S.me(), 'gestao.equipe') ? h('div', { class: 'card pad stack-s' }, h('h3', { class: 'ch' }, icon('key', 22), 'Trocar a chave dos dados'),
        h('p', { class: 'small muted' }, 'Use depois de desligar alguém da equipe. Todos os dados são cifrados de novo com uma chave nova: cópias antigas do banco deixam de abrir os dados atuais e backups antigos restauram só o estado da época deles. Só você continua com acesso; crie de novo o PIN de cada profissional em Gestão › Equipe. Faça um backup novo em seguida.'),
        h('p', { class: 'small muted' }, 'O PIN é pedido numa tela cheia, com o teclado da tela.'),
        dangerBtn('Trocar a chave e remover os outros PINs', (b) => {
          let n = 0;
          confirmarComPin({ abriu: b, titulo: 'Trocar a chave dos dados', sub: 'Confirme com o seu PIN. Os PINs da equipe serão removidos.', icone: 'key',
            aoConfirmar: async (pin) => { n = await S.trocarChaveDosDados(pin); } })
            .then((ok) => { if (ok) { toast(`Chave trocada. ${n} acesso(s) por PIN removido(s).`, true); rerender(); } });
        })) : null,
      h('div', { class: 'card pad stack-s' }, h('h3', { class: 'ch' }, 'Apagar dados'),
        h('p', { class: 'small muted' }, 'Remove todos os dados e chaves deste aparelho. Não pode ser desfeito. Faça um backup antes.'),
        conf,
        dangerBtn('Apagar tudo deste aparelho', (b) => {
          if (conf.value.trim().toUpperCase() !== 'APAGAR TUDO') return toast('Digite APAGAR TUDO para confirmar.');
          confirmarComPin({ abriu: b, titulo: 'Apagar tudo deste aparelho', sub: 'Confirme com o seu PIN. Isso não pode ser desfeito.', icone: 'alert', historico: 'manter',
            aoConfirmar: async (pin) => { await S.apagarTudo(conf.value, pin); location.hash = '#/setup'; location.reload(); } });
        }))) };
  });

  route('auditoria', () => {
    if (!can(S.me(), 'seguranca')) return deny('Auditoria');
    const list = S.auditoria();
    return { title: 'Auditoria', back: 'configuracoes', body: h('div', { class: 'card' }, list.map((a) => h('div', { class: 'mov' },
      h('div', { class: 'mov-c' }, h('small', { class: 'muted' }, `${fmtDateTime(a.em)} · ${(a.autorNome && S.nomeProf(a.autor) === 'Profissional' ? a.autorNome : S.nomeProf(a.autor))}`), h('b', null, a.acao), a.alvo ? h('span', null, a.alvo) : null, a.detalhe ? h('small', { class: 'muted' }, a.detalhe) : null)))) };
  });
}

// Biometria: liga com o PIN (teclado da tela) e passa a abrir o app pela digital ou pelo rosto deste aparelho.
async function cartaoBiometria() {
  const [disp, ativa] = await Promise.all([S.biometriaDisponivel(), S.minhaBiometria()]);
  const tit = h('h3', { class: 'ch' }, icon('fingerprint', 22), 'Biometria');
  const txt = 'Entre com a digital ou o rosto deste aparelho, sem digitar o PIN. A biometria fica só neste aparelho, abre os dados com criptografia e o PIN continua valendo.';
  if (!disp) return h('div', { class: 'card pad stack-s' }, tit, h('p', { class: 'small muted' }, txt), h('p', { class: 'note' }, 'Este aparelho ou navegador não oferece biometria com criptografia (WebAuthn com PRF). Continue usando o PIN. No Android, use o Chrome atualizado com o bloqueio de tela ativo.'));
  if (ativa) return h('div', { class: 'card pad stack-s' }, tit, h('p', { class: 'small muted' }, txt),
    h('div', { class: 'kv' }, h('span', null, 'Situação'), h('b', { class: 'pos' }, 'Ativada neste aparelho')),
    dangerBtn('Desativar a biometria', () => run(() => S.desativarBiometria(), 'Biometria desativada').then(rerender).catch(() => {})));
  return h('div', { class: 'card pad stack-s' }, tit, h('p', { class: 'small muted' }, txt),
    h('p', { class: 'small', id: 'bio-aviso' }, 'Você confirma com o PIN no teclado da tela e depois o aparelho pede a digital ou o rosto. Nenhum outro aplicativo é aberto.'),
    h('button', { class: 'btn pri with-ic', type: 'button', id: 'bio-ativar', onclick: (ev) => ativarBiometriaTela(S, { abriu: ev.currentTarget, aoConcluir: rerender }) }, icon('fingerprint', 20), 'Ativar a biometria'));
}

const deny = (t) => ({ title: t, back: 'configuracoes', body: emptyState('lock', 'Sem acesso', 'Peça ao gestor para liberar esta permissão.') });

// Chips de serviços agrupados por categoria, com filtro por nome e "Marcar todos" / "Limpar" quando a lista é longa (RN-47).
// `sel` é o conjunto de ids marcados (alterado no lugar). `travados`: ids que ficam marcados e sem edição (serviço desativado já vinculado).
function chipsServicos(lista, sel, { travados = new Set(), aoMudar = () => {} } = {}) {
  const filtro = input({ placeholder: 'Filtrar serviços', 'aria-label': 'Filtrar serviços', class: 'inp search' });
  const box = h('div', { class: 'stack-s' });
  const cats = new Map();
  for (const x of lista) { if (!cats.has(x.categoria)) cats.set(x.categoria, []); cats.get(x.categoria).push(x); }
  const draw = () => {
    const t = filtro.value.trim().toLowerCase();
    box.replaceChildren(...[...cats].map(([cat, xs]) => {
      const vis = xs.filter((x) => !t || x.nome.toLowerCase().includes(t));
      if (!vis.length) return null;
      return h('div', { class: 'stack-s' }, h('small', { class: 'lbl' }, cat), h('div', { class: 'chips' }, vis.map((x) => h('label', { class: 'chip' },
        h('input', { type: 'checkbox', checked: sel.has(x.id) || travados.has(x.id), disabled: travados.has(x.id), onchange: (e) => { e.target.checked ? sel.add(x.id) : sel.delete(x.id); aoMudar(); } }),
        h('span', null, x.ativo === false ? `${x.nome} (inativo)` : x.nome)))));
    }).filter(Boolean));
  };
  filtro.addEventListener('input', draw);
  draw();
  const ativos = lista.filter((x) => x.ativo !== false);
  const acoes = lista.length > 6 ? h('div', { class: 'acts-row' },
    h('button', { class: 'btn sm', type: 'button', onclick: () => { ativos.forEach((x) => sel.add(x.id)); draw(); aoMudar(); } }, 'Marcar todos'),
    h('button', { class: 'btn sm', type: 'button', onclick: () => { ativos.forEach((x) => sel.delete(x.id)); draw(); aoMudar(); } }, 'Limpar')) : null;
  return h('div', { class: 'stack-s' }, lista.length > 6 ? filtro : null, acoes, box);
}

function editarServico(s) {
  const n = input({ value: s?.nome || '', maxlength: 120 });
  const cat = input({ value: s?.categoria || '', maxlength: 80, list: 'cats', placeholder: 'Ex.: Cílios', required: true });
  const dl = h('datalist', { id: 'cats' }, [...new Set(S.servicos(true).map((x) => x.categoria))].map((c) => h('option', { value: c })));
  const dur = input({ type: 'number', min: 5, max: 720, step: 5, value: s?.duracao || 30 });
  const pr = input({ inputmode: 'decimal', value: s ? centsToInput(s.preco) : '' });
  const profs = S.profs().filter((p) => p.atende !== false);
  const sel = new Set(s?.profs || []);
  const pbox = h('div', { class: 'chips' }, profs.map((p) => h('label', { class: 'chip' }, h('input', { type: 'checkbox', checked: sel.has(p.id), onchange: (e) => (e.target.checked ? sel.add(p.id) : sel.delete(p.id)) }), h('span', null, p.nome))));
  const at = h('input', { type: 'checkbox', checked: s?.ativo !== false, id: 'sat' });
  const aviso = h('p', { class: 'note', hidden: true }, 'Nenhum profissional marcado: ninguém poderá agendar este serviço até você escolher quem o executa.');
  const mostrarAviso = () => { aviso.hidden = sel.size > 0; };
  pbox.addEventListener('change', mostrarAviso); mostrarAviso();
  sheet(s ? 'Editar serviço' : 'Novo serviço', h('div', { class: 'stack' }, field('Nome', n), field('Categoria', cat), dl, h('div', { class: 'row2' }, field('Duração (min)', dur, 'De 5 a 720, de 5 em 5.'), field('Preço (R$)', pr, 'Maior que zero.')),
    h('div', { class: 'field' }, h('label', null, 'Quem executa'), pbox, h('small', null, 'Só quem estiver marcado aparece para agendar este serviço. Nenhum marcado = ninguém agenda.')), aviso,
    h('label', { class: 'chk', for: 'sat' }, at, h('span', null, 'Serviço ativo')),
    s ? blocoExclusao('srv', s.id, 'serviço', () => S.excluirServico(s.id), () => { at.checked = false; }) : null),
    h('button', { class: 'btn pri', onclick: () => run(() => S.salvarServico({ id: s?.id, nome: n.value, categoria: cat.value, duracao: Number(dur.value), preco: pr.value.trim() ? parseMoney(pr.value) : null, profs: [...sel], ativo: at.checked }), 'Serviço salvo').then(() => { closeSheet(); rerender(); }).catch(() => {}) }, 'Salvar'));
}

// Exclusão de verdade só sem histórico (RN-65). Com histórico, explica e oferece inativar (aqui: desmarcar "ativo" e salvar).
export function blocoExclusao(tipo, id, rotulo, excluir, inativar) {
  const uso = S.usoDe(tipo, id);
  if (!uso.total) return h('div', { class: 'stack-s' }, h('p', { class: 'muted small' }, `Este ${rotulo} nunca foi usado: pode ser excluído de vez.`),
    dangerBtn(`Excluir ${rotulo}`, () => run(excluir, `${rotulo[0].toUpperCase()}${rotulo.slice(1)} excluído`).then(() => { closeSheet(); go(tipo === 'srv' ? 'servicos' : tipo === 'prof' ? 'profissionais' : tipo === 'cli' ? 'clientes' : 'produtos'); }).catch(() => {})));
  return h('div', { class: 'note', role: 'note' }, h('b', null, `Este ${rotulo} não pode ser excluído. `), `Ele tem histórico (${uso.resumo}) que precisa ser mantido. Em vez de excluir, ${inativar ? 'inative: desmarque "ativo" e salve.' : 'inative.'}`);
}

function editarProf(p, temLogin) {
  const me = S.me();
  const podeItens = can(me, 'gestao.itens');
  const n = input({ value: p?.nome || '', maxlength: 120 });
  const sg = input({ value: p?.sigla || '', maxlength: 3, placeholder: 'Auto' });
  const ar = select(AREAS.map((a) => [a, a]), p?.area || 'Outros');
  const cm = input({ type: 'number', min: 0, max: 100, step: 0.01, value: p?.comissao ?? 40, inputmode: 'decimal' });
  const cel = celularInput({ value: p?.celular || '' });
  const niv = input({ value: p?.aniversario || '', maxlength: 10, placeholder: 'dd/mm ou dd/mm/aaaa', inputmode: 'numeric' });
  let cor = p?.cor || CORES[S.profs(true).length % CORES.length];
  const sw = h('div', { class: 'chips' }, CORES.map((c) => h('label', { class: 'sw' }, h('input', { type: 'radio', name: 'cor', checked: c === cor, onchange: () => { cor = c; }, 'aria-label': 'Cor ' + c }), h('i', { style: { '--c': c } }))));
  const atende = h('input', { type: 'checkbox', id: 'pat', checked: p?.atende !== false });
  const ativo = h('input', { type: 'checkbox', id: 'pav', checked: p?.ativo !== false });
  const proprio = p && p.id === me.id;
  // PIN de acesso: escolhido numa tela cheia com o teclado da tela (nunca o do celular). Fica só na memória e só é gravado ao tocar em Salvar.
  let pinNovo = null;
  const pinEstado = h('small', { id: 'prof-pin-estado', role: 'status' }, temLogin ? 'O PIN atual continua valendo.' : 'Sem PIN, este profissional não entra no app.');
  const pinBtn = proprio ? null : h('button', { class: 'btn block with-ic', type: 'button', id: 'prof-pin', onclick: async (ev) => {
    const botao = ev.currentTarget;
    const ok = await definirPinNovo({ abriu: botao, titulo: temLogin ? 'Redefina o PIN de acesso' : 'Crie o PIN de acesso', sub: n.value.trim() ? `Para ${n.value.trim()}` : '', aoDefinir: (pin) => { pinNovo = pin; } });
    if (ok) { pinEstado.textContent = 'PIN novo escolhido. Ele só vale depois de tocar em Salvar.'; botao.replaceChildren(icon('lock', 18), 'Escolher outro PIN'); }
  } }, icon('lock', 18), temLogin ? 'Redefinir o PIN de acesso' : 'Criar o PIN de acesso');

  // Folga semanal e almoço fixo (RN-69).
  const folga = new Set(p?.folga || []);
  const folgaBox = h('div', { class: 'chips', role: 'group', 'aria-label': 'Dias de folga na semana' }, [1, 2, 3, 4, 5, 6, 0].map((d) => h('label', { class: 'chip' },
    h('input', { type: 'checkbox', checked: folga.has(d), onchange: (e) => (e.target.checked ? folga.add(d) : folga.delete(d)) }), h('span', null, DIAS[d].slice(0, 3)))));
  const aIni = input({ type: 'time', value: p?.almoco?.ini || '12:00', step: 300, 'aria-label': 'Início do almoço' });
  const aFim = input({ type: 'time', value: p?.almoco?.fim || '13:00', step: 300, 'aria-label': 'Fim do almoço' });
  const modo = (val, txt) => h('label', { class: 'radio' }, h('input', { type: 'radio', name: 'almoco', value: val, checked: (val === 'proprio') === !!p?.almoco, onchange: () => { aIni.disabled = aFim.disabled = val !== 'proprio'; } }), h('span', null, txt));
  aIni.disabled = aFim.disabled = !p?.almoco;

  // Serviços que faz (RN-47) e comissão por serviço (RN-68).
  const todos = S.servicos(true);
  const vinculadosHoje = new Set(todos.filter((x) => p && (x.profs || []).includes(p.id)).map((x) => x.id));
  const selSrv = new Set([...vinculadosHoje].filter((id) => S.servico(id).ativo !== false));
  const travados = new Set([...vinculadosHoje].filter((id) => S.servico(id).ativo === false));
  const regras = { ...(p?.comissaoServico || {}) };
  const regrasBox = h('div', { class: 'stack-s' });
  const aviso = h('p', { class: 'note', hidden: true }, 'Sem serviços, este profissional não aparece para agendar. Toque em Salvar de novo para salvar mesmo assim.');
  let confirmouSemServico = false;
  const desenhaRegras = () => {
    const ids = [...selSrv, ...travados];
    regrasBox.replaceChildren(...(ids.length ? [h('small', { class: 'lbl' }, 'Comissão por serviço (vazio = usa a comissão padrão)'),
      ...ids.map((sid) => { const x = S.servico(sid); const i = input({ type: 'number', min: 0, max: 100, step: 0.01, inputmode: 'decimal', value: regras[sid] ?? '', placeholder: 'padrão', 'aria-label': `Comissão em ${x.nome} (%)` });
        i.addEventListener('input', () => { if (i.value === '') delete regras[sid]; else regras[sid] = i.value; });
        return h('div', { class: 'kv' }, h('span', null, x.nome), i); })] : []));
    aviso.hidden = true; confirmouSemServico = false;
  };
  desenhaRegras();
  const chips = podeItens ? chipsServicos(todos.filter((x) => x.ativo !== false || travados.has(x.id)), selSrv, { travados, aoMudar: desenhaRegras }) : null;

  const salvar = async () => {
    const nenhum = podeItens && selSrv.size === 0 && travados.size === 0 && atende.checked && ativo.checked;
    if (nenhum && !confirmouSemServico) { aviso.hidden = false; confirmouSemServico = true; return; }
    const prop = body.querySelector('input[name=almoco]:checked')?.value === 'proprio';
    try {
      const obj = await S.salvarProfissional({ id: p?.id, nome: n.value, sigla: sg.value, area: ar.value, comissao: cm.value, cor, ativo: ativo.checked, atende: atende.checked,
        celular: cel.value, aniversario: niv.value, folga: [...folga], almoco: prop ? { ini: aIni.value, fim: aFim.value } : null,
        servIds: podeItens ? [...selSrv] : undefined, comissaoServico: Object.fromEntries(Object.entries(regras).filter(([k]) => selSrv.has(k) || travados.has(k))) });
      if (pinNovo) { const pin = pinNovo; pinNovo = null; await S.definirPin(obj.id, pin); }
      closeSheet(); toast('Profissional salvo', true); rerender();
    } catch (e) { toast(e.message); }
  };
  const body = h('div', { class: 'stack' }, field('Nome', n), h('div', { class: 'row2' }, field('Sigla', sg), field('Área', ar)), field('Comissão padrão (%)', cm, 'De 0 a 100, com até 2 casas.'),
    h('div', { class: 'row2' }, field('Celular (opcional)', cel), field('Aniversário (opcional)', niv)),
    h('div', { class: 'field' }, h('label', null, 'Cor na agenda'), sw),
    h('div', { class: 'field' }, h('label', null, 'Folga semanal'), folgaBox, h('small', null, 'Nos dias marcados ele não recebe agendamentos e a agenda mostra "Folga".')),
    h('fieldset', { class: 'pg' }, h('legend', null, 'Almoço'), modo('estudio', 'Segue o horário do estúdio (padrão: a pausa do horário de funcionamento)'), modo('proprio', 'Horário próprio, todo dia'), h('div', { class: 'row2' }, field('Início', aIni), field('Fim', aFim))),
    podeItens ? h('div', { class: 'field' }, h('label', null, 'Serviços que faz'), chips, h('small', null, 'É o mesmo vínculo de "Quem executa" no cadastro do serviço: marcar aqui marca lá.')) : null,
    regrasBox, aviso,
    h('label', { class: 'chk', for: 'pat' }, atende, h('span', null, 'Atende clientes (aparece na agenda)')),
    h('label', { class: 'chk', for: 'pav' }, ativo, h('span', null, 'Profissional ativo')),
    pinBtn ? h('div', { class: 'field' }, h('label', null, 'PIN de acesso'), pinBtn, pinEstado, h('small', null, 'Passe o PIN pessoalmente ao profissional. Ele pode trocar depois em Configurações › Meu PIN.')) : h('p', { class: 'muted small' }, 'O seu PIN é trocado em Configurações › Meu PIN.'),
    p && can(me, 'gestao.perm') ? h('button', { class: 'btn block', onclick: () => { closeSheet(); go('permissoes', { id: p.id }); } }, icon('shield', 18), 'Permissões') : null,
    p && temLogin && p.id !== me.id ? dangerBtn('Remover acesso por PIN', () => run(() => S.removerAcesso(p.id), 'Acesso removido').then(() => { closeSheet(); rerender(); }).catch(() => {})) : null,
    p && p.id !== me.id ? blocoExclusao('prof', p.id, 'profissional', () => S.excluirProfissional(p.id), () => { ativo.checked = false; }) : null);
  sheet(p ? 'Editar profissional' : 'Novo profissional', body, h('button', { class: 'btn pri', onclick: salvar }, 'Salvar'));
}
