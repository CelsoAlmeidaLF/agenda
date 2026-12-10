// Recuperação do PIN por código de 8 palavras (RN-75, ADR-010): tela em Configurações e o fluxo da tela "Esqueci o PIN".
// O código só existe na memória da tela: sem botão de copiar, fora de URL, de log e de armazenamento do navegador.
// Tudo o que mostra ou pede segredo roda em TELA CHEIA (tela-cheia.js): sem rota, app de fundo inert, apagada ao voltar, expirar, trocar de rota ou bloquear.
import { h, icon } from '../base.js';
import { route, go, toast, field, input, run, avatar, dangerBtn } from '../kit.js';
import { abrirTelaCheia } from '../tela-cheia.js';
import { cartao, opcao, aviso } from '../cartao-tela.js';
import { pinPad, pinNovoPad } from '../pin-pad.js';
import { confirmarComPin } from '../pin-tela.js';
import { can } from '../../../../domain/permissoes.js';
import { gerarPdfCodigoRecuperacao } from '../../../out/pdf-recuperacao.js';
import { LeitorRecuperacaoNavegador } from '../../../out/leitor-recuperacao.js';
import { VERSAO } from '../../../../versao.js';

let S;
const dataBR = (iso) => (iso || '').slice(0, 10).split('-').reverse().join('/');

function baixarPdf(c) {
  const bytes = gerarPdfCodigoRecuperacao({ estabelecimento: c.estabelecimento, usuario: c.usuario, palavras: c.palavras, hashHex: c.hashHex, emitidoEm: c.emitidoEm, versao: VERSAO });
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  const a = h('a', { href: url, download: 'studio-agenda-codigo-de-recuperacao.pdf' });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// As 8 palavras numeradas e o PDF (palavras, hash SHA-256 e QR Code).
function blocoCodigo(c) {
  return h('div', { class: 'stack-s' },
    h('ol', { class: 'cod-lista', id: 'cod-palavras', 'aria-label': 'Código de recuperação, 8 palavras, na ordem' }, c.palavras.map((p, i) => h('li', null, h('span', null, `${String(i + 1).padStart(2, '0')}.`), h('b', null, p)))),
    h('p', { class: 'small' }, h('b', null, 'Anote no papel, nesta ordem. '), 'Não tire print e não envie por mensagem: quem tiver estas palavras abre todos os dados do estabelecimento.'),
    h('button', { class: 'btn', type: 'button', id: 'cod-pdf', onclick: () => baixarPdf(c) }, icon('in', 18), 'Baixar PDF (palavras, hash SHA-256 e QR Code)'));
}

export function registerRecuperacao(app) {
  S = app;
  route('recuperacao', async () => {
    const me = S.me();
    const info = await S.infoRecuperacao();
    const gestor = can(me, 'gestao.perm');
    const corpo = h('div', { class: 'stack' });
    const status = h('div', { class: 'card pad stack-s' }, h('h3', { class: 'ch' }, icon('key', 22), 'Código de recuperação (8 palavras)'),
      h('div', { class: 'kv' }, h('span', null, 'Situação'), h('b', { id: 'rec-situacao', class: info.configurada ? 'pos' : '' }, info.configurada ? `Gerado em ${dataBR(info.criadoEm)}` : 'Ainda não gerado')),
      h('p', { class: 'small' }, 'Se um gestor esquecer o PIN, as 8 palavras abrem o acesso dele sem apagar nada: na tela "Esqueci o PIN" ele escolhe um PIN novo. O código vale para o estabelecimento todo e só um gestor o gera.'),
      h('p', { class: 'small muted' }, 'Os PINs dos outros profissionais não mudam. Quem esquecer o PIN e não for gestor pede a um gestor em Configurações › Profissionais. Sem o código e sem o PIN, só o backup restaura o acesso.'));
    corpo.append(status);
    if (!gestor) {
      corpo.append(h('p', { class: 'note' }, 'Só um gestor (que gere permissões) gera, troca ou remove o código.'));
      return { title: 'Recuperação do PIN', back: 'configuracoes', body: corpo };
    }
    corpo.append(h('div', { class: 'card pad stack-s', id: 'rec-area' },
      h('h3', { class: 'ch' }, info.configurada ? 'Gerar um novo código' : 'Gerar o código'),
      h('p', { class: 'small' }, info.configurada ? 'O código anterior deixa de valer assim que o novo for conferido.' : 'Você vai ver as 8 palavras uma vez, em tela cheia. Tenha papel e caneta à mão.'),
      h('button', { class: 'btn pri', type: 'button', id: 'rec-gerar', onclick: (e) => gerarCodigo(info, e.currentTarget) }, icon('key', 18), info.configurada ? 'Gerar um novo código' : 'Gerar o código')));

    if (info.configurada) {
      corpo.append(h('div', { class: 'card pad stack-s' }, h('h3', { class: 'ch' }, 'Remover o código'),
        h('p', { class: 'small muted' }, 'Sem o código, esquecer o PIN do gestor volta a depender do backup. O PIN é pedido numa tela cheia, com o teclado da tela.'),
        dangerBtn('Remover o código de recuperação', (b) => {
          confirmarComPin({ abriu: b, titulo: 'Remover o código', sub: 'Confirme com o seu PIN.', icone: 'key', aoConfirmar: (pin) => S.removerCodigoRecuperacao(pin) })
            .then((ok) => { if (ok) { toast('Código removido', true); go('recuperacao'); } });
        })));
    }
    return { title: 'Recuperação do PIN', back: 'configuracoes', body: corpo };
  });
}

// ---------- Telas cheias ----------
const rotuloMeios = 'As 8 palavras, o hash SHA-256 ou o texto do QR Code';

// Configurações: gerar o código em tela cheia. PIN (teclado) > anotar o código > conferir 3 palavras. Nada é gravado até conferir.
function gerarCodigo(info, abriu) {
  const ctl = abrirTelaCheia({ abriu });
  const sair = () => ctl.fechar();
  const titulo = info.configurada ? 'Gerar um novo código' : 'Gerar o código';
  ctl.aoFechar(() => S.cancelarCodigoRecuperacao());

  const passoPin = () => {
    const pad = pinPad({ rotulo: 'Digite o seu PIN', aoCompletar: async (pin) => {
      let c;
      try { c = await S.iniciarCodigoRecuperacao(pin); } catch (e) { return e.message || 'Não foi possível confirmar o PIN.'; }
      ctl.aoFechar(() => c.palavras.fill(''));
      ctl.mostrar(passoMostrar(c));
    } });
    return { titulo, voltar: sair, aoSair: pad.destruir, corpo: cartao({ titulo, sub: 'O PIN confirma que é você: o código abre todos os dados.', icone: 'key', pin: true, passo: 'Passo 1 de 3', voltar: sair, voltarTexto: 'Cancelar' }, ...pad.nos) };
  };
  // Esta etapa não sai por Esc nem pelo Voltar do aparelho: o código só some pelo botão Cancelar ou ao conferir.
  const passoMostrar = (c) => ({
    titulo: 'Anote o código', voltar: null,
    corpo: cartao({ titulo: 'Anote o código', sub: info.configurada ? 'O anterior deixa de valer quando você conferir' : 'Você só vê as palavras agora', icone: 'key', passo: 'Passo 2 de 3' },
      blocoCodigo(c),
      h('button', { class: 'btn pri block', type: 'button', id: 'rec-anotei', onclick: () => ctl.mostrar(passoConferir(c)) }, 'Anotei, conferir'),
      h('button', { class: 'btn block', type: 'button', id: 'rec-cancelar', onclick: sair }, 'Cancelar')),
  });
  const passoConferir = (c) => {
    const campos = c.posicoes.map((p) => input({ 'aria-label': `Palavra ${p + 1}`, autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', autocorrect: 'off', maxlength: 20, class: 'inp cod-conf' }));
    const err = h('p', { class: 'err', role: 'alert', id: 'rec-erro' });
    const voltar = () => ctl.mostrar(passoMostrar(c));
    const ok = h('button', { class: 'btn pri block', type: 'button', id: 'rec-conferir', onclick: async () => {
      err.textContent = ''; ok.disabled = true;
      try {
        await S.concluirCodigoRecuperacao(c.posicoes, campos.map((x) => x.value));
        ctl.fechar({ historico: 'manter' }); toast('Código de recuperação ativado', true); go('recuperacao');
      } catch (e) { err.textContent = e.message || 'Não foi possível conferir.'; ok.disabled = false; }
    } }, 'Conferir e ativar');
    return { titulo: 'Confira o código', voltar, foco: campos[0],
      corpo: cartao({ titulo: 'Confira o código', sub: 'Olhe o seu papel', icone: 'check', passo: 'Passo 3 de 3', voltar, voltarTexto: 'Ver o código de novo' },
        h('p', { class: 'small' }, `Para provar que anotou, digite as palavras ${c.posicoes.map((p) => p + 1).join(', ')}.`),
        ...campos.map((el, i) => field(`Palavra ${c.posicoes[i] + 1}`, el)), err, ok) };
  };
  ctl.mostrar(passoPin());
}

// "Esqueci o PIN" › código, em etapas na mesma tela cheia: código > gestor > PIN novo > "Anote o código novo".
// `ctl` é a tela aberta pelo "Esqueci o PIN"; `voltar` é a etapa anterior (a lista de saídas).
export async function abrirRecuperarPorCodigo({ ctl, onLogin, voltar: aoInicio }) {
  const info = await S.infoRecuperacao();
  if (!info.configurada) {
    return ctl.mostrar({ titulo: 'Recuperar com o código', voltar: aoInicio,
      corpo: cartao({ titulo: 'Sem código neste aparelho', icone: 'key', voltar: aoInicio, voltarTexto: 'Voltar' },
        h('p', null, 'Este aparelho ainda não tem código de recuperação. Só um gestor que já está logado gera o código, em Configurações › Privacidade e segurança.'),
        h('p', { class: 'small muted' }, 'Sem o código, use o backup ou peça a um gestor para redefinir o seu PIN.')) });
  }
  const leitor = new LeitorRecuperacaoNavegador();
  const acessos = await S.listarAcessos();
  const dados = { entrada: '', profId: null }; // só na memória desta tela
  ctl.aoFechar(() => { dados.entrada = ''; dados.profId = null; });
  const nomeDe = (id) => acessos.find((u) => u.id === id)?.nome || '';

  const passoCodigo = (erro = '') => {
    const entrada = h('textarea', { class: 'inp', id: 'rec-entrada', rows: 3, autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', autocorrect: 'off', 'aria-label': rotuloMeios });
    entrada.value = dados.entrada;
    const msg = h('p', { class: 'err', role: 'alert', id: 'rec-erro' }, erro);
    const arquivo = h('input', { type: 'file', hidden: true, id: 'rec-arquivo', accept: '.pdf,.svg,image/*', 'aria-label': 'PDF ou foto do QR Code' });
    const continuar = () => {
      msg.textContent = '';
      const lido = S.lerEntradaRecuperacao(entrada.value);
      if (!lido.ok) { msg.textContent = lido.msg; return; }
      dados.entrada = entrada.value;
      ctl.mostrar(passoGestor());
    };
    arquivo.addEventListener('change', async () => {
      const f = arquivo.files[0]; arquivo.value = '';
      if (!f) return;
      const r = await leitor.lerArquivo(f);
      if (r.ok) { entrada.value = r.entrada; msg.textContent = ''; toast('Código lido do arquivo.', true); } else msg.textContent = r.msg;
    });
    // Câmera (BarcodeDetector): só aparece onde o navegador lê QR. É encerrada ao ler, ao fechar a caixa, ao trocar de etapa, ao sair e ao ir para segundo plano.
    const video = h('video', { class: 'rec-video', playsinline: true, 'aria-label': 'Câmera lendo o QR Code' });
    video.muted = true; // propriedade (o atributo não basta em elemento criado por script): sem isso o play() é barrado pelo navegador
    const caixa = h('div', { class: 'rec-cam', id: 'rec-cam', hidden: true }, video);
    let parar = null, cancela = null; // cancela: token da tentativa em andamento (B-12: getUserMedia pendente na saída)
    const encerrar = () => { cancela?.abort(); cancela = null; try { parar?.(); } catch { /* ignora */ } parar = null; caixa.hidden = true; };
    const camera = leitor.suportaCameraQr()
      ? h('button', { class: 'btn block', type: 'button', id: 'rec-camera', onclick: async () => {
        encerrar(); msg.textContent = ''; caixa.hidden = false;
        const minha = cancela = new AbortController();
        try {
          const fim = await leitor.iniciarCameraQr(video, (valor) => { parar = null; caixa.hidden = true; entrada.value = valor; continuar(); }, { sinal: minha.signal });
          if (cancela === minha) parar = fim; else fim(); // saiu (ou tocou de novo) durante a espera: encerra esta
        } catch (e) { if (cancela === minha) { caixa.hidden = true; msg.textContent = e.message || 'Não foi possível acessar a câmera.'; } }
      } }, icon('camera', 18), 'Escanear o QR Code na câmera')
      : null;
    const fechaCam = h('button', { class: 'btn block', type: 'button', onclick: encerrar }, 'Fechar a câmera');
    caixa.append(fechaCam);
    const escolher = h('button', { class: 'btn block', type: 'button', id: 'rec-escolher', onclick: () => arquivo.click() }, icon('file', 18), 'PDF ou foto do QR Code');
    const volta = () => { dados.entrada = ''; aoInicio(); };
    return { titulo: 'Recuperar com o código', voltar: volta, foco: entrada, aoSair: encerrar,
      corpo: cartao({ titulo: 'Recuperar com o código', sub: 'Só gestores recuperam por aqui', icone: 'key', passo: 'Passo 1: o código', voltar: volta, voltarTexto: 'Voltar' },
        h('p', { class: 'small' }, 'Digite as 8 palavras na ordem (ou o hash SHA-256, ou o texto do QR Code), ou escolha o PDF ou uma foto do QR Code.'),
        field('Código', entrada),
        h('div', { class: 'stack-s' }, escolher, camera), arquivo, caixa, msg,
        h('button', { class: 'btn pri block', type: 'button', id: 'rec-continuar', onclick: continuar }, 'Continuar')) };
  };

  const passoGestor = (erro = '') => {
    const msg = h('p', { class: 'err', role: 'alert', id: 'rec-erro' }, erro);
    const voltar = () => ctl.mostrar(passoCodigo());
    return { titulo: 'Quem é o gestor?', voltar,
      corpo: cartao({ titulo: 'Quem é o gestor?', sub: 'Quem vai receber o PIN novo', icone: 'equipe', passo: 'Passo 2: o gestor', voltar, voltarTexto: 'Voltar' },
        h('div', { class: 'quem', role: 'group', 'aria-label': 'Gestor que vai receber o PIN novo' }, acessos.map((u) => h('button', { class: 'quem-b', type: 'button', 'data-id': u.id, onclick: () => { dados.profId = u.id; ctl.mostrar(passoPin()); } }, avatar(u, 40), h('span', null, u.nome), icon('right', 16, 'chev')))),
        msg) };
  };

  const passoPin = () => {
    const nome = nomeDe(dados.profId);
    const voltar = () => { if (pad.fase() === 2) pad.recomecar(); else ctl.mostrar(passoGestor()); };
    const pad = pinNovoPad({ aoConfirmar: async (novoPin) => {
      try {
        const r = await S.recuperarPinPorCodigo({ profId: dados.profId, entrada: dados.entrada, novoPin });
        dados.entrada = '';
        ctl.mostrar(passoNovoCodigo(r));
      } catch (e) {
        const m = e.message || 'Não foi possível redefinir o PIN.';
        if (/gestores/.test(m)) ctl.mostrar(passoGestor(m)); else { dados.entrada = ''; ctl.mostrar(passoCodigo(m)); }
      }
    } });
    return { titulo: 'Crie o PIN novo', voltar, aoSair: pad.destruir,
      corpo: cartao({ titulo: 'Crie o PIN novo', sub: nome ? `Para ${nome}` : '', icone: 'lock', pin: true, passo: 'Passo 3: o PIN novo', voltar, voltarTexto: 'Voltar' }, ...pad.nos) };
  };

  // Sem Esc, sem Voltar do aparelho e sem clique fora: o PIN já foi trocado e o código usado deixou de valer; sair sem anotar perderia o código novo.
  const passoNovoCodigo = (r) => {
    const entrar = () => { const prof = r.prof; ctl.fechar({ historico: 'manter' }); r.palavras.fill(''); onLogin(prof); };
    return { titulo: 'Anote o código novo', voltar: null,
      expiraMs: 15 * 60000, aoExpirar: () => { ctl.fechar({ historico: 'manter' }); r.palavras.fill(''); S.bloquear(); location.reload(); },
      corpo: cartao({ titulo: 'Anote o código novo', sub: 'O PIN foi redefinido', icone: 'key', passo: 'Último passo' },
        aviso(h('b', null, 'O código que você usou deixou de valer. '), 'Anote o novo agora: ele não aparece de novo.'),
        blocoCodigo(r),
        h('button', { class: 'btn pri block', type: 'button', id: 'rec-fim', onclick: entrar }, 'Anotei, entrar')) };
  };

  ctl.mostrar(passoCodigo());
}
