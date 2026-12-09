// Recuperação do PIN por código de 8 palavras (RN-75, ADR-010): tela em Configurações e o fluxo da tela "Esqueci o PIN".
// O código só existe na memória da tela: sem botão de copiar, fora de URL, de log e de armazenamento do navegador.
import { campoSenha, pinInput } from '../campo-senha.js';
import { h, icon } from '../base.js';
import { route, go, toast, field, input, sheet, closeSheet, run, emptyState, dangerBtn } from '../kit.js';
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
    const area = h('div', { class: 'card pad stack-s', id: 'rec-area' });
    corpo.append(area);

    const passoPin = () => {
      area.replaceChildren();
      const pin = pinInput({ autocomplete: 'current-password', 'aria-label': 'Seu PIN para gerar o código' });
      area.append(h('h3', { class: 'ch' }, info.configurada ? 'Gerar um novo código' : 'Gerar o código'),
        h('p', { class: 'small' }, info.configurada ? 'O código anterior deixa de valer assim que o novo for conferido.' : 'Você vai ver as 8 palavras uma vez. Tenha papel e caneta à mão.'),
        field('Seu PIN', pin, 'O PIN confirma que é você: o código abre todos os dados.'),
        h('button', { class: 'btn pri', type: 'button', id: 'rec-gerar', onclick: async () => {
          const c = await run(() => S.iniciarCodigoRecuperacao(pin.value)).catch(() => null);
          pin.value = '';
          if (c) passoCodigo(c);
        } }, 'Mostrar o código'));
    };
    const passoCodigo = (c) => {
      area.replaceChildren();
      const campos = c.posicoes.map((p) => input({ 'aria-label': `Palavra ${p + 1}`, autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', autocorrect: 'off', maxlength: 20, class: 'inp cod-conf' }));
      area.append(h('h3', { class: 'ch' }, 'Anote o código'), blocoCodigo(c),
        h('hr'),
        h('p', { class: 'small' }, `Para provar que anotou, digite as palavras ${c.posicoes.map((p) => p + 1).join(', ')}.`),
        ...campos.map((el, i) => field(`Palavra ${c.posicoes[i] + 1}`, el)),
        h('div', { class: 'acts-row' },
          h('button', { class: 'btn pri', type: 'button', id: 'rec-conferir', onclick: async () => {
            await run(() => S.concluirCodigoRecuperacao(c.posicoes, campos.map((x) => x.value)), 'Código de recuperação ativado').then(() => go('recuperacao')).catch(() => {});
          } }, 'Conferir e ativar'),
          h('button', { class: 'btn', type: 'button', onclick: () => { S.cancelarCodigoRecuperacao(); passoPin(); } }, 'Cancelar')));
      campos[0]?.focus();
    };
    passoPin();

    if (info.configurada) {
      const pinR = pinInput({ autocomplete: 'current-password', 'aria-label': 'Seu PIN para remover o código' });
      corpo.append(h('div', { class: 'card pad stack-s' }, h('h3', { class: 'ch' }, 'Remover o código'),
        h('p', { class: 'small muted' }, 'Sem o código, esquecer o PIN do gestor volta a depender do backup.'),
        field('Seu PIN', pinR),
        dangerBtn('Remover o código de recuperação', () => run(() => S.removerCodigoRecuperacao(pinR.value), 'Código removido').then(() => go('recuperacao')).catch(() => {}))));
    }
    return { title: 'Recuperação do PIN', back: 'configuracoes', body: corpo };
  });
}

// "Esqueci o PIN" › código: palavras, hash SHA-256, QR Code (texto, foto ou câmera) ou o PDF.
export async function abrirRecuperarPorCodigo({ onLogin }) {
  const info = await S.infoRecuperacao();
  if (!info.configurada) {
    return sheet('Recuperar com o código', h('div', { class: 'stack-s' },
      h('p', null, 'Este aparelho ainda não tem código de recuperação. Só um gestor que já está logado gera o código, em Configurações › Privacidade e segurança.'),
      h('p', { class: 'small muted' }, 'Sem o código, use o backup ou peça a um gestor para redefinir o seu PIN.')));
  }
  const leitor = new LeitorRecuperacaoNavegador();
  const entrada = h('textarea', { class: 'inp', id: 'rec-entrada', rows: 3, autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', autocorrect: 'off', 'aria-label': 'As 8 palavras, o hash SHA-256 ou o texto do QR Code' });
  const arquivo = h('input', { type: 'file', class: 'inp', accept: '.pdf,.svg,image/*', 'aria-label': 'PDF ou foto do QR Code' });
  arquivo.addEventListener('change', async () => {
    const f = arquivo.files[0]; arquivo.value = '';
    if (!f) return;
    const r = await leitor.lerArquivo(f);
    if (r.ok) { entrada.value = r.entrada; toast('Código lido do arquivo.', true); } else toast(r.msg);
  });
  const quem = h('select', { class: 'inp', id: 'rec-quem', 'aria-label': 'Gestor que vai receber o PIN novo' }, (await S.listarAcessos()).map((u) => h('option', { value: u.id }, u.nome)));
  const pin1 = pinInput({ autocomplete: 'new-password', 'aria-label': 'PIN novo' });
  const pin2 = pinInput({ autocomplete: 'new-password', 'aria-label': 'Repita o PIN novo' });
  const msg = h('p', { class: 'err', role: 'alert', id: 'rec-erro' });
  const ir = h('button', { class: 'btn pri', type: 'button', id: 'rec-ir', onclick: async () => {
    msg.textContent = '';
    if (pin1.value !== pin2.value) { msg.textContent = 'Os dois PINs não são iguais.'; return; }
    ir.disabled = true;
    try {
      const r = await S.recuperarPinPorCodigo({ profId: quem.value, entrada: entrada.value, novoPin: pin1.value });
      entrada.value = ''; pin1.value = pin2.value = '';
      sheet('Anote o código novo', h('div', { class: 'stack-s' }, h('p', null, h('b', null, 'O PIN foi redefinido. '), 'O código que você usou deixou de valer. Anote o novo agora:'), blocoCodigo(r)),
        h('button', { class: 'bar pri', type: 'button', id: 'rec-fim', onclick: () => { closeSheet(); onLogin(r.prof); } }, h('span', null, 'Anotei, entrar')));
    } catch (e) { msg.textContent = e.message; ir.disabled = false; }
  } }, 'Redefinir o PIN e entrar');
  sheet('Recuperar com o código', h('div', { class: 'stack-s' },
    h('p', { class: 'small' }, 'Digite as 8 palavras na ordem (ou o hash SHA-256, ou o texto do QR Code), ou escolha o PDF ou uma foto do QR Code. Só gestores recuperam por aqui.'),
    field('Código', entrada), field('PDF ou foto do QR Code', arquivo),
    field('Quem é o gestor?', quem), field('PIN novo', pin1), field('Repita o PIN novo', pin2), msg, ir));
}
