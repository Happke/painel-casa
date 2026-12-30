// Parte reservada: os descontos em folha e as dívidas individuais de cada pessoa só abrem com a senha do dono.
// No cofre comum fica cada registro reservado já trancado ("selado") e a soma dos descontos por ciclo ("somadesc")
// e as amortizações já pagas, sem nome nem saldo ("amort").
import * as K from './cofre.js?v=36';
import { config, ocorrencias, somaDias, cicloDe, ehParcela } from './calc.js?v=36';

const PESSOAS = ['p1', 'p2'];

/** Diz de quem é cada registro reservado. Depois de reservado, o registro leva a marca "so" e não volta a ser comum. */
export function donos(itens) {
  const porId = new Map();
  for (const [id, r] of Object.entries(itens)) {
    if (r.k === 'desconto' && r.x) porId.set(id, r.so || 'p1'); // apagado antes desta proteção, quando só a primeira pessoa tinha senha: os pagamentos dele continuam reservados
    else if (r.so || ((r.k === 'desconto' || (!r.x && ehParcela(r))) && PESSOAS.includes(r.dono))) porId.set(id, r.so || r.dono);
  }
  return (id, r) => {
    if (r.x) return null;
    if (r.so) return r.so;
    if (r.k === 'desconto' || r.k === 'fixa') return porId.get(id) || null;
    if (r.k === 'guardado' || r.k === 'limite' || r.k === 'saldo') return PESSOAS.includes(r.dono) ? r.dono : null;
    if (r.k === 'divida' || r.k === 'atrasado') return r.dono === 'casal' ? null : r.dono || 'p1'; // sem dono: cadastrada quando só a primeira pessoa tinha senha
    if (r.k === 'pago') return porId.get(r.conta) || null;
    if (r.k === 'caixa') return 'p1';
    return null;
  };
}
/** Põe a marca de reservado e refaz a soma dos descontos. Mantém o carimbo de quem não mudou. */
export function prepara(dados, eu, completo = true) {
  const itens = { ...dados.itens }, de = donos(itens);
  for (const [id, r] of Object.entries(itens)) { const d = de(id, r); if (d === eu && !r.so) { const { u, ...x } = r; itens[id] = { ...x, so: d, u }; } } // u por último: a ordem dos campos entra na comparação entre versões
  if (!completo) return { ...dados, itens }; // há registros que esta senha não abre: a soma guardada continua valendo
  const cfg = config(dados), pagos = {}, descontos = Object.entries(itens).filter(([, r]) => r.k === 'desconto' && !r.x && r.dono === eu);
  for (const p of Object.values(itens)) if (p.k === 'pago' && !p.x) (pagos[p.conta] ||= {})[p.mes] = p.valor;
  // Uma soma por ciclo, individual e conjunto: os totais batem com os do dono e nenhum dia de desconto aparece.
  const ano = +new Date().getFullYear(), lista = [];
  if (descontos.length) for (const dia of [...new Set([cfg.inicios[eu] || 1, cfg.inicios.nos || 1])]) for (let c = cicloDe(dia, `${(cfg.historico || cfg.inicio || `${ano}`).slice(0, 4)}-01-01`); c.ini <= `${ano + 3}-12-31`; c = cicloDe(dia, somaDias(c.fim, 1))) {
    const v = descontos.reduce((t, [id, r]) => t + ocorrencias(r, c.ini, c.fim, cfg.inicios[eu] || 1, pagos[id]).reduce((a, o) => a + o.valor, 0), 0);
    if (v) lista.push([c.ini, c.fim, v]);
  }
  const poe = (id, k, l) => { const antes = itens[id]; if (l.length ? JSON.stringify(antes?.lista) !== JSON.stringify(l) : antes && antes.lista?.length) itens[id] = { k, dono: eu, lista: l, u: Math.max(Date.now(), (antes?.u || 0) + 1) }; };
  poe(`soma_${eu}`, 'somadesc', lista);
  // Parcelas de dívida: para o outro vão só a data e o valor do que já foi pago; o previsto não sai daqui.
  poe(`amort_${eu}`, 'amort', Object.entries(itens).filter(([id, r]) => !r.x && r.dono === eu && ehParcela(r) && pagos[id])
    .flatMap(([id, r]) => Object.keys(pagos[id]).flatMap((m) => ocorrencias(r, `${m}-01`, `${m}-${String(new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 0)).getUTCDate()).padStart(2, '0')}`, cfg.inicios[eu] || 1, pagos[id])))
    .filter((o) => o.real !== null).map((o) => [o.data, o.real]).sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[1] - y[1])));
  return { ...dados, itens };
}
const contexto = (id, de, u) => `painel:selo:1:${de}:${id}:${u}`;
/** O que vai para fora do aparelho: os registros reservados saem trancados. O cache evita trancar de novo o que não mudou. */
export async function selar(dados, eu, priv, cache) {
  const itens = { ...dados.itens }, de = donos(itens);
  const lista = Object.entries(itens).filter(([id, r]) => de(id, r) === eu);
  for (const [id, r] of lista) {
    const c = cache.get(id), claro = JSON.stringify(r);
    if (c && c.claro === claro) { itens[id] = c.selo; continue; }
    const { u, ...resto } = r, selo = { k: 'selado', de: eu, u, ...(await K.trancarSelo(priv, resto, contexto(id, eu, u))) };
    cache.set(id, { claro, selo }); itens[id] = selo;
  }
  return { ...dados, itens };
}
/** Abre o que é meu. O que é do outro continua selado e é devolvido como veio. */
export async function desselar(dados, eu, priv, cache) {
  const itens = { ...dados.itens }, de = donos(itens); let presos = 0;
  const aberto = Object.entries(itens).some(([id, r]) => de(id, r) === eu); // reservado que ainda está no cofre comum
  for (const [id, r] of Object.entries(itens)) if (r.k === 'selado' && !r.x && r.de === eu) {
    try { if (!priv) throw new Error(); itens[id] = { ...(await K.abrirSelo(priv, r, contexto(id, eu, r.u))), u: r.u }; cache.set(id, { claro: JSON.stringify(itens[id]), selo: r }); } catch { presos++; }
  }
  return { dados: { ...dados, itens }, presos, aberto };
}
