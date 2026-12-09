// Recuperação do PIN por código de 8 palavras (ADR-010, RN-75). Só gestor gera; quem tem o código redefine o PIN de um gestor.
// O código embrulha a DEK (envelope de chaves); a DEK não muda, então os PINs e as biometrias dos outros continuam valendo.
import { CodigoDeRecuperacao, PALAVRAS_NO_CODIGO } from '../../domain/recuperacao/codigo-recuperacao.js';
import { pinProblem } from '../../domain/pin.js';
import { ehGestorDePermissoes } from '../../domain/permissoes.js';
import { criarEntrada } from './migracao.js';

const VALIDADE_MS = 10 * 60000; // o código mostrado e ainda não conferido vale por 10 minutos, só nesta sessão

export function casosRecuperacao(ctx) {
  const R = ctx.cofre;
  const { need, audit, agoraISO } = ctx;
  const entrada = criarEntrada(ctx);
  let pendente = null; // { palavras, userId, ate } só em memória
  const limpar = () => { pendente = null; };
  ctx.aoBloquear.push(limpar);
  const valido = () => pendente && R.isUnlocked() && pendente.userId === R.userId() && pendente.ate > ctx.relogio.agora().getTime();

  const resumo = (palavras, hashHex) => ({ palavras, hashHex, qr: CodigoDeRecuperacao.payloadQr(palavras), emitidoEm: agoraISO(), estabelecimento: ctx.est()?.nome || '', usuario: ctx.me()?.nome || '' });
  const sortear = async () => { const palavras = CodigoDeRecuperacao.gerar(ctx.aleatorio(16)); return { palavras, hashHex: await R.hashCodigo(CodigoDeRecuperacao.canonico(palavras)) }; };

  return {
    // Sem sessão: a tela "Esqueci o PIN" decide o que oferecer.
    async infoRecuperacao() {
      const i = await R.recInfo();
      return { configurada: !!i, criadoEm: i?.criadoEm || null, bloqueadoAte: i?.until && i.until > Date.now() ? i.until : 0, palavras: PALAVRAS_NO_CODIGO };
    },
    // Lê o que a pessoa digitou (8 palavras, hash SHA-256 ou texto do QR). Palavra fora da lista é erro de digitação e não gasta tentativa.
    lerEntradaRecuperacao: (texto) => CodigoDeRecuperacao.lerEntrada(texto),
    extrairRecuperacaoDePdf: (latin1) => CodigoDeRecuperacao.extrairDePdfTexto(latin1),
    // Lembrete para o gestor que ainda não gerou (migração de quem já usa o app sem código): sem o código, o único caminho é o backup.
    precisaCodigoRecuperacao: () => R.isUnlocked() && ctx.can('gestao.perm') && !ctx.est()?.recuperacaoEm,

    // Passo 1: confirma o PIN de quem está na sessão e sorteia. Nada é gravado ainda: o código só vale depois de conferido (passo 2).
    async iniciarCodigoRecuperacao(pin) {
      need('gestao.perm', {}, 'Só um gestor (que gere permissões) cria o código de recuperação.');
      await R.verifyPin(String(pin || ''));
      const { palavras, hashHex } = await sortear();
      pendente = { palavras, userId: R.userId(), ate: ctx.relogio.agora().getTime() + VALIDADE_MS };
      return { ...resumo(palavras, hashHex), posicoes: CodigoDeRecuperacao.posicoes(ctx.aleatorio(8)) };
    },
    // Passo 2: a pessoa digita 3 palavras (posições pedidas) para provar que anotou. Só então o envelope é gravado e o código anterior deixa de valer.
    async concluirCodigoRecuperacao(posicoes, digitadas) {
      need('gestao.perm', {}, 'Só um gestor (que gere permissões) cria o código de recuperação.');
      if (!valido()) { limpar(); throw new Error('O código mostrado expirou. Gere de novo.'); }
      if (!Array.isArray(posicoes) || !Array.isArray(digitadas) || !CodigoDeRecuperacao.conferir(pendente.palavras, posicoes, digitadas)) throw new Error('As palavras não conferem com o seu papel. Revise o código e tente de novo.');
      const reg = await R.selarRecuperacao(await R.hashCodigo(CodigoDeRecuperacao.canonico(pendente.palavras)));
      const tinha = !!ctx.est().recuperacaoEm;
      await R.commit([{ putMeta: reg }, { put: 'est', obj: { ...ctx.est(), recuperacaoEm: reg.em } }, audit(tinha ? 'Gerou novo código de recuperação' : 'Gerou o código de recuperação', ctx.me().nome, tinha ? 'o código anterior deixou de valer' : '')]);
      limpar();
      return { em: reg.em };
    },
    cancelarCodigoRecuperacao: limpar,
    async removerCodigoRecuperacao(pin) {
      need('gestao.perm', {}, 'Só um gestor (que gere permissões) remove o código de recuperação.');
      await R.verifyPin(String(pin || ''));
      await R.commit([{ delMeta: 'recovery' }, { put: 'est', obj: { ...ctx.est(), recuperacaoEm: null } }, audit('Removeu o código de recuperação', ctx.me().nome)]);
      limpar();
    },

    // "Esqueci o PIN": com o código (palavras, hash ou QR) redefine o PIN de UM GESTOR e entra. Devolve o código NOVO (o usado deixa de valer).
    async recuperarPinPorCodigo({ profId, entrada: texto, novoPin }) {
      const lido = CodigoDeRecuperacao.lerEntrada(texto);
      if (!lido.ok) throw new Error(lido.msg);
      const prob = pinProblem(novoPin);
      if (prob) throw new Error(prob);
      const segredo = lido.tipo === 'hash' ? lido.segredo : await R.hashCodigo(lido.segredo);
      const novo = await sortear();
      const prof = await R.recuperarAcesso({
        profId, segredo, novoPin, novoSegredo: novo.hashHex,
        validarAlvo: (p) => (ehGestorDePermissoes(p.perm) ? null : 'A recuperação por código é só para gestores. Peça a um gestor para redefinir o seu PIN em Configurações.'),
      });
      await entrada(prof);
      await R.commit([{ put: 'est', obj: { ...ctx.est(), recuperacaoEm: agoraISO() } }, audit('Redefiniu o PIN pelo código de recuperação', prof.nome, 'o código usado deixou de valer')]);
      return { prof, ...resumo(novo.palavras, novo.hashHex) };
    },
  };
}
