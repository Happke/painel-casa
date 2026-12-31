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
/** Domingo de Páscoa do ano (regra do calendário gregoriano). */
function pascoa(ano) {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
  return isoDe(ano, Math.floor(n / 31), (n % 31) + 1);
}
const FERIADOS = new Set(['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25']);
/** Dia em que os bancos funcionam: de segunda a sexta, fora dos feriados nacionais, do Carnaval, da Sexta-feira Santa e de Corpus Christi. */
export function diaUtil(iso) {
  const s = diaSemana(iso); if (s === 0 || s === 6 || FERIADOS.has(iso.slice(5))) return false;
  return ![-48, -47, -2, 60].includes(difDias(pascoa(+iso.slice(0, 4)), iso));
}
const utilPerto = (d, passo) => { while (!diaUtil(d)) d = somaDias(d, passo); return d; };
/** Data em que, sem exceção, começa o ciclo daquele mês. Com `diaUtil[quem]`, o dia que cai em data sem banco passa para o dia útil seguinte (dia 1 = primeiro dia útil do mês).
 *  Com `recesso[quem]`, em dezembro começa no último dia útil antes do recesso judiciário, que vai do dia 20 em diante. */
export function inicioRegra(cfg, quem, mes) {
  const dia = cfg.inicios[quem] || 1, d = `${mes}-${doisDig(dia)}`;
  if (cfg.recesso?.[quem] && mes.endsWith('-12') && dia >= 15) return utilPerto(`${mes}-19`, -1);
  return cfg.diaUtil?.[quem] ? utilPerto(d, 1) : d;
}
/** Ciclo de uma pessoa ("p1", "p2") ou do conjunto ("nos") com as exceções: `excecoes[quem]['aaaa-mm']` é a data em que começa, só daquela vez, o ciclo que pela regra começaria naquele mês.
 *  O ciclo anterior termina na véspera, sem dia sobrando nem repetido. `reg` guarda o período pela regra. */
export function cicloEm(cfg, quem, data) {
  const dia = cfg.inicios[quem] || 1, ex = cfg.excecoes?.[quem] || {}, vizinho = (r, lado) => cicloDe(dia, lado > 0 ? somaDias(r.fim, 1) : somaDias(r.ini, -1));
  const comeca = (r) => { const d = ex[r.ini.slice(0, 7)]; return d && dataValida(d) && Math.abs(difDias(r.ini, d)) <= MAX_DESVIO ? d : inicioRegra(cfg, quem, r.ini.slice(0, 7)); };
  const r0 = cicloDe(dia, data), r = data < comeca(r0) ? vizinho(r0, -1) : data >= comeca(vizinho(r0, 1)) ? vizinho(r0, 1) : r0;
  const ini = comeca(r), fim = somaDias(comeca(vizinho(r, 1)), -1);
  return { ini, fim, n: difDias(ini, fim) + 1, reg: r };
}
export const MAX_DESVIO = 13; // dias para antes ou depois; assim um ciclo nunca engole o vizinho
/** O que é mensal conta uma vez em cada ciclo, mesmo no que foi esticado ou encurtado: vale o mês da regra, e a data se ajusta às pontas. O que tem data própria segue a data. */
function noCicloDe(item, ciclo, diaPadrao, pagos) {
  if (item.data || Number.isInteger(item.semana) || !ciclo.reg || (ciclo.reg.ini === ciclo.ini && ciclo.reg.fim === ciclo.fim)) return ocorrencias(item, ciclo.ini, ciclo.fim, diaPadrao, pagos);
  return ocorrencias(item, ciclo.reg.ini, ciclo.reg.fim, diaPadrao, pagos).map((o) => ({ ...o, data: o.data < ciclo.ini ? ciclo.ini : o.data > ciclo.fim ? ciclo.fim : o.data }));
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
export const config = (dados) => ({ inicios: { p1: 1, p2: 1, nos: 1 }, nomes: { p1: 'Pessoa 1', p2: 'Pessoa 2' }, divisaoP1: 100, tolerancia: 5, inicio: null, rendaBase: 'liquida', rendaRepasse: true, ...(dados.itens.config || {}), locais: locaisDe(dados) });
/** Locais das despesas do casal. A regra geral: as do primeiro cabem à pessoa 1; as do segundo, à pessoa 2.
 *  Nas outras cidades não há dono fixo: cabem a quem lançou, isto é, ao portador do cartão ou a quem digitou. */
const locaisDe = (dados) => { const l = dados.itens.config?.locais || {}; return { l1: { nome: 'Local 1', p1: 100, ...l.l1 }, l2: { nome: 'Local 2', p1: 0, ...l.l2 }, l3: { nome: 'Outras cidades', ...l.l3 } }; };
export const LOCAIS = ['l1', 'l2', 'l3'];
const deQuemLancou = (item) => ({ p1: 100, p2: 0 })[item.portador || item.por];

/** Percentual de uma despesa do casal que cabe à pessoa 1: exceção da própria despesa, senão a regra do local. */
export const pctRegra = (item, cfg) => item.suporta ?? (item.local === 'l3' ? deQuemLancou(item) : cfg.locais[item.local]?.p1) ?? cfg.divisaoP1;
export const regraP1 = (valor, item, cfg) => Math.round((valor * pctRegra(item, cfg)) / 100);
/** Quanto a pessoa 1 pagou de fato, ou null se ainda não se anotou quem pagou. */
export function pagoPorP1(valor, reg) {
  if (reg?.quem === 'p1') return valor;
  if (reg?.quem === 'p2') return 0;
  if (reg?.quem !== 'dois' || !Number.isSafeInteger(reg.vp1)) return null;
  return valor >= 0 ? Math.min(Math.max(reg.vp1, 0), valor) : Math.max(Math.min(reg.vp1, 0), valor);
}

/** Parte de um valor que cabe à visão escolhida. Nas despesas do casal vale quem pagou de fato (reg);
 *  enquanto isso não foi anotado, vale a regra. As duas partes sempre somam o valor inteiro. */
export function parteDe(valor, item, visao, cfg, reg) {
  if (visao === 'nos' || item.dono === visao) return valor;
  if (item.dono !== 'casal') return 0;
  const p1 = pagoPorP1(valor, reg) ?? regraP1(valor, item, cfg);
  return visao === 'p1' ? p1 : valor - p1;
}

/** Parcela de dívida individual: o cadastro só interessa ao dono; para o outro aparece apenas o que foi pago. */
export const ehParcela = (r) => r.k === 'fixa' && !r.transf && (r.dono === 'p1' || r.dono === 'p2') && (r.parcela ?? (/d[ií]vida|empr[eé]stimo|financiamento|renegocia/i.test(`${r.cat || ''} ${r.desc || ''}`) && !/previd[eê]ncia/i.test(r.desc || '')));

/** Datas em que uma conta mensal (ou única) cai no intervalo. No máximo uma por mês do calendário. */
export function ocorrencias(item, ini, fim, diaPadrao, pagos = {}) {
  if (item.k === 'amort') return item.lista.filter(([d]) => d >= ini && d <= fim).map(([d, v]) => ({ data: d, chave: d.slice(0, 7), real: v, valor: v }));
  if (item.k === 'somadesc') { // soma pronta por ciclo; se o ciclo mudou depois dela, vale a do ciclo que contém esta data
    const s = item.lista.find(([a, b]) => a === ini && b === fim) || item.lista.find(([a, b]) => a <= ini && ini <= b);
    return s ? [{ data: ini, chave: ini.slice(0, 7), real: null, valor: s[2] }] : [];
  }
  const parada = item.status && item.status !== 'ativa'; // parada: só ficam os meses que já foram pagos
  const vale = (d) => d >= ini && d <= fim && (!item.de || d >= item.de) && (!item.ate || d <= item.ate);
  const monta = (d) => { const chave = d.slice(0, 7); const real = pagos[chave], u = item.util ? utilPerto(d, 1) : d; // `util`: vence no dia útil seguinte; o mês continua o da regra
    return { data: u > fim ? d : u, chave, real: real ?? null, valor: real ?? item.valor }; };
  const fica = (l) => (parada ? l.filter((o) => o.real !== null) : l);
  if (item.data) return fica(vale(item.data) ? [monta(item.data)] : []);
  if (Number.isInteger(item.semana)) { // toda semana, no dia escolhido (0 = domingo); cada vez tem a própria data como chave
    const l = []; let d = somaDias(ini, (item.semana - diaSemana(ini) + 7) % 7);
    for (; d <= fim; d = somaDias(d, 7)) if (vale(d)) l.push({ data: d, chave: d, real: pagos[d] ?? null, valor: pagos[d] ?? item.valor });
    return fica(l);
  }
  const dia = item.dia || diaPadrao;
  const saida = [];
  let ano = +ini.slice(0, 4), mes = +ini.slice(5, 7);
  for (;;) {
    const d = isoDe(ano, mes, dia);
    if (`${ano}-${doisDig(mes)}` > fim.slice(0, 7)) break;
    if (vale(d)) saida.push(monta(d));
    [ano, mes] = mesSeguinte(ano, mes);
  }
  return fica(saida);
}

/** De quem é um gasto nas contas. O que ainda não foi classificado pesa, por enquanto, para o dono do cartão ou da conta de onde veio. */
export const donoNaConta = (g) => (g.dono === 'aberto' ? g.portador || g.por || 'aberto' : g.dono);

const passaFiltro = (dono, filtro) => filtro === 'tudo' || (filtro === 'casal' ? dono === 'casal' : dono === 'p1' || dono === 'p2');

/** Descontos em folha: o detalhe, se esta sessão o abre; senão, a soma que o dono deixou no cofre comum. */
export function ehDesconto(dados) {
  const det = {}, fechado = {};
  for (const i of Object.values(dados.itens)) if (!i.x) { if (i.k === 'desconto') det[i.dono] = true; if (i.k === 'selado') fechado[i.de] = true; }
  return (i) => (i.k === 'somadesc' ? !det[i.dono] || !!fechado[i.dono] : i.k === 'desconto' && !fechado[i.dono]);
}

/** Amortizações de dívida individual: o dono, na visão dele, vê as próprias parcelas; em todo o resto, só os pagamentos feitos, sem nome nem saldo. */
function parcelas(dados, visao) {
  const fechado = {}, pronta = {};
  for (const i of Object.values(dados.itens)) if (!i.x) { if (i.k === 'selado') fechado[i.de] = true; if (i.k === 'amort') pronta[i.dono] = true; }
  const soPagos = (dono) => visao !== dono || !!fechado[dono];
  return {
    entra: (i) => (i.k === 'amort' ? soPagos(i.dono) : i.k === 'fixa' && !(ehParcela(i) && soPagos(i.dono) && pronta[i.dono])),
    mostra: (o) => (o.item.k === 'amort' ? { ...o, item: { ...o.item, desc: 'Amortização de dívida', cat: 'Dívidas' } } : !ehParcela(o.item) || !soPagos(o.item.dono) ? o : o.real === null ? null : { ...o, item: { k: 'amort', dono: o.item.dono, desc: 'Amortização de dívida', cat: 'Dívidas' } }),
  };
}

/** Quais pessoas já usam o painel (têm algum gasto, conta ou receita própria). Conta fixa de uma que a outra sempre paga (`pagador`) não prova uso. */
export function pessoasAtivas(dados) {
  const usa = (p) => Object.values(dados.itens).some((i) => !i.x && i.dono === p && !i.cartao && !(i.pagador && i.pagador !== p) && !ehParcela(i) && ['receita', 'desconto', 'somadesc', 'fixa', 'media', 'gasto', 'dia'].includes(i.k)) // compra importada de fatura (cartao) não prova uso;
  const a = ['p1', 'p2'].filter(usa);
  return a.length ? a : ['p1'];
}

/** `config.coberto[pessoa]` guarda, por cartão ou conta, até que data os extratos já foram lançados. Só vale até onde todos chegam. */
export function cobertoAte(cfg, quem) { const l = Object.values(cfg.coberto?.[quem] || {}); return l.length ? l.reduce((a, b) => (a < b ? a : b)) : null; }
/** Cartões e contas cujo extrato ainda não chega a esta data. */
export const extratosQueFaltam = (cfg, quem, data) => Object.entries(cfg.coberto?.[quem] || {}).filter(([, d]) => d < data).map(([f]) => f);
/** Nova cobertura depois de lançar um extrato inteiro daquele cartão ou conta. Só avança, e só para o que a pessoa acompanha. Devolve null se nada muda. */
export function avancaCobertura(cfg, quem, forma, data) {
  const atual = cfg.coberto?.[quem] || {}, f = Object.keys(atual).find((x) => mesmaForma(x, forma));
  return f && data > atual[f] ? { ...cfg.coberto, [quem]: { ...atual, [f]: data } } : null;
}
/** Um dia está concretizado quando cada pessoa da visão o fechou ou, já passado, lançou gasto nele.
 *  Para quem já manda os extratos (`coberto`), dia passado vazio conta como zero sozinho quando há lançamento antes e depois dele, ou quando os extratos já o cobrem.
 *  Quem ainda não manda fica de fora: ali, dia vazio costuma ser falta de documento, não falta de gasto.
 *  Hoje segue em aberto até ser fechado, porque ainda pode haver gasto. */
function diasConcretizados(dados, visao, hoje) {
  const pessoas = visao === 'nos' ? pessoasAtivas(dados) : [visao], cfg = config(dados);
  const por = Object.fromEntries(pessoas.map((p) => [p, new Set()]));
  for (const i of Object.values(dados.itens)) {
    if (i.x || !(i.k === 'dia' || (i.k === 'gasto' && i.data < hoje))) continue;
    const dono = donoNaConta(i);
    if (visao !== 'nos' && dono === 'casal' && i.valor && parteDe(i.valor, i, visao, cfg, i) === 0) continue; // coube inteira ao outro e nem aparece nesta visão
    for (const p of pessoas) if (dono === p || dono === 'casal' || (visao === 'nos' && !pessoas.includes(dono))) por[p].add(i.data);
  }
  const desde = cfg.historico || cfg.inicio || '', ate = {};
  for (const p of pessoas) {
    const c = cobertoAte(cfg, p); if (!c) continue;
    ate[p] = vivos(dados, 'gasto').reduce((m, g) => (g.data <= hoje && g.data > m && (donoNaConta(g) === p || g.portador === p || (donoNaConta(g) === 'casal' && g.quem === p)) ? g.data : m), c);
  }
  return (d) => pessoas.every((p) => por[p].has(d) || (ate[p] && d < hoje && d >= desde && d <= ate[p]));
}

/** Média mensal por categoria e dono: base informada + ciclos já encerrados e inteiramente lançados. */
export function medias(dados, visao, ciclo, hoje) {
  const cfg = config(dados);
  const feito = diasConcretizados(dados, visao, hoje);
  const gastos = vivos(dados, 'gasto');
  const anteriores = [];
  if (cfg.inicio) {
    // historico: faturas antigas importadas por inteiro desde essa data; seus ciclos já entram completos na média.
    const antigo = (c) => cfg.historico && c.ini >= cfg.historico && c.fim < cfg.inicio;
    let c = cicloEm(cfg, visao, cfg.historico && cfg.historico < cfg.inicio ? cfg.historico : cfg.inicio);
    while (c.fim < ciclo.ini && c.fim < hoje && anteriores.length < 240) {
      if (antigo(c) || (c.fim >= cfg.inicio && diasDoCiclo(c).every(feito))) anteriores.push(c);
      c = cicloEm(cfg, visao, somaDias(c.fim, 1));
    }
  }
  // Médias da mesma categoria usam o mesmo divisor, para as partes (por local) somarem a média inteira.
  // A média `fixo` é a previsão que a pessoa deu: os gastos reais não a mudam.
  // A média com data de início (de) tem conta própria: só entram os ciclos dessa data em diante.
  const mapa = new Map(), mesesCat = new Map();
  const pega = (i) => {
    const { cat, dono } = i, local = (dono === 'casal' && i.local) || null, suporta = (dono === 'casal' ? i.suporta ?? (local === 'l3' ? pctRegra(i, cfg) : null) : null) ?? null, ch = JSON.stringify([dono, cat, local, suporta]);
    if (!mapa.has(ch)) mapa.set(ch, { cat, dono, local, suporta, base: 0, real: 0, meses: 0, temBase: false, de: null, idas: new Map(), ultima: new Map() });
    return mapa.get(ch);
  };
  for (const m of vivos(dados, 'media')) {
    if (m.de && m.de > ciclo.fim) continue;
    const e = pega(m);
    e.de = !e.temBase ? m.de || null : e.de && m.de ? (m.de < e.de ? m.de : e.de) : null;
    e.temBase = true; e.fixo ||= !!m.fixo; e.base += m.valor; e.meses = Math.max(e.meses, m.meses || 1);
  }
  const grupo = (e) => `${e.dono}|${e.cat}`;
  for (const e of mapa.values()) if (!e.de) mesesCat.set(grupo(e), Math.max(mesesCat.get(grupo(e)) || 0, e.meses));
  const contam = (e) => (e.de ? anteriores.filter((c) => c.fim >= e.de) : anteriores);
  const daIda = (g) => (cfg.idas?.length ? regraDeNome(cfg.idas, g.desc)?.desc : null);
  for (const g of gastos) if (!g.pontual && anteriores.some((c) => g.data >= c.ini && g.data <= c.fim)) {
    const e = pega({ ...g, dono: donoNaConta(g) }); if (!contam(e).some((c) => g.data >= c.ini && g.data <= c.fim)) continue;
    e.real += g.valor; const n = daIda(g); if (!n) continue;
    if (!e.idas.has(n)) e.idas.set(n, { dias: new Set(), soma: 0 }); e.idas.get(n).dias.add(g.data); e.idas.get(n).soma += g.valor;
  }
  if (cfg.idas?.length) for (const g of gastos) { const n = g.data <= hoje && daIda(g); if (n) { const e = pega({ ...g, dono: donoNaConta(g) }); if (!(e.ultima.get(n) > g.data)) e.ultima.set(n, g.data); } }
  return [...mapa.values()].map((e) => { const n = contam(e).length, meses = e.de ? e.meses : mesesCat.get(grupo(e)) || 0; return { cat: e.cat, dono: e.dono, local: e.local, suporta: e.suporta, ciclosReais: n, idas: e.fixo ? [] : idasDe(e, Math.max(1, meses + n)), media: e.fixo ? e.base : Math.round((e.base * meses + e.real) / Math.max(1, meses + n)) }; });
}

/** Gastos que acontecem em idas (config `idas`: [{ desc, nomes }]), como a lavanderia: quantas por mês, o valor de cada uma e a última.
 *  O valor mensal continua dentro da média da categoria; só deixa de ser espalhado um pouco por dia. */
const idasDe = (e, meses) => [...e.idas].filter(([, i]) => i.soma > 0).map(([desc, i]) => ({ desc, porMes: i.dias.size / meses, valor: Math.round(i.soma / i.dias.size), mensal: i.soma / meses, ultima: e.ultima.get(desc) }));
/** Datas previstas das próximas idas: a partir da última, no intervalo médio, dentro do ciclo. */
export function proximasIdas(ida, ciclo, diasMes) {
  const l = [], passo = diasMes / ida.porMes;
  for (let k = 1; k < 5000; k++) { const d = somaDias(ida.ultima, Math.max(k, Math.round(k * passo))); if (d > ciclo.fim) break; if (d >= ciclo.ini) l.push(d); }
  return l;
}

export function cor(gasto, limite, tolerancia) {
  if (limite <= 0) return gasto > 0 ? 'vermelho' : gasto < 0 ? 'verde' : 'amarelo';
  const folga = (limite * tolerancia) / 100;
  return gasto > limite + folga ? 'vermelho' : gasto < limite - folga ? 'verde' : 'amarelo';
}

function pagamentos(dados) {
  const pagos = {}, regs = {};
  for (const p of vivos(dados, 'pago')) { (pagos[p.conta] ||= {})[p.mes] = p.valor; (regs[p.conta] ||= {})[p.mes] = p; }
  return { pagos, regs };
}

/** Receita de cada um num período, para dividir as despesas comuns na mesma proporção.
 *  Só há proporção quando os dois têm receita própria cadastrada: o repasse de um para o outro, sozinho, não basta. */
export function rendas(dados, ciclo) {
  const cfg = config(dados), { pagos } = pagamentos(dados), v = { p1: 0, p2: 0 }, propria = { p1: false, p2: false };
  const outra = { p1: 'p2', p2: 'p1' }, desc = ehDesconto(dados);
  for (const [id, i] of Object.entries(dados.itens)) {
    if (i.x || !outra[i.dono] || !(i.k === 'receita' || desc(i) || (i.k === 'fixa' && i.transf))) continue;
    const t = noCicloDe(i, ciclo, cfg.inicios[i.dono] || 1, pagos[id]).reduce((a, o) => a + o.valor, 0);
    if (i.k === 'receita') { v[i.dono] += t; if (t > 0) propria[i.dono] = true; } else if (desc(i)) { if (cfg.rendaBase !== 'bruta') v[i.dono] -= t; } else if (cfg.rendaRepasse) { v[i.dono] -= t; v[outra[i.dono]] += t; }
  }
  const p1 = Math.max(0, v.p1), p2 = Math.max(0, v.p2), falta = ['p1', 'p2'].filter((p) => !propria[p]);
  return { p1, p2, falta, fracao: falta.length || p1 + p2 === 0 ? null : p1 / (p1 + p2) };
}

/** Despesas do casal num ciclo conjunto, por local: o que se prevê, o que já foi pago e o percentual de cada um.
 *  Percentuais são sempre os da pessoa 1; os da pessoa 2 são o que falta para 100. null = sem base para calcular. */
export function resumoCasal(dados, { dataRef, hoje }) {
  const cfg = config(dados), ciclo = cicloEm(cfg, 'nos', dataRef), { pagos, regs } = pagamentos(dados);
  const linhas = [];
  for (const [id, i] of Object.entries(dados.itens)) if (i.k === 'fixa' && !i.x && i.dono === 'casal' && !i.transf)
    for (const o of noCicloDe(i, ciclo, cfg.inicios.nos || 1, pagos[id])) linhas.push({ tipo: 'fixa', item: i, chave: o.chave, data: o.data, valor: o.valor, pago: o.real !== null, reg: regs[id]?.[o.chave] });
  for (const g of vivos(dados, 'gasto')) if (g.dono === 'casal' && g.data >= ciclo.ini && g.data <= ciclo.fim) linhas.push({ tipo: 'gasto', item: g, data: g.data, valor: g.valor, pago: true, reg: g });
  linhas.sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
  for (const l of linhas) { l.local = cfg.locais[l.item.local] ? l.item.local : null; l.regra = regraP1(l.valor, l.item, cfg); l.efetivo = l.pago ? pagoPorP1(l.valor, l.reg) : null; }
  const zero = () => ({ previsto: 0, previstoP1: 0, pago: 0, semQuem: 0, qtdSemQuem: 0, base: 0, baseRegraP1: 0, efetivoP1: 0 });
  const grupos = { l1: zero(), l2: zero(), l3: zero(), nenhum: zero() }, total = zero();
  const poe = (local, d) => { for (const g of [grupos[local || 'nenhum'], total]) for (const [c, v] of Object.entries(d)) g[c] += v; };
  for (const l of linhas) {
    if (l.tipo === 'fixa') poe(l.local, { previsto: l.item.valor, previstoP1: regraP1(l.item.valor, l.item, cfg) });
    if (l.pago) poe(l.local, l.efetivo === null ? { pago: l.valor, semQuem: l.valor, qtdSemQuem: 1 } : { pago: l.valor, base: l.valor, baseRegraP1: l.regra, efetivoP1: l.efetivo });
  }
  for (const m of medias(dados, 'nos', ciclo, hoje)) if (m.dono === 'casal') poe(cfg.locais[m.local] ? m.local : null, { previsto: m.media, previstoP1: regraP1(m.media, m, cfg) });
  const pct = (parte, todo) => (todo > 0 && parte >= 0 && parte <= todo ? Math.round((parte / todo) * 1000) / 10 : null);
  for (const g of [...Object.values(grupos), total]) Object.assign(g, { pctPrevisto: pct(g.previstoP1, g.previsto), pctEfetivo: pct(g.efetivoP1, g.base), pctRegraPago: pct(g.baseRegraP1, g.base), diferenca: g.efetivoP1 - g.baseRegraP1 });
  const rd = rendas(dados, ciclo), cabe = (v) => Math.round(v * rd.fracao), razao = (v, renda) => (renda > 0 ? Math.round((v / renda) * 1000) / 10 : null);
  // Pela receita: quanto caberia do previsto e do que já foi pago, e que parte da própria receita cada um destinou.
  const receita = { ...rd, pct: rd.fracao === null ? null : Math.round(rd.fracao * 1000) / 10 };
  if (rd.fracao !== null) {
    const pv = cabe(total.previsto), pg = cabe(total.base), ef = total.efetivoP1;
    receita.pessoas = { p1: { renda: rd.p1, previsto: pv, caberia: pg, pagou: ef, diferenca: ef - pg, destinou: razao(ef, rd.p1), destinaria: razao(pv, rd.p1) },
      p2: { renda: rd.p2, previsto: total.previsto - pv, caberia: total.base - pg, pagou: total.base - ef, diferenca: pg - ef, destinou: razao(total.base - ef, rd.p2), destinaria: razao(total.previsto - pv, rd.p2) } };
  }
  // Despesa individual de um que o outro pagou: quanto cada pessoa pagou pela outra no ciclo.
  const peloOutro = { p1: 0, p2: 0 };
  for (const g of vivos(dados, 'gasto')) if ((g.dono === 'p1' || g.dono === 'p2') && g.data >= ciclo.ini && g.data <= ciclo.fim) {
    const p1 = pagoPorP1(g.valor, g); if (p1 === null) continue;
    if (g.dono === 'p2') peloOutro.p1 += p1; else peloOutro.p2 += g.valor - p1;
  }
  const naFolha = pagoNaFolha(dados, ciclo); for (const o of naFolha) peloOutro[o.item.pagador] += o.valor;
  return { cfg, ciclo, linhas, grupos, total, receita, peloOutro, naFolha };
}
/** Despesas do casal (contas, médias e gastos) que ainda não têm local. Contas suspensas ou quitadas ficam de fora. */
export const semLocal = (dados) => Object.entries(dados.itens).filter(([, i]) => !i.x && i.dono === 'casal' && ['fixa', 'media', 'gasto'].includes(i.k) && !LOCAIS.includes(i.local) && (!i.status || i.status === 'ativa')).map(([id, i]) => ({ ...i, id }));

/** Resultado completo de uma visão (p1, p2 ou nos) no ciclo que contém dataRef. */
export function calcular(dados, { visao, dataRef, filtro = 'tudo', hoje }) {
  const cfg = config(dados);
  const ciclo = cicloEm(cfg, visao, dataRef);
  const parte = (v, item, reg) => parteDe(v, item, visao, cfg, reg);
  // Nas visões individuais, não aparece a despesa do casal que coube inteira ao outro.
  const minha = (o) => visao === 'nos' || o.item.dono !== 'casal' || o.parte !== 0 || o.valor === 0;
  const participa = (dono) => visao === 'nos' || dono === visao || dono === 'casal';
  const padrao = (dono) => cfg.inicios[dono === 'casal' ? 'nos' : dono] || 1;
  const { pagos, regs } = pagamentos(dados);
  const desc = ehDesconto(dados), parc = parcelas(dados, visao);
  const abre = (tipo) => Object.entries(dados.itens).filter(([, i]) => (tipo === 'desconto' ? desc(i) : tipo === 'fixa' ? parc.entra(i) : i.k === tipo) && !i.x && participa(i.dono)).flatMap(([id, i]) =>
    noCicloDe(i, ciclo, padrao(i.dono), pagos[id]).map((o) => { const reg = regs[id]?.[o.chave]; return { ...o, item: i, reg, parte: parte(o.valor, i, reg) }; }).filter(minha));
  const soma = (l) => l.reduce((t, o) => t + o.parte, 0);

  // Dinheiro que passa de um para o outro: despesa de quem paga, receita de quem recebe, nada no conjunto.
  const recebidas = visao === 'nos' ? [] : Object.entries(dados.itens).filter(([, i]) => i.k === 'fixa' && !i.x && i.transf && i.dono !== visao && i.dono !== 'casal')
    .flatMap(([id, i]) => noCicloDe(i, ciclo, padrao(i.dono), pagos[id]).map((o) => ({ ...o, item: i, parte: o.valor })));
  const receitas = [...abre('receita'), ...recebidas], descontos = abre('desconto'), fixas = abre('fixa').map(parc.mostra).filter((f) => f && !(visao === 'nos' && f.item.transf));
  const gastos = vivos(dados, 'gasto').filter((g) => participa(donoNaConta(g)) && g.data >= ciclo.ini && g.data <= ciclo.fim)
    .map((g) => { const dono = donoNaConta(g); return { item: g, reg: g, dono, data: g.data, valor: g.valor, parte: parte(g.valor, dono === g.dono ? g : { ...g, dono }, g) }; }).filter(minha);
  const totReceita = soma(receitas), totDescontos = soma(descontos), totFixas = soma(fixas);
  const liquido = totReceita - totDescontos;
  const disponivel = liquido - totFixas; // o que sobra para os gastos variáveis

  const meds = medias(dados, visao, ciclo, hoje).filter((m) => participa(m.dono)).map((m) => ({ ...m, media: parte(m.media, m) }));
  const mediaTotal = meds.reduce((t, m) => t + m.media, 0);
  const medsF = meds.filter((m) => passaFiltro(m.dono, filtro));
  const mediaF = medsF.reduce((t, m) => t + m.media, 0);
  // Com filtro, a parte do limite segue o peso daquele grupo na média.
  const disponivelF = filtro === 'tudo' ? disponivel : mediaTotal > 0 ? Math.round((disponivel * mediaF) / mediaTotal) : disponivel;

  const gastosF = gastos.filter((g) => passaFiltro(g.dono, filtro));
  const porDia = new Map();
  for (const g of gastosF) porDia.set(g.data, (porDia.get(g.data) || 0) + g.parte);
  const feito = diasConcretizados(dados, visao, hoje);
  const dias = diasDoCiclo(ciclo);
  const abertos = dias.filter((d) => !feito(d));
  const realF = soma(gastosF);
  const idas = medsF.flatMap((m) => m.idas.map((i) => ({ ...i, cat: m.cat, dono: m.dono, valor: parte(i.valor, m), mensal: parte(Math.round(i.mensal), m), datas: proximasIdas(i, ciclo, ciclo.reg.n) }))).filter((i) => i.valor > 0);
  const naData = new Map(); for (const i of idas) for (const d of i.datas) { if (!naData.has(d)) naData.set(d, []); naData.get(d).push(i); }
  const idaDe = (d) => (naData.get(d) || []).reduce((t, i) => t + i.valor, 0);
  const mediaDia = (mediaF - idas.reduce((t, i) => t + i.mensal, 0)) / ciclo.reg.n; // média mensal por dia de um mês comum: ciclo esticado prevê mais dias de gasto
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
    const previsto = Math.max(Math.round(mediaDia + idaDe(d)), gasto);
    const limiteAtual = gasto ? limiteParcial : limiteVazio;
    return { data: d, concretizado: false, gasto, previsto, limite: Math.round(limiteAtual), cor: cor(previsto, limiteAtual, cfg.tolerancia), contas, idas: naData.get(d) || [], atrasadoLancar: d < hoje };
  });

  const bolsos = new Map(), bolso = (dono, cat) => { const ch = `${dono}|${cat}`; if (!bolsos.has(ch)) bolsos.set(ch, { dono, cat, media: 0, real: 0 }); return bolsos.get(ch); };
  for (const m of medsF) bolso(m.dono, m.cat).media += m.media;
  for (const g of gastosF) if (!g.item.pontual) bolso(g.dono, g.item.cat).real += g.parte;
  const previstoRestante = Math.round(calendario.filter((d) => !d.concretizado).reduce((t, d) => t + Math.max(mediaDia + idaDe(d.data) - d.gasto, 0), 0));
  const cats = new Map();
  const pegaCat = (c) => { if (!cats.has(c)) cats.set(c, { cat: c, media: 0, real: 0, pontual: 0 }); return cats.get(c); };
  for (const m of medsF) pegaCat(m.cat).media += m.media;
  for (const g of gastosF) { const c = pegaCat(g.item.cat); c.real += g.parte; if (g.item.pontual) c.pontual += g.parte; }

  return {
    cfg, ciclo, receitas, descontos, fixas, gastos: gastosF, calendario, idas, visao, bolsos: [...bolsos.values()], mediaDiaExata: mediaDia,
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
/** Nome da loja reduzido às primeiras letras, para juntar "IFD*LOJA X LA" e "IFD*LOJA X LANCH". */
export const chaveLoja = (desc) => { const t = String(desc).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), l = t.replace(/[^a-z]/g, '').slice(0, 18); return l || t.trim(); };
/** Despesa individual de um que sai na folha do outro. É só informação: o dinheiro já está nos descontos de quem paga e não entra em nenhuma outra conta. */
export function pagoNaFolha(dados, ciclo) {
  return vivos(dados, 'emfolha').flatMap((i) => noCicloDe(i, ciclo, config(dados).inicios[i.pagador] || 1).map((o) => ({ ...o, item: i })));
}
/** Contracheques confirmados de uma pessoa, do mais novo para o mais antigo: só os meses com receita e desconto anotados. */
export function contracheques(dados, quem) {
  const meses = new Map();
  for (const p of vivos(dados, 'pago')) { const i = dados.itens[p.conta]; if (!i || i.dono !== quem || i.data || (i.k !== 'receita' && i.k !== 'desconto')) continue; if (!meses.has(p.mes)) meses.set(p.mes, { mes: p.mes, receita: [], desconto: [] }); meses.get(p.mes)[i.k].push({ desc: p.desc || i.desc, valor: p.valor }); }
  const soma = (l) => l.reduce((t, x) => t + x.valor, 0);
  return [...meses.values()].filter((m) => m.receita.length && m.desconto.length).map((m) => ({ ...m, bruto: soma(m.receita), descontos: soma(m.desconto), liquido: soma(m.receita) - soma(m.desconto) })).sort((a, b) => (a.mes < b.mes ? 1 : -1));
}
/* ---------- ressarcimento de despesas de saúde ----------
 * Um registro por despesa, com id fixo (`ress_` + id do lançamento): os dois escrevem no mesmo lugar, então não nascem dois pedidos em separado.
 * `partes`: [{ id, por, mes, valor, sit, pedido, recebido, folha, receita }]. Parte negada não prende a despesa. */
export const SITUACOES_RESS = ['apedir', 'pedido', 'recebido', 'negado'];
const vale = (p) => p.sit !== 'negado', nomeSimples = (d) => String(d || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const tipoSaude = (desc) => { const d = nomeSimples(desc); return /farma|droga|panvel|raia|pague menos|remedio/.test(d) ? 'Farmácia' : /consulta/.test(d) ? 'Consultas' : 'Despesa de saúde'; };
/** Despesas de saúde dos dois e do casal, da mais nova para a mais antiga, com os pedidos de cada uma. */
export function despesasSaude(dados) {
  const reg = (id) => { const r = dados.itens[`ress_${id}`]; return r && !r.x && r.k === 'ressarc' ? r : null; }, saida = [];
  const poe = (id, item, valor, data, quem) => { const r = reg(id), ativas = (r?.partes || []).filter(vale), pedido = ativas.reduce((t, p) => t + p.valor, 0); saida.push({ id, item, desc: item.desc, tipo: tipoSaude(item.desc), valor, data, de: r?.de || (item.dono === 'aberto' ? item.portador || item.sug || null : item.dono), quem, partes: r?.partes || [], ativas, por: ativas[0]?.por || null, resta: Math.max(0, valor - pedido) }); };
  for (const [id, g] of Object.entries(dados.itens)) {
    if (g.x) continue;
    if (g.k === 'gasto' && g.cat === 'Saúde' && g.valor > 0) poe(id, g, g.valor, g.data, g.quem || g.portador);
    else if (g.k === 'pago' && g.valor > 0) { const c = dados.itens[g.conta]; if (c && c.k === 'fixa' && c.cat === 'Saúde' && !c.x) poe(id, c, g.valor, g.mes.length > 7 ? g.mes : c.data || `${g.mes}-${String(c.dia || 1).padStart(2, '0')}`, g.quem); }
  }
  for (const [id, r] of Object.entries(dados.itens)) if (r.k === 'ressarc' && !r.x && r.partes?.some(vale) && !saida.some((d) => `ress_${d.id}` === id)) saida.push({ id: id.slice(5), item: null, desc: 'Lançamento apagado do painel', tipo: 'Lançamento apagado do painel', valor: r.valor, data: r.data, de: r.de, partes: r.partes, ativas: r.partes.filter(vale), por: r.partes.find(vale).por, resta: 0 });
  return saida.sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0));
}
/** Lançamentos que podem ser a mesma despesa: mesmo valor, até 5 dias de diferença e nome do fornecedor em comum. */
export function saudeParecidas(d, todas) {
  const palavras = (t) => new Set(nomeSimples(t).split(/[^a-z]+/).filter((p) => p.length >= 4 && !['ltda', 'filial', 'compra'].includes(p))), minhas = palavras(d.desc);
  return todas.filter((o) => o.id !== d.id && o.valor === d.valor && Math.abs(difDias(o.data, d.data)) <= 5 && (chaveLoja(o.desc) === chaveLoja(d.desc) || [...palavras(o.desc)].some((p) => minhas.has(p))));
}
/** Limite de cada um no mês: pedido e recebido ocupam o limite do mês a que o pedido se refere; "a pedir" ainda não ocupa. */
export function limiteRessarc(dados, por, mes, fora) {
  const conf = dados.itens.ressconf && !dados.itens.ressconf.x ? dados.itens.ressconf : {}, limite = conf.limites?.[por] ?? null;
  const partes = vivos(dados, 'ressarc').flatMap((r) => r.partes).filter((p) => p.por === por && p.id !== fora), soma = (l) => l.reduce((t, p) => t + p.valor, 0), doMes = partes.filter((p) => p.mes === mes);
  const usado = soma(doMes.filter((p) => p.sit === 'pedido' || p.sit === 'recebido'));
  return { limite, terceiro: conf.terceiro || null, terceiroPor: conf.terceiroPor || null, divide: conf.divide?.[por] ?? null, usado, livre: limite === null ? null : Math.max(0, limite - usado), aPedir: soma(partes.filter((p) => p.sit === 'apedir')), qtdAPedir: partes.filter((p) => p.sit === 'apedir').length, esperando: soma(partes.filter((p) => p.sit === 'pedido')), recebido: soma(partes.filter((p) => p.sit === 'recebido').map((p) => ({ valor: p.recebido || 0 }))) };
}
/** O que impede esta parte de ser gravada, ou null. `d` vem de despesasSaude, relida na hora de salvar. */
export function impedeRessarc(dados, d, p) {
  const outras = d.ativas.filter((x) => x.id !== p.id); if (!vale(p)) return null;
  const alheia = outras.find((x) => x.por !== p.por); if (alheia) return { motivo: 'outro', por: alheia.por };
  const l = limiteRessarc(dados, p.por, p.mes, p.id);
  if (outras.length && l.divide !== true) return { motivo: 'dividir' };
  if (p.valor + outras.reduce((t, x) => t + x.valor, 0) > d.valor) return { motivo: 'despesa', cabe: Math.max(0, d.valor - outras.reduce((t, x) => t + x.valor, 0)) };
  if (p.sit !== 'apedir' && l.limite !== null && p.valor > l.livre) return { motivo: 'limite', cabe: l.livre };
  return null;
}
/** Tipos de gasto que não cedem dinheiro para cobrir um pontual, salvo se a pessoa mudar em Ajustes (config `cedem`: { tipo: true | false }). */
const semAcento = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), DESLOCA = /transporte|viage|passage|onibus|combusti|carro|veiculo/;
const PROTEGIDO = /moradia|aluguel|saude|familia|faxin|reserva|educa|divida|assinatura|outros/;
export const podeCeder = (cat, cfg) => cfg.cedem?.[cat] ?? !PROTEGIDO.test(semAcento(cat));
/** O pontual que não precisa de cobertura: já tem previsão própria nas contas, é devolução, ou a pessoa disse para não compensar (`cede`: []). */
const compensavel = (g) => g.item.pontual && g.parte > 0 && !g.item.regular && !/previsão própria/.test(g.item.motP || '') && !(Array.isArray(g.item.cede) && !g.item.cede.length);
/** De onde sai cada gasto pontual: do que resta no gasto que ele substituiu e no mesmo tipo; depois, dos outros tipos, em proporção. Ou só dos tipos escolhidos no gasto (`cede`).
 *  O individual sai do orçamento do dono. O do casal sai primeiro do orçamento do casal e, se faltar, do de quem pagou. O que não couber fica em `falta`. */
export function remanejo(R) {
  const bolsos = R.bolsos.map((b) => ({ ...b, resta: Math.max(0, b.media - b.real) })), porTipo = new Map(), itens = [];
  const tipo = (c) => { if (!porTipo.has(c)) porTipo.set(c, { cat: c, restava: bolsos.filter((b) => b.cat === c).reduce((t, b) => t + b.resta, 0), cede: 0, recebe: 0 }); return porTipo.get(c); };
  for (const b of bolsos) tipo(b.cat);
  const tira = (falta, dono, serve, sai) => {
    const l = bolsos.filter((b) => b.dono === dono && b.resta > 0 && serve(b.cat)), soma = l.reduce((t, b) => t + b.resta, 0), usa = Math.min(falta, soma); if (!usa) return falta;
    const q = l.map((b) => ({ b, v: Math.floor((usa * b.resta) / soma) })); let sobra = usa - q.reduce((t, x) => t + x.v, 0);
    for (const x of q) { const mais = Math.min(sobra, x.b.resta - x.v); x.v += mais; sobra -= mais; x.b.resta -= x.v; tipo(x.b.cat).cede += x.v; if (x.v) sai.set(x.b.cat, (sai.get(x.b.cat) || 0) + x.v); }
    return falta - usa;
  };
  const alvo = R.gastos.filter(compensavel).sort((a, b) => !!b.item.cede - !!a.item.cede || (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
  for (const g of alvo) {
    const p1 = g.dono !== 'casal' ? null : R.visao === 'nos' ? pagoPorP1(g.valor, g.item) ?? regraP1(g.valor, g.item, R.cfg) : R.visao === 'p1' ? g.parte : 0;
    itens.push({ g, sai: new Map(), partes: (p1 === null ? [[[g.dono], g.parte]] : [[['casal', 'p1'], p1], [['casal', 'p2'], g.parte - p1]]).filter(([, v]) => v > 0).map(([donos, falta]) => ({ donos, falta })) });
  }
  // Primeiro, em todos, o gasto que o pontual substituiu (o carro no lugar do ônibus) e o do mesmo tipo; só o que faltar se divide entre os outros.
  const cede = (c) => podeCeder(c, R.cfg), passa = (serve, quais) => { for (const i of itens) if (quais(i)) for (const p of i.partes) for (const q of p.donos) p.falta = tira(p.falta, q, (c) => serve(c, i.g), i.sai); };
  const livre = (i) => !i.g.item.cede;
  passa((c, g) => g.item.cede.includes(c), (i) => !livre(i));
  passa((c, g) => c !== g.item.cat && DESLOCA.test(semAcento(c)) && DESLOCA.test(semAcento(g.item.cat)) && cede(c), livre);
  passa((c, g) => c === g.item.cat && cede(c), livre);
  passa(cede, livre);
  for (const i of itens) { i.falta = i.partes.reduce((t, p) => t + p.falta, 0); i.cede = [...i.sai].map(([cat, valor]) => ({ cat, valor })).sort((a, b) => b.valor - a.valor); tipo(i.g.item.cat).recebe += i.g.parte - i.falta; }
  const soma = (f) => itens.reduce((t, i) => t + f(i), 0);
  return { itens, tipos: [...porTipo.values()], total: soma((i) => i.g.parte), falta: soma((i) => i.falta), coberto: soma((i) => i.g.parte - i.falta) };
}
/** A mesma visão com os remanejamentos: o total estimado não muda; quem cedeu fica com menos e a previsão dos próximos dias cai na mesma medida. O limite diário não muda, e o original não é tocado. */
export function comRemanejo(R) {
  const M = remanejo(R), base = R.mediaDiaExata, ida = (d) => (d.idas || []).reduce((t, i) => t + i.valor, 0), prev = (d) => Math.max(base + ida(d) - d.gasto, 0), flex = (d) => Math.max(prev(d) - ida(d), 0);
  const abertos = R.calendario.filter((d) => !d.concretizado), tot = abertos.reduce((t, d) => t + flex(d), 0), k = tot > 0 ? Math.max(0, 1 - M.coberto / tot) : 1;
  const calendario = R.calendario.map((d) => { if (d.concretizado) return d; const previsto = Math.round(d.gasto + prev(d) - flex(d) * (1 - k)); return { ...d, previsto, cor: cor(previsto, d.limite, R.cfg.tolerancia) }; });
  const previstoRestante = R.totais.previstoRestante - Math.round(tot * (1 - k)), extra = R.totais.previstoRestante - previstoRestante, cats = new Map(R.categorias.map((c) => [c.cat, { ...c }]));
  for (const t of M.tipos) { const c = cats.get(t.cat); if (c) Object.assign(c, { media: c.media - t.cede + t.recebe, cedeu: t.cede, recebeu: t.recebe }); }
  for (const { g } of M.itens) cats.get(g.item.cat).pontual -= g.parte;
  return { ...R, remanejo: M, calendario, categorias: [...cats.values()].sort((a, b) => Math.max(b.media, b.real) - Math.max(a.media, a.real)),
    totais: { ...R.totais, previstoRestante, mediaDia: Math.round(base * k), mediaAntes: R.totais.mediaDia, saldoAntes: R.totais.saldo, projecao: R.totais.projecao - extra, saldo: R.totais.saldo + extra } };
}
/** Quadro das variáveis: realizado x média (sem os pontuais), gasto total x o que cabe no ciclo, e a situação de cada categoria com os gastos que a formam. */
export function quadroVariaveis(R) {
  const compara = (feito, total) => ({ feito, total, resta: Math.max(0, total - feito), passou: Math.max(0, feito - total), pct: total > 0 ? Math.round((feito / total) * 100) : null, fracao: total > 0 ? Math.min(1, Math.max(0, feito / total)) : feito > 0 || total < 0 ? 1 : 0 });
  const cats = R.categorias.filter((c) => c.media || c.real || c.pontual).map((c) => {
    const x = compara(c.real - c.pontual, c.media);
    const estado = c.media > 0 ? (x.passou ? 'passou' : x.pct >= 90 ? 'perto' : 'dentro') : x.feito ? 'semmedia' : 'pontual', gastos = R.gastos.filter((g) => g.item.cat === c.cat).sort((a, b) => (a.data < b.data ? 1 : -1));
    return { cat: c.cat, ...x, cedeu: c.cedeu || 0, recebeu: c.recebeu || 0, idas: (R.idas || []).filter((i) => i.cat === c.cat), pontual: c.pontual, estado: estado === 'pontual' && gastos.length && gastos.every((g) => g.item.regular) ? 'regular' : estado, gastos };
  });
  const pontual = R.categorias.reduce((a, c) => a + c.pontual, 0);
  return { estimado: compara(R.totais.real - pontual, R.totais.media), orcamento: compara(R.totais.real, R.totais.disponivelF), pontual, cats };
}
/** Regra por nome de loja: `nomes` são começos de palavra ("=xx" pede o nome inteiro) e `exceto`, os que não entram. `forma` limita a regra a um cartão e `portador`, ao titular dele. Ela só sugere: a compra continua a classificar. */
export function regraDeNome(regras, desc, { forma = '', portador } = {}) {
  const t = ` ${String(desc).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()}`, tem = (l) => (l || []).some((n) => (n[0] === '=' ? t === ` ${n.slice(1)}` : t.includes(` ${n}`)));
  return regras.find((r) => Array.isArray(r.nomes) && (!r.forma || String(forma).trim().toLowerCase() === r.forma.toLowerCase()) && (!r.portador || r.portador === portador) && tem(r.nomes) && !tem(r.exceto)) || null;
}
/** Compras que uma regra com `alerta` manda conferir (ex.: assinatura cancelada que cobrou de novo a partir de `desde`). */
export function aConferir(dados) {
  const regras = vivos(dados, 'regra').filter((r) => r.alerta); if (!regras.length) return [];
  return Object.entries(dados.itens).filter(([, g]) => g.k === 'gasto' && !g.x && !g.visto).map(([id, g]) => ({ id, g, r: regraDeNome(regras.filter((r) => !r.desde || g.data >= r.desde), g.desc, g) })).filter((x) => x.r);
}
/** Regra com `nome`: o lançamento passa a se chamar assim e o nome que veio do banco não é guardado. Só age enquanto o nome antigo está lá. */
export function comNome(g, regras) {
  const r = regraDeNome(regras.filter((x) => x.nome), g.desc, g); if (!r || g.desc === r.nome) return g;
  const para = g.dono === 'aberto' ? sugestaoDe(g, [r]) : '', [dono, local] = para.split('|');
  return { ...g, desc: r.nome, cat: r.cat || g.cat, pontual: r.pontual || g.pontual, ...(para ? { dono, local: dono === 'casal' ? local || null : undefined, man: true, sug: undefined } : {}) };
}
/** Diz por que um gasto parece pontual, ou null se parece recorrente. Vale o tipo de gasto (categoria presente em pelo menos três ciclos), não só a loja;
 *  dentro de um tipo recorrente, só é pontual o valor muito acima do habitual em loja que não se repete em outro ciclo. Sem três ciclos de histórico, não opina. */
export function avaliaPontual(gastos, recorrentes = []) {
  const ciclo = (d) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() - 20); return t.toISOString().slice(0, 7); }, base = gastos.filter((g) => !g.x && g.valor > 0 && g.data);
  const lojas = new Map(), cats = new Map(), poe = (m, k, c, v) => { if (!m.has(k)) m.set(k, { ciclos: new Set(), valores: [] }); m.get(k).ciclos.add(c); m.get(k).valores.push(v); };
  for (const g of base) { const c = ciclo(g.data); poe(lojas, chaveLoja(g.desc), c, g.valor); if (!g.pontual) poe(cats, g.cat, c, g.valor); }
  const historico = new Set(base.map((g) => ciclo(g.data))).size, meio = new Map([...cats].map(([k, x]) => [k, x.valores.sort((a, b) => a - b)[x.valores.length >> 1]]));
  return (g) => {
    if (historico < 3 || !(g.valor > 0)) return null;
    const outros = new Set(lojas.get(chaveLoja(g.desc))?.ciclos); outros.delete(ciclo(g.data)); if (outros.size) return null;
    const cat = cats.get(g.cat), recorre = recorrentes.includes(g.cat) || (g.cat !== 'Outros' && cat?.ciclos.size >= 3);
    if (!recorre) return 'este tipo de gasto não se repete mês a mês';
    return cat && g.valor > Math.max(50000, meio.get(g.cat) * 10) ? `valor muito acima do habitual em ${g.cat}` : null;
  };
}
/** Gastos ainda sem marca de pontual que parecem ser. Os que uma pessoa marcou ou desmarcou (`pm`) ficam como estão. */
export function pontuaisDe(dados) {
  const l = Object.entries(dados.itens).filter(([, g]) => g.k === 'gasto' && !g.x), diz = avaliaPontual(l.map(([, g]) => g), Object.values(dados.itens).filter((m) => m.k === 'media' && !m.x).map((m) => m.cat));
  return l.filter(([, g]) => !g.pontual && !g.pm && !g.parte && g.tot === undefined).map(([id, g]) => ({ id, g, motivo: diz(g) })).filter((x) => x.motivo);
}
/** Regras que valem, ao chegar, para tudo o que já está lançado da loja, também o que foi classificado à mão: `corrige` muda a categoria e `define`, de quem é.
 *  Quem pagou fica; um local já escolhido só se perde se a despesa não era do casal. Partes de compra dividida mantêm o dono que a pessoa deu. */
export function corrigidas(itens, regras) {
  const l = regras.filter((r) => (r.corrige && r.cat) || r.define); if (!l.length) return [];
  return Object.entries(itens).filter(([, g]) => g.k === 'gasto' && !g.x).map(([id, g]) => {
    const r = regraDeNome(l, g.desc, g), novo = {}, [dono, local] = (r?.define ? sugestaoDe(g, [r]) : '').split('|');
    if (r?.corrige && r.cat && r.cat !== g.cat) novo.cat = r.cat;
    if (dono && dono !== g.dono && !g.parte && g.tot === undefined) Object.assign(novo, { dono, local: dono === 'casal' ? local || null : undefined, suporta: undefined, man: true, quem: g.quem || g.portador || null });
    else if (dono === 'casal' && g.dono === 'casal' && local && !g.local) Object.assign(novo, { local, man: true });
    return { id, g, novo };
  }).filter((x) => Object.keys(x.novo).length);
}
/** Para quem sugerir. "titular" é a pessoa do cartão ou da conta. */
export function sugestaoDe(g, regras) { const r = regraDeNome(regras, g.desc, g); return r ? (r.para === 'titular' ? g.portador || g.por || '' : r.para) : g.sug || ''; }
/** Recomeço único da classificação: compras de cartão ou conta classificadas até `ate` voltam a "a classificar", com as sugestões; as de `firmes` ficam como a pessoa explicou.
 *  A mudança sai datada de `ate + 1`, para nunca vencer uma escolha posterior feita em outro aparelho. Também esquece as escolhas de loja aprendidas até ali. */
export function recomeco(dados, { ate, firmes = {} }) {
  const nomes = Object.values(dados.itens).filter((r) => r.k === 'regra' && !r.x && r.nomes), compras = [], regras = [];
  for (const [id, g] of Object.entries(dados.itens)) {
    if (g.x || !(g.u <= ate)) continue;
    if (g.k === 'regra' && !g.nomes && g.para !== 'feito') { regras.push({ id, antes: g }); continue; }
    if (g.k !== 'gasto' || !g.cartao || g.parte || g.tot !== undefined) continue;
    const f = firmes[id], r = regraDeNome(nomes, g.desc, g), [dono, local] = (f?.para || 'aberto').split('|'), cat = f?.cat || (r?.fixaCat && !r.corrige && r.cat) || g.cat;
    if (dono === g.dono && (dono !== 'casal' || (local || null) === (g.local || null)) && cat === g.cat) continue;
    compras.push({ id, antes: g, depois: { ...g, dono, local: dono === 'casal' ? local || null : undefined, suporta: undefined, cat, man: f ? true : undefined, quem: g.portador || g.quem || null, vp1: undefined, u: ate + 1 } });
  }
  return { compras, regras };
}
/** Nomes de intermediários: a mesma palavra cobre compras muito diferentes, então a escolha de uma pouco diz sobre as outras. */
export const lojaGenerica = (desc) => /apple|google|mercado ?pago|mercado ?livre|ifood$|ifood ?club|paypal|pagseguro|amazon|shopee|tiktok/i.test(desc);
/** O mesmo lugar escrito de formas diferentes: sem o prefixo da maquininha, sem números e com o fim cortado. */
export function similar(a, b) {
  const n = (d) => { const t = String(d).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), p = t.replace(/^(dl|ifd|cappta|ebn|pg|mp|pag|ec|evo|vindi) *\*/, ''); return p.replace(/[^a-z]/g, '') || t.trim(); };
  const x = n(a), y = n(b), [c, l] = x.length <= y.length ? [x, y] : [y, x];
  return x === y || (c.length >= 8 && l.startsWith(c));
}
const GENERICAS = new Set('assinatura plano celular telefone internet seguro mercado cartao conta parcela mensalidade anual mensal pagamento servico servicos casa para com'.split(' '));
const palavras = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z]+/).filter((p) => p.length > 2);
/** Conta fixa já cadastrada que uma linha de fatura parece repetir: palavra própria do nome em comum e valor próximo. */
export const pareceFixa = (dados, i) => { const l = palavras(i.desc); return vivos(dados, 'fixa').find((f) => (!f.status || f.status === 'ativa') && Math.abs(f.valor - i.valor) <= f.valor * 0.25 && palavras(f.desc).some((n) => !GENERICAS.has(n) && l.some((p) => p === n || (n.length > 3 && p.startsWith(n))))); };
export const mesmaCompra = (a, b) => a.data === b.data && a.valor === b.valor && a.desc.trim().toLowerCase() === b.desc.trim().toLowerCase();

/** Cruza lançamentos novos com os que já existem, um para um: duas compras iguais de verdade só somem se as duas já estiverem lançadas.
 *  Devolve, para cada novo já visto, { certeza, g }. Certeza: mesma data e valor, e o mesmo lugar. Dúvida: mesma data e valor com outro nome,
 *  ou o mesmo lugar e valor em data próxima vindo de outra fonte (cartão, conta). Na dúvida, quem decide é a pessoa. */
export function cruza(existentes, novos) {
  existentes = existentes.filter((g) => !g.parte); // compra dividida: vale o total da original
  const quando = (g) => g.orig || g.data, quanto = (g) => g.tot ?? g.valor, usados = new Set(), res = new Map(), longe = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;
  const passo = (certeza, serve) => novos.forEach((n, i) => { if (res.has(i)) return; const g = existentes.find((x) => !usados.has(x) && quanto(x) === n.valor && serve(x, n)); if (g) { usados.add(g); res.set(i, { certeza, g }); } });
  const fonte = (g) => String(g.forma || '').trim().toLowerCase();
  passo(true, (g, n) => mesmaCompra({ ...g, valor: quanto(g), data: quando(g) }, { ...n, data: quando(n) }));
  passo(true, (g, n) => quando(g) === quando(n) && similar(g.desc, n.desc));
  passo(false, (g, n) => quando(g) === quando(n));
  passo(false, (g, n) => (fonte(g) !== fonte(n) || !g.cartao || g.informado) && similar(g.desc, n.desc) && longe(quando(g), quando(n)) <= 3);
  return res;
}
/** Divide uma compra: cada parte vira um gasto próprio e a original fica com o resto. Guarda em `tot` o valor do extrato, para reconhecê-la se vier de novo. */
export function divide(g, partes) {
  const soma = partes.reduce((a, p) => a + p.valor, 0), s = Math.sign(g.valor);
  if (!partes.length || partes.some((p) => Math.sign(p.valor) !== s) || Math.abs(soma) >= Math.abs(g.valor)) return null;
  const { id, u, tot, ...base } = g, resto = g.valor - soma, vp = (v) => (g.quem === 'dois' && Number.isSafeInteger(g.vp1) ? { vp1: Math.round((g.vp1 * v) / g.valor) } : {});
  const novas = partes.map((p) => ({ ...base, ...p, ...vp(p.valor), parte: g.parte || id }));
  const ficou = { ...g, valor: resto, ...(g.parte ? {} : { tot: tot ?? g.valor }), ...(g.quem === 'dois' && Number.isSafeInteger(g.vp1) ? { vp1: g.vp1 - novas.reduce((a, n) => a + n.vp1, 0) } : {}) }; delete ficou.u;
  return [ficou, ...novas];
}
/** O que um conjunto de dados recebido mudaria no painel, já completado com o que existe. Nada é gravado aqui.
 *  estrito (caixa de entrada): o que foi apagado no painel continua apagado e o resultado precisa estar completo. */
/** `outra`: a pessoa já confirmou que é outra compra, então não passa pela conferência de repetidas. */
export function planejaEntrada(dados, novo, estrito) {
  const p = { regs: [], novos: [], alterados: [], retirados: [], repetidas: [], duvidas: [], mantidos: [] };
  const meus = Object.entries(dados.itens).filter(([id, g]) => g.k === 'gasto' && !g.x && !(id in novo)).map(([, g]) => g);
  const chegam = Object.entries(novo).filter(([id, r]) => r.k === 'gasto' && !r.x && r.desc && !r.outra && (!dados.itens[id] || dados.itens[id].x)), vistos = cruza(meus, chegam.map(([, r]) => r)), ja = new Map(chegam.map(([id], i) => [id, vistos.get(i)]));
  const limpa = ({ u, ...r }) => JSON.stringify(Object.entries(r).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)));
  for (const [id, chega] of Object.entries(novo)) {
    const a = dados.itens[id], r = { ...chega };
    if (a && !a.x && typeof a.foraCaixa === 'boolean') delete r.foraCaixa; // a pessoa já escolheu se conta
    if (a && !a.x && a.k === 'divida' && a.posicao && r.posicao) {
      if (a.posicao > r.posicao) { delete r.posicao; delete r.valor; delete r.titulos; }
      if (r.indices) { const meses = new Map([...r.indices, ...(a.indices || [])].map((i) => [i.mes, i])); r.indices = [...meses.values()].sort((x, y) => (x.mes < y.mes ? -1 : 1)); }
    }
    if (a && !a.x && ['guardado', 'limite', 'saldo'].includes(a.k) && r.data && a.data > r.data) { delete r.data; delete r.valor; delete r.usado; } // posição mais nova que a do envio
    if (a?.k === 'config' && a.coberto && r.coberto) { // o extrato mais recente de cada conta vale, venha de onde vier
      const junto = {}; for (const c of [a.coberto, r.coberto]) for (const [q, l] of Object.entries(c)) for (const [f, d] of Object.entries(l)) { junto[q] ||= {}; if (!(junto[q][f] >= d)) junto[q][f] = d; }
      r.coberto = junto;
    }
    if (a?.k === 'selado' && !a.x) { p.mantidos.push([id, r]); continue; } // detalhe trancado que esta senha não abre
    if (a?.k === 'ressconf' && !a.x) { delete r.limites; delete r.divide; } // já ajustados no painel
    if (a?.k === 'regra' && !a.x && a.para === 'feito') continue; // acerto único já respondido
    if (r.x) { if (a && !a.x) { if (r.k === 'gasto' && a.cartao && a.dono !== 'aberto') p.mantidos.push([id, a]); else { p.regs.push({ id, k: a.k, x: true }); p.retirados.push([id, a]); } } else if (!a && !estrito) p.regs.push({ id, k: r.k, x: true }); continue; }
    const acerta = r.acerto && a && !a.x && !a.acerto && a.tot === undefined; // correção pedida pela pessoa: vale uma vez, mesmo em compra já classificada
    if (a && !acerta && ((estrito && a.x) || (r.k === 'gasto' && (r.cartao || a.cartao) && (a.x || a.tot !== undefined || a.dono !== 'aberto')))) { p.mantidos.push([id, a.x ? r : a]); continue; }
    const base = a?.x ? {} : a || {};
    if (base.k && base.k !== r.k) throw new Error('formato');
    const d = { ...base, ...(base.quem === 'dois' && 'valor' in r && r.valor !== base.valor ? { quem: null, vp1: undefined } : {}), ...r }; delete d.u;
    if (estrito) confereRegistro(d);
    if (!base.k && ja.get(id)) { if (ja.get(id).certeza) p.repetidas.push([id, r]); else p.duvidas.push([id, { ...d, id }, ja.get(id).g]); continue; }
    if (base.k && limpa(base) === limpa(d)) continue;
    p.regs.push({ ...d, id });
    if (base.k) p.alterados.push([id, base, d]); else p.novos.push([id, d]);
  }
  return p;
}
const mesmaForma = (a, b) => !!a && !!b && String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
/** Gastos feitos com esta conta ou cartão depois da data em que o saldo foi informado. */
const desdeAPosicao = (r, dados) => vivos(dados, 'gasto').filter((g) => !g.parte && mesmaForma(g.forma, r.forma) && g.data > r.data);
/** Reserva guardada no próprio cartão: o que foi usado no cartão fica preso como garantia. O livre não é receita nem entra no limite. */
export function posicaoGuardado(r, dados) {
  const depois = r.forma && r.data ? desdeAPosicao(r, dados).reduce((t, g) => t + (g.tot ?? g.valor), 0) : 0;
  const usado = (r.usado || 0) + depois; return { guardado: r.valor, usado, depois, livre: Math.max(0, r.valor - usado) };
}
/** Dinheiro disponível até a véspera do próximo salário: saldos em conta e reserva, menos o que vence nesse prazo e o que o cartão não cobre.
 *  Mede dinheiro, não orçamento. O limite de cartão que sobra não é somado, porque é dívida. */
export function dinheiroAte(dados, quem, hoje) {
  const saldos = vivos(dados, 'saldo').filter((r) => r.dono === quem); if (!saldos.length) return null;
  const ciclo = cicloEm(config(dados), quem, hoje), fim = ciclo.fim, base = saldos.reduce((m, r) => (r.data > m ? r.data : m), ''), novoU = Math.max(...saldos.map((r) => r.u || 0)) + 6e4;
  const guardados = vivos(dados, 'guardado').filter((r) => r.dono === quem), cartoes = vivos(dados, 'limite').filter((r) => r.dono === quem), fontes = [...saldos, ...guardados, ...cartoes];
  const ids = new Map(Object.entries(dados.itens).map(([id, r]) => [r, id])), pagos = vivos(dados, 'pago');
  const conta = (d) => {
    const R = calcular(d, { visao: quem, dataRef: hoje, hoje });
    const emConta = saldos.map((r) => ({ r, livre: r.valor - desdeAPosicao(r, d).reduce((t, g) => t + (g.tot ?? g.valor), 0) })), reservas = guardados.map((r) => ({ r, livre: posicaoGuardado(r, d).livre }));
    const cartao = cartoes.map((r) => { const x = posicaoLimite(r, d, hoje, fim); return { r, livre: x.livre, soma: x.soma, falta: Math.max(0, x.soma - x.livre), sobra: Math.max(0, x.livre - x.soma) }; });
    const outros = R.gastos.filter((g) => g.data > base && !fontes.some((r) => mesmaForma(g.item.forma, r.forma))).reduce((t, g) => t + g.parte, 0);
    const entradas = R.receitas.filter((o) => o.item.data && o.data > base).reduce((t, o) => t + o.parte, 0);
    const contas = R.fixas.filter((o) => o.parte > 0 && !cartoes.some((r) => mesmaForma(o.item.forma, r.forma)) && (o.real === null || pagos.some((p) => p.conta === ids.get(o.item) && p.mes === o.chave && (p.u || 0) > novoU)))
      .map((o) => ({ id: ids.get(o.item), desc: o.item.desc, data: o.data, valor: o.parte, paga: o.real !== null, fora: !!o.item.foraCaixa }));
    const s = (l, k) => l.reduce((t, x) => t + x[k], 0), total = s(emConta, 'livre') + s(reservas, 'livre') + entradas - outros - s(contas.filter((c) => !c.fora), 'valor') - s(cartao, 'falta');
    return { emConta, reservas, cartao, outros, entradas, contas, total };
  };
  const agora = conta(dados), comecou = hoje > base, semHoje = comecou ? conta({ ...dados, itens: Object.fromEntries(Object.entries(dados.itens).filter(([, g]) => !(g.k === 'gasto' && g.data === hoje))) }) : agora;
  const de = comecou ? hoje : somaDias(base, 1), dias = Math.max(1, Math.round((Date.parse(fim) - Date.parse(de)) / 864e5) + 1);
  return { ...agora, base, de, fim, dias, comecou, meta: Math.floor(Math.max(0, semHoje.total) / dias), gastoHoje: semHoje.total - agora.total };
}
/** Estimativa do que um atraso no cartão custa até uma data: juros simples por dia (taxaMes em centésimos de %) e IOF de crédito (0,38% + 0,0082% ao dia). */
export function estimaJuros(a) {
  if (!(a.taxaMes > 0) || !a.venc || !a.jurosAte || a.jurosAte <= a.venc) return null;
  const dias = Math.round((Date.parse(a.jurosAte) - Date.parse(a.venc)) / 864e5), porDia = a.valor * a.taxaMes / 1e4 / 30;
  return { dias, porDia: Math.round(porDia), juros: Math.round(porDia * dias), iof: Math.round(a.valor * (0.0038 + 0.000082 * dias)) };
}
/** Dívida corrigida por um índice mensal (ex.: CUB), a partir da posição informada pelo credor. Estimativa: só a correção, sem juros nem multa.
 *  valor: saldo na data `posicao`; indices: [{ mes: 'aaaa-mm', valor }]; pagos: [{ data, valor }], corrigidos desde o mês em que foram feitos. */
export function corrigeDivida(d, hoje) {
  if (!d.posicao) return null;
  const mesPos = d.posicao.slice(0, 7), serie = (d.indices || []).filter((i) => i.mes >= mesPos && i.mes <= hoje.slice(0, 7)).sort((a, b) => (a.mes < b.mes ? -1 : 1));
  const pagos = (d.pagos || []).filter((p) => p.data > d.posicao && p.data <= hoje).sort((a, b) => (a.data < b.data ? -1 : 1)), pago = pagos.reduce((t, p) => t + p.valor, 0);
  if (serie[0]?.mes !== mesPos) return { saldo: Math.max(0, d.valor - pago), correcao: 0, pago, pagos, mes: null, fator: 1 };
  const em = (mes) => serie.filter((i) => i.mes <= mes).at(-1).valor; let saldo = d.valor, base = serie[0].valor;
  for (const p of pagos) { const n = em(p.data.slice(0, 7)); saldo = Math.max(0, saldo * n / base - p.valor); base = n; }
  const fim = serie.at(-1); saldo = Math.round(saldo * fim.valor / base);
  return { saldo, correcao: saldo ? saldo - d.valor + pago : 0, pago, pagos, mes: fim.mes, fator: fim.valor / serie[0].valor, atrasada: fim.mes < hoje.slice(0, 7) };
}
/** Limite livre de um cartão numa data, menos as compras lançadas depois dela, e as cobranças automáticas até o fechamento.
 *  previstas: [{ dia, desc, valor }]. Limite de cartão não é dinheiro: nada daqui entra no limite diário nem na previsão. */
export function posicaoLimite(r, dados, hoje, ate = r.fecha) {
  const compras = desdeAPosicao(r, dados), usadas = new Set(), previstas = [];
  const depois = compras.reduce((t, g) => t + (g.tot ?? g.valor), 0), livre = r.valor - depois;
  for (let d = somaDias(r.data, 1), n = 0; d <= ate && n < 62; d = somaDias(d, 1), n++) {
    const dia = +d.slice(8), fimMes = +somaDias(d, 1).slice(8) === 1;
    for (const p of r.previstas || []) {
      if (!(p.dia === dia || (fimMes && p.dia > dia))) continue;
      const g = compras.find((x) => !usadas.has(x) && similar(x.desc, p.desc) && Math.abs(Date.parse(x.data) - Date.parse(d)) <= 4 * 864e5);
      if (g) usadas.add(g); else previstas.push({ data: d, desc: p.desc, valor: p.valor });
    }
  }
  const soma = previstas.reduce((t, p) => t + p.valor, 0);
  return { livre, depois, previstas, soma, passa: Math.max(0, soma - livre), vencida: hoje > r.fecha };
}
function confereRegistro(r) {
  const texto = (v) => typeof v === 'string' && v.trim() !== '', valor = Number.isSafeInteger(r.valor), dono = ['p1', 'p2', 'casal', 'aberto'].includes(r.dono), dia = (v) => typeof v === 'string' && dataValida(v);
  const ok = { gasto: () => valor && dono && texto(r.desc) && texto(r.cat) && dia(r.data), receita: () => valor && dono && texto(r.desc), desconto: () => valor && dono && texto(r.desc), fixa: () => valor && dono && texto(r.desc),
    media: () => valor && dono && texto(r.cat), dia: () => dono, pago: () => valor && texto(r.conta) && texto(r.mes), atrasado: () => valor && texto(r.desc) && (!r.venc || dia(r.venc)), divida: () => valor && texto(r.desc) && (!r.posicao || dia(r.posicao)) && [['indices', 'mes'], ['pagos', 'data'], ['titulos', 'venc']].every(([l, c]) => r[l] === undefined || (Array.isArray(r[l]) && r[l].every((i) => Number.isSafeInteger(i.valor) && i.valor > 0 && dia(c === 'mes' ? `${i.mes}-01` : i[c])))), limite: () => valor && texto(r.desc) && texto(r.forma) && dono && dia(r.data) && dia(r.fecha) && (r.previstas === undefined || (Array.isArray(r.previstas) && r.previstas.every((p) => texto(p.desc) && Number.isSafeInteger(p.valor) && p.dia >= 1 && p.dia <= 31))), saldo: () => valor && texto(r.desc) && dono && dia(r.data), guardado: () => valor && texto(r.desc) && dono && dia(r.data) && (r.usado === undefined || Number.isSafeInteger(r.usado)), regra: () => texto(r.loja) && texto(r.para), config: () => true, ressconf: () => typeof r.limites === 'object', emfolha: () => valor && texto(r.desc) && ['p1', 'p2'].includes(r.dono) && ['p1', 'p2'].includes(r.pagador) && r.dono !== r.pagador, ressarc: () => valor && dia(r.data) && Array.isArray(r.partes) && r.partes.every((p) => Number.isSafeInteger(p.valor) && ['p1', 'p2'].includes(p.por) && SITUACOES_RESS.includes(p.sit) && dia(`${p.mes}-01`)) }[r.k];
  if (!ok?.()) throw new Error('formato');
}
