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
test('partes do casal somam o total', () => { for (const v of [1, 3, 999, -7]) for (const p of [0, 33, 50, 100]) assert.equal(C.parteDe(v, 'casal', 'p1', p) + C.parteDe(v, 'casal', 'p2', p), v); });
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
