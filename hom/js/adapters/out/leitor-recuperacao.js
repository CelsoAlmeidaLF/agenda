import { CodigoDeRecuperacao } from '../../domain/recuperacao/codigo-recuperacao.js';

/**
 * Adaptador de leitura local (100% offline, sem rede) para recuperar o PIN a partir de:
 * - Arquivo PDF gerado pelo Studio Agenda (.pdf)
 * - Arquivo ou imagem de QR Code (.svg, .png, .jpg, .webp)
 * - Câmera do aparelho via BarcodeDetector (quando disponível no navegador)
 */
export class LeitorRecuperacaoNavegador {
  #janela;

  constructor({ janela = globalThis } = {}) {
    this.#janela = janela;
  }

  suportaCameraQr() {
    return Boolean(this.#janela?.navigator?.mediaDevices?.getUserMedia && 'BarcodeDetector' in this.#janela);
  }

  /**
   * Lê um arquivo selecionado pelo usuário (.pdf, .svg, .png, .jpg, .webp) e extrai o código ou hash de recuperação.
   * @param {File|Blob} arquivo
   * @returns {Promise<{ok:true, entrada:string, origem:string}|{ok:false, msg:string}>}
   */
  async lerArquivo(arquivo) {
    if (!arquivo) return { ok: false, msg: 'Nenhum arquivo selecionado.' };
    const nome = String(arquivo.name || '').toLowerCase();
    const tipo = String(arquivo.type || '').toLowerCase();

    // 1. PDF gerado pelo Studio Agenda
    if (tipo === 'application/pdf' || nome.endsWith('.pdf')) {
      const buf = new Uint8Array(await arquivo.arrayBuffer());
      const txt = new TextDecoder('latin1').decode(buf);
      return CodigoDeRecuperacao.extrairDePdfTexto(txt);
    }

    // 2. SVG do QR Code gerado pelo Studio Agenda
    if (tipo === 'image/svg+xml' || nome.endsWith('.svg')) {
      const textoSvg = await arquivo.text();
      const m = textoSvg.match(/data-qr-payload="([^"]+)"/);
      if (m && m[1]) {
        const decodificado = m[1]
          .replace(/&quot;/g, '"')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&amp;/g, '&');
        return { ok: true, entrada: decodificado, origem: 'qr-svg' };
      }
    }

    // 3. Imagem de QR Code (.png, .jpg, .webp ou .svg sem metadado) via BarcodeDetector nativo
    if ('BarcodeDetector' in this.#janela && typeof this.#janela.createImageBitmap === 'function') {
      try {
        const detector = new this.#janela.BarcodeDetector({ formats: ['qr_code'] });
        const bitmap = await this.#janela.createImageBitmap(arquivo);
        try {
          const lidos = await detector.detect(bitmap);
          if (lidos && lidos.length > 0 && lidos[0].rawValue) {
            return { ok: true, entrada: String(lidos[0].rawValue).trim(), origem: 'qr-imagem' };
          }
        } finally {
          bitmap.close?.();
        }
        return { ok: false, msg: 'Nenhum QR Code foi encontrado nesta imagem.' };
      } catch {
        return { ok: false, msg: 'Não foi possível ler o QR Code desta imagem. Use o arquivo .svg/.pdf gerado ou digite as 8 palavras / Hash.' };
      }
    }

    return { ok: false, msg: 'Este navegador não lê fotos de QR Code direto. Selecione o arquivo .svg ou .pdf gerado, ou digite as 8 palavras / Hash SHA-256.' };
  }

  /**
   * Inicia leitura contínua de QR Code pela câmera traseira num elemento <video>.
   * `sinal` (AbortSignal) é o token de cancelamento: se a pessoa sai da etapa enquanto o navegador ainda pede a permissão
   * (getUserMedia pendente), a trilha que chegar depois da saída é encerrada na hora e nenhuma câmera fica ligada (B-12).
   * @param {HTMLVideoElement} videoEl
   * @param {(valor: string) => void} aoLer
   * @param {{sinal?: AbortSignal}} [op]
   * @returns {Promise<() => void>} função para encerrar a câmera (já encerrada, se o sinal abortou)
   */
  async iniciarCameraQr(videoEl, aoLer, { sinal } = {}) {
    if (!this.suportaCameraQr()) {
      throw new Error('Leitura por câmera indisponível neste navegador. Envie o arquivo do QR Code ou PDF.');
    }
    const stream = await this.#janela.navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' } },
      audio: false
    });
    const soltar = () => { try { stream.getTracks().forEach((t) => t.stop()); } catch { /* ignora */ } };
    if (sinal?.aborted) { soltar(); return () => {}; } // a trilha chegou depois da saída da etapa
    videoEl.srcObject = stream;
    try { await videoEl.play(); } catch (e) { try { videoEl.srcObject = null; } catch { /* ignora */ } soltar(); throw e; }
    if (sinal?.aborted) { try { videoEl.pause(); videoEl.srcObject = null; } catch { /* ignora */ } soltar(); return () => {}; }

    const detector = new this.#janela.BarcodeDetector({ formats: ['qr_code'] });
    let ativo = true;
    const parar = () => {
      ativo = false;
      try { videoEl.pause(); videoEl.srcObject = null; } catch { /* ignora */ }
      soltar();
    };
    sinal?.addEventListener('abort', parar, { once: true });

    const varrer = async () => {
      if (!ativo) return;
      try {
        if (videoEl.readyState >= 2) {
          const achados = await detector.detect(videoEl);
          if (achados && achados.length > 0 && achados[0].rawValue) {
            const val = String(achados[0].rawValue).trim();
            parar();
            aoLer(val);
            return;
          }
        }
      } catch { /* continua tentando */ }
      if (ativo) this.#janela.setTimeout(varrer, 220);
    };
    this.#janela.setTimeout(varrer, 250);
    return parar;
  }
}
