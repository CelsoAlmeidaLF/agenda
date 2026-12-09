// 1.9.0: importação em massa (RN-72). Rodar: node --test 05-testes/unit/importacao.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { prontoComoAdmin } from './apoio.mjs';
import { lerVCard, normalizarGoogleContatosCsv } from '../../04-pwa/js/domain/contatos-externos.js';
import { parseFolgasPlan, parseBoolPlan } from '../../04-pwa/js/domain/importacao.js';

test('clientes: valida pelas regras do cadastro, ignora celular existente e repetido na planilha', async () => {
  const m = await prontoComoAdmin();
  const existente = m.app.clientes()[0];
  const linhas = [
    ['nome', 'celular', 'aniversario', 'observacoes', 'email'],
    ['Maria Nova', '(11) 98888-7777', '15/03', 'obs', 'm@x.com'],
    ['Maria Repetida', '11988887777', '', '', ''],
    ['Existente', existente.cel, '', '', ''],
    ['Sem Celular', '', '', '', ''],
    ['Celular Ruim', '1234', '', '', ''],
    ['A', '(11) 97777-6666', '', '', ''],
    ['Email Ruim', '(11) 96666-5555', '', '', 'xxx'],
  ];
  const p = m.app.planejarImportacao('clientes', linhas);
  assert.equal(p.novos.length, 1);
  assert.equal(p.existentes, 2);
  assert.equal(p.erros.length, 4);
  const antes = m.app.clientes().length;
  const r = await m.app.importar('clientes', linhas);
  assert.equal(r.importados, 1);
  assert.equal(m.app.clientes().length, antes + 1);
  const novo = m.app.clientes().find((c) => c.nome === 'Maria Nova');
  assert.equal(novo.cel, '11988887777');
  assert.equal(novo.aniversario, '15/03');
  assert.equal((await m.app.importar('clientes', linhas)).importados, 0); // idempotente
});

test('clientes: cabeçalho sem nome/celular e planilha vazia são recusados', async () => {
  const m = await prontoComoAdmin();
  assert.throws(() => m.app.planejarImportacao('clientes', [['x', 'y'], ['a', 'b']]), /nome.*celular/);
  assert.throws(() => m.app.planejarImportacao('clientes', [['nome', 'celular']]), /vazia/);
  assert.throws(() => m.app.planejarImportacao('outro', [[], []]), /Tipo de importação|permiss/i);
});

test('serviços: nome único entre ativos, duração 5-720 de 5 em 5, preço > 0, categoria obrigatória, profissionais por nome', async () => {
  const m = await prontoComoAdmin();
  const camila = m.byNome('Camila Rocha');
  const nomeExistente = m.app.servicos()[0].nome;
  const linhas = [
    ['nome', 'categoria', 'preco', 'duracao', 'profissionais'],
    ['Serviço Novo', 'Cabelos', '90,00', '60', 'Camila Rocha'],
    ['Sem Profissional', 'Unhas', '45', '30', ''],
    [nomeExistente, 'Cabelos', '10', '30', ''],
    ['Preço Zero', 'Cabelos', '0', '30', ''],
    ['Duração Ruim', 'Cabelos', '10', '33', ''],
    ['Sem Categoria', '', '10', '30', ''],
    ['Prof Fantasma', 'Cabelos', '10', '30', 'Fulano Inexistente'],
  ];
  const p = m.app.planejarImportacao('servicos', linhas);
  assert.equal(p.novos.length, 3); // o de profissional inexistente entra sem vínculo, com aviso
  assert.equal(p.existentes, 1);
  assert.equal(p.erros.length, 3);
  assert.equal(p.avisos.length, 2);
  assert.ok(p.avisos.some((a) => /ninguém poderá agendá-los/.test(a)));
  assert.ok(p.avisos.some((a) => /Fulano Inexistente/.test(a)));
  await m.app.importar('servicos', linhas);
  const novo = m.app.servicos().find((s) => s.nome === 'Serviço Novo');
  assert.deepEqual(novo.profs, [camila.id]);
  assert.equal(novo.preco, 9000);
  assert.deepEqual(m.app.servicos().find((s) => s.nome === 'Sem Profissional').profs, []);
});

test('profissionais: comissão, folgas, almoço, serviços por nome; vínculo gravado nos dois lados', async () => {
  const m = await prontoComoAdmin();
  const srv = m.app.servicos()[0];
  const linhas = [
    ['nome', 'comissao', 'cor', 'atende', 'folgas', 'almoco_inicio', 'almoco_fim', 'servicos', 'celular', 'aniversario'],
    ['Nova Pro', '45,5', '#2a8ad6', 'sim', 'dom, seg', '12:00', '13:00', srv.nome, '(11) 98888-1111', '12/05'],
    ['Comissão Ruim', '150', '', '', '', '', '', '', '', ''],
    ['Folga Ruim', '10', '', '', 'quando der', '', '', '', '', ''],
    ['Almoço Meio', '10', '', '', '', '12:00', '', '', '', ''],
    ['Almoço Invertido', '10', '', '', '', '13:00', '12:00', '', '', ''],
  ];
  const p = m.app.planejarImportacao('profissionais', linhas);
  assert.equal(p.novos.length, 1);
  assert.equal(p.erros.length, 4);
  await m.app.importar('profissionais', linhas);
  const nova = m.byNome('Nova Pro');
  assert.equal(nova.comissao, 45.5);
  assert.deepEqual(nova.folga, [0, 1]);
  assert.deepEqual(nova.almoco, { ini: '12:00', fim: '13:00' });
  assert.equal(nova.celular, '11988881111');
  assert.ok(m.app.servicos().find((s) => s.id === srv.id).profs.includes(nova.id));
});

test('permissão: quem não gere itens não importa serviços', async () => {
  const m = await prontoComoAdmin();
  const prof = await m.app.salvarProfissional({ nome: 'Só Atende', comissao: 0 });
  await m.app.definirPin(prof.id, '246813');
  m.app.bloquear(); await m.app.entrar(prof.id, '246813');
  await assert.rejects(m.app.importar('servicos', [['nome', 'categoria', 'preco', 'duracao'], ['X Y', 'C', '1', '5']]), /permissão/);
});

test('células e contatos externos', () => {
  assert.deepEqual(parseFolgasPlan('dom|sab'), [0, 6]);
  assert.equal(parseFolgasPlan('xx'), null);
  assert.equal(parseBoolPlan('Não'), false);
  assert.equal(parseBoolPlan('talvez'), null);
  const v = lerVCard('BEGIN:VCARD\nVERSION:3.0\nFN:Joana Silva\nTEL:+55 11 98888-2222\nEND:VCARD');
  assert.ok(JSON.stringify(v).includes('Joana Silva'));
  assert.ok(typeof normalizarGoogleContatosCsv === 'function');
});
