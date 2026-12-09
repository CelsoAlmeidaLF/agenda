// 1.9.0: leitura e geração de planilhas (RN-72). Rodar: node --test 05-testes/unit/planilhas-adaptador.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { lerArquivoPlanilha, decodificarTexto, gerarModeloXlsx, gerarModeloCsv } from '../../04-pwa/js/adapters/out/planilhas/planilhas.js';
import { planejarImportacao } from '../../04-pwa/js/domain/importacao.js';

const arq = (conteudo, name) => { const b = conteudo instanceof Uint8Array ? conteudo : new TextEncoder().encode(conteudo); return { name, size: b.length, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; };
const vazio = { clientes: [], servicos: [], profs: [], agoraISO: '2026-10-22T08:00:00.000Z' };

test('modelo xlsx é gerado como zip com as 3 abas (a leitura usa DOMParser e é coberta no e2e do navegador)', async () => {
  const x = new Uint8Array(await gerarModeloXlsx());
  assert.deepEqual([...x.slice(0, 4)], [0x50, 0x4b, 0x03, 0x04]);
  const txt = new TextDecoder('latin1').decode(x);
  for (const aba of ['Profissionais', 'Servicos', 'Clientes']) assert.ok(txt.includes(aba), aba);
});

test('modelo csv de cada tipo volta lido e planejado sem erros', async () => {
  for (const tipo of ['clientes', 'servicos', 'profissionais']) {
    const m = gerarModeloCsv(tipo);
    const linhas = await lerArquivoPlanilha(arq(m.texto, m.arquivo), tipo);
    const p = planejarImportacao(tipo, linhas, vazio);
    assert.equal(p.erros.length, 0, tipo + ': ' + p.erros.join('|'));
    assert.ok(p.novos.length >= 2, tipo);
  }
  assert.equal(gerarModeloCsv('xx'), null);
});

test('vCard, JSON do ZION Clientes e CSV do Google Contatos viram linhas de cliente', async () => {
  const v = await lerArquivoPlanilha(arq('BEGIN:VCARD\nVERSION:3.0\nFN:Joana Silva\nTEL:+55 11 98888-2222\nEND:VCARD', 'c.vcf'), 'clientes');
  assert.equal(planejarImportacao('clientes', v, vazio).novos[0].cel, '11988882222');
  const j = await lerArquivoPlanilha(arq(JSON.stringify({ clientes: [{ nome: 'Ana Lima', celular: '11977776666', obs: 'x' }] }), 'z.json'), 'clientes');
  assert.equal(planejarImportacao('clientes', j, vazio).novos[0].nome, 'Ana Lima');
  const g = await lerArquivoPlanilha(arq('First Name,Last Name,Phone 1 - Value\nBeto,Costa,+55 11 96666-5555\n', 'g.csv'), 'clientes');
  assert.equal(planejarImportacao('clientes', g, vazio).novos[0].cel, '11966665555');
});

test('limites e defesas: arquivo grande, JSON malformado, chave proibida, JSON sem lista', async () => {
  await assert.rejects(lerArquivoPlanilha({ name: 'g.csv', size: 11 * 1024 * 1024, arrayBuffer: async () => new ArrayBuffer(0) }, 'clientes'), /10 MB/);
  await assert.rejects(lerArquivoPlanilha(arq('{quebrado', 'a.json'), 'clientes'), /JSON inválido/);
  await assert.rejects(lerArquivoPlanilha(arq('{"__proto__":{"x":1},"clientes":[]}', 'a.json'), 'clientes'), /chaves não permitidas/);
  await assert.rejects(lerArquivoPlanilha(arq('{"a":1}', 'a.json'), 'clientes'), /sem lista/);
});

test('CSV neutraliza fórmulas na geração e na leitura volta ao texto original (injeção de planilha)', async () => {
  const { gerarCsv, lerCsv } = await import('../../04-pwa/js/adapters/out/planilhas/csv.js');
  const t = gerarCsv([['nome'], ['=HYPERLINK("x")']]);
  assert.ok(!t.split('\r\n')[1].startsWith('='));
  assert.equal(lerCsv(t)[1][0], '=HYPERLINK("x")');
});

// B-03 (1.9.1): CSV em Windows-1252 (Excel BR) não pode perder os acentos.
test('B-03: CSV em Windows-1252 (bytes cp1252 de "João Ânima") é lido com os acentos', async () => {
  // cp1252: ã = 0xE3, Â = 0xC2 (bytes soltos, UTF-8 inválido).
  const bytes = new Uint8Array([...'nome;celular\nJo'].map((c) => c.charCodeAt(0)).concat([0xe3], [...'o '].map((c) => c.charCodeAt(0)), [0xc2], [...'nima;11922220009'].map((c) => c.charCodeAt(0))));
  assert.equal(decodificarTexto(bytes), 'nome;celular\nJoão Ânima;11922220009');
  const linhas = await lerArquivoPlanilha(arq(bytes, 'clientes.csv'), 'clientes');
  const p = planejarImportacao('clientes', linhas, vazio);
  assert.equal(p.novos[0].nome ?? p.novos[0].dados?.nome, 'João Ânima');
});

test('B-03: UTF-8 estrito e BOM UTF-8 seguem valendo; UTF-8 não vira cp1252; UTF-16 com BOM é lido', () => {
  const utf8 = new TextEncoder().encode('João Ânima');
  assert.equal(decodificarTexto(utf8), 'João Ânima');
  assert.equal(decodificarTexto(new Uint8Array([0xef, 0xbb, 0xbf, ...utf8])), 'João Ânima'); // BOM descartado
  assert.equal(decodificarTexto(new Uint8Array([0xff, 0xfe, ...[...'Ão'].flatMap((c) => [c.charCodeAt(0), 0])])), 'Ão');
  assert.equal(decodificarTexto(new Uint8Array([0xe9, 0xe7])), 'éç'); // cp1252 (o Node sem ICU completo não mapeia 0x80-0x9F; o navegador sim)
  assert.equal(decodificarTexto(new Uint8Array([])), '');
});
