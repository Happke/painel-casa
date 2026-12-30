// Contas do painel. Tudo em centavos (números inteiros), para não haver erro de arredondamento.
// Este arquivo não conhece tela, senha nem internet: só recebe dados e devolve resultados.

export const DIA_MS = 86400000;
const doisDig = (n) => String(n).padStart(2, '0');
const paraMs = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
const deMs = (ms) => { const d = new Date(ms); return `${d.getUTCFullYear()}-${doisDig(d.getUTCMonth() + 1)}-${doisDig(d.getUTCDate())}`; };
export const somaDias = (iso, n) => deMs(paraMs(iso) + n * DIA_MS);
export const difDias = (a, b) => Math.round((paraMs(b) - paraMs(a)) / DIA_MS);
export const diaSemana = (iso) => new Date(paraMs(iso)).getUTCDay();
export const hojeLocal = (d = new Date()) => `${d.getFullYear()}-${doisDig(d.getMonth() + 1)}-${doisDig(d.getDate())}`;
export function dataValida(iso) { return /^\d{4}-\d{2}-\d{2}$/.test(iso || '') && deMs(paraMs(iso)) === iso; }

const ultimoDia = (ano, mes) => new Date(Date.UTC(ano, mes, 0)).getUTCDate(); // mes de 1 a 12
const isoDe = (ano, mes, dia) => `${ano}-${doisDig(mes)}-${doisDig(Math.min(dia, ultimoDia(ano, mes)))}`;
const mesSeguinte = (ano, mes) => (mes === 12 ? [ano + 1, 1] : [ano, mes + 1]);

/** Ciclo mensal que contém a data. diaInicio vai de 1 a 28. */
export function cicloDe(diaInicio, data) {
  let ano = +data.slice(0, 4), mes = +data.slice(5, 7);
  if (+data.slice(8, 10) < diaInicio) { mes--; if (mes === 0) { mes = 12; ano--; } }
  const ini = isoDe(ano, mes, diaInicio);
  const [a2, m2] = mesSeguinte(ano, mes);
  const fim = somaDias(isoDe(a2, m2, diaInicio), -1);
  return { ini, fim, n: difDias(ini, fim) + 1 };
}
export function diasDoCiclo(c) { return Array.from({ length: c.n }, (_, i) => somaDias(c.ini, i)); }

/** Lê valores digitados à brasileira: 1.234,56 · 1234,5 · R$ 80 · -15,00. Devolve centavos ou null. */
export function lerValor(txt) {
  let s = String(txt ?? '').replace(/R\$/i, '').replace(/[\s\u00a0]/g, '').replace(/[−–]/g, '-');
  if (!/^-?[\d.,]+$/.test(s) || !/\d/.test(s)) return null;
  if (s.includes(',')) {
    if (!/^-?(\d+|\d{1,3}(\.\d{3})+)?,\d{0,2}$/.test(s)) return null;
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  else if (!/^-?\d+(\.\d{1,2})?$/.test(s)) return null;
  const n = Math.round(Number(s) * 100);
  return Number.isSafeInteger(n) ? (n === 0 ? 0 : n) : null;
}
const fmt = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const reais = (c) => fmt.format((c || 0) / 100).replace(/\u00a0/g, ' ');

const vivos = (dados, tipo) => Object.values(dados.itens).filter((i) => i.k === tipo && !i.x);
export const lista = vivos;
export const config = (dados) => ({ inicios: { p1: 1, p2: 1, nos: 1 }, nomes: { p1: 'Pessoa 1', p2: 'Pessoa 2' }, divisaoP1: 100, tolerancia: 5, inicio: null, ...(dados.itens.config || {}) });

/** Parte de um valor que cabe à visão escolhida. As duas partes do casal sempre somam o valor inteiro. */
export function parteDe(valor, dono, visao, divisaoP1) {
  if (visao === 'nos') return valor;
  if (dono === visao) return valor;
  if (dono !== 'casal') return 0;
  const p1 = Math.round((valor * divisaoP1) / 100);
  return visao === 'p1' ? p1 : valor - p1;
}

/** Datas em que uma conta mensal (ou única) cai no intervalo. No máximo uma por mês do calendário. */
export function ocorrencias(item, ini, fim, diaPadrao, pagos = {}) {
  if (item.status && item.status !== 'ativa') return [];
  const vale = (d) => d >= ini && d <= fim && (!item.de || d >= item.de) && (!item.ate || d <= item.ate);
  const monta = (d) => { const chave = d.slice(0, 7); const real = pagos[chave]; return { data: d, chave, real: real ?? null, valor: real ?? item.valor }; };
  if (item.data) return vale(item.data) ? [monta(item.data)] : [];
  const dia = item.dia || diaPadrao;
  const saida = [];
  let ano = +ini.slice(0, 4), mes = +ini.slice(5, 7);
  for (;;) {
    const d = isoDe(ano, mes, dia);
    if (`${ano}-${doisDig(mes)}` > fim.slice(0, 7)) break;
    if (vale(d)) saida.push(monta(d));
    [ano, mes] = mesSeguinte(ano, mes);
  }
  return saida;
}

const passaFiltro = (dono, filtro) => filtro === 'tudo' || (filtro === 'casal' ? dono === 'casal' : dono !== 'casal');

/** Quais pessoas já usam o painel (têm algum gasto, conta ou receita própria). */
export function pessoasAtivas(dados) {
  const usa = (p) => Object.values(dados.itens).some((i) => !i.x && i.dono === p && ['receita', 'desconto', 'fixa', 'media', 'gasto', 'dia'].includes(i.k));
  const a = ['p1', 'p2'].filter(usa);
  return a.length ? a : ['p1'];
}

/** Um dia está concretizado quando cada pessoa da visão o fechou ou, já passado, lançou gasto nele.
 *  Hoje segue em aberto até ser fechado, porque ainda pode haver gasto. */
function diasConcretizados(dados, visao, hoje) {
  const pessoas = visao === 'nos' ? pessoasAtivas(dados) : [visao];
  const por = Object.fromEntries(pessoas.map((p) => [p, new Set()]));
  for (const i of Object.values(dados.itens)) {
    if (i.x || !(i.k === 'dia' || (i.k === 'gasto' && i.data < hoje))) continue;
    for (const p of pessoas) if (i.dono === p || i.dono === 'casal') por[p].add(i.data);
  }
  return (d) => pessoas.every((p) => por[p].has(d));
}

/** Média mensal por categoria e dono: base informada + ciclos já encerrados e inteiramente lançados. */
export function medias(dados, visao, ciclo, hoje) {
  const cfg = config(dados);
  const feito = diasConcretizados(dados, visao, hoje);
  const gastos = vivos(dados, 'gasto');
  const anteriores = [];
  if (cfg.inicio) {
    let c = cicloDe(cfg.inicios[visao], cfg.inicio);
    while (c.fim < ciclo.ini && c.fim < hoje && anteriores.length < 240) {
      if (diasDoCiclo(c).every(feito)) anteriores.push(c);
      c = cicloDe(cfg.inicios[visao], somaDias(c.fim, 1));
    }
  }
  const mapa = new Map();
  const pega = (cat, dono) => {
    const ch = `${dono}|${cat}`;
    if (!mapa.has(ch)) mapa.set(ch, { cat, dono, base: 0, meses: 0, real: 0 });
    return mapa.get(ch);
  };
  for (const m of vivos(dados, 'media')) { const e = pega(m.cat, m.dono); e.base += m.valor; e.meses = Math.max(e.meses, m.meses || 1); }
  for (const g of gastos) if (anteriores.some((c) => g.data >= c.ini && g.data <= c.fim)) pega(g.cat, g.dono).real += g.valor;
  const n = anteriores.length;
  return [...mapa.values()].map((e) => ({ cat: e.cat, dono: e.dono, ciclosReais: n, media: Math.round((e.base * e.meses + e.real) / Math.max(1, e.meses + n)) }));
}

export function cor(gasto, limite, tolerancia) {
  if (limite <= 0) return gasto > 0 ? 'vermelho' : gasto < 0 ? 'verde' : 'amarelo';
  const folga = (limite * tolerancia) / 100;
  return gasto > limite + folga ? 'vermelho' : gasto < limite - folga ? 'verde' : 'amarelo';
}

/** Resultado completo de uma visão (p1, p2 ou nos) no ciclo que contém dataRef. */
export function calcular(dados, { visao, dataRef, filtro = 'tudo', hoje }) {
  const cfg = config(dados);
  const ciclo = cicloDe(cfg.inicios[visao], dataRef);
  const parte = (v, dono) => parteDe(v, dono, visao, cfg.divisaoP1);
  const participa = (dono) => visao === 'nos' || dono === visao || dono === 'casal';
  const padrao = (dono) => cfg.inicios[dono === 'casal' ? 'nos' : dono] || 1;
  const pagos = {};
  for (const p of vivos(dados, 'pago')) (pagos[p.conta] ||= {})[p.mes] = p.valor;
  const abre = (tipo) => Object.entries(dados.itens).filter(([, i]) => i.k === tipo && !i.x && participa(i.dono)).flatMap(([id, i]) =>
    ocorrencias(i, ciclo.ini, ciclo.fim, padrao(i.dono), pagos[id]).map((o) => ({ ...o, item: i, parte: parte(o.valor, i.dono) })));
  const soma = (l) => l.reduce((t, o) => t + o.parte, 0);

  // Dinheiro que passa de um para o outro: despesa de quem paga, receita de quem recebe, nada no conjunto.
  const recebidas = visao === 'nos' ? [] : Object.entries(dados.itens).filter(([, i]) => i.k === 'fixa' && !i.x && i.transf && i.dono !== visao && i.dono !== 'casal')
    .flatMap(([id, i]) => ocorrencias(i, ciclo.ini, ciclo.fim, padrao(i.dono), pagos[id]).map((o) => ({ ...o, item: i, parte: o.valor })));
  const receitas = [...abre('receita'), ...recebidas], descontos = abre('desconto'), fixas = abre('fixa').filter((f) => !(visao === 'nos' && f.item.transf));
  const gastos = vivos(dados, 'gasto').filter((g) => participa(g.dono) && g.data >= ciclo.ini && g.data <= ciclo.fim)
    .map((g) => ({ item: g, data: g.data, parte: parte(g.valor, g.dono) }));
  const totReceita = soma(receitas), totDescontos = soma(descontos), totFixas = soma(fixas);
  const liquido = totReceita - totDescontos;
  const disponivel = liquido - totFixas; // o que sobra para os gastos variáveis

  const meds = medias(dados, visao, ciclo, hoje).filter((m) => participa(m.dono)).map((m) => ({ ...m, media: parte(m.media, m.dono) }));
  const mediaTotal = meds.reduce((t, m) => t + m.media, 0);
  const medsF = meds.filter((m) => passaFiltro(m.dono, filtro));
  const mediaF = medsF.reduce((t, m) => t + m.media, 0);
  // Com filtro, a parte do limite segue o peso daquele grupo na média.
  const disponivelF = filtro === 'tudo' ? disponivel : mediaTotal > 0 ? Math.round((disponivel * mediaF) / mediaTotal) : disponivel;

  const gastosF = gastos.filter((g) => passaFiltro(g.item.dono, filtro));
  const porDia = new Map();
  for (const g of gastosF) porDia.set(g.data, (porDia.get(g.data) || 0) + g.parte);
  const feito = diasConcretizados(dados, visao, hoje);
  const dias = diasDoCiclo(ciclo);
  const abertos = dias.filter((d) => !feito(d));
  const realF = soma(gastosF);
  const mediaDia = mediaF / ciclo.n;
  // Dia aberto com gasto parcial (hoje, por exemplo): vale o limite calculado antes dele.
  // Dias ainda vazios repartem o que restar depois desses gastos.
  const parciais = abertos.filter((d) => porDia.get(d));
  const gastoParcial = parciais.reduce((t, d) => t + porDia.get(d), 0);
  const limiteParcial = abertos.length ? (disponivelF - realF + gastoParcial) / abertos.length : 0;
  const vazios = abertos.length - parciais.length;
  const limiteVazio = vazios ? (disponivelF - realF) / vazios : limiteParcial;

  let gastoAntes = 0, feitosAntes = 0;
  const calendario = dias.map((d) => {
    const gasto = porDia.get(d) || 0;
    const contas = fixas.filter((f) => f.data === d);
    if (feito(d)) {
      const limite = (disponivelF - gastoAntes) / (ciclo.n - feitosAntes); // limite que valia naquele dia
      gastoAntes += gasto; feitosAntes++;
      return { data: d, concretizado: true, gasto, limite: Math.round(limite), cor: cor(gasto, limite, cfg.tolerancia), contas };
    }
    const previsto = Math.max(Math.round(mediaDia), gasto);
    const limiteAtual = gasto ? limiteParcial : limiteVazio;
    return { data: d, concretizado: false, gasto, previsto, limite: Math.round(limiteAtual), cor: cor(previsto, limiteAtual, cfg.tolerancia), contas, atrasadoLancar: d < hoje };
  });

  const previstoRestante = Math.round(calendario.filter((d) => !d.concretizado).reduce((t, d) => t + Math.max(mediaDia - d.gasto, 0), 0));
  const cats = new Map();
  const pegaCat = (c) => { if (!cats.has(c)) cats.set(c, { cat: c, media: 0, real: 0 }); return cats.get(c); };
  for (const m of medsF) pegaCat(m.cat).media += m.media;
  for (const g of gastosF) pegaCat(g.item.cat).real += g.parte;

  return {
    cfg, ciclo, receitas, descontos, fixas, gastos: gastosF, calendario,
    fixasF: fixas.filter((f) => passaFiltro(f.item.dono, filtro)),
    totais: {
      receita: totReceita, descontos: totDescontos, liquido, fixas: totFixas, disponivel, disponivelF,
      fixasPagas: soma(fixas.filter((f) => f.real !== null)),
      media: mediaF, mediaDia: Math.round(mediaDia), real: realF, previstoRestante,
      projecao: realF + previstoRestante, saldo: disponivelF - realF - previstoRestante,
      limiteHoje: calendario.find((d) => d.data === hoje && !d.concretizado)?.limite ?? Math.round(limiteVazio), gastoHoje: porDia.get(hoje) || 0, diasAbertos: abertos.length, diasFeitos: ciclo.n - abertos.length,
    },
    categorias: [...cats.values()].sort((a, b) => Math.max(b.media, b.real) - Math.max(a.media, a.real)),
  };
}

/** Lê linhas "dd/mm; descrição; valor; categoria". Devolve { gastos, erros }. */
export function lerLista(texto, { dono, ciclo, hoje, catPadrao = 'Outros', forma = '' }) {
  const gastos = [], erros = [];
  String(texto).split(/\r?\n/).forEach((linha, i) => {
    if (!linha.trim()) return;
    const c = linha.split(/[;\t]/).map((s) => s.trim());
    const m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/.exec(c[0] || '');
    const valor = lerValor(c[2]);
    let data = null;
    if (m) {
      const monta = (a) => `${a}-${doisDig(m[2])}-${doisDig(m[1])}`;
      if (m[3]) data = monta(m[3].length === 2 ? `20${m[3]}` : m[3]);
      else {
        const anos = [ciclo.ini.slice(0, 4), ciclo.fim.slice(0, 4)].map(monta);
        data = anos.find((d) => d >= ciclo.ini && d <= ciclo.fim);
        if (!data) { data = monta(hoje.slice(0, 4)); if (data > hoje) data = monta(+hoje.slice(0, 4) - 1); }
      }
    }
    if (!dataValida(data) || !c[1] || valor === null || valor === 0) erros.push({ linha: i + 1, texto: linha });
    else gastos.push({ k: 'gasto', dono, data, desc: c[1], valor, cat: c[3] || catPadrao, forma });
  });
  return { gastos, erros };
}
export const mesmaCompra = (a, b) => a.data === b.data && a.valor === b.valor && a.desc.trim().toLowerCase() === b.desc.trim().toLowerCase();

