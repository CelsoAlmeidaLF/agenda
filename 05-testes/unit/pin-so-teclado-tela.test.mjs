// RN-76 (v1.10.0): o PIN só é digitado no teclado da tela (pin-pad). Guarda estática: nenhuma tela monta campo de PIN.
// Rodar: node --test 05-testes/unit/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const UI = join(dirname(fileURLToPath(import.meta.url)), '../../04-pwa/js/adapters/in/ui');
const arquivos = [...readdirSync(UI).filter((f) => f.endsWith('.js')).map((f) => join(UI, f)), ...readdirSync(join(UI, 'telas')).map((f) => join(UI, 'telas', f))];
const fonte = (f) => readFileSync(f, 'utf8');
const semComentarios = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '');

test('nenhuma tela usa pinInput nem monta input de PIN (inputmode numérico com maxlength 6, pattern \\d{6})', () => {
  for (const f of arquivos) {
    const t = fonte(f);
    assert.doesNotMatch(t, /pinInput\s*\(/, `${f}: pinInput`);
    assert.doesNotMatch(t, /inputmode:\s*'numeric'[^\n]*maxlength:\s*6|maxlength:\s*6[^\n]*inputmode:\s*'numeric'/, `${f}: campo de 6 números`);
    assert.doesNotMatch(t, /pattern:\s*'\\\\d\{6\}'/, `${f}: pattern de PIN`);
  }
});

test('o pin-pad e as telas de PIN não criam <input> (o teclado do sistema não abre)', () => {
  for (const nome of ['pin-pad.js', 'pin-tela.js', join('telas', 'pin-fluxos.js')]) {
    const t = semComentarios(fonte(join(UI, nome)));
    assert.doesNotMatch(t, /h\('input'|input\(\{|inputmode|<input/, nome);
  }
});

test('login e telas cheias usam o mesmo teclado: pin-pad (pinPad/pinNovoPad) em todas as confirmações por PIN', () => {
  const quemUsa = { 'telas/gestao.js': 'confirmarComPin', 'telas/configuracoes.js': 'confirmarComPin', 'telas/recuperacao.js': 'confirmarComPin', 'telas/auth.js': 'definirPinNovo' };
  for (const [arq, fn] of Object.entries(quemUsa)) assert.match(fonte(join(UI, arq)), new RegExp(fn), arq);
  assert.match(fonte(join(UI, 'telas/gestao.js')), /trocarMeuPinTela[\s\S]*ativarBiometriaTela|ativarBiometriaTela[\s\S]*trocarMeuPinTela/);
});
