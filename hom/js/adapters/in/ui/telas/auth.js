// Configuração inicial, entrada com PIN e recuperação.
import { campoSenha, pinInput } from '../campo-senha.js';
import { h, icon } from '../base.js';
import { pinProblem } from '../../../../domain/pin.js';
import { route, go, toast, field, input, avatar } from '../kit.js';
import { abrirTelaCheia } from '../tela-cheia.js';
import { cartao, opcao, aviso } from '../cartao-tela.js';
import { abrirRecuperarPorCodigo } from './recuperacao.js';

let S; // aplicação (casos de uso), injetada pela raiz de composição


export function registerAuth(app, { onLogin }) {
  S = app;
  route('setup', () => {
    const est = input({ maxlength: 80, placeholder: 'Ex.: Studio Bella Forma', required: true });
    const nome = input({ maxlength: 60, placeholder: 'Seu nome', required: true });
    const pin1 = pinInput({ autocomplete: 'new-password', required: true });
    const pin2 = pinInput({ autocomplete: 'new-password', required: true });
    const ex = h('input', { type: 'checkbox', id: 'ex', checked: true });
    const err = h('p', { class: 'err', role: 'alert' });
    const btn = h('button', { class: 'btn pri block', type: 'submit' }, 'Criar e proteger com PIN');
    const form = h('form', { class: 'auth-card', onsubmit: async (e) => {
      e.preventDefault(); err.textContent = '';
      const p = pin1.value;
      const prob = pinProblem(p);
      if (!est.value.trim() || !nome.value.trim()) { err.textContent = 'Preencha o nome do estabelecimento e o seu nome.'; return; }
      if (prob) { err.textContent = prob; return; }
      if (p !== pin2.value) { err.textContent = 'Os dois PINs não são iguais.'; return; }
      btn.disabled = true; btn.textContent = 'Gerando chaves de segurança…';
      try {
        const adminId = await S.configurar({ estNome: est.value, adminNome: nome.value, pin: p, comExemplos: ex.checked });
        try { await navigator.storage?.persist?.(); } catch {}
        toast('Pronto! Entre com o seu PIN.', true);
        go('login', { id: adminId });
      } catch (e2) { err.textContent = e2.message; btn.disabled = false; btn.textContent = 'Criar e proteger com PIN'; }
    } },
      h('div', { class: 'brand' }, h('span', { class: 'logo' }, icon('agenda', 30)), h('div', null, h('b', null, 'Studio Agenda'), h('small', null, 'Configuração inicial'))),
      h('p', { class: 'muted' }, 'Os dados ficam só neste aparelho, criptografados. Cada profissional entra com o próprio PIN de 6 números.'),
      field('Nome do estabelecimento', est),
      field('Seu nome (gestor)', nome),
      h('div', { class: 'row2' }, field('Crie um PIN', pin1), field('Repita o PIN', pin2)),
      h('label', { class: 'chk', for: 'ex' }, ex, h('span', null, 'Incluir equipe, serviços e clientes de exemplo')),
      err, btn,
      h('p', { class: 'muted small' }, 'Guarde o PIN: ele não pode ser recuperado. Se esquecer, outro gestor pode redefinir, ou você restaura um backup.'));
    return { bare: true, body: h('div', { class: 'auth' }, form) };
  });

  route('login', async (params) => {
    const users = await S.listarAcessos();
    const info = await S.infoCofre();
    const wrap = h('div', { class: 'auth' });
    const sel = users.find((u) => u.id === params.id) || (users.length === 1 ? users[0] : null);
    if (!sel) {
      wrap.append(h('div', { class: 'auth-card' },
        h('div', { class: 'brand' }, h('span', { class: 'logo' }, icon('agenda', 30)), h('div', null, h('b', null, info?.estNome || 'Studio Agenda'), h('small', null, 'Quem vai entrar?'))),
        h('div', { class: 'who' }, users.map((u) => h('button', { class: 'who-b', onclick: () => go('login', { id: u.id }) }, avatar(u, 64), h('span', null, u.nome)))),
        recovery(onLogin)));
      return { bare: true, body: wrap };
    }
    let pin = '';
    const dots = h('div', { class: 'dots', 'aria-hidden': 'true' }, [...Array(6)].map(() => h('i')));
    const msg = h('p', { class: 'err', role: 'alert', 'aria-live': 'assertive' });
    const live = h('span', { class: 'sr' });
    const paint = () => { [...dots.children].forEach((d, i) => d.classList.toggle('on', i < pin.length)); live.textContent = `${pin.length} de 6 dígitos`; };
    let busy = false;
    const tryLogin = async () => {
      busy = true; pad.classList.add('busy'); msg.textContent = 'Verificando…';
      try { const prof = await S.entrar(sel.id, pin); msg.textContent = ''; onLogin(prof); }
      catch (e) { msg.textContent = e.message; pin = ''; paint(); dots.classList.add('shake'); setTimeout(() => dots.classList.remove('shake'), 400); }
      finally { busy = false; pad.classList.remove('busy'); }
    };
    const press = (d) => { if (busy) return; if (d === 'del') pin = pin.slice(0, -1); else if (pin.length < 6) pin += d; paint(); if (pin.length === 6) tryLogin(); };
    // Biometria: só aparece se este profissional ativou e o aparelho oferece WebAuthn com PRF.
    const bioOn = sel.bio && await S.biometriaDisponivel();
    const tryBio = async (auto) => {
      if (busy) return;
      busy = true; pad.classList.add('busy'); msg.textContent = auto ? '' : 'Aguardando a biometria…';
      try { const prof = await S.entrarComBiometria(sel.id); msg.textContent = ''; onLogin(prof); }
      catch (e) { msg.textContent = auto ? '' : e.message; }
      finally { busy = false; pad.classList.remove('busy'); }
    };
    const pad = h('div', { class: 'keypad' }, ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map((d) => d === ''
      ? (bioOn ? h('button', { type: 'button', class: 'bio', 'aria-label': 'Entrar com biometria', onclick: () => tryBio(false) }, icon('fingerprint', 30)) : h('span'))
      : h('button', { type: 'button', 'aria-label': d === 'del' ? 'Apagar dígito' : d, onclick: () => press(d) }, d === 'del' ? icon('back', 24) : d)));
    const onKey = (e) => { if (!document.body.contains(pad)) return document.removeEventListener('keydown', onKey); if (document.getElementById('app')?.inert) return; /* tela cheia ou folha aberta por cima: o teclado é dela */ if (/^\d$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('del'); };
    document.addEventListener('keydown', onKey);
    if (sel.until > Date.now()) msg.textContent = `Acesso bloqueado por segurança. Tente de novo em ${Math.ceil((sel.until - Date.now()) / 1000)} s.`;
    wrap.append(h('div', { class: 'auth-card pin' },
      users.length > 1 ? h('button', { class: 'link with-ic', onclick: () => go('login') }, icon('left', 18), 'Trocar profissional') : null,
      avatar(sel, 72), h('b', { class: 'big' }, sel.nome), h('small', { class: 'muted' }, bioOn ? 'Digite o seu PIN ou toque na digital' : 'Digite o seu PIN de 6 números'),
      dots, live, msg, pad, recovery(onLogin)));
    paint();
    // Abre o pedido de biometria sozinho uma vez (como nos apps de banco); se cancelar, o PIN continua ali.
    if (bioOn && !(sel.until > Date.now())) setTimeout(() => { if (document.body.contains(pad)) tryBio(true); }, 350);
    return { bare: true, body: wrap };
  });
}

// "Esqueci o PIN": tela cheia (sem rota, sem segredo em hash/histórico), no padrão da tela do PIN. Ver tela-cheia.js.
function recovery(onLogin) {
  return h('button', { class: 'link muted small', id: 'esqueci-pin', onclick: (e) => abrirEsqueci({ onLogin, abriu: e.currentTarget }) }, 'Esqueci o PIN');
}

function abrirEsqueci({ onLogin, abriu }) {
  const ctl = abrirTelaCheia({ abriu });
  const sair = () => ctl.fechar();
  const inicio = () => ctl.mostrar(passoEsqueci());

  function passoEsqueci() {
    const file = h('input', { type: 'file', accept: '.json,application/json', class: 'inp', 'aria-label': 'Arquivo de backup' });
    const senha = campoSenha('Senha do backup', { autocomplete: 'off', maxlength: 200 });
    file.addEventListener('change', async () => {
      const f = file.files[0]; const fmt = f ? S.tipoBackup(await f.text()) : 0;
      senha.label.textContent = fmt === 1 ? 'PIN do backup (formato antigo, 6 números)' : 'Senha do backup';
    });
    const erroBackup = h('p', { class: 'err', role: 'alert', id: 'esqueci-erro' });
    const restaurar = h('button', { class: 'btn block', type: 'button', onclick: async () => {
      erroBackup.textContent = '';
      if (!file.files[0]) { erroBackup.textContent = 'Escolha o arquivo de backup.'; return; }
      restaurar.disabled = true;
      try {
        await S.restaurarBackup(await file.files[0].text(), senha.value);
        ctl.fechar({ historico: 'manter' }); toast('Backup restaurado. Entre com o PIN.', true); location.hash = '#/login'; location.reload();
      } catch (e) { erroBackup.textContent = e.message; restaurar.disabled = false; }
    } }, icon('archive', 18), 'Restaurar backup');
    const corpo = cartao({ titulo: 'Esqueci o PIN', sub: 'Escolha como voltar a usar o app', icone: 'key', voltar: sair, voltarTexto: 'Voltar para o PIN' },
      h('p', { class: 'small' }, 'Por segurança, o PIN não pode ser mostrado: ele é a chave que abre os dados criptografados.'),
      opcao({ icone: 'shield', titulo: 'Código de recuperação' },
        h('p', { class: 'small' }, 'Gestor com o código de 8 palavras: redefina o seu PIN sem apagar nada.'),
        h('button', { class: 'btn pri block', type: 'button', id: 'esqueci-codigo', onclick: () => abrirRecuperarPorCodigo({ ctl, onLogin, voltar: inicio }) }, icon('key', 18), 'Recuperar com o código de 8 palavras')),
      opcao({ icone: 'equipe', titulo: 'Pedir a um gestor' },
        h('p', { class: 'small' }, 'Os demais profissionais: peça a um gestor que entre e redefina o seu PIN em Configurações › Profissionais.')),
      opcao({ icone: 'archive', titulo: 'Restaurar um backup' },
        h('p', { class: 'small' }, 'É preciso a senha do backup (definida ao exportar); backups antigos pedem o PIN de um profissional da época. Sem a senha, o arquivo não abre.'),
        field('Arquivo de backup', file), senha, erroBackup, restaurar),
      opcao({ icone: 'alert', titulo: 'Apagar tudo deste aparelho', perigo: true },
        h('p', { class: 'small' }, 'Começa do zero. Isso não pode ser desfeito: os dados só voltam se você tiver um backup e a senha dele.'),
        h('button', { class: 'btn danger block', type: 'button', id: 'esqueci-apagar', onclick: () => ctl.mostrar(passoApagar()) }, icon('trash', 18), 'Apagar tudo…')));
    return { titulo: 'Esqueci o PIN', corpo, voltar: sair };
  }

  function passoApagar() {
    const conf = input({ placeholder: 'Digite APAGAR TUDO', maxlength: 20, 'aria-label': 'Confirmação para apagar', autocapitalize: 'characters' });
    const err = h('p', { class: 'err', role: 'alert' });
    const corpo = cartao({ titulo: 'Apagar tudo?', sub: 'Esta ação não pode ser desfeita', icone: 'alert', perigo: true, voltar: inicio, voltarTexto: 'Voltar' },
      aviso(h('b', null, 'Todos os dados deste aparelho serão apagados: '), 'agenda, clientes, caixa, profissionais e PINs. Só voltam se você tiver um backup e a senha dele.'),
      field('Para confirmar, digite APAGAR TUDO', conf), err,
      h('button', { class: 'btn danger block', type: 'button', onclick: async () => {
        try { await S.apagarTudo(conf.value); ctl.fechar({ historico: 'manter' }); location.hash = '#/setup'; location.reload(); } catch (e) { err.textContent = e.message; }
      } }, icon('trash', 18), 'Apagar todos os dados deste aparelho'));
    return { titulo: 'Apagar tudo?', corpo, voltar: inicio };
  }
  inicio();
}
