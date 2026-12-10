// Fluxos de PIN em tela cheia que envolvem mais de uma etapa ou o Android: trocar o próprio PIN e ativar a biometria.
// Mesmo padrão da tela de login: 6 pontos e teclado numérico na tela, nunca o teclado do celular (pin-tela.js).
import { h, icon } from '../base.js';
import { toast } from '../kit.js';
import { cartao, aviso } from '../cartao-tela.js';
import { abrirFluxo, etapaPin, etapaPinNovo } from '../pin-tela.js';

// Código que o adaptador de biometria devolve quando o aparelho só entrega a chave por passkey do Gerenciador de senhas (ADR-011).
const SEM_PRF_NO_APARELHO = 'sem-prf-no-aparelho';

/** Meu PIN: confirma o atual, escolhe o novo (escolher e repetir) e troca. Resolve true se trocou. */
export function trocarMeuPinTela(S, { abriu, aoConcluir } = {}) {
  return abrirFluxo({ abriu }, (ctl, concluir) => {
    let atual = '';
    ctl.aoFechar(() => { atual = ''; });
    const sair = () => ctl.fechar();
    const passoAtual = () => etapaPin({ titulo: 'Trocar o PIN', sub: 'Primeiro, confirme o PIN atual.', icone: 'lock', passo: 'Passo 1 de 2', rotulo: 'Digite o PIN atual', voltar: sair,
      aoPin: async (pin) => {
        try { await S.conferirPin(pin); } catch (e) { return e.message; }
        atual = pin; ctl.mostrar(passoNovo());
      } });
    const passoNovo = () => etapaPinNovo({ titulo: 'Escolha o PIN novo', sub: 'Seis números, sem sequências.', icone: 'lock', passo: 'Passo 2 de 2', rotulo1: 'Escolha o PIN novo', rotulo2: 'Repita o PIN novo',
      voltar: () => { atual = ''; ctl.mostrar(passoAtual()); },
      aoPinNovo: async (novo) => {
        try { await S.trocarMeuPin(atual, novo); } catch (e) { return e.message; }
        concluir();
      } });
    ctl.mostrar(passoAtual());
  }).then((ok) => { if (ok) { toast('PIN alterado', true); aoConcluir?.(); } return ok; });
}

/**
 * Ativar a biometria: PIN no teclado da tela > explicação do que vai aparecer > pedido da digital ou do rosto do aparelho.
 * Se o aparelho só entregar a chave por passkey do Gerenciador de senhas, a pessoa escolhe, com o texto claro, usar isso ou ficar só com o PIN.
 * Resolve true se ativou.
 */
export function ativarBiometriaTela(S, { abriu, aoConcluir } = {}) {
  return abrirFluxo({ abriu }, (ctl, concluir) => {
    let pin = '', ocupado = false;
    ctl.aoFechar(() => { pin = ''; });
    const sair = () => { if (!ocupado) ctl.fechar(); };   // com o pedido do aparelho aberto, Esc e Voltar não fecham: o cadastro terminaria sem tela
    const aoPassoPin = () => { if (!ocupado) { pin = ''; ctl.mostrar(passoPin()); } };
    const passoPin = () => etapaPin({ titulo: 'Ativar a biometria', sub: 'Confirme com o PIN antes de cadastrar a digital ou o rosto.', icone: 'fingerprint', passo: 'Passo 1 de 2', voltar: sair,
      aoPin: async (p) => {
        try { await S.conferirPin(p); } catch (e) { return e.message; }
        pin = p; ctl.mostrar(passoBio());
      } });

    // Roda o cadastro com um dos modos. `erro`: elemento de mensagem; `botoes`: desligados enquanto o aparelho pede a biometria.
    const tentar = async (modo, erro, botoes) => {
      erro.textContent = ''; ocupado = true; botoes.forEach((b) => { b.disabled = true; });
      try { await S.ativarBiometria(pin, { modo }); ocupado = false; concluir(); }
      catch (e) {
        ocupado = false;
        if (e?.codigo === SEM_PRF_NO_APARELHO) { ctl.mostrar(passoPasskey()); return; }
        erro.textContent = e?.message || 'Não foi possível ativar a biometria.';
        botoes.forEach((b) => { b.disabled = false; });
      }
    };

    const passoBio = () => {
      const erro = h('p', { class: 'err', role: 'alert', id: 'bio-erro' });
      const ir = h('button', { class: 'btn pri block with-ic', type: 'button', id: 'bio-continuar', onclick: () => tentar('aparelho', erro, [ir]) }, icon('fingerprint', 20), 'Continuar');
      const corpo = cartao({ titulo: 'Ative a biometria', sub: 'Só a digital ou o rosto deste aparelho', icone: 'fingerprint', passo: 'Passo 2 de 2', voltar: aoPassoPin },
        h('p', { id: 'bio-explica' }, 'Ao tocar em Continuar, o aparelho vai pedir a sua digital, o seu rosto ou o bloqueio de tela. O app não abre outro aplicativo.'),
        h('p', { class: 'small muted' }, 'A biometria fica só neste aparelho e o PIN continua valendo. Se o Android mostrar uma janela para salvar uma chave de acesso, toque em Cancelar e siga só com o PIN.'),
        erro, ir);
      return { titulo: 'Ative a biometria', voltar: aoPassoPin, corpo };
    };

    const passoPasskey = () => {
      const erro = h('p', { class: 'err', role: 'alert', id: 'bio-erro' });
      const usar = h('button', { class: 'btn pri block with-ic', type: 'button', id: 'bio-passkey', onclick: () => tentar('passkey', erro, [usar, so]) }, icon('key', 20), 'Usar o Gerenciador de senhas');
      const so = h('button', { class: 'btn block', type: 'button', id: 'bio-so-pin', onclick: sair }, 'Continuar só com o PIN');
      const corpo = cartao({ titulo: 'O Android pede mais um passo', sub: 'A biometria só funciona aqui com uma chave de acesso', icone: 'alert', passo: 'Passo 2 de 2' },
        aviso(h('b', null, 'O que vai aparecer: '), 'uma janela do Android perguntando onde salvar uma chave de acesso (passkey), no Gerenciador de senhas do Google ou no que você escolheu como padrão no aparelho. Depois, o pedido da digital ou do rosto.'),
        h('p', { class: 'small' }, 'Só a chave de acesso é guardada lá. Os dados da agenda e o seu PIN continuam apenas neste aparelho. Se preferir, fique só com o PIN.'),
        erro, usar, so);
      return { titulo: 'O Android pede mais um passo', voltar: sair, corpo };
    };

    ctl.mostrar(passoPin());
  }).then((ok) => { if (ok) { toast('Biometria ativada. Na próxima entrada, é só tocar na digital.', true); aoConcluir?.(); } return ok; });
}
