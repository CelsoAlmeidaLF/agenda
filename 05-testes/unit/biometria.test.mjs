// Testes unitários da biometria (WebAuthn PRF) com um autenticador falso. Rodar: node --test 05-testes/unit/
import test from 'node:test';
import assert from 'node:assert/strict';
import { prontoComoAdmin, entrarComo, PIN_ADMIN } from './apoio.mjs';

test('ativar exige o PIN certo; depois a biometria abre os dados sem PIN', async () => {
  const m = await prontoComoAdmin();
  assert.equal(await m.app.biometriaDisponivel(), true);
  await assert.rejects(m.app.ativarBiometria('000001'), /PIN incorreto/);
  assert.equal(await m.app.minhaBiometria(), false);
  await m.app.ativarBiometria(PIN_ADMIN);
  assert.equal(await m.app.minhaBiometria(), true);
  assert.equal((await m.app.listarAcessos()).find((l) => l.id === m.adminId).bio, true);
  m.app.bloquear();
  const prof = await m.app.entrarComBiometria(m.adminId);
  assert.equal(prof.id, m.adminId);
  assert.equal(m.app.clientes().length, 3, 'os dados abriram decifrados');
  assert.ok(m.biometria.entregues.every((s) => s.every((b) => b === 0)), 'o segredo PRF é apagado da memória depois do uso');
});

test('outro segredo, biometria cancelada ou profissional sem biometria não entram', async () => {
  const m = await prontoComoAdmin();
  await m.app.ativarBiometria(PIN_ADMIN);
  const cred = (await m.cofre.bioInfo(m.adminId)).credentialId;
  m.app.bloquear();
  m.biometria.cancelar = true;
  await assert.rejects(m.app.entrarComBiometria(m.adminId), /cancelada/);
  m.biometria.cancelar = false;
  m.biometria.trocarSegredo(cred);
  await assert.rejects(m.app.entrarComBiometria(m.adminId), /não abre os dados/);
  assert.equal(m.app.desbloqueado(), false);
  const camila = (await m.app.listarAcessos()).find((l) => l.nome === 'Camila Rocha');
  assert.equal(camila, undefined, 'Camila nem tem PIN');
});

test('trocar o próprio PIN mantém a biometria; PIN definido pelo gestor apaga a biometria da pessoa', async () => {
  const m = await prontoComoAdmin();
  const camila = m.byNome('Camila Rocha');
  await m.app.definirPin(camila.id, '135790');
  await entrarComo(m, camila.id, '135790');
  await m.app.ativarBiometria('135790');
  await m.app.trocarMeuPin('135790', '246813');
  m.app.bloquear();
  await m.app.entrarComBiometria(camila.id);
  await entrarComo(m, m.adminId, PIN_ADMIN);
  await m.app.definirPin(camila.id, '975310');
  assert.equal((await m.app.listarAcessos()).find((l) => l.id === camila.id).bio, false);
  m.app.bloquear();
  await assert.rejects(m.app.entrarComBiometria(camila.id), /não está ativada/);
});

test('desativar apaga a biometria e pede ao navegador para esquecer a passkey', async () => {
  const m = await prontoComoAdmin();
  await m.app.ativarBiometria(PIN_ADMIN);
  const cred = (await m.cofre.bioInfo(m.adminId)).credentialId;
  await m.app.desativarBiometria();
  assert.equal(await m.app.minhaBiometria(), false);
  assert.deepEqual(m.biometria.esquecidas, [cred]);
  m.app.bloquear();
  await assert.rejects(m.app.entrarComBiometria(m.adminId), /não está ativada/);
});

test('backup não leva a biometria e a troca da chave dos dados a remove', async () => {
  const m = await prontoComoAdmin();
  await m.app.ativarBiometria(PIN_ADMIN);
  const SENHA = 'frase longa do backup 2026';
  const backup = JSON.parse(await m.app.exportarBackup(SENHA, SENHA));
  assert.equal(backup.v, 2);
  assert.ok(!('keys' in backup), 'chaves e metadados ficam dentro do envelope cifrado');
  // Não procurar a palavra "bio" no texto: o envelope é base64 aleatório e contém "bio" por acaso (~10% das vezes, flaky).
  const chaves = (o) => (o && typeof o === 'object' ? Object.entries(o).flatMap(([k, v]) => [k, ...chaves(v)]) : []);
  assert.deepEqual(chaves(backup).filter((k) => /bio|credential|prf/i.test(k)), [], 'nenhum campo de biometria no envelope');
  const cred = (await m.cofre.bioInfo(m.adminId)).credentialId;
  assert.ok(!JSON.stringify(backup).includes(String(cred)), 'o id da credencial não vai no backup');
  await m.app.trocarChaveDosDados(PIN_ADMIN);
  assert.equal(await m.app.minhaBiometria(), false);
  assert.ok(m.biometria.esquecidas.includes(cred));
});

test('sem o adaptador de biometria, o app segue só com PIN', async () => {
  const m = await prontoComoAdmin({ biometria: null });
  assert.equal(await m.app.biometriaDisponivel(), false);
  await assert.rejects(m.app.ativarBiometria(PIN_ADMIN), /não oferece biometria/);
});

test('v1.10.0: a ativação pede por padrão só o autenticador do aparelho; o modo passkey só por escolha explícita', async () => {
  const m = await prontoComoAdmin();
  await m.app.ativarBiometria(PIN_ADMIN);
  assert.deepEqual(m.biometria.modos, ['aparelho']);
  await m.app.desativarBiometria();
  m.biometria.semPrfNoAparelho = true; // aparelho que só entrega PRF por passkey do Gerenciador de senhas
  await assert.rejects(m.app.ativarBiometria(PIN_ADMIN), (e) => e.codigo === 'sem-prf-no-aparelho');
  assert.equal(await m.app.minhaBiometria(), false, 'a falha não deixa biometria pela metade');
  await m.app.ativarBiometria(PIN_ADMIN, { modo: 'passkey' });
  assert.deepEqual(m.biometria.modos, ['aparelho', 'aparelho', 'passkey']);
  assert.equal(await m.app.minhaBiometria(), true);
  m.app.bloquear();
  assert.equal((await m.app.entrarComBiometria(m.adminId)).id, m.adminId);
});

test('v1.10.0: conferirPin conta tentativas, bloqueia como no login e não muda nada', async () => {
  const m = await prontoComoAdmin();
  await assert.rejects(m.app.conferirPin('12345'), /6 números/);
  await assert.rejects(m.app.conferirPin('000001'), /PIN incorreto/);
  await m.app.conferirPin(PIN_ADMIN);
  m.app.bloquear();
  await assert.rejects(m.app.conferirPin(PIN_ADMIN), /bloqueada/);
});
