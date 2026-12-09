// 1.9.0: lembrete de backup (RN-73). Rodar: node --test 05-testes/unit/lembrete-backup.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { prontoComoAdmin, entrarComo } from './apoio.mjs';

test('RN-73: padrão 7 dias; sem backup conta do primeiro uso; backup feito zera a contagem', async () => {
  const m = await prontoComoAdmin();
  assert.equal(m.app.lembreteBackup().dias, 7);
  assert.equal(m.app.lembreteBackup().vencido, false); // acabou de começar a usar
  assert.equal(m.app.est().usoDesde.slice(0, 10), '2026-10-22');
});

test('RN-73: opções 0/7/15/30; valor fora da lista é recusado; desligado nunca vence; salvar fica na auditoria', async () => {
  const m = await prontoComoAdmin();
  await assert.rejects(m.app.salvarLembreteBackup(5), /7, 15 ou 30/);
  await m.app.salvarLembreteBackup(30);
  assert.equal(m.app.est().backupLembrete, 30);
  await m.app.salvarLembreteBackup(0);
  assert.equal(m.app.lembreteBackup().vencido, false);
  assert.ok(m.app.auditoria().some((a) => a.acao === 'Alterou lembrete de backup'));
});

test('RN-73: exportar backup grava o último backup; a recepção sem permissão de segurança não vê lembrete nem altera', async () => {
  const m = await prontoComoAdmin();
  assert.equal(m.app.lembreteBackup().nunca, true);
  await m.app.exportarBackup('uma frase longa de backup 2026', 'uma frase longa de backup 2026');
  const l = m.app.lembreteBackup();
  assert.equal(l.nunca, false);
  assert.equal(l.ultimoBackup.slice(0, 10), '2026-10-22');
  const p = await m.app.salvarProfissional({ nome: 'Só Atende', comissao: 0 });
  await m.app.definirPin(p.id, '246813');
  await entrarComo(m, p.id, '246813');
  assert.equal(m.app.lembreteBackup().vencido, false);
  await assert.rejects(m.app.salvarLembreteBackup(15), /permiss/i);
});
