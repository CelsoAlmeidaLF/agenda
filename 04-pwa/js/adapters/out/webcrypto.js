// Adaptador de criptografia: Web Crypto API (nativa do navegador, sem bibliotecas externas).
//
// Esquema de chaves (envelope encryption):
//   PIN (6 dígitos) --PBKDF2-SHA256, 600.000 iterações, sal aleatório por profissional--> KEK
//   KEK (AES-GCM 256) embrulha a DEK.
//   DEK (AES-GCM 256, aleatória, única por estabelecimento) cifra todos os registros.
// O PIN nunca é salvo. PIN errado = falha de autenticação do AES-GCM ao desembrulhar a DEK.

const enc = new TextEncoder();
const dec = new TextDecoder();
export const PBKDF2_ITER = 600000;
// Backup com senha própria: custo maior que o do PIN (a senha é longa e o arquivo sai do aparelho).
export const BACKUP_ITER = 1000000;
// Faixa aceita ao importar: impede um arquivo forjado de travar o aparelho com um custo absurdo (S-12).
export const ITER_MIN = 100000;
export const ITER_MAX = 5000000;

export const rand = (n) => crypto.getRandomValues(new Uint8Array(n));

export async function deriveKEK(pin, salt, iterations = PBKDF2_ITER) {
  const base = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['wrapKey', 'unwrapKey']
  );
}

// Biometria: o segredo PRF do WebAuthn (32 bytes, só liberado depois que o aparelho confere a digital ou o rosto)
// vira, por HKDF-SHA256, uma segunda KEK que também embrulha a DEK. O segredo nunca é salvo.
export async function deriveBioKEK(secret, salt, info) {
  const bytes = new Uint8Array(secret);
  if (bytes.length < 32) throw new Error('Segredo biométrico inválido.');
  const base = await crypto.subtle.importKey('raw', bytes, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: enc.encode(info) }, base,
    { name: 'AES-GCM', length: 256 }, false, ['wrapKey', 'unwrapKey']);
}

// A DEK precisa ser "extractable" só para poder ser embrulhada para outros profissionais.
// Ela vive apenas na memória da sessão e nunca é gravada em claro.
export const newDEK = () => crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);

export async function wrapDEK(dek, kek) {
  const iv = rand(12);
  const w = await crypto.subtle.wrapKey('raw', dek, kek, { name: 'AES-GCM', iv });
  return { iv, wrapped: new Uint8Array(w) };
}

export function unwrapDEK(wrapped, iv, kek) {
  return crypto.subtle.unwrapKey('raw', wrapped, kek, { name: 'AES-GCM', iv },
    { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
}

// Cada registro é cifrado com IV aleatório e o id como dado autenticado (AAD):
// um registro não pode ser trocado de lugar com outro sem quebrar a verificação.
export async function seal(key, id, type, obj) {
  const iv = rand(12);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(id) }, key, enc.encode(JSON.stringify(obj)));
  return { id, type, iv, ct: new Uint8Array(ct) };
}

export async function open(key, rec) {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: rec.iv, additionalData: enc.encode(rec.id) }, key, rec.ct);
  return JSON.parse(dec.decode(pt));
}

// ---------- Backup protegido por senha (formato v2) ----------
// Senha -> NFKC (mesmos bytes em qualquer teclado/aparelho) -> PBKDF2-SHA256 -> AES-256-GCM.
// Os parâmetros do KDF entram como dado autenticado (AAD): alterar iter ou sal no arquivo quebra a abertura.
const aadBackup = (iter, salt) => enc.encode(`studio-agenda-backup|2|PBKDF2-SHA256|${iter}|${toB64(salt)}`);

async function deriveBackupKey(senha, salt, iterations, usages) {
  const base = await crypto.subtle.importKey('raw', enc.encode(String(senha).normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, usages);
}

export async function sealBackup(senha, bytes) {
  const salt = rand(16), iv = rand(12), iter = BACKUP_ITER;
  const key = await deriveBackupKey(senha, salt, iter, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aadBackup(iter, salt) }, key, bytes));
  return { iter, salt, iv, ct };
}

export async function openBackup(senha, { iter, salt, iv, ct }) {
  const key = await deriveBackupKey(senha, salt, iter, ['decrypt']);
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: aadBackup(iter, salt) }, key, ct));
}

// Base64 para exportar backup (em blocos para não estourar a pilha).
export function toB64(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
export function fromB64(b) {
  const s = atob(b);
  const u8 = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
  return u8;
}


// ---------- Código de recuperação (8 palavras) ----------
// segredo = SHA-256 (hex) da forma canônica das 8 palavras (88 bits de entropia). O segredo, e não o PIN, vira por PBKDF2-SHA256
// (1.000.000 de iterações, sal aleatório) a chave que embrulha a DEK. A verificação é a própria autenticação do AES-GCM:
// nada do código nem um verificador em separado fica gravado. Os parâmetros do KDF entram como dado autenticado (AAD).
export const REC_ITER = 1000000;
const aadRec = (iter, salt) => enc.encode(`studio-agenda-recuperacao|1|PBKDF2-SHA256|${iter}|${toB64(salt)}`);
export async function segredoDeCodigo(canonico) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(String(canonico))));
  return [...h].map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function chaveRec(segredo, salt, iter, usages) {
  const base = await crypto.subtle.importKey('raw', enc.encode(String(segredo).toLowerCase()), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, usages);
}
export async function sealRecuperacao(segredo, dek) {
  const salt = rand(16), iv = rand(12), iter = REC_ITER;
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', dek));
  try {
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aadRec(iter, salt) }, await chaveRec(segredo, salt, iter, ['encrypt']), raw));
    return { iter, salt, iv, ct };
  } finally { raw.fill(0); }
}
export async function openRecuperacao(segredo, { iter, salt, iv, ct }) {
  const raw = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: aadRec(iter, salt) }, await chaveRec(segredo, salt, iter, ['decrypt']), ct));
  try { return await crypto.subtle.importKey('raw', raw, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']); } finally { raw.fill(0); }
}
