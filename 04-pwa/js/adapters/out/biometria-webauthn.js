// Adaptador de biometria: WebAuthn com a extensão PRF (porta Biometria em application/ports.js).
// Mesma base do kit de segurança do FINANC (PACOTES/stk-pkt-security/stk-pkt-secure-vault.js).
// Sem servidor: a segurança vem do segredo PRF, que o autenticador do aparelho só entrega depois
// de verificar a pessoa (digital, rosto ou bloqueio de tela). Sem PRF, a biometria não é oferecida.
// v1.10.0: a ativação pede só o autenticador do aparelho (credencial não descobrível, hints client-device); ver ADR-011.
import { rand, toB64, fromB64 } from './webcrypto.js';

const b64url = (s) => s.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export const CODIGO_SEM_PRF_NO_APARELHO = 'sem-prf-no-aparelho';

export function createBiometriaWebAuthn({ nomeApp = 'Studio Agenda' } = {}) {
  async function disponivel() {
    if (typeof window === 'undefined' || !window.PublicKeyCredential || !window.isSecureContext || !navigator.credentials) return false;
    // WebAuthn exige nome de domínio (HTTPS ou localhost); endereços IP são recusados pelo navegador.
    if (/^[\d.]+$|^\[|:/.test(location.hostname)) return false;
    try {
      if (PublicKeyCredential.getClientCapabilities) {
        const caps = await PublicKeyCredential.getClientCapabilities();
        if (caps['extension:prf'] === false) return false;
      }
      return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    } catch { return false; }
  }

  async function liberar(credentialId, prfSalt) {
    const assertion = await navigator.credentials.get({ publicKey: {
      challenge: rand(32), timeout: 60000, userVerification: 'required',
      // Só o autenticador deste aparelho: sem 'hybrid' (celular ao lado por QR Code) e com a dica de "este aparelho".
      allowCredentials: [{ type: 'public-key', id: fromB64(credentialId), transports: ['internal'] }],
      hints: ['client-device'],
      extensions: { prf: { eval: { first: fromB64(prfSalt) } } },
    } });
    const prf = assertion.getClientExtensionResults().prf;
    if (!prf?.results?.first) throw new Error('A biometria não liberou a chave neste navegador. Use o PIN.');
    return new Uint8Array(prf.results.first);
  }

  function semPrfNoAparelho() {
    const e = new Error('Este aparelho não libera a biometria sem usar o Gerenciador de senhas.');
    e.codigo = CODIGO_SEM_PRF_NO_APARELHO;
    return e;
  }

  // Cadastra a credencial do aparelho para o profissional e devolve o primeiro segredo PRF.
  // modo 'aparelho' (padrão): credencial NÃO descobrível (residentKey 'discouraged'), só pede a digital ou o rosto; nada vai para
  //   o Gerenciador de senhas. Se o aparelho não entregar o PRF assim, falha com `codigo` = CODIGO_SEM_PRF_NO_APARELHO (a tela oferece o modo abaixo).
  // modo 'passkey' (só por escolha explícita da pessoa): passkey descobrível; o Android mostra o pedido de salvar a chave
  //   no Gerenciador de senhas do Google (ou no provedor escolhido no sistema). É o único jeito de ter PRF onde o modo anterior não o entrega.
  async function cadastrar(prof, { modo = 'aparelho' } = {}) {
    const prfSalt = rand(32);
    const descobrivel = modo === 'passkey';
    const credential = await navigator.credentials.create({ publicKey: {
      rp: { name: nomeApp }, challenge: rand(32),
      user: { id: rand(16), name: `${prof.nome} · ${nomeApp}`, displayName: prof.nome },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: descobrivel ? 'required' : 'discouraged', requireResidentKey: descobrivel },
      hints: ['client-device'], attestation: 'none',
      timeout: 60000, extensions: { prf: { eval: { first: prfSalt } } },
    } });
    const prf = credential.getClientExtensionResults().prf;
    if (!prf || prf.enabled === false) {
      if (!descobrivel) throw semPrfNoAparelho();
      throw new Error('Este aparelho não oferece biometria com criptografia. Continue usando o PIN.');
    }
    const credentialId = toB64(new Uint8Array(credential.rawId));
    // Alguns navegadores só devolvem o segredo PRF numa autenticação, não no cadastro.
    let secret;
    if (prf.results?.first) secret = new Uint8Array(prf.results.first);
    else {
      try { secret = await liberar(credentialId, toB64(prfSalt)); }
      catch (e) { if (!descobrivel && e?.name !== 'NotAllowedError' && e?.name !== 'AbortError') throw semPrfNoAparelho(); throw e; }
    }
    return { credentialId, prfSalt: toB64(prfSalt), secret };
  }

  // Pede ao navegador para esquecer a passkey que não serve mais (Chrome 132+); ignorado onde não existe.
  function esquecer(credentialId) {
    try { PublicKeyCredential.signalUnknownCredential({ rpId: location.hostname, credentialId: b64url(credentialId) }).catch(() => {}); } catch { /* sem suporte */ }
  }

  return Object.freeze({ disponivel, cadastrar, liberar, esquecer });
}

