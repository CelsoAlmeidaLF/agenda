// Adaptador WebAuthn (v1.10.0, ADR-011): confere as opções que o navegador recebe, sem Chrome. Rodar: node --test 05-testes/unit/
import test from 'node:test';
import assert from 'node:assert/strict';

function ambiente({ prfNoCadastro = true, prfHabilitado = true, prfNaAutenticacao = true } = {}) {
  const chamadas = { create: [], get: [] };
  const segredo = new Uint8Array(32).fill(7);
  const nav = {
    credentials: {
      async create({ publicKey }) {
        chamadas.create.push(publicKey);
        const prf = prfHabilitado ? { enabled: true, ...(prfNoCadastro ? { results: { first: segredo.buffer } } : {}) } : { enabled: false };
        return { rawId: new Uint8Array([1, 2, 3]).buffer, getClientExtensionResults: () => ({ prf }) };
      },
      async get({ publicKey }) {
        chamadas.get.push(publicKey);
        return { getClientExtensionResults: () => ({ prf: prfNaAutenticacao ? { results: { first: segredo.buffer } } : {} }) };
      },
    },
  };
  Object.defineProperty(globalThis, 'navigator', { value: nav, configurable: true });
  globalThis.window = globalThis;
  globalThis.PublicKeyCredential = { isUserVerifyingPlatformAuthenticatorAvailable: async () => true, getClientCapabilities: async () => ({ 'extension:prf': true }) };
  Object.defineProperty(globalThis, 'isSecureContext', { value: true, configurable: true });
  globalThis.location = { hostname: 'celsoalmeidalf.github.io' };
  return chamadas;
}
const prof = { nome: 'Ana' };
const { createBiometriaWebAuthn, CODIGO_SEM_PRF_NO_APARELHO } = await import('../../04-pwa/js/adapters/out/biometria-webauthn.js');

test('modo aparelho: credencial não descobrível, só plataforma, sem attestation e com a dica client-device', async () => {
  const c = ambiente();
  const r = await createBiometriaWebAuthn().cadastrar(prof);
  const o = c.create[0];
  assert.deepEqual(o.authenticatorSelection, { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged', requireResidentKey: false });
  assert.deepEqual(o.hints, ['client-device']);
  assert.equal(o.attestation, 'none');
  assert.equal(r.secret.length, 32);
});

test('modo passkey (escolha explícita): descobrível, mas ainda só plataforma e com a dica client-device', async () => {
  const c = ambiente();
  await createBiometriaWebAuthn().cadastrar(prof, { modo: 'passkey' });
  const o = c.create[0];
  assert.equal(o.authenticatorSelection.residentKey, 'required');
  assert.equal(o.authenticatorSelection.requireResidentKey, true);
  assert.equal(o.authenticatorSelection.authenticatorAttachment, 'platform');
  assert.deepEqual(o.hints, ['client-device']);
});

test('o uso (get) usa allowCredentials só com transporte internal (sem hybrid) e a dica client-device', async () => {
  const c = ambiente();
  const bio = createBiometriaWebAuthn();
  await bio.liberar('AQID', 'c2FsdA==');
  const g = c.get[0];
  assert.deepEqual(g.allowCredentials.map((a) => a.transports), [['internal']]);
  assert.deepEqual(g.hints, ['client-device']);
  assert.equal(g.userVerification, 'required');
});

test('aparelho que não entrega PRF sem o Gerenciador de senhas: erro com código, nunca cai sozinho no modo passkey', async () => {
  const c = ambiente({ prfHabilitado: false });
  await assert.rejects(createBiometriaWebAuthn().cadastrar(prof), (e) => e.codigo === CODIGO_SEM_PRF_NO_APARELHO);
  assert.equal(c.create.length, 1, 'uma tentativa só: sem fallback silencioso');
  const c2 = ambiente({ prfNoCadastro: false, prfNaAutenticacao: false });
  await assert.rejects(createBiometriaWebAuthn().cadastrar(prof), (e) => e.codigo === CODIGO_SEM_PRF_NO_APARELHO);
  assert.equal(c2.create.length, 1);
});

test('PRF só na autenticação: o cadastro completa com um get logo depois', async () => {
  const c = ambiente({ prfNoCadastro: false });
  const r = await createBiometriaWebAuthn().cadastrar(prof);
  assert.equal(c.get.length, 1);
  assert.equal(r.secret.length, 32);
});
