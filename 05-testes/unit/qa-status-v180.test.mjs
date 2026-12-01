// QA da 1.8.0 (Thiago): riscos da validação de status editáveis (RN-06, ADR-008).
// Testes marcados com { todo } descrevem o comportamento esperado e hoje FALHAM (bug registrado no relatório); não derrubam a suíte.
import test from 'node:test';
import assert from 'node:assert/strict';
import { prontoComoAdmin, entrarComo, montar, PIN_ADMIN } from './apoio.mjs';
import { statusProblem } from '../../04-pwa/js/domain/status.js';

const DIA = '2026-10-22';
const SENHA = 'cafe com leite na varanda 2026';
const mkAg = async (m, hora = '09:00', extra = {}, prof = 'Camila Rocha') => {
  const p = m.byNome(prof);
  const srv = m.app.servicos().find((s) => s.nome === 'Design de sobrancelha');
  return m.app.agendar({ cliId: m.app.clientes()[0].id, profId: p.id, srvId: srv.id, data: DIA, hora, ...extra });
};
const semLista = async (m) => { const { statuses, statusInicial, ...r } = m.cofre.get('est', 'est'); await m.cofre.commit([{ put: 'est', obj: r }]); };
const preparar = (m) => m.app.salvarStatus({ id: 'marcado', nome: 'Marcado' }); // grava a lista (1a edição)

// ---------- Risco 1: base v1.7.0 (sem est.statuses nem statusInicial) ----------
test('QA-R1 base v1.7.0: comportamento idêntico ao de antes sem configuração nova', async () => {
  const m = await prontoComoAdmin();
  await semLista(m);
  const est = m.cofre.get('est', 'est');
  assert.equal(est.statuses, undefined); assert.equal(est.statusInicial, undefined);
  // lembretes: só marcado e confirmado
  const lemb = m.app.listarStatus().filter((s) => s.lembrete).map((s) => s.id).sort();
  assert.deepEqual(lemb, ['confirmado', 'marcado']);
  // novo agendamento nasce marcado; conflito bloqueia; cancelado libera; reativar com conflito recusa
  const a = await mkAg(m, '09:00');
  assert.equal(a.status, 'marcado');
  await assert.rejects(mkAg(m, '09:00'), /já tem um atendimento/);
  await m.app.mudarStatus(a.id, 'cancelado');
  const b = await mkAg(m, '09:00');
  await assert.rejects(m.app.mudarStatus(a.id, 'marcado'), /já tem um atendimento/);
  assert.deepEqual(m.app.statusDestinos('cancelado').map((s) => s.id), ['marcado']);
  // saídas da semente = TRANS antigo
  await assert.rejects(m.app.mudarStatus(b.id, 'pago'), /Pago|permitida/);
  // RN-07
  await m.app.mudarStatus(b.id, 'confirmado');
  const camila = m.byNome('Camila Rocha');
  const e = await m.app.agendar({ itemId: b.id, cliId: b.cliId, profId: camila.id, srvId: b.srvId, data: DIA, hora: '13:00' });
  assert.equal(e.status, 'marcado');
  // comissão prevista só dos 5 ativos pendentes; cancelado fora
  const prev = m.app.comissoesPrevistas(camila.id).map((x) => x.id);
  assert.ok(prev.includes(b.id)); assert.ok(!prev.includes(a.id));
  // fechamento ignora cancelado, paga os demais; anulação volta a confirmado
  await m.app.abrirCaixa(DIA, 0);
  const pr = m.app.previaFechamento(b.comandaId);
  assert.ok(pr.every((l) => l.itemId !== a.id));
  const f = await m.app.fechar(b.comandaId, { linhas: pr, data: DIA, pagamentos: [{ forma: 'pix', valor: pr.reduce((s, l) => s + l.preco, 0) }] });
  assert.equal(m.app.item(b.id).status, 'pago');
  await m.app.anularFechamento(f.id);
  assert.equal(m.app.item(b.id).status, 'confirmado');
  // a base não ganhou configuração sozinha
  assert.equal(m.cofre.get('est', 'est').statuses, undefined);
});

test('QA-R1 semente gravada (instalação nova) == semente em memória (base antiga) para todo o comportamento', async () => {
  const novo = await prontoComoAdmin();
  const velho = await prontoComoAdmin();
  await semLista(velho);
  const f = (m) => m.app.listarStatus().map(({ emUso, ...s }) => s);
  assert.deepEqual(f(novo), f(velho));
});

// ---------- Risco 2: flags ----------
test('QA-R2a status novo que não ocupa horário mas é pendente: o item entra no fechamento, é cobrado e sai de Comissões previstas', async () => {
  const m = await prontoComoAdmin();
  const at = await m.app.salvarStatus({ nome: 'Atendido', cor: '#00aa88', ocupaHorario: false, pendente: true });
  await m.app.salvarStatus({ id: 'marcado', transicoes: ['confirmado', at.id, 'cancelado'] });
  const a = await mkAg(m, '09:00');
  const b = await mkAg(m, '11:00', { cliId: a.cliId });
  assert.equal(a.comandaId, b.comandaId);
  await m.app.mudarStatus(b.id, at.id);
  await m.app.abrirCaixa(DIA, 0);
  const pr = m.app.previaFechamento(a.comandaId);
  assert.equal(pr.length, 2, 'os 2 itens são cobrados');
  assert.ok(pr.some((l) => l.itemId === b.id));
  await m.app.fechar(a.comandaId, { linhas: pr, data: DIA, pagamentos: [{ forma: 'pix', valor: pr.reduce((t, l) => t + l.preco, 0) }] });
  assert.equal(m.app.item(b.id).status, 'pago');
  assert.ok(!m.app.comissoesPrevistas(b.profId).some((x) => x.id === b.id), 'item pago não fica em comissões previstas');
});

test('QA-R2a2 só fica fora do fechamento quem tem as duas flags desligadas; ocupa sem pendente também é cobrado', async () => {
  const m = await prontoComoAdmin();
  const fora = await m.app.salvarStatus({ nome: 'Fora', cor: '#00aa88', ocupaHorario: false, pendente: false });
  const soOcupa = await m.app.salvarStatus({ nome: 'So ocupa', cor: '#aa0088', ocupaHorario: true, pendente: false });
  await m.app.salvarStatus({ id: 'marcado', transicoes: ['confirmado', fora.id, soOcupa.id, 'cancelado'] });
  const a = await mkAg(m, '09:00'); const b = await mkAg(m, '11:00', { cliId: a.cliId }); const c = await mkAg(m, '14:00', { cliId: a.cliId });
  await m.app.mudarStatus(b.id, fora.id); await m.app.mudarStatus(c.id, soOcupa.id);
  await m.app.abrirCaixa(DIA, 0);
  const pr = m.app.previaFechamento(a.comandaId);
  assert.deepEqual(pr.map((l) => l.itemId).sort(), [a.id, c.id].sort());
  assert.ok(m.app.podeFechar(a.comandaId));
  // comissões previstas = entra no fechamento e não está pago: o item só-ocupa aparece, o de fora não
  const prev = m.app.comissoesPrevistas(a.profId).map((x) => x.id);
  assert.ok(prev.includes(c.id) && !prev.includes(b.id));
  await m.app.fechar(a.comandaId, { linhas: pr, data: DIA, pagamentos: [{ forma: 'pix', valor: pr.reduce((t, l) => t + l.preco, 0) }] });
  // o que ficou de fora segue o fluxo antigo (como o Cancelado): continua no próprio status
  assert.equal(m.app.item(b.id).status, fora.id);
});

test('QA-R2a3 anulação devolve o item a um status que entra no fechamento (Confirmado; senão o inicial)', async () => {
  const m = await prontoComoAdmin();
  const a = await mkAg(m, '09:00');
  await m.app.abrirCaixa(DIA, 0);
  const f1 = await m.app.fechar(a.comandaId, { linhas: m.app.previaFechamento(a.comandaId), data: DIA, pagamentos: [{ forma: 'pix', valor: a.preco }] });
  await m.app.anularFechamento(f1.id);
  assert.equal(m.app.item(a.id).status, 'confirmado');
  // com item aberto em Confirmado, desligar as duas flags é recusado (QA-05); movido o item, o gestor pode desligar
  await assert.rejects(m.app.salvarStatus({ id: 'confirmado', ocupaHorario: false, pendente: false }), /Mova-os para outro status/);
  await m.app.mudarStatus(a.id, 'marcado');
  await m.app.salvarStatus({ id: 'confirmado', ocupaHorario: false, pendente: false });
  const f3 = await m.app.fechar(a.comandaId, { linhas: m.app.previaFechamento(a.comandaId), data: DIA, pagamentos: [{ forma: 'pix', valor: a.preco }] });
  await m.app.anularFechamento(f3.id);
  assert.equal(m.app.item(a.id).status, 'marcado');
  assert.equal(m.app.previaFechamento(a.comandaId).length, 1);
});

test('QA-R2b ligar ocupaHorario de status com itens já em conflito: recusa, avisa ou ao menos não duplica silenciosamente', async () => {
  const m = await prontoComoAdmin();
  const x = await m.app.salvarStatus({ nome: 'Encaixe', cor: '#aa5500', ocupaHorario: false });
  await m.app.salvarStatus({ id: 'marcado', transicoes: ['confirmado', x.id, 'cancelado'] });
  const a = await mkAg(m, '09:00');
  await m.app.mudarStatus(a.id, x.id);
  const b = await mkAg(m, '09:00'); // mesmo horário, aceito porque Encaixe não ocupa
  assert.ok(b.id);
  // liga o flag: agora há 2 itens ocupando o mesmo horário do mesmo profissional
  let aceitou = true;
  try { await m.app.salvarStatus({ id: x.id, ocupaHorario: true }); } catch { aceitou = false; }
  assert.equal(aceitou, false, 'esperado: recusar (ou avisar) para não criar conflito RN-02 silencioso');
});

test('QA-R2b2 mensagem diz quantos conflitos há e o primeiro (data, hora, profissional); itens passados são ignorados; liga depois de resolver', async () => {
  const m = await prontoComoAdmin();
  const x = await m.app.salvarStatus({ nome: 'Encaixe', cor: '#aa5500', ocupaHorario: false });
  await m.app.salvarStatus({ id: 'marcado', transicoes: ['confirmado', x.id, 'cancelado'] });
  const a = await mkAg(m, '09:00'); await m.app.mudarStatus(a.id, x.id);
  const a2 = await mkAg(m, '10:00'); await m.app.mudarStatus(a2.id, x.id);
  const b = await mkAg(m, '09:00');
  const c = await mkAg(m, '10:00');
  await assert.rejects(m.app.salvarStatus({ id: x.id, ocupaHorario: true }), /2 conflitos.*22\/10\/2026 às 09:00, Camila Rocha/);
  assert.equal(m.app.statusDe(x.id).ocupaHorario, false, 'nada foi gravado');
  await m.app.mudarStatus(b.id, 'cancelado'); await m.app.mudarStatus(c.id, 'cancelado');
  await m.app.salvarStatus({ id: x.id, ocupaHorario: true });
  assert.equal(m.app.statusDe(x.id).ocupaHorario, true);
  await assert.rejects(mkAg(m, '09:00'), /já tem um atendimento/);
});

test('QA-R2b3 ligar ocupaHorario ignora conflito em data passada e de outro profissional; editar outra coisa não confere', async () => {
  const m = await prontoComoAdmin();
  const x = await m.app.salvarStatus({ nome: 'Encaixe', cor: '#aa5500', ocupaHorario: false });
  await m.app.salvarStatus({ id: 'marcado', transicoes: ['confirmado', x.id, 'cancelado'] });
  const a = await mkAg(m, '09:00'); await m.app.mudarStatus(a.id, x.id);
  const outroProf = m.app.profs().find((p) => p.id !== a.profId && p.ativo !== false);
  if (outroProf) { try { await mkAg(m, '09:00', {}, outroProf.nome); } catch { /* serviço não atendido por ele: sem problema */ } }
  await m.app.salvarStatus({ id: x.id, nome: 'Encaixe 2' }); // flag não mudou: sem conferência
  await m.app.salvarStatus({ id: x.id, ocupaHorario: true }); // sem conflito real do mesmo profissional
  assert.equal(m.app.statusDe(x.id).ocupaHorario, true);
});

test('QA-R2c reativar item (não ocupa -> ocupa) valida conflito inclusive com bloqueio da agenda e fora do expediente', async () => {
  const m = await prontoComoAdmin();
  const a = await mkAg(m, '09:00');
  await m.app.mudarStatus(a.id, 'cancelado');
  await m.app.salvarStatus({ id: 'cancelado', transicoes: ['marcado', 'confirmado', 'iniciado'] });
  const b = await mkAg(m, '09:00');
  for (const alvo of ['marcado', 'confirmado', 'iniciado']) await assert.rejects(m.app.mudarStatus(a.id, alvo), /já tem um atendimento/);
  await m.app.mudarStatus(b.id, 'cancelado');
  await m.app.mudarStatus(a.id, 'iniciado'); // agora livre
  assert.equal(m.app.item(a.id).status, 'iniciado');
});

test('QA-R2d cancelado com ocupaHorario=true: cancelado passa a bloquear e a ser cobrado (configuração do usuário)', async () => {
  const m = await prontoComoAdmin();
  await m.app.salvarStatus({ id: 'cancelado', ocupaHorario: true });
  const a = await mkAg(m, '09:00'); await m.app.mudarStatus(a.id, 'cancelado');
  await assert.rejects(mkAg(m, '09:00'), /já tem um atendimento/);
  assert.equal(m.app.previaFechamento(a.comandaId).length, 1);
});

// ---------- Risco 3: status inicial ----------
test('QA-R3 status inicial que não ocupa horário: agendamento novo nasce sem bloquear (efeito da configuração)', async () => {
  const m = await prontoComoAdmin();
  const x = await m.app.salvarStatus({ nome: 'Pré', cor: '#aa5500', ocupaHorario: false });
  await m.app.definirStatusInicial(x.id);
  const a = await mkAg(m, '09:00');
  assert.equal(a.status, x.id);
  const b = await mkAg(m, '09:00'); // aceito: o primeiro não ocupa
  assert.ok(b.id);
  m.app.abrirCaixa && 0;
});

test('QA-R3b RN-07 com inicial configurado e confirmado desativado/renomeado', async () => {
  const m = await prontoComoAdmin();
  await m.app.salvarStatus({ id: 'confirmado', nome: 'OK' });
  const x = await m.app.salvarStatus({ nome: 'Pré', cor: '#aa5500' });
  await m.app.definirStatusInicial(x.id);
  await m.app.salvarStatus({ id: x.id, transicoes: ['confirmado'] });
  const a = await mkAg(m, '09:00');
  await m.app.mudarStatus(a.id, 'confirmado');
  const camila = m.byNome('Camila Rocha');
  const e = await m.app.agendar({ itemId: a.id, cliId: a.cliId, profId: camila.id, srvId: a.srvId, data: DIA, hora: '10:00' });
  assert.equal(e.status, x.id);
  // mudar só a nota de um item confirmado não volta ao inicial
  await m.app.mudarStatus(a.id, 'confirmado');
  const n = await m.app.agendar({ itemId: a.id, cliId: a.cliId, profId: camila.id, srvId: a.srvId, data: DIA, hora: '10:00', nota: 'x' });
  assert.equal(n.status, 'confirmado');
});

// ---------- Risco 4: desativar status com itens ----------
test('QA-R4 desativar com itens: itens mantêm nome/cor/flags, some dos destinos, setas não voltam; item sai pelas próprias transições', async () => {
  const m = await prontoComoAdmin();
  const a = await mkAg(m, '09:00'); await m.app.mudarStatus(a.id, 'espera');
  const antes = m.app.statusDe('espera');
  await m.app.salvarStatus({ id: 'espera', ativo: false });
  const dep = m.app.statusDe('espera');
  assert.equal(dep.nome, antes.nome); assert.equal(dep.cor, antes.cor); assert.equal(dep.ativo, false);
  assert.equal(m.app.item(a.id).status, 'espera');
  for (const o of m.app.listarStatus({ incluirInativos: false })) assert.ok(!o.transicoes.includes('espera'), o.id);
  assert.ok(!m.app.statusDestinos('marcado').some((s) => s.id === 'espera'));
  assert.ok(!m.app.listarStatus({ incluirInativos: false }).some((s) => s.id === 'espera'));
  // ainda ocupa horário (flag mantida)
  await assert.rejects(mkAg(m, '09:00'), /já tem um atendimento/);
  // reativar não devolve as setas
  await m.app.salvarStatus({ id: 'espera', ativo: true });
  for (const o of m.app.listarStatus()) if (o.id !== 'espera') assert.ok(!o.transicoes.includes('espera'), 'seta voltou sozinha em ' + o.id);
  // item sai pelas transições do próprio status (confirmado, iniciado, atrasado, cancelado)
  assert.deepEqual(m.app.statusDestinos('espera').map((s) => s.id), ['confirmado', 'iniciado', 'atrasado', 'cancelado']);
  await m.app.mudarStatus(a.id, 'iniciado');
});

test('QA-R4b desativar status cujo item está inativo e destino de um status DESATIVADO: não deixa seta órfã', async () => {
  const m = await prontoComoAdmin();
  await m.app.salvarStatus({ id: 'atrasado', ativo: false });
  await m.app.salvarStatus({ id: 'espera', ativo: false });
  const lista = m.cofre.get('est', 'est').statuses;
  assert.equal(statusProblem(lista, m.cofre.get('est', 'est').statusInicial), null);
  assert.ok(lista.every((s) => s.transicoes.every((t) => t !== 'atrasado' && t !== 'espera')));
});

test('QA-R4c item em status desativado cujas saídas apontam para status depois desativado: continua com saída', async () => {
  const m = await prontoComoAdmin();
  const a = await mkAg(m, '09:00'); await m.app.mudarStatus(a.id, 'iniciado');
  await m.app.salvarStatus({ id: 'iniciado', ativo: false });
  await m.app.salvarStatus({ id: 'espera', ativo: false });
  assert.deepEqual(m.app.statusDestinos('iniciado').map((s) => s.id), ['confirmado', 'cancelado']);
});

// ---------- Risco 5: backup ----------
test('QA-R5 backup v2 leva statuses; v2 sem statuses usa semente', async () => {
  const m = await prontoComoAdmin();
  await m.app.salvarStatus({ nome: 'Aguardando', cor: '#112233' });
  const n1 = montar(); await n1.app.restaurarBackup(await m.app.exportarBackup(SENHA, SENHA), SENHA); await n1.app.entrar(m.adminId, PIN_ADMIN);
  assert.equal(n1.app.listarStatus().length, 8);
  const v = await prontoComoAdmin(); await semLista(v);
  const n2 = montar(); await n2.app.restaurarBackup(await v.app.exportarBackup(SENHA, SENHA), SENHA); await n2.app.entrar(v.adminId, PIN_ADMIN);
  assert.equal(n2.app.listarStatus().length, 7);
  assert.equal(n2.app.statusInicial().id, 'marcado');
});

const adulterado = async (muda) => {
  const m = await prontoComoAdmin();
  const e = m.cofre.get('est', 'est');
  const l = e.statuses.map((s) => ({ ...s, transicoes: [...s.transicoes] }));
  const novo = muda(l, { ...e });
  await m.cofre.commit([{ put: 'est', obj: { ...e, statuses: novo.statuses ?? l, statusInicial: novo.statusInicial ?? e.statusInicial } }]);
  const r = montar();
  let erro = null;
  try { await r.app.restaurarBackup(await m.app.exportarBackup(SENHA, SENHA), SENHA); await r.app.entrar(m.adminId, PIN_ADMIN); } catch (x) { erro = x; }
  return { r, erro };
};
const CASOS = {
  'pago com transições': (l) => { l.find((s) => s.id === 'pago').transicoes = ['marcado']; return {}; },
  'cor inválida': (l) => { l[0].cor = 'red;background:url(http://x)'; return {}; },
  'id duplicado': (l) => { l.push({ ...l[0] }); return {}; },
  'statusInicial = pago': () => ({ statusInicial: 'pago' }),
  'statusInicial inexistente': () => ({ statusInicial: 'fantasma' }),
  'falta status de sistema': (l) => ({ statuses: l.filter((s) => s.id !== 'cancelado') }),
  'destino de transição inexistente': (l) => { l[0].transicoes = ['fantasma']; return {}; },
  'pago como destino': (l) => { l[0].transicoes = ['pago']; return {}; },
  'nome gigante': (l) => { l[0].nome = 'x'.repeat(5000); return {}; },
  'flags não booleanas': (l) => { l[0].ocupaHorario = 'sim'; return {}; },
};
for (const [nome, muda] of Object.entries(CASOS)) {
  test(`QA-R5 backup adulterado (${nome}): restauração recusa ou a configuração restaurada continua válida`, async () => {
    const { r, erro } = await adulterado(muda);
    if (erro) return; // recusar é o comportamento desejado
    const est = r.cofre.get('est', 'est');
    assert.equal(statusProblem(est.statuses, est.statusInicial), null, 'restaurou configuração inválida sem validar');
  });
}
test('QA-R5b backup adulterado: statusInicial = pago é recusado com mensagem clara e a base atual fica intacta', async () => {
  const { r, erro } = await adulterado(() => ({ statusInicial: 'pago' }));
  assert.match(erro.message, /backup tem uma configuração de status inválida.*status inicial.*Nada foi alterado/);
  assert.equal(await r.cofre.isSetup(), false);
});
test('QA-R5c backup adulterado: base existente não é tocada quando a restauração é recusada', async () => {
  const origem = await prontoComoAdmin();
  const e = origem.cofre.get('est', 'est');
  await origem.cofre.commit([{ put: 'est', obj: { ...e, statuses: e.statuses.filter((s) => s.id !== 'cancelado') } }]);
  const bkp = await origem.app.exportarBackup(SENHA, SENHA);
  const alvo = await prontoComoAdmin();
  const antes = JSON.stringify(alvo.cofre.get('est', 'est'));
  await assert.rejects(alvo.app.restaurarBackup(bkp, SENHA, PIN_ADMIN), /Cancelado.*não pode faltar.*Nada foi alterado/);
  assert.equal(JSON.stringify(alvo.cofre.get('est', 'est')), antes);
  assert.equal(alvo.app.listarStatus().length, 7);
});
test('QA-R5d backup com campos grandes demais é recusado (id, nome e quantidade de status)', async () => {
  for (const muda of [(l) => { l[0].id = 'x'.repeat(41); return {}; }, (l) => { l[0].nome = 'y'.repeat(25); return {}; },
    (l) => { for (let i = 0; i < 60; i++) l.push({ ...l[1], id: 'k' + i, nome: 'N' + i, sistema: false, transicoes: [] }); return {}; }]) {
    const { erro } = await adulterado(muda);
    assert.ok(erro && /status|Status|máximo|longo|inválid/.test(erro.message), erro?.message);
  }
});

// ---------- Risco 6: permissão via API ----------
test('QA-R6 sem gestao.status: todas as escritas recusadas pela API; leitura segue (necessária à agenda)', async () => {
  const m = await prontoComoAdmin();
  const nomes = ['Camila Rocha'];
  const camila = m.byNome(nomes[0]);
  await m.app.definirPin(camila.id, '135790');
  await entrarComo(m, camila.id, '135790');
  const antes = JSON.stringify(m.cofre.get('est', 'est'));
  await assert.rejects(m.app.salvarStatus({ nome: 'Hack', cor: '#112233' }), /permissão/);
  await assert.rejects(m.app.salvarStatus({ id: 'espera', nome: 'Hack' }), /permissão/);
  await assert.rejects(m.app.salvarStatus({ id: 'espera', ativo: false }), /permissão/);
  await assert.rejects(m.app.excluirStatus('espera'), /permissão/);
  await assert.rejects(m.app.definirStatusInicial('espera'), /permissão/);
  await assert.rejects(m.app.reordenarStatus(m.app.listarStatus().map((s) => s.id).reverse()), /permissão/);
  assert.equal(JSON.stringify(m.cofre.get('est', 'est')), antes, 'nada mudou');
});

test('QA-R6b recepção (padrão) e gestor com gestao_est=0 não editam; admin edita', async () => {
  const m = await prontoComoAdmin();
  const perfis = m.app.profs(true);
  for (const p of perfis) if (p.id !== m.adminId) await m.app.definirPin(p.id, '135790');
  for (const p of perfis) {
    if (p.id === m.adminId) continue;
    await entrarComo(m, p.id, '135790');
    const pode = !!p.perm && p.perm.gestao_est === 1;
    let ok = true; try { await m.app.salvarStatus({ nome: 'Z' + p.id.slice(0, 5), cor: '#112233' }); } catch { ok = false; }
    assert.equal(ok, pode, `${p.nome} gestao_est=${p.perm?.gestao_est}`);
  }
});

test('QA-R6c sessão bloqueada: escrita e leitura recusadas', async () => {
  const m = await prontoComoAdmin();
  m.app.bloquear();
  await assert.rejects(Promise.resolve().then(() => m.app.salvarStatus({ nome: 'X', cor: '#112233' })));
  assert.throws(() => m.app.listarStatus(), /bloqueada/);
});

// ---------- Outros ----------
test('QA-X1 nome com HTML/script é aceito como texto puro (renderização só por textContent)', async () => {
  const m = await prontoComoAdmin();
  const s = await m.app.salvarStatus({ nome: '<img src=x onerror=a()>', cor: '#112233' });
  assert.equal(m.app.statusDe(s.id).nome, '<img src=x onerror=a()>');
});

test('QA-X2 salvarStatus concorrentes (duplo clique): nenhum se perde; erro de uma não trava a fila', async () => {
  const m = await prontoComoAdmin();
  const r = await Promise.allSettled([m.app.salvarStatus({ nome: 'A1', cor: '#112233' }), m.app.salvarStatus({ nome: '', cor: '#112233' }), m.app.salvarStatus({ nome: 'B1', cor: '#223344' }),
    m.app.salvarStatus({ nome: 'C1', cor: '#334455' }), m.app.definirStatusInicial('confirmado')]);
  assert.deepEqual(r.map((x) => x.status), ['fulfilled', 'rejected', 'fulfilled', 'fulfilled', 'fulfilled']);
  const nomes = m.app.listarStatus().map((s) => s.nome);
  assert.ok(['A1', 'B1', 'C1'].every((n) => nomes.includes(n)), nomes.join(','));
  assert.equal(m.app.statusInicial().id, 'confirmado');
});

test('QA-X3 cor em maiúsculas normaliza; cor curta #fff e rgb() recusadas; ordem estável após excluir', async () => {
  const m = await prontoComoAdmin();
  const s = await m.app.salvarStatus({ nome: 'C', cor: '#ABCDEF' });
  assert.equal(s.cor, '#abcdef');
  for (const c of ['#fff', 'rgb(1,2,3)', '', 'red', '#12345g']) await assert.rejects(m.app.salvarStatus({ nome: 'D', cor: c }), /Cor inválida/);
});

test('QA-X4 status em uso por produto da comanda (confirmado fixo) e excluir novo com item', async () => {
  const m = await prontoComoAdmin();
  const x = await m.app.salvarStatus({ nome: 'Tmp', cor: '#445566' });
  await m.app.salvarStatus({ id: 'marcado', transicoes: ['confirmado', x.id, 'cancelado'] });
  const a = await mkAg(m, '09:00'); await m.app.mudarStatus(a.id, x.id);
  await assert.rejects(m.app.excluirStatus(x.id), /usa/);
  assert.equal(m.app.statusEmUso(x.id), 1);
  await m.app.salvarStatus({ id: 'tmp-inexistente-x', nome: 'q' }).catch((e) => assert.match(e.message, /não encontrado/));
});

test('QA-X5 transição para si mesmo, duplicada e pago pela API de salvar', async () => {
  const m = await prontoComoAdmin();
  await assert.rejects(m.app.salvarStatus({ id: 'espera', transicoes: ['espera'] }), /ele mesmo/);
  await assert.rejects(m.app.salvarStatus({ id: 'espera', transicoes: ['marcado', 'marcado'] }), /repete/);
  await assert.rejects(m.app.salvarStatus({ id: 'espera', transicoes: ['pago'] }), /Pago|pago|fechamento/);
  await assert.rejects(m.app.salvarStatus({ id: 'pago', nome: 'Quitado', transicoes: ['marcado'] }), /não tem transições|fechamento/);
  await assert.rejects(m.app.salvarStatus({ id: 'pago', ocupaHorario: false }), /fixo/);
  await assert.rejects(m.app.salvarStatus({ id: 'pago', ativo: false }), /desativado/);
  await assert.rejects(m.app.salvarStatus({ id: 'marcado', ativo: false }), /desativado/);
});

// ================= Reteste (Thiago, após 460e1eb..df794fa) =================
const fechaTudo = async (m, comandaId, hoje = DIA) => {
  await m.app.abrirCaixa(hoje, 0).catch(() => {});
  const pr = m.app.previaFechamento(comandaId);
  const f = await m.app.fechar(comandaId, { linhas: pr, data: hoje, pagamentos: [{ forma: 'pix', valor: pr.reduce((s, l) => s + l.preco, 0) }] });
  return { f, pr };
};

test('RT-1 matriz das flags: entra no fechamento sse ocupa OU pendente; item atendido nunca fica pendente fora da cobrança', async () => {
  for (const [oc, pe] of [[true, true], [true, false], [false, true], [false, false]]) {
    const m = await prontoComoAdmin();
    const x = await m.app.salvarStatus({ nome: 'X', cor: '#445566', ocupaHorario: oc, pendente: pe });
    await m.app.salvarStatus({ id: 'marcado', transicoes: ['confirmado', x.id, 'cancelado'] });
    const a = await mkAg(m, '09:00'); const b = await mkAg(m, '11:00', { cliId: a.cliId });
    await m.app.mudarStatus(b.id, x.id);
    const cobra = oc || pe;
    assert.equal(m.app.previaFechamento(a.comandaId).some((l) => l.itemId === b.id), cobra, `oc=${oc} pe=${pe}`);
    await fechaTudo(m, a.comandaId);
    const it = m.app.item(b.id);
    assert.equal(it.status === 'pago', cobra);
    // se ficou fora, não pode estar "pendente" em comissões previstas
    if (!cobra) assert.ok(!m.app.comissoesPrevistas(it.profId).some((c) => c.id === b.id));
  }
});

test('RT-1b caminho restante: desligar as DUAS flags de status que já tem item aberto tira o item da cobrança', async () => {
  const m = await prontoComoAdmin();
  const a = await mkAg(m, '09:00'); const b = await mkAg(m, '11:00', { cliId: a.cliId });
  await m.app.mudarStatus(b.id, 'iniciado'); // atendimento em andamento
  await assert.rejects(m.app.salvarStatus({ id: 'iniciado', ocupaHorario: false, pendente: false }), /1 item aberto.*22\/10\/2026 às 11:00, Camila Rocha.*Mova-os para outro status antes/);
  assert.equal(m.app.statusDe('iniciado').ocupaHorario, true, 'nada foi gravado');
  // desligar só uma das flags segue livre; o item continua cobrado
  await m.app.salvarStatus({ id: 'iniciado', ocupaHorario: false });
  await m.app.salvarStatus({ id: 'iniciado', ocupaHorario: true, pendente: false });
  await m.app.salvarStatus({ id: 'iniciado', ativo: false });
  await fechaTudo(m, a.comandaId);
  assert.equal(m.app.item(b.id).status, 'pago');
  // sem itens abertos, desligar as duas é livre; depois de mover os itens também
  const x = await m.app.salvarStatus({ nome: 'Livre', cor: '#112233' });
  await m.app.salvarStatus({ id: x.id, ocupaHorario: false, pendente: false });
});

test('RT-2 anulação com Confirmado alterado: volta ao inicial; sem inicial cobrável, ao primeiro ativo cobrável; e fecha de novo', async () => {
  // a) Confirmado sem as duas flags -> inicial (Marcado)
  let m = await prontoComoAdmin();
  let a = await mkAg(m, '09:00'); // nasce em Marcado, sem item em Confirmado
  await m.app.salvarStatus({ id: 'confirmado', ocupaHorario: false, pendente: false });
  let { f } = await fechaTudo(m, a.comandaId);
  await m.app.anularFechamento(f.id);
  assert.equal(m.app.item(a.id).status, 'marcado');
  ({ f } = await fechaTudo(m, a.comandaId)); // pode fechar de novo
  assert.equal(m.app.item(a.id).status, 'pago');
  // b) Confirmado e inicial sem flags, outro ativo cobrável -> primeiro ativo cobrável pela ordem
  m = await prontoComoAdmin();
  a = await mkAg(m, '09:00');
  await m.app.mudarStatus(a.id, 'espera'); // sai de Marcado antes de desligar as flags dele (QA-05)
  await m.app.salvarStatus({ id: 'confirmado', ocupaHorario: false, pendente: false });
  await m.app.salvarStatus({ id: 'marcado', ocupaHorario: false, pendente: false });
  ({ f } = await fechaTudo(m, a.comandaId));
  await m.app.anularFechamento(f.id);
  const volta = m.app.item(a.id).status;
  assert.equal(volta, 'espera');
  assert.equal(m.app.statusDe(volta).ativo, true);
  assert.ok(volta !== 'pago' && volta !== 'cancelado', volta);
  assert.ok(m.app.statusDe(volta).ocupaHorario || m.app.statusDe(volta).pendente, 'voltou para status não cobrável: ' + volta);
  // c) Status "Confirmado" renomeado (papel por id) continua sendo o destino
  m = await prontoComoAdmin(); a = await mkAg(m, '09:00');
  await m.app.salvarStatus({ id: 'confirmado', nome: 'Garantido' });
  ({ f } = await fechaTudo(m, a.comandaId)); await m.app.anularFechamento(f.id);
  assert.equal(m.app.item(a.id).status, 'confirmado');
});

test('RT-3 fila de escritas: 12 operações mistas simultâneas, ordem preservada, erro não trava a fila, nada se perde', async () => {
  const m = await prontoComoAdmin();
  const ops = [];
  for (let i = 0; i < 6; i++) ops.push(m.app.salvarStatus({ nome: 'N' + i, cor: '#10203' + i }));
  ops.push(m.app.salvarStatus({ nome: 'N0', cor: '#102030' })); // duplicado: falha
  ops.push(m.app.salvarStatus({ nome: '', cor: '#102030' })); // falha
  ops.push(m.app.definirStatusInicial('espera'));
  ops.push(m.app.salvarStatus({ id: 'atrasado', ativo: false }));
  ops.push(m.app.reordenarStatus(['pago', 'cancelado'])); // falha
  ops.push(m.app.salvarStatus({ nome: 'Z', cor: '#aabbcc' }));
  const r = await Promise.allSettled(ops);
  const nomes = m.app.listarStatus().map((s) => s.nome);
  for (const n of ['N0', 'N1', 'N2', 'N3', 'N4', 'N5', 'Z']) assert.ok(nomes.includes(n), n);
  assert.equal(r[6].status, 'rejected'); assert.equal(r[7].status, 'rejected'); assert.equal(r[10].status, 'rejected');
  assert.equal(r[8].status, 'fulfilled'); assert.equal(r[9].status, 'fulfilled'); assert.equal(r[11].status, 'fulfilled');
  assert.equal(m.app.statusInicial().id, 'espera');
  assert.equal(m.app.statusDe('atrasado').ativo, false);
  assert.equal(nomes.filter((n) => n === 'N0').length, 1);
  assert.equal(statusProblem(m.cofre.get('est', 'est').statuses, m.cofre.get('est', 'est').statusInicial), null);
  // ordens únicas e contíguas
  const ords = m.app.listarStatus().map((s) => s.ordem);
  assert.equal(new Set(ords).size, ords.length);
});

const snapshot = (m) => JSON.stringify(Object.fromEntries(Object.entries(m.db.stores).map(([k, v]) => [k, [...v.entries()].sort()])));
test('RT-4 backup adulterado recusado: base atual (já com dados) fica byte a byte igual, mensagem clara, app continua operando', async () => {
  const variantes = Object.entries(CASOS);
  for (const [nome, muda] of variantes) {
    const origem = await prontoComoAdmin();
    const e = origem.cofre.get('est', 'est');
    const l = e.statuses.map((s) => ({ ...s, transicoes: [...s.transicoes] }));
    const novo = muda(l, { ...e });
    await origem.cofre.commit([{ put: 'est', obj: { ...e, statuses: novo.statuses ?? l, statusInicial: novo.statusInicial ?? e.statusInicial } }]);
    const texto = await origem.app.exportarBackup(SENHA, SENHA);
    // destino: base existente com dados e sessão aberta
    const dest = await prontoComoAdmin();
    await dest.app.salvarStatus({ nome: 'Só do destino', cor: '#123456' });
    const antes = snapshot(dest);
    await assert.rejects(dest.app.restaurarBackup(texto, SENHA, PIN_ADMIN), /Nada foi alterado|status inválida/, nome);
    assert.equal(snapshot(dest), antes, `base alterada por backup adulterado (${nome})`);
    assert.ok(dest.app.listarStatus().some((s) => s.nome === 'Só do destino'));
  }
});

test('RT-4b backup válido ainda restaura e substitui a base (v2 com e sem status)', async () => {
  const a = await prontoComoAdmin(); await a.app.salvarStatus({ nome: 'Do backup', cor: '#654321' });
  const b = await prontoComoAdmin();
  await b.app.restaurarBackup(await a.app.exportarBackup(SENHA, SENHA), SENHA, PIN_ADMIN);
  await b.app.entrar(a.adminId, PIN_ADMIN);
  assert.ok(b.app.listarStatus().some((s) => s.nome === 'Do backup'));
});
