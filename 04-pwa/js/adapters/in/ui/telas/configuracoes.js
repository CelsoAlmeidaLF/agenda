// Configurações (RN-74): todo ajuste do app mora aqui, em seções. Os cadastros (serviços, equipe, produtos) e as telas de ajuste
// já existentes continuam nas suas rotas; este arquivo monta o menu e as seções novas: Backup, Importação, Instalar e Sobre.
import { campoSenha } from '../campo-senha.js';
import { h, icon } from '../base.js';
import { can } from '../../../../domain/permissoes.js';
import { MODELOS_PLANILHA } from '../../../../domain/importacao.js';
import { contatosPickerParaLinhas } from '../../../../domain/contatos-externos.js';
import { VERSAO } from '../../../../versao.js';
import { route, go, sheet, closeSheet, toast, run, field, select, emptyState, navRow, rerender, dangerBtn } from '../kit.js';

let S;
const deny = (t) => ({ title: t, back: 'configuracoes', body: emptyState('lock', 'Sem permissão', 'Peça ao gestor para liberar o acesso.') });
const baixar = (conteudo, nome, mime) => {
  const url = URL.createObjectURL(new Blob([conteudo], { type: mime }));
  const a = h('a', { href: url, download: nome });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
};

export function registerConfiguracoes(app) {
  S = app;
  // Apelido antigo: favoritos, e2e e links de 1.8.x apontam para #/gestao.
  route('gestao', () => { setTimeout(() => go('configuracoes'), 0); return { title: 'Configurações', body: h('div') }; });

  route('configuracoes', () => {
    const me = S.me();
    const grp = (t, ...rows) => { const r = rows.filter(Boolean); return r.length ? h('div', null, h('h3', { class: 'gtitle' }, t), h('div', { class: 'card' }, r)) : null; };
    const est = can(me, 'gestao.est');
    const body = h('div', { class: 'duo' },
      h('p', { class: 'divider span-2' }, 'ESTABELECIMENTO'),
      grp('Estabelecimento', est && navRow('Geral', () => go('estabelecimento')), est && navRow('Horário de funcionamento e almoço', () => go('horario')), est && navRow('Agenda e caixa', () => go('preferencias')), can(me, 'gestao.status') && navRow('Status dos agendamentos', () => go('status'))),
      grp('Cadastros', can(me, 'gestao.itens') && navRow('Serviços', () => go('servicos')), can(me, 'gestao.itens') && navRow('Produtos', () => go('produtos')), can(me, 'gestao.equipe') && navRow('Profissionais', () => go('profissionais'))),
      h('p', { class: 'divider span-2' }, 'DADOS'),
      grp('Backup', can(me, 'seguranca') && navRow('Backup, restauração e lembrete', () => go('backup'))),
      grp('Importação', (can(me, 'cliente.criar') || can(me, 'gestao.itens') || can(me, 'gestao.equipe')) && navRow('Importar clientes, serviços e profissionais', () => go('importacao'))),
      h('p', { class: 'divider span-2' }, 'APLICATIVO'),
      grp('Instalar o app', navRow('Instalar na tela inicial', () => go('instalar'))),
      grp('Privacidade e segurança', navRow('Meu PIN e biometria', () => go('meupin')), can(me, 'seguranca') && navRow('Bloqueio automático e dados', () => go('seguranca')), can(me, 'seguranca') && navRow('Auditoria', () => go('auditoria')), navRow('Recuperação do PIN', () => go('recuperacao'))),
      grp('Sobre', navRow(`Studio Agenda v${VERSAO}`, () => go('sobre'))));
    return { title: 'Configurações', sub: S.est().nome, layout: 'largo', body };
  });

  // Recuperação do PIN por 8 palavras: fica com o Pedro (segurança). Aqui só a reserva do lugar, sem prometer o que ainda não existe.
  route('recuperacao', () => ({ title: 'Recuperação do PIN', back: 'configuracoes', body: h('div', { class: 'stack' },
    h('div', { class: 'card pad stack-s' }, h('h3', { class: 'ch' }, icon('key', 22), 'Em breve'),
      h('p', { class: 'small' }, 'A recuperação do PIN por palavras de segurança ainda não está disponível nesta versão.'),
      h('p', { class: 'small muted' }, 'Hoje, se alguém esquecer o PIN, um gestor redefine em Configurações › Profissionais. Se o gestor esquecer o dele, só o backup criptografado restaura o acesso.'))) }));

  route('sobre', () => ({ title: 'Sobre', back: 'configuracoes', body: h('div', { class: 'stack' },
    h('div', { class: 'card pad stack-s' }, h('div', { class: 'kv' }, h('span', null, 'Aplicativo'), h('b', null, 'Studio Agenda')), h('div', { class: 'kv' }, h('span', null, 'Versão'), h('b', null, VERSAO)),
      h('div', { class: 'kv' }, h('span', null, 'Estabelecimento'), h('b', null, S.est().nome)), h('div', { class: 'kv' }, h('span', null, 'Em uso desde'), h('b', null, (S.est().usoDesde || '').slice(0, 10).split('-').reverse().join('/') || 'não registrado'))),
    h('p', { class: 'small muted' }, 'Os dados ficam só neste aparelho, cifrados. Nada é enviado para servidor nenhum.')) }));

  route('instalar', () => {
    const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    const ev = window.__stkInstalar;
    return { title: 'Instalar o app', back: 'configuracoes', body: h('div', { class: 'stack' },
      h('div', { class: 'card pad stack-s' }, h('h3', { class: 'ch' }, icon('agenda', 22), 'Na tela inicial'),
        standalone ? h('p', { class: 'small' }, 'O app já está instalado neste aparelho.') : null,
        !standalone && ev ? h('button', { class: 'btn pri', type: 'button', onclick: async () => { ev.prompt(); await ev.userChoice.catch(() => {}); window.__stkInstalar = null; rerender(); } }, 'Instalar agora') : null,
        !standalone && !ev ? h('p', { class: 'small' }, 'Pelo menu do navegador, escolha Instalar aplicativo ou Adicionar à tela inicial. Instalado, o app abre sem barra de endereço e o navegador tende a manter os dados.') : null),
      h('p', { class: 'small muted' }, 'Instalar não muda os dados nem o PIN.')) };
  });

  route('backup', async () => {
    if (!can(S.me(), 'seguranca')) return deny('Backup');
    const e = S.est();
    const l = S.lembreteBackup();
    const lembrete = select([[0, 'Desligado'], [7, 'A cada 7 dias'], [15, 'A cada 15 dias'], [30, 'A cada 30 dias']], e.backupLembrete ?? 7);
    const file = h('input', { type: 'file', accept: '.json,application/json', class: 'inp', 'aria-label': 'Arquivo de backup' });
    const bkSenha = campoSenha('Senha do backup', { autocomplete: 'new-password', maxlength: 200 }, 'Mínimo de 12 caracteres. Uma frase com 4 palavras serve. Não é o seu PIN.');
    const bkSenha2 = campoSenha('Repita a senha do backup', { autocomplete: 'new-password', maxlength: 200 });
    const rsSenha = campoSenha('Senha do backup a restaurar', { autocomplete: 'off', maxlength: 200 });
    const rsPin = campoSenha('Seu PIN (confirma a restauração)', { autocomplete: 'current-password', inputmode: 'numeric', maxlength: 6 });
    file.addEventListener('change', async () => { const f = file.files[0]; const fmt = f ? S.tipoBackup(await f.text()) : 0; rsSenha.label.textContent = fmt === 1 ? 'PIN do backup (formato antigo)' : 'Senha do backup a restaurar'; });
    return { title: 'Backup', back: 'configuracoes', body: h('div', { class: 'stack' },
      h('div', { class: 'card pad stack-s' }, h('h3', { class: 'ch' }, icon('shield', 22), 'Último backup'),
        h('p', { class: 'small', id: 'ultimo-backup' }, l.ultimoBackup ? `Feito em ${l.ultimoBackup.slice(0, 10).split('-').reverse().join('/')}.` : 'Nenhum backup feito neste aparelho ainda.'),
        field('Lembrar de fazer backup', lembrete, 'O aviso aparece na Agenda quando passa esse prazo desde o último backup. Desligado, o app não avisa.'),
        h('button', { class: 'btn', type: 'button', onclick: () => run(() => S.salvarLembreteBackup(Number(lembrete.value)), 'Lembrete salvo').catch(() => {}) }, 'Salvar lembrete')),
      h('div', { class: 'card pad stack-s' }, h('h3', { class: 'ch' }, 'Gerar backup'),
        h('p', { class: 'small aviso-bk' }, h('b', null, 'Sem a senha do backup o arquivo não abre, e não existe como recuperá-la. '), 'Anote a senha num lugar seguro, fora deste aparelho, e guarde o arquivo separado dela.'),
        bkSenha, bkSenha2,
        h('button', { class: 'btn pri', type: 'button', onclick: async () => {
          const data = await run(() => S.exportarBackup(bkSenha.value, bkSenha2.value)).catch(() => null);
          if (!data) return;
          bkSenha.value = bkSenha2.value = '';
          baixar(data, `studio-agenda-backup-${new Date().toISOString().slice(0, 10)}.json`, 'application/json');
          toast('Backup gerado. Guarde a senha: sem ela ele não abre.', true); rerender();
        } }, 'Baixar backup criptografado')),
      h('div', { class: 'card pad stack-s' }, h('h3', { class: 'ch' }, 'Restaurar'),
        h('p', { class: 'small muted' }, 'Restaurar substitui os dados atuais. Backups antigos (formato anterior) pedem o PIN de um profissional da época; os novos pedem a senha do backup.'),
        file, rsSenha, rsPin,
        dangerBtn('Restaurar backup (substitui os dados atuais)', async () => {
          if (!file.files[0]) return toast('Escolha o arquivo de backup.');
          try { await S.restaurarBackup(await file.files[0].text(), rsSenha.value, rsPin.value); toast('Backup restaurado. Entre de novo.', true); setTimeout(() => { S.bloquear(); location.reload(); }, 800); } catch (err) { toast(err.message); }
        }))) };
  });

  route('importacao', () => {
    const me = S.me();
    const permissoes = { clientes: can(me, 'cliente.criar'), servicos: can(me, 'gestao.itens'), profissionais: can(me, 'gestao.equipe') };
    if (!Object.values(permissoes).some(Boolean)) return deny('Importação');
    const entrada = h('input', { type: 'file', class: 'sr-only', id: 'plan-arquivo', tabindex: '-1', 'aria-hidden': 'true' });
    let tipoAtivo = null;
    const escolher = (tipo, accept) => { tipoAtivo = tipo; entrada.accept = accept; entrada.click(); };
    entrada.addEventListener('change', async () => {
      const f = entrada.files[0]; entrada.value = '';
      if (!f || !tipoAtivo) return;
      try { previa(await S.lerPlanilha(f, tipoAtivo), tipoAtivo, f.name); } catch (er) { toast(er.message || 'Não foi possível ler o arquivo.'); }
    });
    const cardTipo = (tipo, accept, extra) => permissoes[tipo] ? h('div', { class: 'card pad stack-s', id: 'imp-' + tipo }, h('h3', { class: 'ch' }, MODELOS_PLANILHA[tipo].rotulo),
      h('div', { class: 'acts-row' },
        h('button', { class: 'btn pri', type: 'button', onclick: () => escolher(tipo, accept) }, icon('up', 18), 'Escolher arquivo'),
        h('button', { class: 'btn', type: 'button', onclick: () => { const m = S.modeloCsv(tipo); baixar(m.texto, m.arquivo, 'text/csv'); toast(`Modelo CSV (${m.rotulo}) baixado`, true); } }, 'Modelo CSV')),
      extra || null) : null;
    const contatos = h('div', { class: 'stack-s' },
      h('button', { class: 'btn', type: 'button', onclick: async () => {
        if (!S.contatosDisponiveis()) return guiaContatos();
        let escolhidos; try { escolhidos = await S.escolherContatos(); } catch (er) { return guiaContatos(S.causaErroContatos(er)); }
        if (!escolhidos) return;
        try { previa(contatosPickerParaLinhas(escolhidos), 'clientes', `Contatos do celular (${escolhidos.length})`); } catch (er) { toast(er.message); }
      } }, 'Escolher contatos do celular'),
      h('button', { class: 'btn', type: 'button', onclick: () => escolher('clientes', '.vcf,.vcard,text/vcard,text/x-vcard') }, 'Arquivo vCard (.vcf)'),
      h('p', { class: 'small muted' }, 'Aceita também CSV do Google Contatos, Excel (.xlsx) e o JSON do ZION Clientes. Antes de salvar, mostramos uma prévia e ignoramos celulares que já existem.'));
    return { title: 'Importação', back: 'configuracoes', body: h('div', { class: 'stack' }, entrada,
      h('div', { class: 'card pad stack-s' }, h('p', { class: 'small' }, 'Traga seus cadastros de uma planilha. Baixe o modelo, preencha e escolha o arquivo: as mesmas regras da tela valem aqui, e nada é salvo antes de você confirmar a prévia.'),
        h('button', { class: 'btn', type: 'button', onclick: async () => { baixar(await S.modeloXlsx(), 'studio-agenda-modelo.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); toast('Modelo Excel (.xlsx) baixado', true); } }, 'Modelo Excel com as 3 abas')),
      cardTipo('clientes', '.csv,.xlsx,.json,.vcf,.vcard,text/csv,text/vcard,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', contatos),
      cardTipo('servicos', '.csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),
      cardTipo('profissionais', '.csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')) };
  });
}

function guiaContatos(causa = '') {
  sheet('Contatos do celular', h('div', { class: 'stack-s' },
    h('p', { class: 'small' }, causa === 'permissao' ? 'O acesso aos contatos foi bloqueado pelo celular ou navegador. Libere em Configurações › Apps › navegador › Permissões › Contatos.' : 'Este navegador não abre a agenda do celular direto. Exporte e importe o arquivo:'),
    h('p', { class: 'small' }, h('b', null, 'Android: '), 'Contatos › Corrigir e gerenciar › Exportar para arquivo (.vcf).'),
    h('p', { class: 'small' }, h('b', null, 'iPhone: '), 'Contatos › Listas › segure Todos os Contatos › Exportar, e salve em Arquivos.'),
    h('p', { class: 'small' }, h('b', null, 'Google Contatos: '), 'contacts.google.com › Exportar › CSV do Google ou vCard.')),
  h('button', { class: 'bar pri', type: 'button', onclick: () => closeSheet() }, h('span', null, 'Entendi')));
}

function previa(linhas, tipo, nomeArquivo) {
  let plano;
  try { plano = S.planejarImportacao(tipo, linhas); } catch (er) { return toast(er.message); }
  const rot = MODELOS_PLANILHA[tipo].rotulo;
  const amostra = plano.novos.slice(0, 6).map((x) => h('li', null, h('b', null, x.nome), x.cel ? ` · ${x.cel}` : '', x.categoria ? ` · ${x.categoria}` : ''));
  const corpo = h('div', { class: 'stack-s' },
    h('p', { class: 'small muted' }, nomeArquivo),
    h('p', { class: 'est-resumo', id: 'imp-resumo' }, h('span', { class: 'it' }, 'Novos ', h('b', null, String(plano.novos.length))), h('span', { class: 'it' }, 'Já existentes ', h('b', null, String(plano.existentes))), h('span', { class: 'it' }, 'Com erro ', h('b', null, String(plano.erros.length)))),
    amostra.length ? h('ul', { class: 'lista-simples' }, amostra, plano.novos.length > 6 ? h('li', { class: 'muted' }, `e mais ${plano.novos.length - 6}...`) : null) : h('p', { class: 'muted small' }, 'Nenhum registro novo para importar.'),
    plano.avisos.length ? h('div', { class: 'note', role: 'status' }, plano.avisos.map((a) => h('p', null, a))) : null,
    plano.erros.length ? h('div', { class: 'aviso', role: 'alert' }, h('b', null, `${plano.erros.length} linha(s) ignorada(s) por erro:`), h('ul', null, plano.erros.slice(0, 8).map((e) => h('li', null, e)), plano.erros.length > 8 ? h('li', null, `e mais ${plano.erros.length - 8}...`) : null)) : null);
  sheet(`Importar ${rot.toLowerCase()}`, corpo, plano.novos.length ? h('button', { class: 'bar pri', id: 'imp-confirmar', type: 'button', onclick: async () => {
    try { const r = await S.importar(tipo, linhas); closeSheet(); toast(`${r.importados} ${rot.toLowerCase()} importado(s)`, true); rerender(); } catch (er) { toast(er.message); }
  } }, h('span', null, `Importar ${plano.novos.length}`)) : h('button', { class: 'bar', type: 'button', onclick: () => closeSheet() }, h('span', null, 'Fechar')));
}
