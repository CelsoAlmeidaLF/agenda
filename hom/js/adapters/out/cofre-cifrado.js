// Adaptador "cofre cifrado": implementa as portas Sessao, Repositorio, Chaves e Backup (application/ports.js)
// sobre o IndexedDB, com envelope encryption (PIN -> KEK -> DEK -> registros).
//
// É uma fábrica: a instância (com a DEK em memória) só existe dentro da raiz de composição (main.js) e
// da aplicação montada por ela. Nenhum módulo exporta essa instância, então importar este arquivo pelo
// console não dá acesso à sessão aberta.
import { deriveKEK, deriveBioKEK, newDEK, wrapDEK, unwrapDEK, seal, open, rand, sealBackup, openBackup, sealRecuperacao, openRecuperacao, segredoDeCodigo, REC_ITER, PBKDF2_ITER, ITER_MIN, ITER_MAX, toB64, fromB64 } from './webcrypto.js';

const MAX_FREE = 5;            // tentativas antes do bloqueio temporário
const BASE_LOCK_MS = 30000;    // 30 s, dobra a cada erro seguinte
const MAX_LOCK_MS = 3600000;   // teto de 1 h

// O tipo do registro sai do id ("tipo:uuid"), que é o dado autenticado (AAD) do AES-GCM.
// O campo "type" em claro serve só para o índice do banco e não é confiável.
// Contexto do HKDF da biometria: a chave de um profissional não serve para outro.
const bioInfoCtx = (profId) => `studio-agenda:biometria:${profId}`;
const REC_META = 'recovery'; // meta.recovery: DEK embrulhada pelo código de recuperação (ADR-010)
const typeOf = (recId) => String(recId).slice(0, String(recId).indexOf(':'));

// O cache guarda objetos congelados: quem lê não altera o estado sem passar por commit().
function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); for (const v of Object.values(o)) deepFreeze(v); }
  return o;
}

export function createCofreCifrado({ db }) {
  let DEK = null;          // chave de dados: só em memória, só enquanto desbloqueado
  let USER_ID = null;
  const cache = new Map(); // type -> Map(id -> objeto decifrado)
  let integrityErrors = 0;
  let tentando = false;    // uma tentativa de PIN por vez (o contador não pode ser contornado em paralelo)

  const isUnlocked = () => !!DEK;
  const lockRemaining = (entry) => Math.max(0, (entry.until || 0) - Date.now());
  function exigeSessao() { if (!DEK) throw new Error('Sessão bloqueada. Entre com seu PIN.'); }

  async function writeKeyEntry(prof, pin, dek = DEK) {
    const salt = rand(16);
    const kek = await deriveKEK(pin, salt, PBKDF2_ITER);
    const { iv, wrapped } = await wrapDEK(dek, kek);
    return { id: prof.id, nome: prof.nome, sigla: prof.sigla, cor: prof.cor, salt, iv, wrapped, iter: PBKDF2_ITER, fails: 0, until: 0 };
  }

  // Abre a DEK com o PIN, contando erros e aplicando o bloqueio progressivo.
  async function unlockEntry(profId, pin) {
    if (tentando) throw new Error('Aguarde a verificação anterior.');
    tentando = true;
    try {
      const k = await db.get('keys', profId);
      if (!k) throw new Error('Profissional sem acesso configurado.');
      const wait = lockRemaining(k);
      if (wait > 0) throw new Error(`Acesso bloqueado por segurança. Tente de novo em ${Math.ceil(wait / 1000)} s.`);
      try {
        const kek = await deriveKEK(pin, k.salt, k.iter);
        const dek = await unwrapDEK(k.wrapped, k.iv, kek);
        if (k.fails || k.until) { k.fails = 0; k.until = 0; await db.put('keys', k); }
        return dek;
      } catch {
        k.fails = (k.fails || 0) + 1;
        if (k.fails >= MAX_FREE) k.until = Date.now() + Math.min(MAX_LOCK_MS, BASE_LOCK_MS * 2 ** (k.fails - MAX_FREE));
        await db.put('keys', k);
        const left = MAX_FREE - k.fails;
        throw new Error(left > 0 ? `PIN incorreto. Restam ${left} tentativa${left > 1 ? 's' : ''} antes do bloqueio.` : `PIN incorreto. Acesso bloqueado por ${Math.ceil((k.until - Date.now()) / 1000)} s.`);
      }
    } finally { tentando = false; }
  }

  async function decryptAll(dek, recs) {
    const out = new Map();
    let bad = 0;
    for (const r of recs) {
      try {
        const type = typeOf(r.id);
        const obj = await open(dek, r);
        if (!type || `${type}:${obj.id}` !== r.id) throw new Error('id');
        if (!out.has(type)) out.set(type, new Map());
        out.get(type).set(obj.id, deepFreeze(obj));
      } catch { bad++; }
    }
    return { out, bad };
  }

  // ---------- Sessão ----------
  async function isSetup() { return !!(await db.get('meta', 'vault')); }
  async function vaultInfo() { return db.get('meta', 'vault'); }
  async function listLogins() {
    const ks = await db.getAll('keys');
    return ks.map((k) => ({ id: k.id, nome: k.nome, sigla: k.sigla, cor: k.cor, until: k.until || 0, fails: k.fails || 0, bio: !!k.bio }))
      .sort((a, b) => a.nome.localeCompare(b.nome));
  }

  // Primeira configuração: cria a DEK, o estabelecimento e o administrador.
  async function setup(estNome, adminProf, pin, initialRecords) {
    if (await isSetup()) throw new Error('O Studio Agenda já está configurado neste aparelho.');
    const dek = await newDEK();
    const keyEntry = await writeKeyEntry(adminProf, pin, dek);
    const sealed = [];
    for (const r of initialRecords) sealed.push(await seal(dek, `${r.type}:${r.obj.id}`, r.type, r.obj));
    await db.atomic([
      { store: 'meta', val: { k: 'vault', v: 1, estNome } },
      { store: 'keys', val: keyEntry },
      ...sealed.map((s) => ({ store: 'recs', val: s })),
    ]);
  }

  async function login(profId, pin) {
    return abrirSessao(profId, await unlockEntry(profId, pin));
  }

  async function abrirSessao(profId, dek) {
    const { out, bad } = await decryptAll(dek, await db.getAll('recs'));
    const prof = out.get('prof')?.get(profId);
    if (!prof || prof.ativo === false) throw new Error('Este profissional está inativo.');
    cache.clear();
    for (const [t, m] of out) cache.set(t, m);
    integrityErrors = bad;
    DEK = dek; USER_ID = profId;
    return prof;
  }

  // ---------- Biometria (a DEK também fica embrulhada por uma chave derivada do segredo PRF) ----------
  // Dados públicos para a tela de entrada pedir a biometria certa: id da passkey e sal do PRF.
  async function bioInfo(profId) {
    const k = await db.get('keys', profId);
    return k?.bio ? { credentialId: k.bio.credentialId, prfSalt: k.bio.prfSalt } : null;
  }
  async function loginBio(profId, secret) {
    if (tentando) throw new Error('Aguarde a verificação anterior.');
    tentando = true;
    let dek;
    try {
      const k = await db.get('keys', profId);
      if (!k?.bio) throw new Error('A biometria não está ativada para este profissional.');
      try {
        const kek = await deriveBioKEK(secret, k.bio.salt, bioInfoCtx(profId));
        dek = await unwrapDEK(k.bio.wrapped, k.bio.iv, kek);
      } catch { throw new Error('Esta biometria não abre os dados. Entre com o PIN e ative a biometria de novo.'); }
      // A biometria confirmou a pessoa: zera o contador de PIN errado.
      if (k.fails || k.until) { k.fails = 0; k.until = 0; await db.put('keys', k); }
    } finally { tentando = false; }
    return abrirSessao(profId, dek);
  }
  // Ativa para quem está na sessão; o PIN confirma a operação (conta tentativas como a entrada).
  async function enableBio(pin, { credentialId, prfSalt, secret }) {
    exigeSessao();
    if (typeof credentialId !== 'string' || typeof prfSalt !== 'string') throw new Error('Credencial inválida.');
    await unlockEntry(USER_ID, pin);
    const salt = rand(16);
    const { iv, wrapped } = await wrapDEK(DEK, await deriveBioKEK(secret, salt, bioInfoCtx(USER_ID)));
    const k = await db.get('keys', USER_ID);
    const anterior = k.bio?.credentialId || null;
    k.bio = { credentialId, prfSalt, salt, iv, wrapped, em: new Date().toISOString() };
    await db.put('keys', k);
    return anterior;
  }
  async function disableBio() {
    exigeSessao();
    const k = await db.get('keys', USER_ID);
    const anterior = k?.bio?.credentialId || null;
    if (k?.bio) { delete k.bio; await db.put('keys', k); }
    return anterior;
  }

  // Apaga a chave e os dados da memória. Quem chama deve recarregar a página para descartar o resto.
  function lock() { DEK = null; USER_ID = null; cache.clear(); }

  // ---------- Repositório (registros decifrados em memória) ----------
  const all = (type) => [...(cache.get(type)?.values() || [])];
  const get = (type, id) => cache.get(type)?.get(id) || null;

  // Gravação atômica cifrada. ops:
  //   { put: type, obj } | { del: type, id }                   registros
  //   { putKey: prof, pin } | { delKey: profId } | { keyLabel: prof }   acesso por PIN
  async function commit(ops) {
    exigeSessao();
    const dbOps = [];
    for (const o of ops) {
      if (o.put) dbOps.push({ store: 'recs', val: await seal(DEK, `${o.put}:${o.obj.id}`, o.put, o.obj) });
      else if (o.del) dbOps.push({ store: 'recs', del: true, key: `${o.del}:${o.id}` });
      else if (o.putKey) {
        const novo = await writeKeyEntry(o.putKey, o.pin);
        // Trocar o próprio PIN não muda a DEK: a biometria continua valendo. PIN definido pelo gestor apaga a biometria.
        if (o.manterBiometria) { const atual = await db.get('keys', o.putKey.id); if (atual?.bio) novo.bio = atual.bio; }
        dbOps.push({ store: 'keys', val: novo });
      }
      else if (o.delKey) dbOps.push({ store: 'keys', del: true, key: o.delKey });
      else if (o.putMeta) dbOps.push({ store: 'meta', val: o.putMeta });
      else if (o.delMeta) dbOps.push({ store: 'meta', del: true, key: o.delMeta });
      else if (o.keyLabel) {
        const k = await db.get('keys', o.keyLabel.id);
        if (k) dbOps.push({ store: 'keys', val: { ...k, nome: o.keyLabel.nome, sigla: o.keyLabel.sigla, cor: o.keyLabel.cor } });
      }
    }
    await db.atomic(dbOps);
    for (const o of ops) {
      if (o.put) { if (!cache.has(o.put)) cache.set(o.put, new Map()); cache.get(o.put).set(o.obj.id, deepFreeze(structuredClone(o.obj))); }
      else if (o.del) cache.get(o.del)?.delete(o.id);
    }
  }

  // ---------- Chaves ----------
  async function hasLogin(profId) { exigeSessao(); return !!(await db.get('keys', profId)); }
  // Confere o PIN de quem está na sessão, com o mesmo contador de tentativas do login.
  async function verifyPin(pin) { exigeSessao(); await unlockEntry(USER_ID, pin); return true; }

  // Troca a chave dos dados (DEK): recifra tudo com uma chave nova e deixa acesso só para quem está na sessão.
  // Depois disso, PINs antigos, cópias do banco e backups antigos não abrem os dados novos.
  async function rotateDEK(pin) {
    exigeSessao();
    await unlockEntry(USER_ID, pin);
    const me = get('prof', USER_ID);
    const dek = await newDEK();
    const ops = [];
    for (const [type, m] of cache) for (const obj of m.values()) ops.push({ store: 'recs', val: await seal(dek, `${type}:${obj.id}`, type, obj) });
    ops.push({ store: 'keys', val: await writeKeyEntry(me, pin, dek) });
    const removidos = (await db.getAll('keys')).filter((k) => k.id !== USER_ID).length;
    // O envelope do código de recuperação guarda a DEK ANTIGA: some junto (o código antigo não abre mais nada). Gerar outro é com o gestor.
    ops.push({ store: 'meta', del: true, key: REC_META });
    await db.replace(['recs', 'keys'], ops);
    DEK = dek;
    integrityErrors = 0;
    return removidos;
  }

  // ---------- Código de recuperação (ADR-010) ----------
  async function recInfo() {
    const r = await db.get('meta', REC_META);
    return r ? { criadoEm: r.em, porId: r.por, fails: r.fails || 0, until: r.until || 0 } : null;
  }
  const hashCodigo = (canonico) => segredoDeCodigo(canonico);
  // Monta o registro (não grava): quem chama grava junto com a auditoria, em commit([{ putMeta }]).
  async function selarRecuperacao(segredo) {
    exigeSessao();
    const e = await sealRecuperacao(segredo, DEK);
    return { k: REC_META, v: 1, kdf: { alg: 'PBKDF2-SHA256', iter: e.iter, salt: e.salt }, iv: e.iv, ct: e.ct, em: new Date().toISOString(), por: USER_ID, fails: 0, until: 0 };
  }
  // Redefine o PIN de um gestor com o código, sem sessão. A DEK não muda (os PINs dos outros seguem valendo). O código usado deixa de valer:
  // o envelope novo (do código novo) é gravado na MESMA transação do PIN novo. Tentativas erradas são contadas ANTES de derivar.
  async function recuperarAcesso({ profId, segredo, novoPin, novoSegredo, validarAlvo }) {
    if (tentando) throw new Error('Aguarde a verificação anterior.');
    tentando = true;
    try {
      const r = await db.get('meta', REC_META);
      if (!r || r.v !== 1) throw new Error('Este aparelho ainda não tem código de recuperação.');
      const wait = lockRemaining(r);
      if (wait > 0) throw new Error(`Muitas tentativas. Tente de novo em ${Math.ceil(wait / 1000)} s.`);
      r.fails = (r.fails || 0) + 1;
      if (r.fails >= MAX_FREE) r.until = Date.now() + Math.min(MAX_LOCK_MS, BASE_LOCK_MS * 2 ** (r.fails - MAX_FREE));
      await db.put('meta', r);
      let dek;
      try { dek = await openRecuperacao(segredo, { iter: r.kdf.iter, salt: r.kdf.salt, iv: r.iv, ct: r.ct }); }
      catch {
        const left = MAX_FREE - r.fails;
        throw new Error(left > 0 ? `Código incorreto. Restam ${left} tentativa${left > 1 ? 's' : ''} antes do bloqueio.` : `Código incorreto. Bloqueado por ${Math.ceil((r.until - Date.now()) / 1000)} s.`);
      }
      const { out, bad } = await decryptAll(dek, await db.getAll('recs'));
      const prof = out.get('prof')?.get(profId);
      const problema = !prof || prof.ativo === false ? 'Escolha um profissional ativo.' : validarAlvo?.(prof);
      if (problema) { r.fails = 0; r.until = 0; await db.put('meta', r); throw new Error(problema); }
      const entry = await writeKeyEntry(prof, novoPin, dek); // sem biometria: quem redefine o PIN religa a biometria depois
      const novo = { k: REC_META, v: 1, kdf: null, em: new Date().toISOString(), por: profId, fails: 0, until: 0 };
      const e = await sealRecuperacao(novoSegredo, dek);
      Object.assign(novo, { kdf: { alg: 'PBKDF2-SHA256', iter: e.iter, salt: e.salt }, iv: e.iv, ct: e.ct });
      await db.atomic([{ store: 'keys', val: entry }, { store: 'meta', val: novo }]);
      return abrirSessao(profId, dek);
    } finally { tentando = false; }
  }

  // ---------- Backup ----------
  // Formato v2 (atual): o pacote inteiro (metadados, chaves por PIN, registros e a DEK) vai dentro de um envelope
  // AES-256-GCM aberto por uma SENHA PRÓPRIA DO BACKUP (PBKDF2-SHA256, 1.000.000 de iterações, sal aleatório).
  // Fora do envelope ficam só o formato, a versão, a data e os parâmetros do KDF; nome do estabelecimento,
  // nomes da equipe e tipos de registro ficam cifrados. O PIN de 6 números não protege mais o arquivo.
  // Formato v1 (antigo): chaves por PIN em claro no arquivo. Só é aceito na importação (com o PIN).
  const enc = new TextEncoder(), dec = new TextDecoder();

  const recParaJson = (m) => ({ k: m.k, v: m.v, kdf: { ...m.kdf, salt: toB64(m.kdf.salt) }, iv: toB64(m.iv), ct: toB64(m.ct), em: m.em, por: m.por });
  function recDoJson(m) {
    try {
      const iter = Number(m.kdf?.iter);
      if (m.v !== 1 || m.kdf?.alg !== 'PBKDF2-SHA256' || !(iter >= ITER_MIN && iter <= ITER_MAX)) return null;
      return { k: REC_META, v: 1, kdf: { alg: 'PBKDF2-SHA256', iter, salt: fromB64(m.kdf.salt) }, iv: fromB64(m.iv), ct: fromB64(m.ct), em: String(m.em || ''), por: String(m.por || ''), fails: 0, until: 0 };
    } catch { return null; }
  }

  async function pacoteAtual() {
    const [recs, keys, meta] = await Promise.all([db.getAll('recs'), db.getAll('keys'), db.getAll('meta')]);
    return {
      meta: meta.map((m) => (m.k === REC_META ? recParaJson(m) : m)),
      // A biometria fica fora do backup: a passkey é deste aparelho e não serve em outro.
      keys: keys.map(({ bio, ...k }) => ({ ...k, salt: toB64(k.salt), iv: toB64(k.iv), wrapped: toB64(k.wrapped) })),
      recs: recs.map((r) => ({ id: r.id, type: r.type, iv: toB64(r.iv), ct: toB64(r.ct) })),
    };
  }

  async function exportBackup(senha) {
    exigeSessao();
    if (typeof senha !== 'string' || !senha) throw new Error('Informe a senha do backup.');
    const pacote = await pacoteAtual();
    const raw = new Uint8Array(await crypto.subtle.exportKey('raw', DEK));
    pacote.dek = toB64(raw);
    raw.fill(0);
    const { iter, salt, iv, ct } = await sealBackup(senha, enc.encode(JSON.stringify(pacote)));
    return JSON.stringify({
      formato: 'studio-agenda-backup', v: 2, geradoEm: new Date().toISOString(),
      kdf: { alg: 'PBKDF2-SHA256', iter, salt: toB64(salt) },
      cifra: { alg: 'AES-256-GCM', iv: toB64(iv) },
      ct: toB64(ct),
    });
  }

  // Converte o pacote (v1 ou o interior do v2) em linhas do banco, recusando o que fugir do esquema.
  function lerPacote(data) {
    if (!Array.isArray(data?.recs) || !Array.isArray(data.keys) || !data.keys.length) throw new Error('O arquivo não é um backup do Studio Agenda.');
    let keys, recs, meta;
    try {
      keys = data.keys.map((k) => ({ id: String(k.id), nome: String(k.nome || ''), sigla: String(k.sigla || ''), cor: String(k.cor || ''), salt: fromB64(k.salt), iv: fromB64(k.iv), wrapped: fromB64(k.wrapped), iter: Number(k.iter) || PBKDF2_ITER, fails: 0, until: 0 }));
      recs = data.recs.map((r) => ({ id: String(r.id), type: typeOf(r.id), iv: fromB64(r.iv), ct: fromB64(r.ct) }));
      meta = (data.meta || []).filter((m) => m && m.k === 'vault').map((m) => ({ k: 'vault', v: Number(m.v) || 1, estNome: String(m.estNome || '') }));
      const rec = (data.meta || []).find((m) => m && m.k === REC_META);
      const recOk = rec ? recDoJson(rec) : null; // envelope ilegível: o backup restaura sem código (gera-se outro)
      if (recOk) meta.push(recOk);
    } catch { throw new Error('O arquivo de backup está corrompido.'); }
    if (!meta.length) throw new Error('O arquivo de backup está incompleto.');
    return { keys, recs, meta };
  }

  async function dekDoV1(keys, pin) {
    for (const k of keys) {
      if (!(k.iter >= ITER_MIN && k.iter <= ITER_MAX)) continue; // custo fora da faixa: ignora (S-12)
      try { return await unwrapDEK(k.wrapped, k.iv, await deriveKEK(pin, k.salt, k.iter)); } catch { /* outro profissional */ }
    }
    throw new Error('Esse PIN não abre o backup. Use o PIN de um profissional que existia na data do backup.');
  }

  // Formato de um arquivo, para a tela pedir o PIN (v1) ou a senha do backup (v2). 0 = não é backup, -1 = versão desconhecida.
  function formatoBackup(text) {
    // -1: versão que este app não conhece.
    try {
      const d = JSON.parse(text);
      if (d?.formato !== 'studio-agenda-backup') return 0;
      return Number(d.v) === 2 ? 2 : Number(d.v) === 1 ? 1 : -1;
    } catch { return 0; }
  }

  // Restaura só se o segredo abrir o backup (v2: senha; v1: PIN) e todos os registros passarem na verificação
  // de integridade. A troca é feita numa única transação: se falhar, os dados atuais continuam como estavam.
  // `validar(get)` (opcional) confere o conteúdo já decifrado; get(tipo, id) lê um registro do backup. Se devolver texto, recusa
  // com essa mensagem antes de tocar na base.
  async function importBackup(text, segredo, validar) {
    if (tentando) throw new Error('Aguarde a verificação anterior.');
    tentando = true;
    try {
      let data;
      try { data = JSON.parse(text); } catch { throw new Error('O arquivo não é um backup válido.'); }
      if (data?.formato !== 'studio-agenda-backup') throw new Error('O arquivo não é um backup do Studio Agenda.');
      let pacote, dek;
      if (Number(data.v) === 2) {
        const iter = Number(data.kdf?.iter);
        if (data.kdf?.alg !== 'PBKDF2-SHA256' || data.cifra?.alg !== 'AES-256-GCM' || !Number.isInteger(iter) || iter < ITER_MIN || iter > ITER_MAX) throw new Error('O arquivo de backup está corrompido ou usa parâmetros não aceitos.');
        let env;
        try { env = { iter, salt: fromB64(data.kdf.salt), iv: fromB64(data.cifra.iv), ct: fromB64(data.ct) }; } catch { throw new Error('O arquivo de backup está corrompido.'); }
        let bytes;
        try { bytes = await openBackup(String(segredo ?? ''), env); } catch { throw new Error('A senha não abre este backup (ou o arquivo foi alterado).'); }
        let interior;
        try { interior = JSON.parse(dec.decode(bytes)); dek = await crypto.subtle.importKey('raw', fromB64(interior.dek), { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']); }
        catch { throw new Error('O arquivo de backup está corrompido.'); }
        pacote = lerPacote(interior);
      } else if (Number(data.v) === 1) {
        pacote = lerPacote(data);
        dek = await dekDoV1(pacote.keys, String(segredo ?? ''));
      } else throw new Error('Versão de backup não suportada. Atualize o Studio Agenda.');
      const { keys, recs, meta } = pacote;
      const { out, bad } = await decryptAll(dek, recs);
      if (bad) throw new Error(`O backup tem ${bad} registro(s) adulterado(s) ou corrompido(s). Nada foi alterado.`);
      const problema = typeof validar === 'function' ? validar((type, id) => out.get(type)?.get(id) || null) : null;
      if (problema) throw new Error(`${problema} Nada foi alterado.`);
      await db.replace(['recs', 'keys', 'meta'], [
        ...meta.map((m) => ({ store: 'meta', val: m })),
        ...keys.map((k) => ({ store: 'keys', val: k })),
        ...recs.map((r) => ({ store: 'recs', val: r })),
      ]);
      lock();
    } finally { tentando = false; }
  }

  async function wipe() { await db.wipeAll(); lock(); }

  return Object.freeze({
    isSetup, vaultInfo, listLogins, setup, login, lock, isUnlocked,
    userId: () => USER_ID, integrity: () => integrityErrors, lockRemaining,
    all, get, commit,
    hasLogin, verifyPin, rotateDEK,
    bioInfo, loginBio, enableBio, disableBio,
    recInfo, hashCodigo, selarRecuperacao, recuperarAcesso,
    exportBackup, importBackup, formatoBackup, wipe,
  });
}
