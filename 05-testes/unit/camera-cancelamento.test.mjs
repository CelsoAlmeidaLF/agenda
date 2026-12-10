// B-12 (QA 1.9.1): a câmera do QR não pode ficar ligada se a pessoa sai da etapa com o getUserMedia ainda pendente.
// Rodar: node --test 05-testes/unit/
import test from 'node:test';
import assert from 'node:assert/strict';
import { LeitorRecuperacaoNavegador } from '../../04-pwa/js/adapters/out/leitor-recuperacao.js';

function janelaFalsa() {
  const trilhas = [];
  let liberar;
  const j = {
    BarcodeDetector: class { async detect() { return []; } },
    setTimeout: () => 0,
    navigator: { mediaDevices: { getUserMedia: () => new Promise((resolve) => { liberar = () => { const t = { parada: false, stop() { this.parada = true; } }; trilhas.push(t); resolve({ getTracks: () => [t] }); }; }) } },
  };
  return { j, trilhas, concede: () => liberar() };
}
const videoFalso = () => ({ srcObject: null, readyState: 0, async play() {}, pause() {} });

test('B-12: permissão concedida depois da saída encerra a trilha na hora', async () => {
  const { j, trilhas, concede } = janelaFalsa();
  const leitor = new LeitorRecuperacaoNavegador({ janela: j });
  const ctl = new AbortController();
  const video = videoFalso();
  const p = leitor.iniciarCameraQr(video, () => assert.fail('não lê depois da saída'), { sinal: ctl.signal });
  ctl.abort(); // a pessoa saiu da etapa (Esc, Voltar) com o prompt de permissão ainda aberto
  concede();
  const parar = await p;
  assert.equal(trilhas.length, 1);
  assert.equal(trilhas[0].parada, true, 'a trilha que chegou depois da saída foi parada');
  assert.equal(video.srcObject, null, 'nada ligado ao vídeo');
  assert.doesNotThrow(() => parar());
});

test('B-12: sem cancelamento a câmera liga e o sinal posterior a desliga', async () => {
  const { j, trilhas, concede } = janelaFalsa();
  const leitor = new LeitorRecuperacaoNavegador({ janela: j });
  const ctl = new AbortController();
  const video = videoFalso();
  const p = leitor.iniciarCameraQr(video, () => {}, { sinal: ctl.signal });
  concede();
  const parar = await p;
  assert.equal(trilhas[0].parada, false);
  assert.ok(video.srcObject);
  ctl.abort();
  assert.equal(trilhas[0].parada, true, 'o token também encerra a câmera já ligada');
  parar(); // idempotente
});

test('B-12: se o play() falha, a trilha não fica ligada', async () => {
  const { j, trilhas, concede } = janelaFalsa();
  const leitor = new LeitorRecuperacaoNavegador({ janela: j });
  const video = videoFalso(); video.play = async () => { throw new Error('bloqueado'); };
  const p = leitor.iniciarCameraQr(video, () => {});
  concede();
  await assert.rejects(p, /bloqueado/);
  assert.equal(trilhas[0].parada, true);
});
