// Todos os nomes e valores destes testes são inventados.
import test from 'node:test'; import assert from 'node:assert/strict';
import * as C from '../js/calc.js';
const base = (extra = {}, cfg = {}) => ({ versao: 1, itens: { config: { k: 'config', u: 1, inicios: { p1: 21, p2: 5, nos: 21 }, nomes: { p1: 'A', p2: 'B' }, divisaoP1: 100, tolerancia: 5, inicio: '2026-12-21', ...cfg }, ...extra } });
const g = (data, valor, dono = 'p1', cat = 'X') => ({ k: 'gasto', u: 1, data, valor, dono, cat, desc: 'd' });
const rec = (valor, dono = 'p1') => ({ k: 'receita', u: 1, valor, dono, dia: 21, desc: 'r' });

test('ciclos', () => {
  assert.deepEqual(C.cicloDe(21, '2026-12-30'), { ini: '2026-12-21', fim: '2027-01-20', n: 31 });
  assert.deepEqual(C.cicloDe(21, '2027-01-20'), { ini: '2026-12-21', fim: '2027-01-20', n: 31 });
  assert.equal(C.cicloDe(21, '2027-01-21').ini, '2027-01-21');
  assert.deepEqual(C.cicloDe(1, '2028-02-10'), { ini: '2028-02-01', fim: '2028-02-29', n: 29 });
});
test('valores digitados', () => {
  for (const [t, v] of [['1.234,56', 123456], ['1234,5', 123450], ['R$ 80', 8000], ['-15,00', -1500], ['1.234', 123400], ['12.50', 1250], ['0', 0], ['', null], ['abc', null], ['1,2,3', null], ['12.34,5', null]]) assert.equal(C.lerValor(t), v, t);
});
test('contas mensais: dia curto, suspensa, valor real do mês e data única', () => {
  const f = { valor: 100, dia: 31, status: 'ativa' };
  assert.deepEqual(C.ocorrencias(f, '2027-02-01', '2027-02-28', 1).map((o) => o.data), ['2027-02-28']);
  assert.equal(C.ocorrencias({ ...f, status: 'suspensa' }, '2027-02-01', '2027-02-28', 1).length, 0);
  assert.equal(C.ocorrencias({ ...f, dia: 5 }, '2026-12-21', '2027-01-20', 1, { '2027-01': 90 })[0].valor, 90);
  assert.equal(C.ocorrencias({ valor: 1, data: '2027-01-02' }, '2026-12-21', '2027-01-20', 1).length, 1);
  for (let d = 1; d <= 28; d++) assert.equal(C.ocorrencias({ valor: 1, dia: d }, '2026-12-21', '2027-01-20', 1).length, 1);
});
test('partes do casal somam o total', () => { for (const v of [1, 3, 999, -7]) for (const p of [0, 33, 50, 100]) assert.equal(C.parteDe(v, { dono: 'casal' }, 'p1', { divisaoP1: p, locais: {} }) + C.parteDe(v, { dono: 'casal' }, 'p2', { divisaoP1: p, locais: {} }), v); });
test('limite recalcula com o que foi gasto', () => {
  const d = base({ r: rec(310000), g1: g('2026-12-21', 10000), g2: g('2026-12-22', 40000) });
  const R = C.calcular(d, { visao: 'p1', dataRef: '2026-12-22', hoje: '2026-12-23' });
  assert.equal(R.calendario[0].limite, 10000); assert.equal(R.calendario[0].cor, 'amarelo');
  assert.equal(R.calendario[1].limite, 10000); assert.equal(R.calendario[1].cor, 'vermelho');
  assert.equal(R.totais.limiteHoje, Math.round(260000 / 29)); assert.equal(R.totais.diasAbertos, 29);
});
test('dia passado sem lançamento segue como previsão; "sem gasto" concretiza', () => {
  const m = { k: 'media', u: 1, cat: 'X', valor: 31000, meses: 1, dono: 'p1' };
  let R = C.calcular(base({ r: rec(310000), m }), { visao: 'p1', dataRef: '2026-12-25', hoje: '2026-12-25' });
  assert.equal(R.calendario[0].concretizado, false); assert.equal(R.calendario[0].previsto, 1000); assert.equal(R.calendario[0].cor, 'verde');
  assert.equal(R.totais.projecao, 31000); assert.equal(R.totais.saldo, 279000);
  R = C.calcular(base({ r: rec(310000), m, z: { k: 'dia', u: 1, dono: 'p1', data: '2026-12-21' } }), { visao: 'p1', dataRef: '2026-12-25', hoje: '2026-12-25' });
  assert.equal(R.calendario[0].concretizado, true); assert.equal(R.totais.projecao, 30000);
});
test('visões: individual, casal e conjunto', () => {
  const d = base({ r: rec(100000), r2: rec(50000, 'p2'), a: g('2026-12-22', 1000), b: g('2026-12-22', 2000, 'p2'), c: g('2026-12-22', 4001, 'casal') }, { divisaoP1: 50 });
  const real = (visao, filtro = 'tudo') => C.calcular(d, { visao, filtro, dataRef: '2026-12-22', hoje: '2026-12-22' }).totais.real;
  assert.equal(real('p1'), 1000 + 2001); assert.equal(real('p2'), 2000 + 2000); assert.equal(real('nos'), 7001);
  assert.equal(real('nos', 'casal'), 4001); assert.equal(real('nos', 'individual'), 3000);
  assert.equal(C.calcular(d, { visao: 'p2', dataRef: '2026-12-22', hoje: '2026-12-22' }).ciclo.ini, '2026-12-05');
});
test('média passa a incluir ciclo encerrado e completo', () => {
  const it = { r: rec(310000), m: { k: 'media', u: 1, cat: 'X', valor: 31000, meses: 1, dono: 'p1' } };
  C.diasDoCiclo(C.cicloDe(21, '2026-12-21')).forEach((x, i) => { it[`g${i}`] = g(x, 2000); });
  const R = C.calcular(base(it), { visao: 'p1', dataRef: '2027-01-25', hoje: '2027-01-25' });
  assert.equal(R.totais.media, 46500);
  delete it.g5;
  assert.equal(C.calcular(base(it), { visao: 'p1', dataRef: '2027-01-25', hoje: '2027-01-25' }).totais.media, 31000);
});
test('cores nos extremos', () => { assert.equal(C.cor(0, 0, 5), 'amarelo'); assert.equal(C.cor(1, -5, 5), 'vermelho'); assert.equal(C.cor(104, 100, 5), 'amarelo'); assert.equal(C.cor(106, 100, 5), 'vermelho'); assert.equal(C.cor(94, 100, 5), 'verde'); });
test('lista colada', () => {
  const r = C.lerLista('22/12; Café; 12,50; Lazer\n05/01;Pão;1.000,00\nxx\n31/02;Z;1,00\n', { dono: 'p1', ciclo: C.cicloDe(21, '2026-12-30'), hoje: '2026-12-30' });
  assert.deepEqual(r.gastos.map((x) => [x.data, x.valor, x.cat]), [['2026-12-22', 1250, 'Lazer'], ['2027-01-05', 100000, 'Outros']]); assert.equal(r.erros.length, 2);
});
test('sem dados não quebra', () => { for (const visao of ['p1', 'p2', 'nos']) assert.equal(C.calcular({ itens: {} }, { visao, dataRef: '2026-12-30', hoje: '2026-12-30' }).totais.real, 0); });

test('hoje fica em aberto até ser fechado, com limite estável', () => {
  const it = { r: rec(310000), a: g('2026-12-21', 25000) }, op = { visao: 'p1', dataRef: '2026-12-21', hoje: '2026-12-21' };
  let R = C.calcular(base(it), op); assert.equal(R.calendario[0].concretizado, false); assert.equal(R.totais.limiteHoje, 10000); assert.equal(R.calendario[1].limite, 9500);
  R = C.calcular(base({ ...it, f: { k: 'dia', u: 1, dono: 'p1', data: '2026-12-21' } }), op); assert.equal(R.calendario[0].concretizado, true); assert.equal(R.totais.limiteHoje, 9500);
});
test('conjunto não pune dias em que só um lançou', () => {
  const it = { r: rec(310000), r2: rec(0, 'p2') }; for (let i = 0; i < 20; i++) it[`g${i}`] = g(C.somaDias('2026-12-21', i), 10000);
  const R = C.calcular(base(it), { visao: 'nos', dataRef: '2027-01-12', hoje: '2027-01-12' });
  assert.ok(R.calendario.slice(0, 20).every((d) => !d.concretizado && d.cor === 'amarelo')); assert.equal(R.totais.limiteHoje, 10000);
});
test('pagamentos de meses diferentes são registros separados', () => {
  const it = { c: { k: 'fixa', u: 1, dono: 'p1', valor: 100, dia: 5 }, p: { k: 'pago', u: 1, conta: 'c', mes: '2027-01', valor: 90 }, q: { k: 'pago', u: 1, conta: 'c', mes: '2027-02', valor: 80 } };
  const f = (d) => C.calcular(base(it), { visao: 'p1', dataRef: d, hoje: '2026-12-22' }).totais.fixas;
  assert.equal(f('2026-12-22'), 90); assert.equal(f('2027-01-25'), 80); assert.equal(f('2027-02-25'), 100);
});
test('repasse entre os dois: despesa de um, receita do outro, nada no conjunto', () => {
  const d = base({ r: rec(100000), t: { k: 'fixa', u: 1, dono: 'p1', valor: 4000, dia: 21, transf: true } }), v = (visao) => C.calcular(d, { visao, dataRef: '2026-12-22', hoje: '2026-12-22' }).totais;
  assert.equal(v('p1').disponivel, 96000); assert.equal(v('p2').disponivel, 4000); assert.equal(v('nos').disponivel, 100000);
});

const comLocais = { locais: { l1: { nome: 'Cidade A', p1: 100 }, l2: { nome: 'Cidade B', p1: 0 } } };
const op = (visao) => ({ visao, dataRef: '2026-12-22', hoje: '2026-12-25' });
test('local define quem arca; quem pagou de fato prevalece; exceção vale sobre o local', () => {
  const it = { a: { ...g('2026-12-22', 10000, 'casal'), local: 'l1' }, b: { ...g('2026-12-22', 6000, 'casal'), local: 'l2' }, c: { ...g('2026-12-22', 1000, 'casal'), local: 'l1', quem: 'p2' }, d: { ...g('2026-12-22', 300, 'casal'), local: 'l2', suporta: 50 }, e: { ...g('2026-12-22', 900, 'casal'), local: 'l2', quem: 'dois', vp1: 200 } };
  const d = base(it, { ...comLocais, inicios: { p1: 21, p2: 21, nos: 21 } }), real = (v) => C.calcular(d, op(v)).totais.real;
  assert.equal(real('p1'), 10000 + 150 + 200); assert.equal(real('p2'), 6000 + 1000 + 150 + 700); assert.equal(real('nos'), 18200);
  const r = C.resumoCasal(d, op('nos'));
  assert.equal(r.total.pago, 18200); assert.equal(r.total.semQuem, 16300); assert.equal(r.total.base, 1900); assert.equal(r.total.efetivoP1, 200); assert.equal(r.total.pctEfetivo, 10.5); assert.equal(r.total.diferenca, 200 - 1000);
  assert.equal(r.grupos.l1.pctEfetivo, 0); assert.equal(r.grupos.nenhum.pago, 0);
});
test('conta fixa: quem pagou muda de um mês para o outro', () => {
  const d = base({ c: { k: 'fixa', u: 1, dono: 'casal', valor: 1000, dia: 5, local: 'l1' }, p: { k: 'pago', u: 1, conta: 'c', mes: '2027-01', valor: 1100, quem: 'p2' }, q: { k: 'pago', u: 1, conta: 'c', mes: '2027-02', valor: 1000, quem: 'p1' } }, comLocais);
  const e = (ref) => C.resumoCasal(d, { visao: 'nos', dataRef: ref, hoje: '2027-04-01' }).total;
  assert.equal(e('2026-12-22').pctEfetivo, 0); assert.equal(e('2027-01-25').pctEfetivo, 100); assert.equal(e('2027-02-25').pctEfetivo, null); assert.equal(e('2027-02-25').pctPrevisto, 100);
  assert.equal(C.calcular(d, op('p1')).totais.fixas, 0); assert.equal(C.calcular(d, op('nos')).totais.fixas, 1100);
});
test('dados antigos, sem local, dão o mesmo resultado de antes', () => {
  const d = base({ a: g('2026-12-22', 1000, 'casal') }, { divisaoP1: 100 });
  assert.equal(C.calcular(d, op('p1')).totais.real, 1000); assert.equal(C.semLocal(d).length, 1); assert.equal(C.resumoCasal(d, op('nos')).grupos.nenhum.semQuem, 1000);
});
test('média por local soma a média inteira da categoria', () => {
  const it = { m: { k: 'media', u: 1, cat: 'X', valor: 31000, meses: 1, dono: 'casal' } };
  C.diasDoCiclo(C.cicloDe(21, '2026-12-21')).forEach((x, i) => { it[`g${i}`] = { ...g(x, 2000, 'casal'), local: i % 2 ? 'l1' : 'l2' }; });
  const m = C.medias(base(it, comLocais), 'nos', C.cicloDe(21, '2027-01-25'), '2027-01-25');
  assert.equal(m.reduce((t, x) => t + x.media, 0), 46500); assert.equal(m.length, 3);
});
test('média com início futuro não pesa antes nem se dilui nos ciclos anteriores', () => {
  const it = { m: { k: 'media', u: 1, cat: 'X', valor: 1000, meses: 1, dono: 'casal', de: '2027-01-21' } };
  C.diasDoCiclo(C.cicloDe(21, '2026-12-21')).forEach((x, i) => { it[`z${i}`] = { k: 'dia', u: 1, dono: 'p1', data: x }; });
  const t = (d) => C.calcular(base(it), { visao: 'nos', dataRef: d, hoje: '2027-01-25' }).totais.media;
  assert.equal(t('2027-01-10'), 0); assert.equal(t('2027-01-25'), 1000);
});
test('divisão pela receita: líquida ou bruta, com ou sem repasse, e pendente sem receita própria', () => {
  const it = { r1: rec(100000), d1: { k: 'desconto', u: 1, dono: 'p1', valor: 20000, dia: 21 }, t: { k: 'fixa', u: 1, dono: 'p1', valor: 10000, dia: 21, transf: true }, m: { k: 'media', u: 1, cat: 'X', valor: 50000, meses: 1, dono: 'casal', local: 'l1' }, g: { ...g('2026-12-22', 10000, 'casal'), local: 'l1', quem: 'p2' } };
  const f = (extra, cfg) => C.resumoCasal(base({ ...it, ...extra }, { ...comLocais, ...cfg }), op('nos')).receita;
  assert.deepEqual(f().falta, ['p2']); assert.equal(f().pct, null);
  const r2 = { r2: rec(20000, 'p2') };
  let r = f(r2); assert.equal(r.p1, 70000); assert.equal(r.p2, 30000); assert.equal(r.pct, 70);
  assert.deepEqual([r.pessoas.p1.previsto, r.pessoas.p2.previsto, r.pessoas.p1.caberia, r.pessoas.p1.diferenca, r.pessoas.p2.diferenca, r.pessoas.p2.destinou], [35000, 15000, 7000, -7000, 7000, 33.3]);
  assert.equal(f(r2, { rendaRepasse: false }).pct, 80); r = f(r2, { rendaBase: 'bruta', rendaRepasse: false }); assert.equal(r.pct, 83.3);
});
test('conta encerrada mantém os meses pagos; previsto não muda com o valor pago', () => {
  const c = { k: 'fixa', u: 1, dono: 'casal', valor: 1000, dia: 5, local: 'l1' }, p = { k: 'pago', u: 1, conta: 'c', mes: '2027-01', valor: 1100, quem: 'p1' };
  const t = (st, ref = '2026-12-22') => C.resumoCasal(base({ c: { ...c, status: st }, p }, comLocais), { dataRef: ref, hoje: '2027-01-30' }).total;
  assert.deepEqual([t('ativa').previsto, t('ativa').pago], [1000, 1100]); assert.equal(t('encerrada').pago, 1100); assert.equal(t('encerrada', '2027-01-25').previsto, 0);
});
test('médias da mesma categoria: meses diferentes e início próprio em um local', () => {
  const m = (valor, x = {}) => ({ k: 'media', u: 1, cat: 'X', valor, meses: 1, dono: 'casal', ...x });
  const soma = (it, d) => C.medias(base(it, comLocais), 'nos', C.cicloDe(21, d), '2027-02-25');
  assert.equal(soma({ a: m(10000, { meses: 3 }), b: m(5000) }, '2026-12-22')[0].media, 15000);
  const it = { a: m(1000, { local: 'l1' }), b: m(500, { local: 'l2', de: '2027-02-21' }) }; C.diasDoCiclo(C.cicloDe(21, '2026-12-21')).forEach((x, i) => { it[`g${i}`] = { ...g(x, 100, 'casal'), local: 'l1' }; });
  const r = soma(it, '2027-02-25'); assert.equal(r.find((x) => x.local === 'l1').media, 2050); assert.equal(r.find((x) => x.local === 'l2').media, 500);
});
test('estorno não gera percentual enganoso e despesa sem anotação é contada', () => {
  const t = C.resumoCasal(base({ a: { ...g('2026-12-22', 10000, 'casal'), quem: 'p1' }, b: { ...g('2026-12-22', -5000, 'casal'), quem: 'p2' }, c: g('2026-12-22', 100, 'casal'), d: g('2026-12-22', -100, 'casal') }, comLocais), op('nos')).total;
  assert.equal(t.pctEfetivo, null); assert.equal(t.qtdSemQuem, 2);
});
test('compra a classificar pesa para o dono do cartão e uma vez no conjunto; faturas antigas formam a média; pontual fica fora', () => {
  const it = { a: { ...g('2026-12-22', 1000, 'aberto'), cartao: true, portador: 'p1' }, h1: { ...g('2026-10-10', 3000, 'aberto'), cartao: true, portador: 'p2' }, h2: { ...g('2026-11-01', 6000, 'p1'), cartao: true }, h3: { ...g('2026-12-01', 90000, 'p2'), pontual: true, cartao: true }, h4: { ...g('2026-09-10', 5000, 'p1'), cartao: true } };
  const d = base(it, { ...comLocais, historico: '2026-09-21' }), t = (v) => C.calcular(d, op(v)).totais;
  assert.deepEqual([t('p1').real, t('p2').real, t('nos').real], [1000, 0, 1000]);
  assert.deepEqual([t('p1').media, t('p2').media, t('nos').media], [2000, 1500, 3000]);
  assert.deepEqual(C.pessoasAtivas(d), ['p1']); assert.equal(C.calcular(d, op('nos')).calendario[1].concretizado, true);
  assert.equal(C.calcular(d, { ...op('nos'), filtro: 'individual' }).totais.real, 1000);
  assert.equal(C.calcular(d, op('p1')).gastos[0].item.dono, 'aberto');
});
test('despesa individual paga pelo outro', () => {
  const r = C.resumoCasal(base({ a: { ...g('2026-12-22', 1000, 'p2'), quem: 'p1' }, b: { ...g('2026-12-22', 500, 'p1'), quem: 'p1' } }), op('nos'));
  assert.deepEqual(r.peloOutro, { p1: 1000, p2: 0 }); assert.equal(r.total.pago, 0);
});
test('nome da loja e conta fixa reconhecida', () => {
  assert.equal(C.chaveLoja('IFD*XIS DO JOSE MODELO LA'), C.chaveLoja('IFD*XIS DO JOSÉ MODELO LANCH')); assert.equal(C.chaveLoja('99*'), '99*');
  const d = base({ f: { k: 'fixa', u: 1, dono: 'p1', desc: 'Streaming Modelo', valor: 5000, dia: 3 } });
  assert.ok(C.pareceFixa(d, { desc: 'STREAMING*MOD', valor: 5500 })); assert.ok(!C.pareceFixa(d, { desc: 'STREAMING*MOD', valor: 9000 }));
  const c = base({ n: { k: 'fixa', u: 1, dono: 'p1', desc: 'Assinatura Modelo', valor: 5000, dia: 3 }, t: { k: 'fixa', u: 1, dono: 'p1', desc: 'ABC celular', valor: 5000, dia: 3 }, s: { k: 'fixa', u: 1, dono: 'p1', desc: 'Mercado seguro', valor: 9000, dia: 3 } });
  assert.ok(C.pareceFixa(c, { desc: 'MODELO.COM', valor: 5000 })); assert.ok(C.pareceFixa(c, { desc: 'ABC SA', valor: 5100 })); assert.ok(!C.pareceFixa(c, { desc: 'SUPERMERCADO X', valor: 9000 }));
  assert.notEqual(C.chaveLoja('MERCADOLIVRE*LOJAA'), C.chaveLoja('MERCADOLIVRE*LOJAB'));
});
test('entrada de dados: mostra o que muda, não repete, não desfaz e recusa incompletos', () => {
  const d = base({ a: { ...g('2026-12-22', 7777), u: 5 }, b: { k: 'gasto', x: true, u: 5 }, c: { ...g('2026-12-23', 900, 'p2'), cartao: true }, m: { ...g('2026-12-24', 300), desc: 'Manual' }, f: { k: 'fixa', u: 1, dono: 'p1', desc: 'Conta', valor: 100, dia: 3 } });
  const p = C.planejaEntrada(d, { a: { k: 'gasto', valor: 1000 }, b: g('2026-12-22', 50), c: { ...g('2026-12-23', 900, 'aberto'), cartao: true }, z: { ...g('2026-12-24', 300), desc: 'Manual' }, n: g('2026-12-25', 40), f: { k: 'fixa', valor: 100 } }, true);
  assert.deepEqual([p.alterados.map(([id, x, y]) => [id, x.valor, y.valor]), p.mantidos.map(([id]) => id), p.repetidas.map(([id]) => id), p.novos.map(([id]) => id), p.regs.map((r) => r.id)], [[['a', 7777, 1000]], ['b', 'c'], ['z'], ['n'], ['a', 'n']]);
  assert.throws(() => C.planejaEntrada(d, { q: { k: 'gasto', valor: 10 } }, true)); assert.throws(() => C.planejaEntrada(d, { a: { k: 'fixa', valor: 1 } }, true));
  assert.deepEqual(C.planejaEntrada(d, { c: { k: 'gasto', x: true } }, true).regs, []);
});
test('outras cidades cabem a quem lançou; exceção vale mais', () => {
  const x = (o) => C.pctRegra({ dono: 'casal', local: 'l3', ...o }, C.config(base({}, comLocais)));
  assert.deepEqual([x({ portador: 'p2', por: 'p1' }), x({ portador: 'p1' }), x({ por: 'p2' }), x({ portador: 'p2', suporta: 50 })], [0, 100, 0, 50]);
  const h = (d, v, p) => ({ ...g(d, v, 'casal'), local: 'l3', portador: p, cartao: true });
  const d = base({ a: h('2026-10-02', 3000, 'p1'), b: h('2026-10-03', 6000, 'p2'), c: { ...h('2026-12-22', 500, 'p2'), quem: 'p1' } }, { ...comLocais, historico: '2026-09-21' });
  const r = C.resumoCasal(d, op('nos')).grupos.l3; assert.deepEqual([r.previsto, r.previstoP1, r.pago, r.baseRegraP1, r.efetivoP1], [3000, 1000, 500, 0, 500]); assert.equal(C.semLocal(d).length, 0);
});
test('compras parecidas: mesmo lugar com nomes diferentes', () => {
  for (const [a, b] of [['DL*UBERMODELO', 'DL          *UBERMODELO'], ['RAIO3294', 'RAIO3614'], ['CAPPTA *PADARIA MODELO', 'Padaria Modelo'], ['MERCADOS MODELINH', 'MERCADOS MODELINHO'], ['99', '99']]) assert.ok(C.similar(a, b), a);
  for (const [a, b] of [['LOJA A', 'LOJA B'], ['IFD*PIZZARIA UM', 'IFD*PIZZARIA DOIS'], ['99', '88'], ['RAIO', 'RAIOLA MODAS']]) assert.ok(!C.similar(a, b), a);
  assert.ok(C.lojaGenerica('APPLE.COM/BILL')); assert.ok(!C.lojaGenerica('IFD*PIZZARIA UM'));
});
test('sobreposição: conta ocorrências, separa certeza de dúvida e respeita compras iguais de verdade', () => {
  const x = (data, valor, desc, forma) => ({ k: 'gasto', dono: 'aberto', cat: 'Outros', data, valor, desc, forma });
  const ex = [x('2026-10-16', 1700, 'Estacionamento Modelo', 'Cartão A'), x('2026-10-16', 1700, 'Estacionamento Modelo', 'Cartão A'), x('2026-10-20', 5000, 'Mercado Central', 'Cartão A'), { ...x('2026-12-21', 900, 'Farmácia Nome Grande', 'Cartão A'), orig: '2026-11-02' }];
  const nv = [x('2026-10-16', 1700, 'ESTACIONAMENTO MODELO', 'Cartão A'), x('2026-10-16', 1700, 'Estacionamento Modelo', 'Cartão A'), x('2026-10-16', 1700, 'Estacionamento Modelo', 'Cartão A'), x('2026-10-22', 5000, 'Cappta *Mercado Central', 'Conta'), x('2026-10-23', 5000, 'Mercado Central', 'Conta'), x('2026-11-02', 900, 'Farmácia Nome Grande', 'Cartão A'), x('2026-10-17', 1700, 'Estacionamento Modelo', 'Cartão A')];
  const m = C.cruza(ex, nv); assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map((i) => m.get(i)?.certeza ?? null), [true, true, null, false, null, true, null]);
  const p = C.planejaEntrada({ itens: Object.fromEntries(ex.map((g, i) => [`e${i}`, g])) }, Object.fromEntries(nv.map((g, i) => [`n${i}`, g])), true);
  assert.deepEqual([p.repetidas.length, p.duvidas.length, p.novos.length], [3, 1, 3]); assert.equal(p.duvidas[0][0], 'n3');
  // o mesmo envio outra vez, com outros códigos: nada novo
  const tudo = { itens: Object.fromEntries(p.regs.map(({ id, ...g }) => [id, g]).concat(ex.map((g, i) => [`e${i}`, g]))) };
  assert.equal(C.planejaEntrada(tudo, Object.fromEntries(p.regs.map(({ id, ...g }, i) => [`z${i}`, g])), true).regs.length, 0);
});
test('compra dividida: soma igual, e a original ainda é reconhecida quando o extrato volta', () => {
  const g = { id: 'a', k: 'gasto', dono: 'aberto', cat: 'Outros', data: '2026-10-13', valor: 10000, desc: 'Loja Grande', cartao: true, quem: 'dois', vp1: 3333 };
  assert.equal(C.divide(g, [{ valor: 10000 }]), null); assert.equal(C.divide(g, [{ valor: -5 }]), null);
  const [m, p1, p2] = C.divide(g, [{ valor: 2500, dono: 'casal', cat: 'Alimentação' }, { valor: 1501 }]);
  assert.equal(m.valor + p1.valor + p2.valor, 10000); assert.equal(m.vp1 + p1.vp1 + p2.vp1, 3333); assert.deepEqual([m.tot, p1.tot, p1.parte, p1.id], [10000, undefined, 'a', undefined]);
  const dados = { itens: { a: m, b: p1, c: p2 } }, { id, ...novo } = g;
  assert.equal(C.planejaEntrada(dados, { z: novo }, true).repetidas.length, 1); assert.equal(C.planejaEntrada(dados, { a: novo }, true).mantidos.length, 1);
  assert.equal(C.divide(m, [{ valor: 99 }])[0].tot, 10000);
});
test('regra por nome de loja: sugere pelo dono do cartão, sem confundir nomes parecidos', () => {
  const rs = [{ k: 'regra', loja: 'nome:a', nomes: ['=77', '77app', 'corre'], exceto: ['77 pay', 'corre one'], para: 'titular' }, { k: 'regra', loja: 'nome:b', nomes: ['bicho'], para: 'casal|l1', cat: 'Casa' }, { k: 'regra', loja: 'antiga', para: 'p1' }];
  const s = (desc, x = {}) => C.sugestaoDe({ desc, portador: 'p2', ...x }, rs);
  assert.deepEqual(['77*', '77', 'DL*CORRERIDES', '77 PAY SOCIEDADE', 'CORRE *ONE', 'LOJA 77', 'Bicho Centro', 'socorre'].map((d) => s(d)), ['p2', 'p2', 'p2', '', '', '', 'casal|l1', '']);
  assert.equal(s('Outra', { sug: 'p1' }), 'p1'); assert.equal(s('77*', { sug: 'casal|l1', portador: 'p1' }), 'p1');
});
test('recomeço da classificação: só até a data, guarda o que foi explicado e nunca vence escolha posterior', () => {
  const g = (desc, u, x = {}) => ({ k: 'gasto', desc, u, data: '2026-10-01', valor: 100, cat: 'Outros', dono: 'casal', local: 'l1', portador: 'p1', quem: 'p2', cartao: true, man: true, sug: 'p1', ...x });
  const itens = { r1: { k: 'regra', u: 30, loja: 'nome:a', nomes: ['onibus'], para: 'titular', cat: 'Passagens', fixaCat: true }, r2: { k: 'regra', u: 5, loja: 'velha', para: 'p1' }, r3: { k: 'regra', u: 25, loja: 'nova', para: 'p1' },
    a: g('Loja', 10), b: g('Loja', 21), c: g('Onibus sul', 10), d: g('Curso', 10), e: g('Digitado', 10, { cartao: undefined }), f: g('Ja aberta', 10, { dono: 'aberto', local: undefined }) };
  const m = { ate: 20, firmes: { d: { para: 'p2', cat: 'Educação' } } }, r = C.recomeco({ itens }, m);
  assert.deepEqual([r.compras.map((x) => x.id), r.regras.map((x) => x.id)], [['a', 'c', 'd'], ['r2']]);
  const [a, c, d] = r.compras.map((x) => x.depois); assert.deepEqual([a.dono, a.local, a.man, a.quem, a.sug, a.u, c.cat, d.dono, d.cat, d.man], ['aberto', undefined, undefined, 'p1', 'p1', 21, 'Passagens', 'p2', 'Educação', true]);
  for (const x of r.compras) itens[x.id] = x.depois; assert.equal(C.recomeco({ itens }, m).compras.length, 0);
  assert.equal(C.planejaEntrada({ itens: { z: { k: 'regra', u: 5, loja: 'x', para: 'feito' } } }, { z: { k: 'regra', loja: 'x', para: 'pendente' } }, true).regs.length, 0);
});
test('quadro das variáveis: pontual só no orçamento, excesso sem fatia negativa e categoria sem média', () => {
  const cat = (c, media, real, pontual = 0) => ({ cat: c, media, real, pontual }), g = (c, data) => ({ data, item: { cat: c } });
  const R = { categorias: [cat('A', 600, 300), cat('B', 200, 760, 500), cat('C', 100, 95), cat('D', 0, 60), cat('E', 0, 40, 40), cat('F', 0, 0), cat('G', 0, 25, 25)], gastos: [g('A', '2030-01-02'), g('B', '2030-01-02'), g('A', '2030-01-05'), { data: '2030-01-03', item: { cat: 'G', regular: true } }], totais: { real: 1280, media: 900, disponivelF: 1000 } };
  const q = C.quadroVariaveis(R);
  assert.deepEqual(q.cats.map((c) => [c.cat, c.estado, c.feito, c.passou]), [['A', 'dentro', 300, 0], ['B', 'passou', 260, 60], ['C', 'perto', 95, 0], ['D', 'semmedia', 60, 60], ['E', 'pontual', 0, 0], ['G', 'regular', 0, 0]]);
  assert.deepEqual(q.cats[0].gastos.map((x) => x.data), ['2030-01-05', '2030-01-02']);
  assert.deepEqual([q.estimado.feito, q.estimado.resta, q.estimado.pct], [715, 185, 79]);
  assert.deepEqual([q.orcamento.feito, q.orcamento.resta, q.orcamento.passou, q.orcamento.fracao], [1280, 0, 280, 1]);
  const v = C.quadroVariaveis({ categorias: [], gastos: [], totais: { real: 0, media: 0, disponivelF: 500 } }); assert.deepEqual([v.orcamento.fracao, v.orcamento.resta, v.estimado.pct], [0, 500, null]);
});
test('regra com nome próprio: troca o nome uma vez e o extrato repetido ainda é reconhecido', () => {
  const rs = [{ k: 'regra', loja: 'nome:r', nomes: ['loja de selos'], para: 'titular', nome: 'COFRE', cat: 'Reserva', pontual: true }], g = { k: 'gasto', dono: 'aberto', cat: 'Outros', data: '2026-10-01', valor: 900, desc: 'ACME LOJA DE SELOS S/A', portador: 'p1', sug: 'p2' };
  const n = C.comNome(g, rs); assert.deepEqual([n.desc, n.cat, n.pontual, n.dono, n.sug], ['COFRE', 'Reserva', true, 'p1', undefined]); assert.equal(C.comNome(n, rs), n);
  assert.equal(C.comNome({ ...g, dono: 'casal', local: 'l1' }, rs).dono, 'casal'); assert.equal(C.comNome({ ...g, desc: 'Selos' }, rs).desc, 'Selos');
  assert.equal(C.cruza([n], [C.comNome({ ...g }, rs)]).get(0).certeza, true);
});
test('pontual: vale o tipo de gasto, o valor fora do habitual e a escolha da pessoa', () => {
  const g = (data, desc, cat, valor, x = {}) => ({ k: 'gasto', dono: 'p1', data, desc, cat, valor, ...x }), itens = {};
  ['2026-10-01', '2026-10-25', '2026-11-25'].forEach((d, i) => { itens[`r${i}`] = g(d, `Cantina ${'abc'[i]}`, 'Alimentação', 5000); itens[`m${i}`] = g(d, 'Atacado', 'Alimentação', 90000); });
  Object.assign(itens, { festa: g('2026-11-26', 'Banquete', 'Alimentação', 95000), bar: g('2026-11-26', 'Nova', 'Alimentação', 4000), solto: g('2026-11-26', 'Conserto', 'Outros', 3000), meu: g('2026-11-26', 'Conserto dois', 'Outros', 3000, { pm: true }), c1: g('2026-10-02', 'Clube', 'Outros', 100), c2: g('2026-11-02', 'Clube', 'Outros', 100) });
  // o atacado se repete e pesa na mediana só depois de contado; aqui a mediana é 5000
  itens.r3 = g('2026-10-02', 'Cantina d', 'Alimentação', 5000);
  assert.deepEqual(C.pontuaisDe({ itens }).map((x) => x.id), ['festa', 'solto']);
  assert.equal(C.pontuaisDe({ itens: { a: itens.solto } }).length, 0);
});
test('ciclo com início excepcional: vizinhos se encaixam e o que é mensal conta uma vez', () => {
  const cfg = { inicios: { p1: 21, p2: 1, nos: 21 }, excecoes: { p1: { '2026-12': '2026-12-18' }, p2: { '2027-01': '2026-12-29', '2027-02': '2027-02-04' } } };
  const v = (q, d) => { const { ini, fim, n } = C.cicloEm(cfg, q, d); return [ini, fim, n]; };
  assert.deepEqual([v('p1', '2026-12-17'), v('p1', '2026-12-18'), v('p1', '2027-01-20'), v('p1', '2027-01-21')], [['2026-11-21', '2026-12-17', 27], ['2026-12-18', '2027-01-20', 34], ['2026-12-18', '2027-01-20', 34], ['2027-01-21', '2027-02-20', 31]]);
  assert.deepEqual([v('p2', '2026-12-28'), v('p2', '2026-12-29'), v('p2', '2027-02-03'), v('p2', '2027-02-04')], [['2026-12-01', '2026-12-28', 28], ['2026-12-29', '2027-02-03', 37], ['2026-12-29', '2027-02-03', 37], ['2027-02-04', '2027-02-28', 25]]);
  for (const q of ['p1', 'p2', 'nos']) for (let d = '2026-10-01', c = null; d < '2027-04-01'; d = C.somaDias(d, 1)) { const x = C.cicloEm(cfg, q, d); assert.ok(d >= x.ini && d <= x.fim); if (c && x.ini !== c.ini) assert.equal(x.ini, C.somaDias(c.fim, 1)); c = x; }
  const itens = { config: { k: 'config', ...cfg, inicio: '2026-12-21' }, r: { k: 'receita', dono: 'p1', desc: 'Renda', valor: 1000, dia: 21 }, f: { k: 'fixa', dono: 'p1', desc: 'Conta', valor: 100, dia: 19 }, u: { k: 'fixa', dono: 'p1', desc: 'Única', valor: 7, data: '2026-12-19' }, g: { k: 'gasto', dono: 'p1', data: '2026-12-18', valor: 30, desc: 'x', cat: 'y' } };
  const R = (d) => { const t = C.calcular({ itens }, { visao: 'p1', dataRef: d, hoje: '2026-12-30' }).totais; return [t.receita, t.fixas, t.real]; };
  assert.deepEqual([R('2026-12-10'), R('2026-12-30'), R('2027-02-01')], [[1000, 100, 0], [1000, 107, 30], [1000, 100, 0]]);
});
test('regra que corrige a categoria: pega também as classificadas à mão, sem mudar de quem é', () => {
  const r = { k: 'regra', nomes: ['lava tudo'], para: 'casal|l2', cat: 'Moradia', fixaCat: true, corrige: true }, g = (x) => ({ k: 'gasto', cartao: true, portador: 'p2', valor: 1000, data: '2026-12-01', desc: 'LAVA TUDO 02', cat: 'Transporte', dono: 'aberto', u: 5, ...x });
  const itens = { a: g(), b: g({ dono: 'p1', man: true, cat: 'Outros' }), c: g({ cat: 'Moradia' }), d: g({ desc: 'LAVA JATO' }), e: g({ x: true }) };
  assert.deepEqual(C.corrigidas(itens, [r]).map((x) => [x.id, x.novo.cat, x.g.dono]), [['a', 'Moradia', 'aberto'], ['b', 'Moradia', 'p1']]);
  assert.deepEqual(C.corrigidas(itens, [{ ...r, corrige: undefined }]), []);
  assert.equal(C.sugestaoDe(itens.a, [r]), 'casal|l2');
  assert.deepEqual(C.recomeco({ itens: { ...itens, r } }, { ate: 9 }).compras.map((x) => [x.id, x.depois.cat]), [['b', 'Outros']]);
});
test('regra que define de quem é: vale para as já lançadas e respeita local e partes', () => {
  const r = { k: 'regra', nomes: ['filmes ja'], para: 'casal|', define: true }, g = (x) => ({ k: 'gasto', cartao: true, portador: 'p1', valor: 690, data: '2026-12-01', desc: 'FILMES JA', cat: 'Lazer', dono: 'aberto', ...x });
  const itens = { a: g(), b: g({ dono: 'p1', man: true, quem: 'p2' }), c: g({ dono: 'casal', local: 'l2' }), d: g({ dono: 'p2', parte: 'z' }), e: g({ desc: 'FILMES' }) };
  assert.deepEqual(C.corrigidas(itens, [r]).map((x) => [x.id, x.novo.dono, x.novo.local, x.novo.quem, x.novo.cat]), [['a', 'casal', null, 'p1', undefined], ['b', 'casal', null, 'p2', undefined]]);
});
test('despesa do casal que coube inteira a um não dá por lançado o dia do outro', () => {
  const itens = { config: { k: 'config', inicios: { p1: 1, p2: 1, nos: 1 }, divisaoP1: 100 }, g: { k: 'gasto', dono: 'casal', valor: 690, data: '2026-12-09', desc: 'x', cat: 'y' } };
  const feito = (v) => C.calcular({ itens }, { visao: v, dataRef: '2026-12-20', hoje: '2026-12-20' }).calendario.find((d) => d.data === '2026-12-09').concretizado;
  assert.deepEqual([feito('p1'), feito('p2')], [true, false]);
});
test('regra limitada a um cartão: o mesmo nome em outro cartão fica como está', () => {
  const r = { k: 'regra', nomes: ['loja de apps'], forma: 'Banco A', para: 'p2', define: true }, g = (forma, x) => ({ k: 'gasto', cartao: true, portador: 'p1', quem: 'p1', valor: 990, data: '2026-12-01', desc: 'LOJA DE APPS', cat: 'Outros', dono: 'aberto', forma, ...x });
  const itens = { a: g('Banco A'), b: g('Banco B'), c: g('Conta Banco A'), d: g('Banco A', { dono: 'p1', man: true }), e: g(undefined) };
  assert.deepEqual(C.corrigidas(itens, [r]).map((x) => [x.id, x.novo.dono, x.novo.quem]), [['a', 'p2', 'p1'], ['d', 'p2', 'p1']]);
  assert.equal(C.sugestaoDe({ ...itens.b, sug: 'p1' }, [r]), 'p1');
});
test('regra pelo titular do cartão, e local que faltava em despesa já do casal', () => {
  const b = { k: 'regra', nomes: ['lava tudo'], cat: 'Moradia', corrige: true, define: true }, l = [{ ...b, portador: 'p1', para: 'casal|l2' }, { ...b, portador: 'p2', para: 'p2' }];
  const g = (x) => ({ k: 'gasto', cartao: true, portador: 'p1', valor: 1000, data: '2026-12-01', desc: 'LAVA TUDO', cat: 'Moradia', dono: 'aberto', ...x });
  const itens = { a: g(), b: g({ portador: 'p2' }), c: g({ dono: 'casal', local: null }), d: g({ dono: 'casal', local: 'l1' }), e: g({ portador: undefined }) };
  assert.deepEqual(C.corrigidas(itens, l).map((x) => [x.id, x.novo.dono, x.novo.local, x.novo.quem]), [['a', 'casal', 'l2', 'p1'], ['b', 'p2', undefined, 'p2'], ['c', undefined, 'l2', undefined]]);
});
test('previsão dada pela pessoa não vira média, e compra confirmada como outra entra direto', () => {
  const g = (x) => ({ k: 'gasto', dono: 'p1', valor: 1000, data: '2026-10-05', desc: 'PIX FULANA', cat: 'Família', ...x });
  const itens = { config: { k: 'config', inicios: { p1: 1, p2: 1, nos: 1 }, inicio: '2026-12-01', historico: '2026-10-01' }, m: { k: 'media', dono: 'p1', cat: 'Família', valor: 20000, meses: 1, fixo: true }, a: g(), b: g({ data: '2026-11-05', valor: 90000 }) };
  const media = (x) => C.calcular({ itens: x }, { visao: 'p1', dataRef: '2026-12-10', hoje: '2026-12-10' }).totais.media;
  assert.equal(media(itens), 20000); assert.equal(media({ ...itens, m: { ...itens.m, fixo: undefined } }), 37000);
  assert.equal(C.planejaEntrada({ itens }, { z: g({ desc: 'PIX FULANA SA' }) }, true).novos.length, 0);
  assert.equal(C.planejaEntrada({ itens }, { z: g({ desc: 'PIX FULANA SA', outra: true }) }, true).novos.length, 1);
});
test('acerto pedido pela pessoa vale uma vez em compra já classificada', () => {
  const g = { k: 'gasto', dono: 'p2', valor: 60000, data: '2026-11-05', desc: 'LOJA MODELO', cat: 'Outros', cartao: true }, novo = { a: { k: 'gasto', valor: 20000, tot: 60000, acerto: true } };
  const p = C.planejaEntrada({ itens: { a: g } }, novo, true); assert.equal(p.regs[0].valor, 20000); assert.equal(p.regs[0].dono, 'p2');
  assert.equal(C.planejaEntrada({ itens: { a: p.regs[0] } }, novo, true).regs.length, 0);
  assert.equal(C.planejaEntrada({ itens: { a: { ...g, x: true } } }, novo, true).regs.length, 0);
});
test('estimativa de juros do atraso: por dia, até a data e IOF', () => {
  assert.deepEqual(C.estimaJuros({ valor: 100000, taxaMes: 1500, venc: '2026-12-22', jurosAte: '2027-01-11' }), { dias: 20, porDia: 500, juros: 10000, iof: 544 });
  assert.equal(C.estimaJuros({ valor: 100000, venc: '2026-12-22' }), null);
});
test('assinatura cancelada que cobra de novo é destacada até a pessoa conferir', () => {
  const g = (x) => ({ k: 'gasto', dono: 'p1', valor: 100, cat: 'x', desc: 'LOJA* MODELO', ...x }), r = { k: 'regra', loja: 'nome:modelo', nomes: ['loja modelo'], para: 'titular', alerta: 'Foi cancelada.', desde: '2027-01-03' };
  assert.deepEqual(C.aConferir({ itens: { r, a: g({ data: '2026-12-03' }), b: g({ data: '2027-01-03' }), c: g({ data: '2027-02-03', visto: true }), d: g({ data: '2027-02-03', desc: 'OUTRA' }) } }).map((x) => x.id), ['b']);
});
test('conta fixa de um que o outro paga não faz o dono contar como quem já usa o painel', () => {
  const f = { k: 'fixa', dono: 'p2', desc: 'Música', cat: 'x', valor: 500, dia: 23 }, eu = { k: 'fixa', dono: 'p1', desc: 'Luz', cat: 'x', valor: 900, dia: 5 };
  assert.deepEqual(C.pessoasAtivas({ itens: { eu, f: { ...f, pagador: 'p1' } } }), ['p1']);
  assert.deepEqual(C.pessoasAtivas({ itens: { eu, f } }), ['p1', 'p2']);
});

test('ciclo que começa no primeiro dia útil', () => {
  for (const [mes, d] of [['2026-10', '2026-10-01'], ['2026-11', '2026-11-03'], ['2026-12', '2026-12-01'], ['2027-01', '2027-01-04'], ['2027-02', '2027-02-01'], ['2027-05', '2027-05-03'], ['2027-08', '2027-08-02'], ['2033-03', '2033-03-02']]) assert.equal(C.inicioRegra({ inicios: { p2: 1 }, diaUtil: { p2: true } }, 'p2', mes), d);
  assert.equal(C.diaUtil('2027-03-26'), false); assert.equal(C.diaUtil('2027-05-27'), false); assert.equal(C.diaUtil('2027-02-09'), false); assert.equal(C.diaUtil('2027-02-10'), true);
  const cfg = { inicios: { p1: 21, p2: 1, nos: 21 }, diaUtil: { p2: true } }, v = (d, c = cfg) => { const x = C.cicloEm(c, 'p2', d); return [x.ini, x.fim, x.n]; };
  for (const d of ['2026-12-01', '2026-12-30', '2027-01-03']) assert.deepEqual(v(d), ['2026-12-01', '2027-01-03', 34]);
  assert.deepEqual(v('2027-01-04'), ['2027-01-04', '2027-01-31', 28]);
  assert.deepEqual(v('2027-01-06', { ...cfg, excecoes: { p2: { '2027-01': '2027-01-06' } } }), ['2027-01-06', '2027-01-31', 26]);
  assert.deepEqual([C.cicloEm(cfg, 'p1', '2026-12-30').ini, C.cicloEm(cfg, 'nos', '2026-12-30').ini], ['2026-12-21', '2026-12-21']);
  for (let d = '2025-01-01', c = null; d < '2036-01-01'; d = C.somaDias(d, 1)) { const x = C.cicloEm(cfg, 'p2', d); assert.ok(d >= x.ini && d <= x.fim); if (c && x.ini !== c.ini) assert.equal(x.ini, C.somaDias(c.fim, 1)); c = x; }
  // O que é mensal conta uma vez em cada ciclo, mesmo vencendo antes do primeiro dia útil.
  const it = { r: { k: 'receita', dono: 'p2', desc: 'Salário', valor: 100000, dia: 1 }, f: { k: 'fixa', dono: 'p2', desc: 'Conta', valor: 3000, dia: 2 }, g: { k: 'gasto', dono: 'p2', valor: 500, data: '2027-01-02', desc: 'x', cat: 'y' } };
  const d = base(it, { inicios: { p1: 21, p2: 1, nos: 21 }, diaUtil: { p2: true }, inicio: '2026-12-01' }), t = (ref) => { const x = C.calcular(d, { visao: 'p2', dataRef: ref, hoje: '2026-12-30' }).totais; return [x.receita, x.fixas, x.real]; };
  assert.deepEqual(t('2026-12-30'), [100000, 3000, 500]); assert.deepEqual(t('2027-01-10'), [100000, 3000, 0]);
});

test('ciclo no dia 20 ou no dia útil seguinte, com dezembro antes do recesso', () => {
  const cfg = { inicios: { p1: 20, p2: 1, nos: 20 }, diaUtil: { p1: true, p2: true, nos: true }, recesso: { p1: true, nos: true } };
  for (const [mes, d] of [['2026-09', '2026-09-21'], ['2026-10', '2026-10-20'], ['2026-11', '2026-11-23'], ['2026-12', '2026-12-18'], ['2027-01', '2027-01-20'], ['2027-02', '2027-02-22'], ['2027-03', '2027-03-22'], ['2027-12', '2027-12-17'], ['2028-12', '2028-12-19']]) assert.equal(C.inicioRegra(cfg, 'p1', mes), d);
  const v = (d) => { const x = C.cicloEm(cfg, 'p1', d); return [x.ini, x.fim, x.n]; };
  assert.deepEqual(v('2026-12-30'), ['2026-12-18', '2027-01-19', 33]); assert.deepEqual(v('2027-01-20'), ['2027-01-20', '2027-02-21', 33]); assert.deepEqual(v('2026-12-17'), ['2026-11-23', '2026-12-17', 25]);
  for (let d = '2025-01-01', c = null; d < '2036-01-01'; d = C.somaDias(d, 1)) { const x = C.cicloEm(cfg, 'p1', d); assert.ok(d >= x.ini && d <= x.fim && x.n >= 23 && x.n <= 40, d); if (c && x.ini !== c.ini) assert.equal(x.ini, C.somaDias(c.fim, 1)); c = x; }
  // Salário e contas do dia 20 contam uma vez por ciclo, no ciclo que começa ali.
  const d = base({ r: { k: 'receita', dono: 'p1', desc: 'Salário', valor: 100000, dia: 20 }, f: { k: 'fixa', dono: 'p1', desc: 'Conta', valor: 3000, dia: 19 }, b: { k: 'fixa', dono: 'p1', desc: 'Boleto', valor: 700, data: '2027-01-20' } }, { ...cfg, inicio: '2026-12-18' });
  const t = (ref) => { const x = C.calcular(d, { visao: 'p1', dataRef: ref, hoje: '2026-12-30' }).totais; return [x.receita, x.fixas]; };
  assert.deepEqual(['2026-12-30', '2027-01-25', '2027-03-01'].map(t), [[100000, 3000], [100000, 3700], [100000, 3000]]);
});

test('dia coberto pelos extratos, sem gasto, conta como zero; o que falta algum extrato segue em aberto', () => {
  const g = (data) => ({ k: 'gasto', dono: 'p1', portador: 'p1', cartao: true, valor: 1000, data, desc: 'x', cat: 'y' });
  const it = { r: { k: 'receita', dono: 'p1', desc: 's', valor: 310000, dia: 21 }, a: g('2026-12-21'), b: g('2026-12-24') };
  const ab = (coberto, extra = {}, v = 'p1') => C.calcular(base({ ...it, ...extra }, { coberto }), { visao: v, dataRef: '2026-12-26', hoje: '2026-12-26' }).calendario.filter((d) => d.atrasadoLancar).map((d) => d.data);
  assert.deepEqual(ab(undefined), ['2026-12-22', '2026-12-23', '2026-12-25']);
  assert.deepEqual(ab({ p1: { A: '2026-12-26', B: '2026-12-22' } }), ['2026-12-25']); // 22 e 23 têm lançamento antes e depois; 25 não tem depois
  assert.deepEqual(ab({ p1: { A: '2026-12-22' } }, { h: g('2026-12-26') }), []); assert.deepEqual(ab({ p1: { A: '2026-12-26' } }), []); assert.deepEqual(ab({ p1: { A: '2026-12-26' } }, {}, 'nos'), []);
  assert.equal(ab({ p1: { A: '2026-12-26' } }, {}, 'p2').length, 21); // ciclo de p2 começa no dia 5; a cobertura de um não vale para o outro
  const cal = (e) => C.calcular(base({ ...it, ...e }, { coberto: { p1: { A: '2026-12-25' } } }), { visao: 'p1', dataRef: '2026-12-26', hoje: '2026-12-26' }).calendario;
  assert.deepEqual([cal({})[2].concretizado, cal({})[2].gasto, cal({ c: g('2026-12-23') })[2].gasto, cal({})[5].concretizado], [true, 0, 1000, false]);
  const cfg = { coberto: { p1: { 'Cartão A': '2026-12-20', B: '2026-12-22' } } };
  assert.deepEqual(C.extratosQueFaltam(cfg, 'p1', '2026-12-21'), ['Cartão A']); assert.equal(C.cobertoAte(cfg, 'p1'), '2026-12-20'); assert.equal(C.cobertoAte(cfg, 'p2'), null);
  assert.deepEqual(C.avancaCobertura(cfg, 'p1', ' cartão a', '2026-12-25').p1, { 'Cartão A': '2026-12-25', B: '2026-12-22' }); assert.equal(C.avancaCobertura(cfg, 'p1', 'B', '2026-12-01'), null); assert.equal(C.avancaCobertura(cfg, 'p1', 'Z', '2026-12-30'), null);
  const p = C.planejaEntrada(base({}, { coberto: { p1: { A: '2027-01-05' } } }), { config: { k: 'config', coberto: { p1: { A: '2026-12-30', B: '2026-12-30' } } } }, true); assert.deepEqual(p.regs[0].coberto, { p1: { A: '2027-01-05', B: '2026-12-30' } });
});

test('conta de toda semana: uma vez por dia da semana dentro do ciclo, cada uma com pagamento próprio', () => {
  const cfg = { inicios: { p1: 20, p2: 1, nos: 20 }, diaUtil: { p1: true, nos: true }, recesso: { p1: true, nos: true }, inicio: '2026-12-18' };
  const f = { k: 'fixa', dono: 'casal', local: 'l1', desc: 'Faxina', valor: 25000, semana: 2, de: '2027-01-20', cat: 'Casa' };
  const t = (ref, e = {}, v = 'nos') => C.calcular(base({ f, ...e }, cfg), { visao: v, dataRef: ref, hoje: '2026-12-30' });
  assert.equal(t('2026-12-30').fixas.length, 0);
  assert.deepEqual(t('2027-01-25').fixas.map((o) => o.data), ['2027-01-26', '2027-02-02', '2027-02-09', '2027-02-16']); assert.equal(t('2027-01-25').totais.fixas, 100000);
  assert.equal(t('2027-02-25').fixas.length, 4); assert.equal(t('2027-03-25').totais.fixas, 25000 * t('2027-03-25').fixas.length);
  const p = t('2027-01-25', { p: { k: 'pago', conta: 'f', mes: '2027-02-02', valor: 28000, quem: 'p1' } }); assert.equal(p.totais.fixas, 103000); assert.equal(p.fixas.filter((o) => o.real !== null).length, 1);
  assert.equal(t('2027-01-25', { f: { ...f, status: 'suspensa' } }).fixas.length, 0);
  const r = C.resumoCasal(base({ f }, cfg), { dataRef: '2027-01-25', hoje: '2026-12-30' }); assert.equal(r.total.previsto, 100000);
});

test('conta do primeiro dia útil: a data anda, o mês da conta não', () => {
  const cfg = { inicios: { p1: 20, p2: 1, nos: 20 }, diaUtil: { p1: true, p2: true, nos: true }, recesso: { p1: true, nos: true }, inicio: '2026-12-01', locais: { l2: { p1: 0 } } };
  const d = base({ f: { k: 'fixa', dono: 'casal', local: 'l2', desc: 'Aluguel', valor: 300000, dia: 1, util: true, cat: 'Moradia' } }, cfg), t = (v, ref) => C.calcular(d, { visao: v, dataRef: ref, hoje: '2026-12-30' }).fixas.map((o) => [o.data, o.chave, o.parte]);
  assert.deepEqual(t('p2', '2026-12-30'), [['2026-12-01', '2026-12', 300000]]); assert.deepEqual(t('p2', '2027-01-10'), [['2027-01-04', '2027-01', 300000]]);
  assert.deepEqual(t('nos', '2026-12-30'), [['2027-01-04', '2027-01', 300000]]); assert.deepEqual(t('p1', '2026-12-30'), []);
});
test('ressarcimento de saúde: um só pede cada despesa, limite por mês, divisão e repetidas', () => {
  const g = (desc, valor, data, dono, mais = {}) => ({ k: 'gasto', cat: 'Saúde', desc, valor, data, dono, ...mais }), pt = (id, por, valor, sit = 'pedido', mes = '2030-01') => ({ id, por, valor, sit, mes });
  const itens = { a: g('Clinica Boa Vida', 100000, '2030-01-05', 'p1'), b: g('PIX CLINICA BOA VIDA LTDA', 100000, '2030-01-07', 'aberto', { portador: 'p2' }), c: g('Farmacia X', 5000, '2030-01-09', 'casal'), m: { ...g('Mercado', 100, '2030-01-01', 'p1'), cat: 'Alimentação' }, f: { k: 'fixa', cat: 'Saúde', desc: 'Conta Y', dono: 'p1', valor: 9000, dia: 3 }, pg: { k: 'pago', conta: 'f', mes: '2030-01', valor: 9000 }, ressconf: { k: 'ressconf', limites: { p1: 70000, p2: null }, divide: {} } }, d = { itens };
  const de = (id) => C.despesasSaude(d).find((x) => x.id === id);
  assert.deepEqual(C.despesasSaude(d).map((x) => [x.id, x.de, x.tipo, x.data]), [['c', 'casal', 'Farmácia', '2030-01-09'], ['b', 'p2', 'Despesa de saúde', '2030-01-07'], ['a', 'p1', 'Despesa de saúde', '2030-01-05'], ['pg', 'p1', 'Despesa de saúde', '2030-01-03']]);
  assert.deepEqual(C.saudeParecidas(de('a'), C.despesasSaude(d)).map((x) => x.id), ['b']);
  assert.deepEqual(C.impedeRessarc(d, de('a'), pt('1', 'p1', 80000)), { motivo: 'limite', cabe: 70000 }); assert.equal(C.impedeRessarc(d, de('a'), pt('1', 'p1', 70000)), null);
  itens.ress_a = { k: 'ressarc', de: 'p1', valor: 100000, data: '2030-01-05', partes: [pt('1', 'p1', 60000)] };
  assert.deepEqual(C.impedeRessarc(d, de('a'), pt('2', 'p2', 1000)), { motivo: 'outro', por: 'p1' }); assert.deepEqual(C.impedeRessarc(d, de('a'), pt('2', 'p1', 1000, 'pedido', '2030-02')), { motivo: 'dividir' });
  assert.equal(C.impedeRessarc(d, de('a'), pt('1', 'p1', 65000)), null); // corrigir o próprio pedido não conta em dobro
  assert.deepEqual(C.impedeRessarc(d, de('c'), pt('3', 'p1', 5000, 'pedido', '2030-01')), null); assert.equal(C.impedeRessarc(d, de('c'), pt('3', 'p2', 5000)), null);
  itens.ressconf.divide.p1 = true; assert.equal(C.impedeRessarc(d, de('a'), pt('2', 'p1', 40000, 'pedido', '2030-02')), null); assert.deepEqual(C.impedeRessarc(d, de('a'), pt('2', 'p1', 40001, 'pedido', '2030-02')), { motivo: 'despesa', cabe: 40000 });
  const l = C.limiteRessarc(d, 'p1', '2030-01'); assert.deepEqual([l.usado, l.livre, l.esperando], [60000, 10000, 60000]); assert.equal(C.limiteRessarc(d, 'p2', '2030-01').livre, null);
  itens.ress_a.partes[0].sit = 'negado'; assert.equal(C.impedeRessarc(d, de('a'), pt('2', 'p2', 1000)), null); assert.equal(C.limiteRessarc(d, 'p1', '2030-01').usado, 0);
  itens.ress_a.partes[0].sit = 'pedido'; itens.a = { k: 'gasto', x: true }; assert.equal(de('a').por, 'p1'); // apagar o lançamento não solta o pedido
  assert.equal(C.planejaEntrada(d, { ressconf: { k: 'ressconf', limites: { p1: 1 } } }, true).regs.length, 0);
});
test('despesa de um descontada na folha do outro: aparece em quem pagou e não mexe em nenhum total', () => {
  const b = { config: { k: 'config', inicios: { p1: 10, p2: 1, nos: 10 } }, r: { k: 'receita', dono: 'p1', valor: 500000, dia: 10, desc: 'R' }, d: { k: 'desconto', dono: 'p1', valor: 30000, dia: 10, desc: 'Plano' } }, com = { ...b, e: { k: 'emfolha', dono: 'p2', pagador: 'p1', valor: 10000, dia: 10, desc: 'Plano de p2', cat: 'Saúde' } };
  for (const visao of ['p1', 'p2', 'nos']) assert.deepEqual(C.calcular({ itens: com }, { visao, dataRef: '2030-01-15', hoje: '2030-01-15' }).totais, C.calcular({ itens: b }, { visao, dataRef: '2030-01-15', hoje: '2030-01-15' }).totais);
  const pg = { ...com, p1: { k: 'pago', conta: 'r', mes: '2029-12', valor: 480000 }, p2: { k: 'pago', conta: 'd', mes: '2029-12', valor: 30000 }, p3: { k: 'pago', conta: 'r', mes: '2030-01', valor: 1 } }; assert.deepEqual(C.contracheques({ itens: pg }, 'p1').map((m) => [m.mes, m.liquido]), [['2029-12', 450000]]); assert.equal(C.contracheques({ itens: pg }, 'p2').length, 0);
  const r = C.resumoCasal({ itens: com }, { dataRef: '2030-01-15', hoje: '2030-01-15' }), r0 = C.resumoCasal({ itens: b }, { dataRef: '2030-01-15', hoje: '2030-01-15' });
  assert.deepEqual([r.peloOutro, r.naFolha.length], [{ p1: 10000, p2: 0 }, 1]); assert.deepEqual([r.total, r.receita], [r0.total, r0.receita]);
});

test('gasto em idas: previsto nas datas prováveis, e não um pouco por dia', () => {
  const idas = [{ desc: 'Lavagem', nomes: ['loja inventada'] }], l = (data, valor = 1000) => ({ ...g(data, valor), desc: 'LOJA INVENTADA' });
  const dados = (cfg) => base({ a: l('2026-10-25'), b: l('2026-10-25'), c: l('2026-11-05'), d: l('2026-11-28'), e: l('2026-12-08'), h: l('2026-12-28'), o: g('2026-11-10', 6200) }, { historico: '2026-10-21', ...cfg });
  const v = (cfg) => C.calcular(dados(cfg), { visao: 'p1', dataRef: '2026-12-31', hoje: '2026-12-31' });
  const antes = v({}), r = v({ idas });
  assert.equal(r.totais.media, antes.totais.media); assert.equal(r.totais.limiteHoje, antes.totais.limiteHoje);
  assert.equal(r.idas.length, 1); assert.equal(r.idas[0].porMes, 2); assert.equal(r.idas[0].valor, 1250); assert.equal(antes.idas.length, 0);
  assert.deepEqual(r.idas[0].datas, ['2027-01-13']); // 31 dias / 2 idas, a partir da última
  assert.equal(r.totais.mediaDia, 100); assert.equal(r.calendario.find((x) => x.data === '2027-01-12').previsto, 100); assert.equal(r.calendario.find((x) => x.data === '2027-01-13').previsto, 1350);
  const seg = C.calcular(dados({ idas }), { visao: 'p1', dataRef: '2027-02-01', hoje: '2026-12-31' }).idas[0].datas; assert.equal(seg.length, 2);
});

test('remanejo: o pontual sai do que resta nos outros tipos, o total estimado não muda e o original fica intacto', () => {
  const med = (cat, valor, dono = 'p1') => ({ k: 'media', u: 1, dono, cat, valor, meses: 1 }), H = '2026-12-31', pt = (o) => ({ ...g('2026-12-25', 30000, 'p1', 'Festa'), pontual: true, ...o });
  const D = (o, cfg, mais = {}) => base({ r: rec(400000), a: med('Alimentação', 60000), b: med('Lazer', 20000), c: med('Moradia', 50000), f: g('2026-12-22', 10000, 'p1', 'Alimentação'), z: pt(o), ...mais }, cfg);
  const ve = (d, visao = 'p1') => { const R = C.calcular(d, { visao, dataRef: H, hoje: H }), a = JSON.stringify(R), X = C.comRemanejo(R); assert.equal(JSON.stringify(R), a); assert.equal(X.categorias.reduce((t, c) => t + c.media, 0) + X.remanejo.falta, R.totais.media + X.remanejo.falta); return [R, X, X.remanejo]; };
  const cede = (M) => Object.fromEntries(M.tipos.filter((t) => t.cede).map((t) => [t.cat, t.cede]));
  let [R, X, M] = ve(D()); // restam 500 e 200; moradia é protegida
  assert.equal(M.falta, 0); assert.equal(M.coberto, 30000); assert.deepEqual(cede(M), { Alimentação: 21429, Lazer: 8571 });
  assert.ok(Math.abs(X.totais.saldo - R.totais.saldo - 30000) <= 1); assert.equal(X.totais.limiteHoje, R.totais.limiteHoje); assert.ok(X.totais.mediaDia < R.totais.mediaDia);
  const festa = X.categorias.find((c) => c.cat === 'Festa'); assert.equal(festa.media, 30000); assert.equal(festa.pontual, 0);
  [, , M] = ve(D({ cede: ['Lazer'] })); assert.deepEqual(cede(M), { Lazer: 20000 }); assert.equal(M.falta, 10000);
  [, , M] = ve(D({ cede: ['Moradia', 'Lazer'] })); assert.equal(M.falta, 0); assert.ok(cede(M).Moradia > 0);
  [, , M] = ve(D({ cede: [] })); assert.equal(M.itens.length, 0);
  [, , M] = ve(D({ regular: true })); assert.equal(M.itens.length, 0);
  [, , M] = ve(D({ valor: 100000 })); assert.equal(M.coberto, 70000); assert.equal(M.falta, 30000);
  [, , M] = ve(D({}, { cedem: { Lazer: false } })); assert.deepEqual(cede(M), { Alimentação: 30000 });
  // do casal: primeiro o orçamento do casal, depois o de quem pagou; nunca o do outro
  const casal = { dono: 'casal', quem: 'p1' }, mais = { q: med('Lazer', 10000, 'casal'), o: med('Alimentação', 90000, 'p2') };
  [, , M] = ve(D(casal, {}, mais), 'nos'); assert.equal(M.falta, 0); assert.equal(M.tipos.reduce((t, x) => t + x.cede, 0), 30000);
  [, , M] = ve(D({ ...casal, valor: 90000 }, {}, mais), 'nos'); assert.equal(M.falta, 10000);
  // o carro alugado sai primeiro do ônibus que não foi usado, mesmo sendo do casal; depois do próprio tipo; por fim, dos outros
  const vi = { ...casal, cat: 'Transporte e viagens' }, on = { v: med('Passagens de ônibus', 12000), w: med('Transporte e viagens', 8000) };
  [, , M] = ve(D({ ...vi, valor: 10000 }, {}, on)); assert.deepEqual(cede(M), { 'Passagens de ônibus': 10000 });
  [, , M] = ve(D({ ...vi, valor: 18000 }, {}, on)); assert.deepEqual(cede(M), { 'Passagens de ônibus': 12000, 'Transporte e viagens': 6000 });
  [, , M] = ve(D({ ...vi, valor: 27000 }, {}, on)); assert.equal(cede(M)['Alimentação'] + cede(M).Lazer, 7000);
});
