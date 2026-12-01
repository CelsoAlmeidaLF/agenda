// Status editáveis em Configurações (RN-06.1 a RN-06.7). Rodar: node --test 05-testes/unit/
import test from 'node:test';
import assert from 'node:assert/strict';
import { prontoComoAdmin, entrarComo, montar, PIN_ADMIN, backupFormatoAntigo } from './apoio.mjs';
import { STATUS_SEMENTE, statusProblem, semente, nextStatuses, ocupaHorario, pendente, temLembrete, STATUS, PAPEL } from '../../04-pwa/js/domain/status.js';
import { STATUS as STATUS_LEGADO, nextStatuses as next2 } from '../../04-pwa/js/domain/agenda.js';

const DIA = '2026-10-22';
const SENHA = 'cafe com leite na varanda 2026';
const novoAgendamento = async (m, hora = '09:00', extra = {}) => {
  const camila = m.byNome('Camila Rocha');
  const srv = m.app.servicos().find((s) => s.nome === 'Design de sobrancelha');
  const cli = m.app.clientes()[0];
  return m.app.agendar({ cliId: cli.id, profId: camila.id, srvId: srv.id, data: DIA, hora, ...extra });
};
const porNome = (m, nome) => m.app.listarStatus().find((s) => s.nome === nome);

test('semente: igual ao STATUS/TRANS de antes, válida e entregue ao app novo', async () => {
  assert.equal(statusProblem(semente()), null);
  assert.deepEqual(Object.keys(STATUS), ['marcado', 'confirmado', 'espera', 'iniciado', 'atrasado', 'cancelado', 'pago']);
  assert.deepEqual(STATUS_LEGADO, STATUS);
  assert.deepEqual(next2('iniciado'), ['confirmado', 'cancelado']);
  assert.deepEqual(nextStatuses('marcado'), ['confirmado', 'espera', 'atrasado', 'iniciado', 'cancelado']);
  assert.deepEqual(nextStatuses('pago'), []);
  const m = await prontoComoAdmin();
  const l = m.app.listarStatus();
  assert.equal(l.length, 7);
  assert.ok(l.every((s) => s.sistema && s.ativo));
  assert.deepEqual(m.app.statusDestinos('cancelado').map((s) => s.id), ['marcado']);
  // Comportamento da semente = o de antes.
  const flags = Object.fromEntries(l.map((s) => [s.id, [s.ocupaHorario, s.pendente, s.lembrete]]));
  assert.deepEqual(flags, { marcado: [true, true, true], confirmado: [true, true, true], espera: [true, true, false], iniciado: [true, true, false], atrasado: [true, true, false], cancelado: [false, false, false], pago: [true, false, false] });
  assert.equal(m.app.statusInicial().id, 'marcado');
  assert.equal(m.cofre.get('est', 'est').statusInicial, 'marcado');
  assert.equal(m.app.statusDe('desconhecido').ativo, false, 'id fora da lista não quebra');
});

test('migração: base sem a configuração lê a semente e a primeira edição grava a lista', async () => {
  const m = await prontoComoAdmin();
  const { statuses, ...semLista } = m.cofre.get('est', 'est');
  await m.cofre.commit([{ put: 'est', obj: semLista }]);
  assert.equal(m.cofre.get('est', 'est').statuses, undefined);
  assert.equal(m.app.listarStatus().length, 7);
  const it = await novoAgendamento(m);
  await m.app.mudarStatus(it.id, 'confirmado'); // continua funcionando sem a lista gravada
  await m.app.salvarStatus({ id: 'espera', nome: 'Aguardando' });
  assert.equal(m.cofre.get('est', 'est').statuses.length, 7);
  assert.equal(m.app.statusDe('espera').nome, 'Aguardando');
});

test('validação: nome (1-24, único sem maiúsculas e sem espaços das pontas), cor e papéis', async () => {
  const m = await prontoComoAdmin();
  await assert.rejects(m.app.salvarStatus({ nome: '  ', cor: '#112233' }), /Informe o nome/);
  await assert.rejects(m.app.salvarStatus({ nome: 'x'.repeat(25), cor: '#112233' }), /no máximo 24/);
  await assert.rejects(m.app.salvarStatus({ nome: '  MARCADO ', cor: '#112233' }), /Já existe um status/);
  await assert.rejects(m.app.salvarStatus({ nome: 'Novo', cor: 'vermelho' }), /Cor inválida/);
  await assert.rejects(m.app.salvarStatus({ id: 'marcado', ativo: false }), /não pode ser desativado/);
  await assert.rejects(m.app.salvarStatus({ id: 'confirmado', ativo: false }), /não pode ser desativado/);
  await assert.rejects(m.app.salvarStatus({ id: 'cancelado', ativo: false }), /não pode ser desativado/);
  await assert.rejects(m.app.salvarStatus({ id: 'pago', ativo: false }), /não pode ser desativado/);
  await assert.rejects(m.app.salvarStatus({ id: 'zzz', nome: 'A', cor: '#112233' }), /não encontrado/);
  const ok = await m.app.salvarStatus({ id: 'marcado', nome: 'Reservado', cor: '#ABCDEF' });
  assert.equal(ok.cor, '#abcdef');
  assert.equal(m.app.statusDe('marcado').nome, 'Reservado');
});

test('transições: livres entre ativos; proibidos pago como destino, sair de pago, destino inexistente, o próprio ou desativado', async () => {
  const m = await prontoComoAdmin();
  await assert.rejects(m.app.salvarStatus({ id: 'marcado', transicoes: ['pago', 'cancelado'] }), /não pode ser destino manual/);
  await assert.rejects(m.app.salvarStatus({ id: 'pago', transicoes: ['marcado'] }), /não tem transições/);
  await assert.rejects(m.app.salvarStatus({ id: 'pago', ocupaHorario: false }), /fixo/);
  await assert.rejects(m.app.salvarStatus({ id: 'pago', pendente: true }), /fixo/);
  await assert.rejects(m.app.salvarStatus({ id: 'pago', lembrete: true }), /fixo/);
  await assert.rejects(m.app.salvarStatus({ id: 'iniciado', transicoes: ['fantasma', 'cancelado'] }), /não existe/);
  await assert.rejects(m.app.salvarStatus({ id: 'iniciado', transicoes: ['iniciado', 'cancelado'] }), /ele mesmo/);
  await m.app.salvarStatus({ id: 'espera', ativo: false });
  await assert.rejects(m.app.salvarStatus({ id: 'iniciado', transicoes: ['espera', 'cancelado'] }), /desativado/);
  // Desativar tira o status dos destinos dos outros e some do seletor.
  assert.ok(!m.app.statusDestinos('marcado').some((s) => s.id === 'espera'));
  assert.ok(!m.app.listarStatus({ incluirInativos: false }).some((s) => s.id === 'espera'));
  // Transições livres: sem saída obrigatória para cancelado e cancelado volta a qualquer ativo.
  await m.app.salvarStatus({ id: 'iniciado', transicoes: ['confirmado'] });
  await m.app.salvarStatus({ id: 'cancelado', transicoes: ['marcado', 'confirmado', 'atrasado'] });
  assert.deepEqual(m.app.statusDestinos('cancelado').map((x) => x.id), ['marcado', 'confirmado', 'atrasado']);
  const c = await novoAgendamento(m, '14:00');
  await m.app.mudarStatus(c.id, 'cancelado');
  await m.app.mudarStatus(c.id, 'atrasado');
  assert.equal(m.app.item(c.id).status, 'atrasado');
  // Mudar status manual para pago é recusado.
  const it = await novoAgendamento(m);
  await assert.rejects(m.app.mudarStatus(it.id, 'pago'), /só é definido pelo fechamento/);
  await assert.rejects(m.app.mudarStatus(it.id, 'espera'), /não permitida/);
});

test('status novo (padrões): ocupa horário, conta como pendente, sem lembrete, entra no fluxo', async () => {
  const m = await prontoComoAdmin();
  assert.ok(ocupaHorario('qualquer') && pendente('qualquer') && !temLembrete('qualquer'));
  assert.ok(!ocupaHorario(PAPEL.CANCELADO) && !pendente(PAPEL.PAGO) && !pendente(PAPEL.CANCELADO) && temLembrete('marcado'));
  const vip = await m.app.salvarStatus({ nome: 'Encaixe VIP', cor: '#ff00aa' });
  assert.equal(vip.sistema, false);
  assert.deepEqual([vip.ocupaHorario, vip.pendente, vip.lembrete], [true, true, false]);
  assert.match(vip.id, /^st_[a-z0-9]+$/);
  assert.ok(!vip.transicoes.includes('pago'));
  await m.app.salvarStatus({ id: 'marcado', transicoes: ['confirmado', 'cancelado', vip.id] });
  const a = await novoAgendamento(m, '09:00');
  await m.app.mudarStatus(a.id, vip.id);
  assert.equal(m.app.item(a.id).status, vip.id);
  // Ocupa o horário: outro agendamento na mesma hora é recusado.
  await assert.rejects(novoAgendamento(m, '09:00'), /já tem um atendimento/);
  // Conta como pendente na comissão prevista.
  const camila = m.byNome('Camila Rocha');
  assert.ok(m.app.comissoesPrevistas(camila.id).some((x) => x.id === a.id));
  // Sai dele pelas transições que tem; cancelando libera o horário e reativar passa pelo conflito.
  await m.app.mudarStatus(a.id, 'cancelado');
  const b = await novoAgendamento(m, '09:00');
  await assert.rejects(m.app.mudarStatus(a.id, 'marcado'), /já tem um atendimento/);
  await m.app.removerItem(b.id);
  await m.app.mudarStatus(a.id, 'marcado');
});

test('exclusão: sistema não exclui; em uso só desativa (e continua exibindo); sem uso exclui e limpa destinos', async () => {
  const m = await prontoComoAdmin();
  await assert.rejects(m.app.excluirStatus('espera'), /do sistema/);
  await assert.rejects(m.app.excluirStatus('nada'), /não encontrado/);
  const vip = await m.app.salvarStatus({ nome: 'Encaixe VIP', cor: '#ff00aa' });
  await m.app.salvarStatus({ id: 'marcado', transicoes: ['cancelado', vip.id] });
  const a = await novoAgendamento(m);
  await m.app.mudarStatus(a.id, vip.id);
  assert.equal(m.app.statusEmUso(vip.id), 1);
  await assert.rejects(m.app.excluirStatus(vip.id), /1 item usa o status "Encaixe VIP". Desative-o/);
  await m.app.salvarStatus({ id: vip.id, ativo: false });
  const exibido = m.app.statusDe(vip.id);
  assert.equal(exibido.nome, 'Encaixe VIP');
  assert.equal(exibido.cor, '#ff00aa');
  assert.ok(m.app.statusDestinos(vip.id).length > 0, 'o item ainda sai do status desativado');
  await m.app.mudarStatus(a.id, 'cancelado');
  await m.app.removerItem(a.id);
  await m.app.excluirStatus(vip.id);
  assert.ok(!m.app.listarStatus().some((s) => s.id === vip.id));
  assert.ok(!m.app.listarStatus().some((s) => s.transicoes.includes(vip.id)));
});

test('reordenar: exige todos os ids e reflete na listagem', async () => {
  const m = await prontoComoAdmin();
  const ids = m.app.listarStatus().map((s) => s.id);
  await assert.rejects(m.app.reordenarStatus(ids.slice(1)), /todos os status/);
  await assert.rejects(m.app.reordenarStatus([...ids.slice(1), ids[1]]), /todos os status/);
  await m.app.reordenarStatus([...ids].reverse());
  assert.deepEqual(m.app.listarStatus().map((s) => s.id), [...ids].reverse());
});

test('RN-07 e anulação usam papéis mesmo com os status renomeados', async () => {
  const m = await prontoComoAdmin();
  await m.app.salvarStatus({ id: 'marcado', nome: 'Reservado' });
  await m.app.salvarStatus({ id: 'confirmado', nome: 'Garantido' });
  const a = await novoAgendamento(m);
  assert.equal(a.status, 'marcado');
  await m.app.mudarStatus(a.id, 'confirmado');
  const camila = m.byNome('Camila Rocha');
  const srv = m.app.servicos().find((s) => s.nome === 'Design de sobrancelha');
  const e = await m.app.agendar({ itemId: a.id, cliId: a.cliId, profId: camila.id, srvId: srv.id, data: DIA, hora: '10:00' });
  assert.equal(e.status, 'marcado');
  await m.app.mudarStatus(a.id, 'confirmado');
  await m.app.abrirCaixa(DIA, 0);
  const f = await m.app.fechar(a.comandaId, { linhas: m.app.previaFechamento(a.comandaId), data: DIA, pagamentos: [{ forma: 'pix', valor: e.preco }] });
  assert.equal(m.app.item(a.id).status, 'pago');
  await m.app.anularFechamento(f.id);
  assert.equal(m.app.item(a.id).status, 'confirmado');
});

test('permissão: só quem tem Configurações do estabelecimento edita; todos logados leem', async () => {
  const m = await prontoComoAdmin();
  const camila = m.byNome('Camila Rocha');
  await m.app.definirPin(camila.id, '135790');
  await entrarComo(m, camila.id, '135790');
  assert.equal(m.app.listarStatus().length, 7);
  await assert.rejects(m.app.salvarStatus({ nome: 'X', cor: '#112233' }), /permissão/);
  await assert.rejects(m.app.excluirStatus('espera'), /permissão/);
  await assert.rejects(m.app.reordenarStatus([]), /permissão/);
  m.app.bloquear();
  assert.throws(() => m.app.listarStatus(), /bloqueada/);
});

test('auditoria registra a edição', async () => {
  const m = await prontoComoAdmin();
  await m.app.salvarStatus({ nome: 'Encaixe VIP', cor: '#ff00aa' });
  assert.ok(m.app.auditoria().some((a) => a.acao === 'Criou status' && a.alvo === 'Encaixe VIP'));
});

test('backup v2 leva a configuração e restaura; backup sem ela usa a semente', async () => {
  const m = await prontoComoAdmin();
  const vip = await m.app.salvarStatus({ nome: 'Encaixe VIP', cor: '#ff00aa' });
  await m.app.salvarStatus({ id: 'atrasado', nome: 'Chegou tarde', ativo: false });
  const texto = await m.app.exportarBackup(SENHA, SENHA);
  const novo = montar();
  await novo.app.restaurarBackup(texto, SENHA);
  await novo.app.entrar(m.adminId, PIN_ADMIN);
  const l = novo.app.listarStatus();
  assert.equal(l.length, 8);
  assert.equal(novo.app.statusDe(vip.id).cor, '#ff00aa');
  assert.equal(novo.app.statusDe('atrasado').nome, 'Chegou tarde');
  assert.equal(novo.app.statusDe('atrasado').ativo, false);

  // Base antiga (sem est.statuses) -> backup v1 -> restaura com a semente.
  const velho = await prontoComoAdmin();
  const { statuses, ...semLista } = velho.cofre.get('est', 'est');
  await velho.cofre.commit([{ put: 'est', obj: semLista }]);
  const antigo = await backupFormatoAntigo(velho);
  const outro = montar();
  await outro.app.restaurarBackup(antigo, PIN_ADMIN);
  await outro.app.entrar(velho.adminId, PIN_ADMIN);
  assert.equal(outro.cofre.get('est', 'est').statuses, undefined);
  assert.deepEqual(outro.app.listarStatus().map((s) => [s.id, s.nome]), STATUS_SEMENTE.map((s) => [s.id, s.nome]));
});

test('validação do domínio recusa lista adulterada', () => {
  const base = semente();
  assert.match(statusProblem(base.filter((s) => s.id !== 'pago')), /não pode faltar/);
  assert.match(statusProblem(base.map((s) => (s.id === 'espera' ? { ...s, sistema: false } : s))), /status de sistema/);
  assert.match(statusProblem(base.map((s) => (s.id === 'espera' ? { ...s, nome: 'MARCADO ' } : s))), /Já existe/);
  assert.match(statusProblem('x'), /inválida/);
});

test('flags por status: ocupaHorario, pendente e lembrete decidem o comportamento (não o id)', async () => {
  const m = await prontoComoAdmin();
  const camila = m.byNome('Camila Rocha');
  const tel = await m.app.salvarStatus({ nome: 'Só consulta', cor: '#00aa88', ocupaHorario: false, pendente: false, lembrete: true });
  await m.app.salvarStatus({ id: 'marcado', transicoes: ['cancelado', tel.id] });
  const a = await novoAgendamento(m, '09:00');
  await m.app.mudarStatus(a.id, tel.id);
  // Não ocupa horário: outro agendamento na mesma hora é aceito; não entra na comissão prevista nem no fechamento.
  const b = await novoAgendamento(m, '09:00');
  assert.ok(b.id);
  assert.ok(!m.app.comissoesPrevistas(camila.id).some((x) => x.id === a.id));
  assert.ok(!m.app.previaFechamento(a.comandaId).some((l) => l.itemId === a.id));
  // Voltar para um status que ocupa horário passa pela validação de conflito.
  await m.app.salvarStatus({ id: tel.id, transicoes: ['marcado'] });
  await assert.rejects(m.app.mudarStatus(a.id, 'marcado'), /já tem um atendimento/);
  // Ligar "Ocupa horário" com o item em conflito é recusado (QA-02); liberado o horário, liga.
  await assert.rejects(m.app.salvarStatus({ id: tel.id, ocupaHorario: true, pendente: true, lembrete: false }), /1 conflito/);
  await m.app.mudarStatus(b.id, 'cancelado');
  // Editar o comportamento depois: agora ocupa e é pendente.
  const ed = await m.app.salvarStatus({ id: tel.id, ocupaHorario: true, pendente: true, lembrete: false });
  assert.deepEqual([ed.ocupaHorario, ed.pendente, ed.lembrete], [true, true, false]);
  // Cancelado também é editável: deixar de liberar o horário.
  // Há um cancelado às 09:00 e outro item ocupando 09:00: ligar a flag do Cancelado criaria conflito e é recusado.
  await assert.rejects(m.app.salvarStatus({ id: 'cancelado', ocupaHorario: true }), /1 conflito/);
  assert.equal(m.app.statusDe('cancelado').ocupaHorario, false);
});

test('status inicial configurável: novos agendamentos, RN-07, e travas', async () => {
  const m = await prontoComoAdmin();
  const vip = await m.app.salvarStatus({ nome: 'Pré-agendado', cor: '#ff00aa' });
  await assert.rejects(m.app.definirStatusInicial('pago'), /não pode ser o status inicial/);
  await assert.rejects(m.app.definirStatusInicial('nada'), /não encontrado/);
  await m.app.salvarStatus({ id: 'espera', ativo: false });
  await assert.rejects(m.app.definirStatusInicial('espera'), /precisa estar ativo/);
  await m.app.definirStatusInicial(vip.id);
  assert.equal(m.app.statusInicial().id, vip.id);
  assert.equal(m.cofre.get('est', 'est').statusInicial, vip.id);
  // O inicial não desativa nem exclui.
  await assert.rejects(m.app.salvarStatus({ id: vip.id, ativo: false }), /inicial .* precisa estar ativo/);
  await assert.rejects(m.app.excluirStatus(vip.id), /status inicial/);
  const a = await novoAgendamento(m);
  assert.equal(a.status, vip.id);
  // RN-07: editar horário de um confirmado volta para o inicial configurado.
  await m.app.salvarStatus({ id: vip.id, transicoes: ['confirmado', 'cancelado'] });
  await m.app.mudarStatus(a.id, 'confirmado');
  const camila = m.byNome('Camila Rocha');
  const e = await m.app.agendar({ itemId: a.id, cliId: a.cliId, profId: camila.id, srvId: a.srvId, data: DIA, hora: '11:00' });
  assert.equal(e.status, vip.id);
  // Voltando o inicial para marcado, o antigo pode ser desativado.
  await m.app.definirStatusInicial('marcado');
  await m.app.mudarStatus(a.id, 'cancelado');
  await m.app.removerItem(a.id);
  await m.app.salvarStatus({ id: vip.id, ativo: false });
});

test('backup guarda o status inicial e os comportamentos', async () => {
  const m = await prontoComoAdmin();
  const vip = await m.app.salvarStatus({ nome: 'Pré-agendado', cor: '#ff00aa', ocupaHorario: false, lembrete: true });
  await m.app.definirStatusInicial(vip.id);
  const novo = montar();
  await novo.app.restaurarBackup(await m.app.exportarBackup(SENHA, SENHA), SENHA);
  await novo.app.entrar(m.adminId, PIN_ADMIN);
  assert.equal(novo.app.statusInicial().id, vip.id);
  const r = novo.app.statusDe(vip.id);
  assert.deepEqual([r.ocupaHorario, r.lembrete], [false, true]);
});
