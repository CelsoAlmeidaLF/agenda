// 1.9.0: serviço no modelo do ZION (RN-67), vínculo serviço x profissional nos dois sentidos (RN-47), comissão por serviço (RN-68),
// folga e almoço (RN-69) e migração do esquema 1 para 2 (RT-28). Rodar: node --test 05-testes/unit/cadastros-servico-prof.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { prontoComoAdmin, entrarComo, PIN_ADMIN } from './apoio.mjs';
import { migrarV1paraV2, esquemaDe, ESQUEMA_ATUAL } from '../../04-pwa/js/domain/esquema.js';
import { servicoProblem, profissionalProblem, pctProblem, almocoProblem, folgaProblem } from '../../04-pwa/js/domain/cadastros.js';

const DIA = '2026-10-22'; // quinta-feira, o dia do relógio fixo
const renata = (m) => m.app.clientes().find((c) => c.nome === 'Renata Oliveira');
const base = { nome: 'Hidratação', categoria: 'Cabelos', duracao: 30, preco: 5000, profs: [] };

// ---------- Serviço ----------
test('RN-67: nome de 2 a 120, categoria obrigatória, duração 5 a 720 de 5 em 5, preço > 0', async () => {
  const m = await prontoComoAdmin();
  await assert.rejects(m.app.salvarServico({ ...base, nome: 'A' }), /de 2 a 120/);
  await assert.rejects(m.app.salvarServico({ ...base, nome: 'x'.repeat(121) }), /de 2 a 120/);
  await assert.rejects(m.app.salvarServico({ ...base, categoria: '  ' }), /categoria/);
  await assert.rejects(m.app.salvarServico({ ...base, duracao: 4 }), /múltiplo de 5/);
  await assert.rejects(m.app.salvarServico({ ...base, duracao: 722 }), /múltiplo de 5/);
  await assert.rejects(m.app.salvarServico({ ...base, duracao: 33 }), /múltiplo de 5/);
  await assert.rejects(m.app.salvarServico({ ...base, preco: 0 }), /maior que zero/);
  await assert.rejects(m.app.salvarServico({ ...base, preco: 100000001 }), /máximo/);
  const ok = await m.app.salvarServico({ ...base, nome: 'Ab', duracao: 5, preco: 1 });
  assert.equal(ok.duracao, 5);
  const grande = await m.app.salvarServico({ ...base, nome: 'Longo', duracao: 720, preco: 100000000 });
  assert.equal(grande.preco, 100000000);
});

test('RN-67: nome único entre os ativos (sem acento e sem caixa); inativo libera o nome; reativar confere de novo', async () => {
  const m = await prontoComoAdmin();
  const a = await m.app.salvarServico({ ...base, nome: 'Escova Progressiva' });
  await assert.rejects(m.app.salvarServico({ ...base, nome: 'escova progressiva', categoria: 'Outra' }), /Já existe um serviço ativo/);
  await m.app.salvarServico({ ...a, ativo: false });
  const b = await m.app.salvarServico({ ...base, nome: 'ESCOVA PROGRESSIVA' });
  await assert.rejects(m.app.salvarServico({ ...a, ativo: true }), /Já existe um serviço ativo/);
  // Editar o próprio serviço mantendo o nome não conflita consigo mesmo.
  const b2 = await m.app.salvarServico({ ...b, preco: 6000 });
  assert.equal(b2.preco, 6000);
});

test('RN-67: serviço antigo sem categoria só vira "Geral" na migração; salvar sem categoria é recusado', () => {
  const r = migrarV1paraV2({ servicos: [{ id: 's1', nome: 'X', categoria: '', profs: ['p1'] }], profs: [{ id: 'p1', ativo: true }] });
  assert.equal(r.servicosAlterados[0].categoria, 'Geral');
  assert.equal(r.categoriasCorrigidas, 1);
  assert.match(servicoProblem({ ...base, categoria: '' }), /categoria/);
});

// ---------- RN-47 ----------
test('RN-47: agendar recusa profissional que não executa o serviço (no domínio, não só na tela); "Quem executa" vazio = ninguém', async () => {
  const m = await prontoComoAdmin();
  const camila = m.byNome('Camila Rocha'), bianca = m.byNome('Bianca Lopes');
  const srvDaBianca = m.app.servicos().find((s) => s.profs.includes(bianca.id));
  await assert.rejects(m.app.agendar({ cliId: renata(m).id, data: DIA, hora: '09:00', profId: camila.id, srvId: srvDaBianca.id }), /Camila Rocha não executa o serviço/);
  const vazio = await m.app.salvarServico({ ...base, nome: 'Sem executor' });
  assert.deepEqual(vazio.profs, []);
  await assert.rejects(m.app.agendar({ cliId: renata(m).id, data: DIA, hora: '09:00', profId: camila.id, srvId: vazio.id }), /não executa/);
  const ok = await m.app.agendar({ cliId: renata(m).id, data: DIA, hora: '09:00', profId: bianca.id, srvId: srvDaBianca.id });
  assert.equal(ok.profId, bianca.id);
});

test('RN-47: editar um agendamento antigo (mesmo par profissional + serviço) não é barrado se o vínculo foi desfeito depois', async () => {
  const m = await prontoComoAdmin();
  const camila = m.byNome('Camila Rocha');
  const srv = m.app.servicos().find((s) => s.profs.includes(camila.id));
  const it = await m.app.agendar({ cliId: renata(m).id, data: DIA, hora: '09:00', profId: camila.id, srvId: srv.id });
  await m.app.salvarServico({ ...srv, profs: [] });
  const ed = await m.app.agendar({ itemId: it.id, cliId: it.cliId, data: DIA, hora: '09:00', profId: camila.id, srvId: srv.id, nota: 'só a nota' });
  assert.equal(ed.nota, 'só a nota');
  // Mudar a hora com o vínculo desfeito é um agendamento novo para o domínio: sem vínculo, barra só se trocar profissional ou serviço.
  const outra = m.byNome('Bianca Lopes');
  await assert.rejects(m.app.agendar({ itemId: it.id, cliId: it.cliId, data: DIA, hora: '09:00', profId: outra.id, srvId: srv.id }), /não executa/);
});

test('RN-47: "Serviços que faz" do profissional grava os mesmos vínculos de "Quem executa" do serviço, nos dois sentidos', async () => {
  const m = await prontoComoAdmin();
  const camila = m.byNome('Camila Rocha'), bianca = m.byNome('Bianca Lopes');
  const srvs = m.app.servicos();
  const daCamila = srvs.filter((s) => s.profs.includes(camila.id)).map((s) => s.id);
  const daBianca = srvs.filter((s) => s.profs.includes(bianca.id)).map((s) => s.id);
  // Profissional -> serviço: a Camila passa a fazer também um serviço da Bianca.
  await m.app.salvarProfissional({ ...camila, servIds: [...daCamila, daBianca[0]] });
  assert.ok(m.app.servico(daBianca[0]).profs.includes(camila.id));
  assert.ok(m.app.servico(daBianca[0]).profs.includes(bianca.id));
  // Serviço -> profissional: tirar a Camila de um serviço dela reflete na ficha (a lista vem de srv.profs).
  const s0 = m.app.servico(daCamila[0]);
  await m.app.salvarServico({ ...s0, profs: s0.profs.filter((id) => id !== camila.id) });
  const feitos = m.app.servicos().filter((s) => s.profs.includes(camila.id)).map((s) => s.id);
  assert.ok(!feitos.includes(daCamila[0]));
  assert.equal(feitos.length, daCamila.length);
  // Remover serviços pela ficha tira só o vínculo dela.
  await m.app.salvarProfissional({ ...m.app.prof(camila.id), servIds: [] });
  assert.ok(m.app.servicos().every((s) => !s.profs.includes(camila.id)));
  assert.ok(m.app.servico(daBianca[0]).profs.includes(bianca.id));
});

test('RN-47: serviço desativado em que o profissional está continua vinculado ao salvar a ficha', async () => {
  const m = await prontoComoAdmin();
  const camila = m.byNome('Camila Rocha');
  const srv = m.app.servicos().find((s) => s.profs.includes(camila.id));
  await m.app.salvarServico({ ...srv, ativo: false });
  await m.app.salvarProfissional({ ...camila, servIds: [] });
  assert.ok(m.app.servico(srv.id).profs.includes(camila.id), 'o vínculo do serviço inativo não some em silêncio');
});

test('RN-47: mexer nos serviços pela ficha exige a permissão dos itens e a gravação é atômica', async () => {
  const m = await prontoComoAdmin();
  const camila = m.byNome('Camila Rocha');
  const bianca = m.byNome('Bianca Lopes');
  const ger = await m.app.salvarProfissional({ nome: 'Gerente Equipe', comissao: 0, servIds: [] });
  await m.app.salvarPermissoes(ger.id, { ...m.app.prof(ger.id).perm, gestao_equipe: 1, gestao_itens: 0 });
  await m.app.definirPin(ger.id, '135790');
  await entrarComo(m, ger.id, '135790');
  const srv = m.app.servicos().find((s) => !s.profs.includes(camila.id));
  await assert.rejects(m.app.salvarProfissional({ ...m.app.prof(camila.id), servIds: [srv.id] }), /permissão/);
  assert.ok(!m.app.servico(srv.id).profs.includes(camila.id));
  // Sem mexer nos vínculos (servIds ausente), editar a ficha continua valendo.
  const ok = await m.app.salvarProfissional({ ...m.app.prof(bianca.id), comissao: 33 });
  assert.equal(ok.comissao, 33);
});

// ---------- Profissional ----------
test('RN-66: nome de 2 a 120, comissão de 0 a 100 com até 2 casas, celular e aniversário opcionais e validados', async () => {
  const m = await prontoComoAdmin();
  const p = { nome: 'Joana', comissao: 40 };
  await assert.rejects(m.app.salvarProfissional({ ...p, nome: 'J' }), /de 2 a 120/);
  await assert.rejects(m.app.salvarProfissional({ ...p, comissao: 100.01 }), /entre 0 e 100/);
  await assert.rejects(m.app.salvarProfissional({ ...p, comissao: -1 }), /entre 0 e 100/);
  await assert.rejects(m.app.salvarProfissional({ ...p, comissao: 40.555 }), /2 casas/);
  await assert.rejects(m.app.salvarProfissional({ ...p, celular: '123' }), /Celular inválido/);
  await assert.rejects(m.app.salvarProfissional({ ...p, aniversario: '31/02' }), /Aniversário inválido/);
  const ok = await m.app.salvarProfissional({ ...p, comissao: 40.55, celular: '(11) 91234-5678', aniversario: '5/3/1990' });
  assert.equal(ok.comissao, 40.55);
  assert.equal(ok.celular, '11912345678');
  assert.equal(ok.aniversario, '05/03/1990');
  const sem = await m.app.salvarProfissional({ nome: 'Sem Extras', comissao: 0 });
  assert.equal(sem.celular, '');
  assert.equal(sem.aniversario, '');
  assert.equal(pctProblem(0), null);
  assert.equal(pctProblem(100), null);
  assert.equal(pctProblem('12,5'), null);
});

test('RN-68: comissão por serviço sobrescreve a padrão no cálculo do fechamento; sem regra vale a padrão; % fica congelado', async () => {
  const m = await prontoComoAdmin();
  const camila = m.byNome('Camila Rocha');
  const [s1, s2] = m.app.servicos().filter((s) => s.profs.includes(camila.id));
  await m.app.salvarProfissional({ ...camila, comissao: 40, comissaoServico: { [s1.id]: 60.5 } });
  await m.app.abrirCaixa(DIA, 0);
  const a = await m.app.agendar({ cliId: renata(m).id, data: DIA, hora: '09:00', profId: camila.id, srvId: s1.id });
  const b = await m.app.agendar({ cliId: renata(m).id, data: DIA, hora: '11:00', profId: camila.id, srvId: s2.id });
  const total = a.preco + b.preco;
  const f = await m.app.fechar(a.comandaId, { linhas: m.app.previaFechamento(a.comandaId), data: DIA, pagamentos: [{ forma: 'pix', valor: total }] });
  const la = f.linhas.find((l) => l.itemId === a.id), lb = f.linhas.find((l) => l.itemId === b.id);
  assert.equal(la.pct, 60.5);
  assert.equal(la.comissao, Math.round(a.preco * 60.5 / 100));
  assert.equal(lb.pct, 40);
  assert.equal(lb.comissao, Math.round(b.preco * 40 / 100));
  // Mudar a regra depois não altera o fechamento já feito.
  await m.app.salvarProfissional({ ...m.app.prof(camila.id), comissaoServico: { [s1.id]: 10 } });
  assert.equal(m.app.fechamento(f.id).linhas.find((l) => l.itemId === a.id).pct, 60.5);
});

test('RN-68: regra com mais de 2 casas ou fora de 0-100 é recusada; regra de serviço que ele não faz é descartada', async () => {
  const m = await prontoComoAdmin();
  const camila = m.byNome('Camila Rocha'), bianca = m.byNome('Bianca Lopes');
  const proprio = m.app.servicos().find((s) => s.profs.includes(camila.id));
  const alheio = m.app.servicos().find((s) => s.profs.includes(bianca.id));
  await assert.rejects(m.app.salvarProfissional({ ...camila, comissaoServico: { [proprio.id]: 50.123 } }), /2 casas/);
  await assert.rejects(m.app.salvarProfissional({ ...camila, comissaoServico: { [proprio.id]: 101 } }), /entre 0 e 100/);
  const ok = await m.app.salvarProfissional({ ...camila, comissaoServico: { [proprio.id]: 0, [alheio.id]: 70 } });
  assert.deepEqual(ok.comissaoServico, { [proprio.id]: 0 }); // 0% vale (sobrescreve a padrão); a do serviço alheio foi descartada
  // Desvincular o serviço apaga a regra dele.
  const sem = await m.app.salvarProfissional({ ...ok, servIds: [] });
  assert.deepEqual(sem.comissaoServico, {});
});

// ---------- Folga e almoço ----------
test('RN-69: folga semanal recusa agendar naquele dia, com mensagem clara; outro dia segue livre', async () => {
  const m = await prontoComoAdmin();
  const camila = m.byNome('Camila Rocha');
  const srv = m.app.servicos().find((s) => s.profs.includes(camila.id));
  await m.app.salvarProfissional({ ...camila, folga: [4] }); // quinta
  await assert.rejects(m.app.agendar({ cliId: renata(m).id, data: DIA, hora: '10:00', profId: camila.id, srvId: srv.id }), /Camila Rocha está de folga neste dia \(quinta/);
  const sexta = await m.app.agendar({ cliId: renata(m).id, data: '2026-10-23', hora: '10:00', profId: camila.id, srvId: srv.id });
  assert.equal(sexta.data, '2026-10-23');
});

test('RN-69: almoço fixo bloqueia só a faixa; encostar no limite vale; a mensagem cita o horário', async () => {
  const m = await prontoComoAdmin();
  const camila = m.byNome('Camila Rocha');
  const srv = m.app.servicos().find((s) => s.profs.includes(camila.id) && s.duracao === 40) || m.app.servicos().find((s) => s.profs.includes(camila.id));
  await m.app.salvarProfissional({ ...camila, almoco: { ini: '12:00', fim: '13:00' } });
  await assert.rejects(m.app.agendar({ cliId: renata(m).id, data: DIA, hora: '12:30', profId: camila.id, srvId: srv.id }), /almoço \(12:00–13:00\)/);
  await assert.rejects(m.app.agendar({ cliId: renata(m).id, data: DIA, hora: `${String(12 - Math.ceil(srv.duracao / 60)).padStart(2, '0')}:45`, profId: camila.id, srvId: srv.id }), /almoço/);
  const antes = await m.app.agendar({ cliId: renata(m).id, data: DIA, hora: '14:00', profId: camila.id, srvId: srv.id });
  assert.equal(antes.hora, '14:00');
});

test('RN-69: o almoço padrão é o do estúdio (pausa no horário de funcionamento); folga soma ao horário do estúdio e aos bloqueios pontuais', async () => {
  const m = await prontoComoAdmin();
  const camila = m.byNome('Camila Rocha');
  const srv = m.app.servicos().find((s) => s.profs.includes(camila.id));
  const hor = structuredClone(m.app.est().horario);
  hor[4] = [['08:00', '12:00'], ['13:00', '19:00']];
  await m.app.salvarHorario(hor);
  assert.equal(m.app.prof(camila.id).almoco ?? null, null); // sem almoço próprio: segue o do estúdio
  await assert.rejects(m.app.agendar({ cliId: renata(m).id, data: DIA, hora: '12:00', profId: camila.id, srvId: srv.id }), /Fora do horário de funcionamento/);
  // Bloqueio pontual continua existindo à parte.
  await m.app.salvarBloqueio({ profId: camila.id, data: DIA, inicio: '15:00', fim: '16:00', motivo: 'Médico' });
  await assert.rejects(m.app.agendar({ cliId: renata(m).id, data: DIA, hora: '15:00', profId: camila.id, srvId: srv.id }), /bloqueio/);
});

test('RN-69: validação de folga (0 a 6, sem repetir) e de almoço (início antes do fim, de 5 em 5)', async () => {
  const m = await prontoComoAdmin();
  const p = { nome: 'Joana', comissao: 10 };
  await assert.rejects(m.app.salvarProfissional({ ...p, folga: [7] }), /0 \(domingo\) a 6/);
  assert.match(folgaProblem([1, 1]), /repetidos/); // o caso de uso tira os repetidos antes; a regra pura continua recusando
  await assert.rejects(m.app.salvarProfissional({ ...p, almoco: { ini: '13:00', fim: '12:00' } }), /depois do início/);
  await assert.rejects(m.app.salvarProfissional({ ...p, almoco: { ini: '12:00' } }), /início e o fim/);
  await assert.rejects(m.app.salvarProfissional({ ...p, almoco: { ini: '12:03', fim: '13:00' } }), /5 em 5/);
  assert.deepEqual((await m.app.salvarProfissional({ ...p, nome: 'Repetida', folga: [6, 0, 0] })).folga, [0, 6]);
  const ok2 = await m.app.salvarProfissional({ ...p, folga: [6, 0], almoco: { ini: '12:00', fim: '13:00' } });
  assert.deepEqual(ok2.folga, [0, 6]);
  assert.equal(profissionalProblem({ nome: 'Ok', comissao: 1, folga: [], almoco: null }), null);
  assert.equal(almocoProblem(null), null);
});

test('RN-69: editar só a nota de um agendamento antigo não é barrado pela folga criada depois', async () => {
  const m = await prontoComoAdmin();
  const camila = m.byNome('Camila Rocha');
  const srv = m.app.servicos().find((s) => s.profs.includes(camila.id));
  const it = await m.app.agendar({ cliId: renata(m).id, data: DIA, hora: '10:00', profId: camila.id, srvId: srv.id });
  await m.app.salvarProfissional({ ...camila, folga: [4] });
  const ed = await m.app.agendar({ itemId: it.id, cliId: it.cliId, data: DIA, hora: '10:00', profId: camila.id, srvId: srv.id, nota: 'ok' });
  assert.equal(ed.nota, 'ok');
  await assert.rejects(m.app.agendar({ itemId: it.id, cliId: it.cliId, data: DIA, hora: '11:00', profId: camila.id, srvId: srv.id }), /folga/);
});

// ---------- Migração ----------
test('RT-28: migração 1 -> 2 dá a serviços sem executor os profissionais ativos que atendem; quem já tem executor fica igual', async () => {
  const m = await prontoComoAdmin();
  const camila = m.byNome('Camila Rocha'), bianca = m.byNome('Bianca Lopes'), recepcao = m.byNome('Recepção');
  assert.equal(esquemaDe(m.app.est()), ESQUEMA_ATUAL);
  // Simula a base da 1.8.0: sem esquema, com serviços "para todos" (profs vazio) e sem categoria.
  const velho = m.app.servicos();
  await m.app.salvarProfissional({ ...bianca, ativo: false });
  const { esquema, ...estSemEsquema } = m.app.est();
  await m.cofre.commit([
    { put: 'est', obj: estSemEsquema },
    { put: 'srv', obj: { id: 'srv-todos', nome: 'Para todos', categoria: '', duracao: 30, preco: 3000, profs: [], ativo: true } },
    { put: 'srv', obj: { id: 'srv-camila', nome: 'Só Camila', categoria: 'Geral', duracao: 30, preco: 3000, profs: [camila.id], ativo: true } },
  ]);
  assert.equal(esquemaDe(m.app.est()), 1);
  m.app.bloquear();
  await m.app.entrar(m.adminId, PIN_ADMIN); // a migração roda ao entrar
  assert.equal(esquemaDe(m.app.est()), 2);
  const todos = m.app.servico('srv-todos');
  const admin = m.app.prof(m.adminId);
  assert.deepEqual([...todos.profs].sort(), [m.adminId, camila.id].sort()); // ativos que atendem: sem a Bianca (inativa) e sem a Recepção (não atende)
  assert.ok(!todos.profs.includes(recepcao.id) && !todos.profs.includes(bianca.id));
  assert.equal(todos.categoria, 'Geral');
  assert.deepEqual(m.app.servico('srv-camila').profs, [camila.id]); // intacto
  assert.ok(admin);
  const aud = m.app.auditoria().find((a) => a.acao === 'Migrou o esquema dos dados');
  assert.ok(aud);
  assert.equal(velho.length + 2, m.app.servicos(true).length);
});

test('RT-28: migração é idempotente (entrar de novo não muda nada) e o dado antigo é lido sem os campos novos', async () => {
  const m = await prontoComoAdmin();
  const antes = JSON.stringify(m.app.servicos(true));
  m.app.bloquear(); await m.app.entrar(m.adminId, PIN_ADMIN);
  assert.equal(JSON.stringify(m.app.servicos(true)), antes);
  assert.equal(m.app.auditoria().filter((a) => a.acao === 'Migrou o esquema dos dados').length, 0); // setup novo já nasce no esquema 2
  // Profissional antigo, sem folga/almoço/comissaoServico: o agendamento funciona e a comissão usa a padrão.
  const camila = m.byNome('Camila Rocha');
  assert.equal(camila.folga, undefined);
  const srv = m.app.servicos().find((s) => s.profs.includes(camila.id));
  const it = await m.app.agendar({ cliId: renata(m).id, data: DIA, hora: '10:00', profId: camila.id, srvId: srv.id });
  assert.ok(it.id);
});

test('RT-28: serviço sem executor e sem profissional que atenda não ganha ninguém e a migração conta o caso', () => {
  const r = migrarV1paraV2({ servicos: [{ id: 's', nome: 'X', categoria: 'G', profs: [] }], profs: [{ id: 'p', ativo: false }, { id: 'q', ativo: true, atende: false }] });
  assert.equal(r.servicosAlterados.length, 0);
  assert.equal(r.semProfissional, 1);
});

test('RT-28: backup de um esquema mais novo que o do app é recusado sem tocar nos dados', async () => {
  const m = await prontoComoAdmin();
  const futuro = await prontoComoAdmin();
  await futuro.cofre.commit([{ put: 'est', obj: { ...futuro.app.est(), esquema: ESQUEMA_ATUAL + 1 } }]);
  const texto = await futuro.app.exportarBackup('uma senha longa de teste 123', 'uma senha longa de teste 123');
  const antes = m.app.est().nome;
  await assert.rejects(m.app.restaurarBackup(texto, 'uma senha longa de teste 123', PIN_ADMIN), /versão mais nova/);
  assert.equal(m.app.est().nome, antes);
});

// B-02 (1.9.1): vazio não é 0%. Comissão padrão vazia é recusada; comissão por serviço vazia = "usa a padrão" (RN-66, RN-68).
test('B-02: comissão padrão vazia, só espaços ou ausente é recusada; 0 digitado é aceito', async () => {
  const m = await prontoComoAdmin();
  for (const v of ['', '   ', null, undefined]) await assert.rejects(m.app.salvarProfissional({ nome: 'Joana', comissao: v }), /Informe a comissão padrão/);
  assert.equal(pctProblem(''), 'Informe a comissão.');
  assert.match(pctProblem('  ', 'A comissão padrão'), /^Informe a comissão padrão\.$/);
  assert.equal((await m.app.salvarProfissional({ nome: 'Joana', comissao: '0' })).comissao, 0);
  // Editar apagando o campo também é recusado e não altera o cadastro.
  const camila = m.byNome('Camila Rocha');
  await assert.rejects(m.app.salvarProfissional({ ...camila, comissao: '' }), /Informe a comissão padrão/);
  assert.equal(m.app.prof(camila.id).comissao, camila.comissao);
});

test('B-02: comissão por serviço vazia significa "usa a padrão" (não vira 0%); 0 digitado vale 0%', async () => {
  const m = await prontoComoAdmin();
  const camila = m.byNome('Camila Rocha');
  const [s1, s2] = m.app.servicos().filter((s) => s.profs.includes(camila.id));
  const salvo = await m.app.salvarProfissional({ ...camila, comissao: 40, comissaoServico: { [s1.id]: '', [s2.id]: '0' } });
  assert.equal(salvo.comissaoServico[s1.id], undefined);
  assert.equal(salvo.comissaoServico[s2.id], 0);
});
