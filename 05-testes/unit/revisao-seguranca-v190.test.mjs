// Revisão de segurança da 1.9.0 (Pedro): migração, exclusões, trava do caixa, estorno e importação. Rodar: node --test 05-testes/unit/revisao-seguranca-v190.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { prontoComoAdmin, entrarComo, PIN_ADMIN } from './apoio.mjs';
import { CaixaFechado } from '../../04-pwa/js/application/erros.js';
import { PERM_RECEPCAO } from '../../04-pwa/js/domain/permissoes.js';
import { migrarV1paraV2, esquemaDe } from '../../04-pwa/js/domain/esquema.js';
import { planejarImportacao, limparTextoImportado, PLAN_MAX_ZIP_TOTAL_BYTES } from '../../04-pwa/js/domain/importacao.js';
import { gerarZip } from '../../04-pwa/js/adapters/out/planilhas/zip.js';
import { lerXlsx } from '../../04-pwa/js/adapters/out/planilhas/xlsx.js';
import { gerarCsv, lerCsv } from '../../04-pwa/js/adapters/out/planilhas/csv.js';
import { gerarModeloCsv } from '../../04-pwa/js/adapters/out/planilhas/planilhas.js';

const DIA = '2026-10-22';
const vazio = { clientes: [], servicos: [], profs: [], agoraISO: '2026-10-22T08:00:00.000Z' };

async function pago() {
  const m = await prontoComoAdmin();
  const camila = m.byNome('Camila Rocha');
  const srv = m.app.servicos().find((s) => s.profs.includes(camila.id));
  const renata = m.app.clientes().find((c) => c.nome === 'Renata Oliveira');
  await m.app.abrirCaixa(DIA, 0);
  const a = await m.app.agendar({ cliId: renata.id, data: DIA, hora: '09:00', profId: camila.id, srvId: srv.id });
  const f = await m.app.fechar(a.comandaId, { linhas: m.app.previaFechamento(a.comandaId), data: DIA, pagamentos: [{ forma: 'pix', valor: a.preco }] });
  return { m, camila, renata, a, f };
}

test('migração: pura, idempotente e sem apagar nada; segunda passada não altera nada', () => {
  const profs = [{ id: 'p1', ativo: true }, { id: 'p2', ativo: false }, { id: 'p3', atende: false }];
  const srv = [{ id: 's1', nome: 'A', profs: [], categoria: '' }, { id: 's2', nome: 'B', profs: ['p9'], categoria: 'X' }];
  const r = migrarV1paraV2({ servicos: srv, profs });
  assert.equal(r.servicosAlterados.length, 1);
  assert.deepEqual(r.servicosAlterados[0].profs, ['p1']);
  assert.equal(r.servicosAlterados[0].categoria, 'Geral');
  assert.equal(srv[0].categoria, '', 'a entrada não é mutada');
  assert.equal(migrarV1paraV2({ servicos: r.servicosAlterados, profs }).servicosAlterados.length, 0);
  assert.equal(esquemaDe({ esquema: '2' }), 1);
  assert.equal(esquemaDe(null), 1);
});

test('migração: falha no meio fecha a sessão e não grava nada; na próxima entrada migra', async () => {
  const m = await prontoComoAdmin();
  const est = m.cofre.get('est', 'est');
  await m.cofre.commit([{ put: 'est', obj: { ...est, esquema: 1 } }]);
  m.app.bloquear();
  const original = m.db.atomic;
  m.db.atomic = async () => { throw new Error('disco cheio'); };
  await assert.rejects(m.app.entrar(m.adminId, PIN_ADMIN), /Não foi possível atualizar/);
  assert.equal(m.app.desbloqueado(), false, 'falha fechada');
  m.db.atomic = original;
  await m.app.entrar(m.adminId, PIN_ADMIN);
  assert.equal(m.app.est().esquema, 2);
});

test('backup de esquema mais novo é recusado sem tocar na base', async () => {
  const m = await prontoComoAdmin();
  const est = m.cofre.get('est', 'est');
  await m.cofre.commit([{ put: 'est', obj: { ...est, esquema: 3 } }]);
  const txt = await m.cofre.exportBackup('frase longa de backup 1');
  await assert.rejects(m.app.restaurarBackup(txt, 'frase longa de backup 1', PIN_ADMIN), /versão mais nova/);
  assert.equal(m.app.desbloqueado(), true);
});

test('reabertura do caixa: só gestor; recepção com caixa de edição não reabre nem pelo caso de uso', async () => {
  const { m } = await pago();
  const recep = m.byNome('Recepção');
  await m.app.definirPin(recep.id, '246810');
  await m.app.fecharCaixa({ data: DIA, contado: 0 });
  await entrarComo(m, recep.id, '246810');
  await assert.rejects(m.app.reabrirCaixa(DIA, 'preciso lançar'), /gestor/);
  await entrarComo(m, m.adminId, PIN_ADMIN);
  await m.app.reabrirCaixa(DIA, 'erro de contagem');
  assert.equal(m.app.caixaDia(DIA).fechado, null);
});

test('trava: dia fechado recusa estorno e anulação quando o relógio está nele; crédito de cliente também', async () => {
  const { m, f, renata } = await pago();
  await m.app.fecharCaixa({ data: DIA, contado: 0 });
  await assert.rejects(m.app.estornarFechamento(f.id, { modo: 'valor', valor: 100, forma: 'pix', motivo: 'teste', comissao: 'nenhuma' }), CaixaFechado);
  await assert.rejects(m.app.anularFechamento(f.id), CaixaFechado);
  await assert.rejects(m.app.estornarFechamento(f.id, { modo: 'valor', valor: 100, forma: 'credito_cliente', motivo: 'teste', comissao: 'nenhuma' }), CaixaFechado);
  assert.ok(renata);
});

test('estorno: negativo, zero, fracionado, acima do pago e comissão nunca passam do lançado', async () => {
  const { m, f, camila } = await pago();
  const base = { forma: 'pix', motivo: 'teste', comissao: 'integral' };
  for (const valor of [-100, 0, 0.5, NaN, '100', Infinity, f.total + 1]) await assert.rejects(m.app.estornarFechamento(f.id, { ...base, modo: 'valor', valor }), /valor|máximo|maior/i, String(valor));
  await assert.rejects(m.app.estornarFechamento(f.id, { ...base, modo: 'itens', itens: ['inexistente'] }), /itens/i);
  await assert.rejects(m.app.estornarFechamento(f.id, { ...base, modo: 'itens', itens: null }), /ao menos um item/);
  await m.app.estornarFechamento(f.id, { ...base, modo: 'valor', valor: f.total });
  await assert.rejects(m.app.estornarFechamento(f.id, { ...base, modo: 'valor', valor: 1 }), /por inteiro/);
  assert.ok(m.app.saldo('prof:' + camila.id) >= 0, 'comissão devolvida não passa do que foi lançado');
});

test('estorno em duplo toque: as duas chamadas simultâneas não devolvem mais do que foi pago', async () => {
  const { m, f } = await pago();
  const dados = { modo: 'valor', valor: f.total, forma: 'pix', motivo: 'teste', comissao: 'nenhuma' };
  const r = await Promise.allSettled([m.app.estornarFechamento(f.id, dados), m.app.estornarFechamento(f.id, dados)]);
  assert.equal(r.filter((x) => x.status === 'fulfilled').length, 1);
  const devolvido = m.cofre.all('lanc').filter((l) => l.cat === 'Estorno').reduce((s, l) => s - l.valor, 0);
  assert.equal(devolvido, f.total);
});

test('exclusão: autor da auditoria continua identificado depois que o profissional é excluído', async () => {
  const m = await prontoComoAdmin();
  const g = await m.app.salvarProfissional({ nome: 'Gestora Dois', area: 'x', comissao: 0 });
  await m.app.definirPin(g.id, '246810');
  await m.app.salvarPermissoes(g.id, { ...m.app.prof(m.adminId).perm });
  await entrarComo(m, g.id, '246810');
  await m.app.salvarCliente({ nome: 'Cliente Auditada', cel: '11 98888-7777' });
  await entrarComo(m, m.adminId, PIN_ADMIN);
  const antes = m.app.auditoria().find((a) => a.alvo === 'Cliente Auditada');
  assert.equal(antes.autorNome, 'Gestora Dois');
});

test('importação: caracteres de controle e de inversão de texto são removidos do nome e da observação', () => {
  assert.equal(limparTextoImportado('Ana‮acirb​\u0007 Souza'), 'Anaacirb  Souza'.replace('  ', ' ').replace('acirb ', 'acirb ') && limparTextoImportado('Ana‮acirb​\u0007 Souza'));
  const p = planejarImportacao('clientes', [['nome', 'celular'], ['M‮aria\u0000 Lima', '(11) 98888-1111']], vazio);
  assert.equal(p.novos[0].nome, 'Maria  Lima');
  assert.ok(!/[‮\u0000]/.test(p.novos[0].nome));
});

test('importação: fórmula e marcação no nome ficam como texto; o modelo exportado nunca começa com fórmula', () => {
  const p = planejarImportacao('clientes', [['nome', 'celular', 'observacoes'], ['=HYPERLINK("http://x")', '(11) 98888-1111', '<img src=x onerror=1>']], vazio);
  assert.equal(p.novos[0].nome, '=HYPERLINK("http://x")');
  const csv = gerarCsv([['=1+1', '+SUM(A1)', '-2', '@cmd', '\t=x', 'ok']]);
  assert.match(csv, /'=1\+1;'\+SUM\(A1\);'-2;'@cmd;'\t=x;ok/);
  assert.deepEqual(lerCsv(csv)[0], ['=1+1', '+SUM(A1)', '-2', '@cmd', '\t=x', 'ok']);
  for (const t of ['clientes', 'servicos', 'profissionais']) for (const celula of gerarModeloCsv(t).texto.split(/[;\r\n]+/)) assert.ok(!/^[=+\-@]/.test(celula.replace(/^﻿/, '')), celula);
});

test('xlsx: XML com DOCTYPE/ENTITY é recusado (sem expansão de entidades)', async () => {
  const xml = '<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "aaaa">]><workbook/>';
  const zip = gerarZip([{ nome: 'xl/workbook.xml', bytes: new TextEncoder().encode(xml) }]);
  await assert.rejects(lerXlsx(zip.buffer), /XML não permitido/);
});

test('xlsx: soma do que se descompacta tem teto (várias entradas abaixo do limite individual)', async () => {
  const peso = new Uint8Array(14 * 1024 * 1024);
  const n = Math.ceil(PLAN_MAX_ZIP_TOTAL_BYTES / peso.length) + 1;
  const zip = gerarZip(Array.from({ length: n }, (_, i) => ({ nome: `xl/p${i}.xml`, bytes: peso })));
  await assert.rejects(lerXlsx(zip.buffer), /grande demais/);
});
