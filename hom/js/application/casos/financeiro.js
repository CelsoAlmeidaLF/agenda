// Casos de uso financeiros: caixa, fechamento, pagamento, anulação, contas correntes e relatórios (RN-17 a RN-36).
import { PAPEL, statusAposAnulacao, statusInicial } from '../../domain/status.js';
import { historicoFechamentos, comandaTotals, comissao, pctComissao, FORMAS, FORMAS_CAIXA, TIPOS_LANC_CAIXA, TIPOS_LANC_CLIENTE, TIPOS_LANC_PROF } from '../../domain/financeiro.js';
import { isData, isMes, isCentavos, isPositivo } from '../../domain/validacao.js';
import { motivoProblem } from '../../domain/cadastros.js';
import { planejarEstorno, estornadoDoFechamento } from '../../domain/estorno.js';
import { clip } from '../../shared/texto.js';
import { money } from '../../shared/money.js';
import { Denied, NeedCaixa, CaixaFechado, ComandasAbertas } from '../erros.js';

export function casosFinanceiro(ctx, d) {
  const R = ctx.cofre;
  const { need, audit, lanc, uid, agoraISO, est } = ctx;
  const exigeData = (data) => { if (!isData(data)) throw new Error('Data inválida.'); };
  // RN-70: dia com caixa fechado não recebe lançamento, pagamento nem fechamento de comanda.
  const exigeDiaAberto = (data) => { if (d.caixaFechado(data)) throw new CaixaFechado(data); };
  // B-10: motivo de um fechamento antigo, lido da auditoria ("Fechou o caixa" do dia, com "motivo: ..." e hora a até 5 s do registro).
  const semearMotivos = (data, lista) => {
    const fechou = R.all('audit').filter((a) => a.acao === 'Fechou o caixa' && a.alvo === data);
    return lista.map((x) => {
      if (x.motivo) return x;
      const a = fechou.find((y) => Math.abs(new Date(y.em) - new Date(x.em)) <= 5000 && /motivo: /.test(y.detalhe || ''));
      const m = a && /motivo: (.*?)(?:, \d+ comanda\(s\) aberta\(s\))?$/.exec(a.detalhe);
      return m ? { ...x, motivo: m[1] } : x;
    });
  };
  const comandasAbertasDoDia = (data) => R.all('comanda').filter((c) => c.data === data && c.status === 'aberta' && d.cobraveis(d.itensDaComanda(c.id)).length > 0)
    .map((c) => ({ comandaId: c.id, cliente: d.nomeCliente(c), itens: d.cobraveis(d.itensDaComanda(c.id)).length }));
  const formaCaixa = (f, padrao) => { const v = f || padrao; if (!FORMAS_CAIXA.includes(v)) throw new Error('Forma de pagamento inválida.'); return v; };

  const api = {
    // ---------- Caixa (RN-33 a RN-36) ----------
    caixaAberto: (data) => d.caixaAberto(data),
    async abrirCaixa(data, inicial) {
      need('caixa.abrir', {}, 'Você não tem permissão para abrir o caixa.');
      exigeData(data);
      if (d.caixaDia(data)) throw new Error('O caixa deste dia já está aberto.');
      if (!isCentavos(inicial)) throw new Error('Valor inicial inválido.');
      await R.commit([{ put: 'cx', obj: { id: data, data, inicial, abertoPor: R.userId(), em: agoraISO(), fechado: null } }, audit('Abriu o caixa', data, money(inicial))]);
    },
    async lancarCaixa({ data, tipo, valor, forma, desc }) {
      need('caixa.lancar');
      exigeData(data);
      if (!TIPOS_LANC_CAIXA.includes(tipo)) throw new Error('Tipo de lançamento inválido.');
      if (!isPositivo(valor)) throw new Error('Informe um valor maior que zero.');
      const f = formaCaixa(forma, 'dinheiro');
      exigeDiaAberto(data);
      if (!d.caixaAberto(data)) throw new NeedCaixa(data);
      const v = tipo === 'saida' ? -valor : valor;
      await R.commit([lanc({ conta: 'caixa', data, cat: tipo === 'saida' ? 'Saída' : 'Entrada', valor: v, forma: f, desc: clip(desc, 120) }), audit(`Lançou ${tipo} no caixa`, clip(desc, 60), money(valor))]);
    },

    // ---------- Fechamento do caixa do dia (RN-70) ----------
    // Esperado em dinheiro = inicial + entradas - saídas em dinheiro; Pix, débito e crédito = líquido do dia. O usuário informa o
    // dinheiro contado; a diferença pede motivo. Fechado, o dia trava até um gestor reabrir (com motivo, na auditoria).
    previaFechamentoCaixa(data) {
      need('caixa.ver', {}, 'Você não tem permissão para ver o caixa.');
      exigeData(data);
      return { ...d.resumoCaixa(data), aberto: !!d.caixaDia(data), fechado: d.caixaDia(data)?.fechado || null, comandasAbertas: comandasAbertasDoDia(data) };
    },
    async fecharCaixa({ data, contado, motivo, confirmarComandasAbertas = false }) {
      need('caixa.fechar', {}, 'Você não tem permissão para fechar o caixa.');
      exigeData(data);
      if (data > ctx.hoje()) throw new Error('Não dá para fechar o caixa de um dia que ainda não chegou.');
      if (!est().usaCaixa) throw new Error('O fechamento de caixa está desligado. Ligue em Configurações › Agenda e caixa.');
      const cx = d.caixaDia(data);
      if (!cx) throw new Error('Abra o caixa deste dia antes de fechá-lo.');
      if (cx.fechado) throw new Error('O caixa deste dia já está fechado.');
      if (!isCentavos(contado)) throw new Error('Informe o dinheiro contado (pode ser R$ 0,00).');
      const r = d.resumoCaixa(data);
      const diferenca = contado - r.esperado.dinheiro;
      if (diferenca !== 0) { const p = motivoProblem(motivo, 'o motivo da diferença'); if (p) throw new Error(p); }
      const abertas = comandasAbertasDoDia(data);
      if (abertas.length && !confirmarComandasAbertas) throw new ComandasAbertas(data, abertas);
      const fechado = { por: R.userId(), em: agoraISO(), contado, esperado: r.esperado, entradas: r.entradas, saidas: r.saidas, diferenca, motivo: diferenca !== 0 ? clip(motivo, 200) : '', comandasAbertas: abertas.length };
      // B-07: cada fechamento do dia fica no histórico (`fechamentos`), para o motivo não se perder ao reabrir e fechar de novo.
      const registro = { por: fechado.por, em: fechado.em, contado, diferenca, motivo: fechado.motivo };
      // B-10: caixa gravado pela 1.9.0 não tem `fechamentos`; semeia com o que o relatório já reconstrói (e o motivo, se a auditoria o guardou).
      const anteriores = cx.fechamentos || semearMotivos(data, historicoFechamentos(cx));
      await R.commit([{ put: 'cx', obj: { ...cx, fechado, fechamentos: [...anteriores, registro] } }, audit('Fechou o caixa', data, `esperado em dinheiro ${money(r.esperado.dinheiro)}, contado ${money(contado)}, diferença ${money(diferenca)}${fechado.motivo ? `, motivo: ${fechado.motivo}` : ''}${abertas.length ? `, ${abertas.length} comanda(s) aberta(s)` : ''}`)]);
      return fechado;
    },
    async reabrirCaixa(data, motivo) {
      need('caixa.reabrir', {}, 'Só um gestor pode reabrir um caixa fechado.');
      exigeData(data);
      const cx = d.caixaDia(data);
      if (!cx?.fechado) throw new Error('O caixa deste dia não está fechado.');
      const p = motivoProblem(motivo, 'o motivo da reabertura');
      if (p) throw new Error(p);
      const reabertura = { por: R.userId(), em: agoraISO(), motivo: clip(motivo, 200), fechadoPor: cx.fechado.por, fechadoEm: cx.fechado.em, contado: cx.fechado.contado, diferenca: cx.fechado.diferenca,
        // B-14: o motivo do fechamento que está sendo desfeito segue com a reabertura; sem isso, o dia gravado pela 1.9.0 (motivo só em `fechado`) o perdia.
        fechadoMotivo: cx.fechado.motivo || '' };
      await R.commit([{ put: 'cx', obj: { ...cx, fechado: null, reaberturas: [...(cx.reaberturas || []), reabertura] } }, audit('Reabriu o caixa', data, `${clip(motivo, 120)} (fechamento anterior: contado ${money(cx.fechado.contado)}, diferença ${money(cx.fechado.diferenca)}${cx.fechado.motivo ? `, motivo: ${clip(cx.fechado.motivo, 80)}` : ''})`)]);
    },
    // Dados do relatório do fechamento para a tela (imprimir ou salvar em PDF pelo navegador).
    relatorioFechamentoCaixa(data) {
      need('caixa.ver', {}, 'Você não tem permissão para ver o caixa.');
      exigeData(data);
      const cx = d.caixaDia(data);
      if (!cx) throw new Error('Não há caixa aberto neste dia.');
      const r = d.resumoCaixa(data);
      return {
        data, estabelecimento: est().nome, cnpj: est().cnpj, abertura: { por: ctx.nomeProf(cx.abertoPor), em: cx.em, inicial: cx.inicial },
        fechado: cx.fechado ? { ...cx.fechado, porNome: ctx.nomeProf(cx.fechado.por) } : null,
        fechamentos: historicoFechamentos(cx).map((x) => ({ ...x, porNome: ctx.nomeProf(x.por) })),
        reaberturas: (cx.reaberturas || []).map((x) => ({ ...x, porNome: ctx.nomeProf(x.por), fechadoPorNome: ctx.nomeProf(x.fechadoPor) })),
        resumo: r, lancamentos: [...d.lancsCaixaDia(data)].reverse().map((l) => ({ ...l, autorNome: ctx.nomeProf(l.autor) })),
        geradoEm: agoraISO(),
      };
    },

    // ---------- Fechamento e pagamento ----------
    previaFechamento(comandaId) {
      return d.cobraveis(d.itensDaComanda(comandaId)).map((i) => ({ itemId: i.id, tipo: i.tipo || 'servico', prodId: i.prodId || null, nome: i.tipo === 'produto' ? `${i.qtd}× ${i.nome}` : i.nome, profId: i.profId, preco: i.preco, desconto: 0 }));
    },
    async fechar(comandaId, { linhas, gorjeta, data, pagamentos, semPagamento }) {
      const comanda = R.get('comanda', comandaId);
      if (!comanda || comanda.status !== 'aberta') throw new Error('Esta comanda não está aberta.');
      const itens = d.cobraveis(d.itensDaComanda(comandaId));
      if (!itens.length) throw new Error('A comanda não tem itens para fechar.');
      const soProprios = itens.every((i) => i.profId === R.userId());
      need('comanda.fechar', { soProprios }, 'Você não tem permissão para fechar esta comanda.');
      exigeData(data);
      exigeDiaAberto(data);
      const e = est();
      const ls = itens.map((it) => {
        const l = (linhas || []).find((x) => x.itemId === it.id) || { preco: it.preco, desconto: 0 };
        if (l.preco !== it.preco && !ctx.can('preco.editar')) throw new Denied('Você não tem permissão para alterar preços.');
        if (!isCentavos(l.preco)) throw new Error(`Preço inválido em ${it.nome}.`);
        const desconto = l.desconto || 0;
        if (!(isCentavos(desconto) && desconto <= l.preco)) throw new Error(`O desconto de ${it.nome} não pode ser maior que o preço.`);
        const prof = R.get('prof', it.profId);
        const produto = it.tipo === 'produto';
        const linha = { itemId: it.id, tipo: it.tipo || 'servico', prodId: it.prodId || null, qtd: it.qtd || 1, nome: produto ? `${it.qtd}× ${it.nome}` : it.nome, profId: it.profId, preco: l.preco, desconto };
        linha.pct = pctComissao(it, prof, produto ? R.get('prod', it.prodId) : null);
        linha.comissao = comissao(linha, linha.pct);
        return linha;
      });
      let g = null;
      if (gorjeta && gorjeta.valor) {
        if (!isPositivo(gorjeta.valor)) throw new Error('Valor da gorjeta inválido.');
        if (!itens.some((i) => i.profId === gorjeta.profId)) throw new Error('A gorjeta precisa ir para um profissional desta comanda.');
        g = { profId: gorjeta.profId, valor: gorjeta.valor };
      }
      const t = comandaTotals(ls, g?.valor || 0);
      const pags = (pagamentos || []).filter((p) => p.valor);
      for (const p of pags) {
        if (!FORMAS[p.forma]) throw new Error('Forma de pagamento inválida.');
        if (!isPositivo(p.valor)) throw new Error('Valor de pagamento inválido.');
      }
      const pago = pags.reduce((s, p) => s + p.valor, 0);
      // "Sem pagamento" aceita um pagamento parcial: o que foi pago entra no caixa e só o resto vira débito do cliente (RN-23).
      if (pago > t.total) throw new Error(`O pagamento passou ${money(pago - t.total)} do total.`);
      if (!semPagamento && pago < t.total) throw new Error(`Faltam ${money(t.total - pago)} para fechar o pagamento.`);
      if (semPagamento && pago === t.total) throw new Error('O valor já está completo. Use Confirmar pagamento.');
      const pendente = t.total - pago;
      const usaCreditoCli = pags.filter((p) => p.forma === 'credito_cliente').reduce((s, p) => s + p.valor, 0);
      if (usaCreditoCli) {
        if (!comanda.cliId) throw new Error('Cliente avulso não tem crédito.');
        if (usaCreditoCli > d.saldo('cli:' + comanda.cliId)) throw new Error(`O crédito do cliente é ${money(Math.max(0, d.saldo('cli:' + comanda.cliId)))}.`);
      }
      if (semPagamento && !comanda.cliId) throw new Error('Cliente avulso precisa pagar no fechamento.');
      const precisaCaixa = pags.some((p) => p.forma !== 'credito_cliente');
      if (precisaCaixa && !d.caixaAberto(data)) throw new NeedCaixa(data);

      const seq = (e.seqFech || 0) + 1;
      const nomeCli = d.nomeCliente(comanda);
      const fech = { id: uid(), numero: seq, comandaId, cliId: comanda.cliId, avulso: comanda.avulso, data, linhas: ls, gorjeta: g, bruto: t.bruto, desconto: t.desc, total: t.total, pagamentos: pags.map((p) => ({ forma: p.forma, valor: p.valor })), pendente, autor: R.userId(), em: agoraISO(), anulado: null };
      const numero = String(seq).padStart(6, '0');
      const ops = [{ put: 'fech', obj: fech }, { put: 'est', obj: { ...e, seqFech: seq } }, { put: 'comanda', obj: { ...comanda, status: 'fechada', fechId: fech.id } }];
      for (const it of itens) ops.push({ put: 'item', obj: { ...it, status: PAPEL.PAGO, preco: ls.find((l) => l.itemId === it.id).preco } });
      for (const p of fech.pagamentos) {
        if (p.forma === 'credito_cliente') ops.push(lanc({ conta: 'cli:' + comanda.cliId, data, cat: 'Pagamento com crédito do cliente', valor: -p.valor, forma: p.forma, desc: `Fechamento nº ${numero}`, origem: fech.id }));
        else ops.push(lanc({ conta: 'caixa', data, cat: 'Fechamento', valor: p.valor, forma: p.forma, desc: `Fechamento nº ${numero} · ${nomeCli}`, origem: fech.id }));
      }
      if (pendente) ops.push(lanc({ conta: 'cli:' + comanda.cliId, data, cat: 'Fechamento pendente', valor: -pendente, desc: `Fechamento nº ${numero}`, origem: fech.id }));
      for (const l of ls) if (l.comissao > 0) ops.push(lanc({ conta: 'prof:' + l.profId, data, cat: l.tipo === 'produto' ? 'Comissão de venda' : 'Comissão', valor: l.comissao, desc: `${l.nome} · Fechamento nº ${numero} · ${nomeCli}`, origem: fech.id }));
      if (g) ops.push(lanc({ conta: 'prof:' + g.profId, data, cat: 'Gorjeta', valor: g.valor, desc: `Fechamento nº ${numero} · ${nomeCli}`, origem: fech.id }));
      ops.push(audit('Fechou comanda', `Fechamento nº ${numero}`, `${nomeCli} · ${money(t.total)}${pendente ? ` · pendente ${money(pendente)}` : ''}`));
      await R.commit(ops);
      return fech;
    },

    // ---------- Estorno parcial (RN-71) ----------
    // Por item ou por valor, com motivo, devolvendo pela forma escolhida e com o gestor decidindo a comissão (integral, proporcional
    // ou nenhuma). Sai no caixa do dia do ESTORNO (hoje), com referência ao fechamento original; se hoje está fechado, é bloqueado.
    previaEstorno(fechId, dados) {
      need('comanda.anular', {}, 'Você não tem permissão para estornar fechamentos.');
      return planejarEstorno(R.get('fech', fechId), dados);
    },
    async estornarFechamento(fechId, { modo, itens, valor, forma, motivo, comissao }) {
      need('comanda.anular', {}, 'Você não tem permissão para estornar fechamentos.');
      const f = R.get('fech', fechId);
      if (!f) throw new Error('Fechamento não encontrado.');
      const mot = motivoProblem(motivo, 'o motivo do estorno');
      if (mot) throw new Error(mot);
      if (!FORMAS[forma]) throw new Error('Escolha como o valor será devolvido.');
      if (forma === 'credito_cliente' && !f.cliId) throw new Error('Cliente avulso não tem conta para receber crédito. Devolva por outra forma.');
      const hoje = ctx.hoje();
      exigeDiaAberto(hoje);
      const plano = planejarEstorno(f, { modo, itens, valor, comissao });
      if (forma !== 'credito_cliente' && !d.caixaAberto(hoje)) throw new NeedCaixa(hoje);
      const numero = String(f.numero).padStart(6, '0');
      const ref = `Estorno do fechamento nº ${numero}`;
      const estorno = { id: uid(), data: hoje, em: agoraISO(), valor: plano.valor, forma, motivo: clip(motivo, 200), por: R.userId(), modo, itens: plano.itens, comissaoModo: plano.comissaoModo, comissoes: plano.comissoes };
      const nomeCli = d.nomeCliente(f);
      const ops = [{ put: 'fech', obj: { ...f, estornos: [...(f.estornos || []), estorno] } }];
      if (forma === 'credito_cliente') ops.push(lanc({ conta: 'cli:' + f.cliId, data: hoje, cat: 'Estorno em crédito', valor: plano.valor, forma, desc: `${ref} · ${estorno.motivo}`, origem: fechId, estornoId: estorno.id }));
      else ops.push(lanc({ conta: 'caixa', data: hoje, cat: 'Estorno', valor: -plano.valor, forma, desc: `${ref} · ${nomeCli} · ${estorno.motivo}`, origem: fechId, estornoId: estorno.id }));
      for (const c of plano.comissoes) ops.push(lanc({ conta: 'prof:' + c.profId, data: hoje, cat: 'Estorno de comissão', valor: -c.valor, desc: `${ref} · ${nomeCli}`, origem: fechId, estornoId: estorno.id }));
      ops.push(audit('Estornou fechamento', ref, `${money(plano.valor)} por ${FORMAS[forma]} · ${nomeCli} · comissão ${comissao} (${money(plano.comissoes.reduce((s, c) => s + c.valor, 0))}) · ${estorno.motivo}`));
      await R.commit(ops);
      return estorno;
    },

    async anularFechamento(fechId) {
      need('comanda.anular', {}, 'Você não tem permissão para anular fechamentos.');
      const f = R.get('fech', fechId);
      if (!f || f.anulado) throw new Error('Este fechamento já foi anulado.');
      const numero = String(f.numero).padStart(6, '0');
      const origem = R.all('lanc').filter((x) => x.origem === fechId);
      const hoje = ctx.hoje();
      if ((f.estornos || []).length) throw new Error('Este fechamento já teve estorno parcial. A anulação total só vale para fechamento sem estornos: faça um novo estorno com o valor que falta.');
      exigeDiaAberto(hoje);
      if (origem.some((l) => l.conta === 'caixa') && !d.caixaAberto(hoje)) throw new NeedCaixa(hoje);
      const ops = [{ put: 'fech', obj: { ...f, anulado: { por: R.userId(), em: agoraISO() } } }];
      const c = R.get('comanda', f.comandaId);
      if (c) ops.push({ put: 'comanda', obj: { ...c, status: 'aberta', fechId: null } });
      const volta = statusAposAnulacao(d.statusLista(), statusInicial(est()));
      for (const l of f.linhas) { const it = R.get('item', l.itemId); if (it) ops.push({ put: 'item', obj: { ...it, status: volta } }); }
      for (const l of origem) ops.push(lanc({ conta: l.conta, data: hoje, cat: 'Estorno', valor: -l.valor, forma: l.forma, desc: `Anulação do fechamento nº ${numero}`, origem: fechId }));
      ops.push(audit('Anulou fechamento', `Fechamento nº ${numero}`, money(f.total)));
      await R.commit(ops);
    },

    // ---------- Contas correntes ----------
    async lancarCliente(cliId, { tipo, valor, forma, desc, data = ctx.hoje() }) {
      need('cliente.lancar');
      const c = R.get('cli', cliId);
      if (!c) throw new Error('Cliente não encontrado.');
      if (!TIPOS_LANC_CLIENTE.includes(tipo)) throw new Error('Tipo de lançamento inválido.');
      if (!isPositivo(valor)) throw new Error('Informe um valor maior que zero.');
      exigeData(data);
      exigeDiaAberto(data);
      const ops = [];
      if (tipo === 'credito') {
        const recebeu = forma && forma !== 'nenhuma';
        if (recebeu) {
          const f = formaCaixa(forma);
          if (!d.caixaAberto(data)) throw new NeedCaixa(data);
          ops.push(lanc({ conta: 'caixa', data, cat: 'Crédito de cliente', valor, forma: f, desc: `${clip(desc, 80) || 'Crédito'} · ${c.nome}` }));
        }
        ops.push(lanc({ conta: 'cli:' + cliId, data, cat: 'Crédito', valor, forma: recebeu ? forma : null, desc: clip(desc, 120) }));
      } else {
        ops.push(lanc({ conta: 'cli:' + cliId, data, cat: 'Débito', valor: -valor, desc: clip(desc, 120) }));
      }
      ops.push(audit(`Lançou ${tipo} na conta do cliente`, c.nome, money(valor)));
      await R.commit(ops);
    },
    async lancarProfissional(profId, { tipo, valor, forma, desc, data = ctx.hoje() }) {
      const cat = TIPOS_LANC_PROF[tipo];
      if (!cat) throw new Error('Tipo de lançamento inválido.');
      if (tipo === 'recibo') need('equipe.recibo'); else need('equipe.lancar');
      const p = R.get('prof', profId);
      if (!p) throw new Error('Profissional não encontrado.');
      if (!isPositivo(valor)) throw new Error('Informe um valor maior que zero.');
      exigeData(data);
      exigeDiaAberto(data);
      const sai = tipo === 'recibo' || tipo === 'adiantamento';
      const ops = [];
      let f = null;
      if (sai) {
        f = formaCaixa(forma, 'dinheiro');
        if (!d.caixaAberto(data)) throw new NeedCaixa(data);
        ops.push(lanc({ conta: 'caixa', data, cat: tipo === 'recibo' ? 'Recibo de profissional' : 'Adiantamento', valor: -valor, forma: f, desc: p.nome }));
      }
      ops.push(lanc({ conta: 'prof:' + profId, data, cat, valor: (sai || tipo === 'debito') ? -valor : valor, forma: f, desc: clip(desc, 120) }));
      ops.push(audit(`Lançou ${cat.toLowerCase()} para profissional`, p.nome, money(valor)));
      await R.commit(ops);
    },

    // ---------- Relatórios ----------
    relatorioMes(ym) {
      need('relatorios');
      if (!isMes(ym)) throw new Error('Mês inválido.');
      const validos = R.all('fech').filter((f) => !f.anulado);
      const fs = validos.filter((f) => f.data.startsWith(ym));
      // Estornos (RN-71) abatem o faturamento do mês do fechamento e a comissão devolvida abate a comissão do profissional.
      const liquidoDe = (f) => Math.max(0, f.total - (f.gorjeta?.valor || 0) - Math.min(estornadoDoFechamento(f), f.total - (f.gorjeta?.valor || 0)));
      const fat = fs.reduce((s, f) => s + liquidoDe(f), 0);
      const estornado = fs.reduce((s, f) => s + estornadoDoFechamento(f), 0);
      const linhas = fs.flatMap((f) => f.linhas);
      // RN-60: atendimentos contam só serviços; produtos somam as quantidades vendidas.
      const porProf = new Map(), porSrv = new Map(), porProd = new Map(), porForma = new Map(), cli = new Set();
      for (const l of linhas) {
        const a = porProf.get(l.profId) || { fat: 0, com: 0, n: 0 }; a.fat += l.preco - l.desconto; a.com += l.comissao; if (l.tipo !== 'produto') a.n++; porProf.set(l.profId, a);
        if (l.tipo === 'produto') { const k = l.prodId || l.nome; const c = porProd.get(k) || { nome: R.get('prod', l.prodId)?.nome || l.nome.replace(/^\d+× /, ''), n: 0, fat: 0 }; c.n += l.qtd || 1; c.fat += l.preco - l.desconto; porProd.set(k, c); }
        else { const b = porSrv.get(l.nome) || { n: 0, fat: 0 }; b.n++; b.fat += l.preco - l.desconto; porSrv.set(l.nome, b); }
      }
      for (const f of fs) for (const e of f.estornos || []) for (const c of e.comissoes || []) { const a = porProf.get(c.profId); if (a) a.com -= c.valor; }
      for (const f of fs) { for (const p of f.pagamentos) porForma.set(p.forma, (porForma.get(p.forma) || 0) + p.valor); if (f.cliId) cli.add(f.cliId); }
      const meses = [];
      const [y, m] = ym.split('-').map(Number);
      for (let k = 5; k >= 0; k--) {
        const dt = new Date(y, m - 1 - k, 1);
        const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
        const v = validos.filter((f) => f.data.startsWith(key)).reduce((s, f) => s + liquidoDe(f), 0);
        meses.push({ key, label: dt.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', ''), v });
      }
      const novos = R.all('cli').filter((c) => c.ativo !== false && (c.criadoEm || '').startsWith(ym)).length;
      const prodLinhas = linhas.filter((l) => l.tipo === 'produto');
      return { fat, n: linhas.length - prodLinhas.length, nProd: prodLinhas.reduce((s, l) => s + (l.qtd || 1), 0), fatProd: [...porProd.values()].reduce((s, x) => s + x.fat, 0), porProd: [...porProd.values()].sort((a, b) => b.n - a.n || b.fat - a.fat), ticket: fs.length ? Math.round(fat / fs.length) : 0, com: [...porProf.values()].reduce((s, a) => s + a.com, 0), estornado, porProf, porSrv: [...porSrv.entries()].sort((a, b) => b[1].n - a[1].n), porForma, clientes: cli.size, novos, meses };
    },
  };
  for (const k of ['abrirCaixa', 'lancarCaixa', 'fecharCaixa', 'reabrirCaixa', 'fechar', 'estornarFechamento', 'anularFechamento', 'lancarCliente', 'lancarProfissional']) api[k] = ctx.serializar(api[k]);
  return api;
}
