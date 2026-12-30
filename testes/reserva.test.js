// Nomes e valores inventados.
import test from 'node:test'; import assert from 'node:assert/strict';
import * as K from '../js/cofre.js'; import * as R from '../js/reserva.js'; import * as C from '../js/calc.js';
const V = 1000;
const base = () => ({ versao: 1, itens: { config: { k: 'config', inicio: '2026-12-21', inicios: { p1: 21, p2: 1, nos: 21 }, nomes: { p1: 'Ana', p2: 'Bia' }, u: 1 }, r: { k: 'receita', dono: 'p1', desc: 'Salário', valor: 100000, dia: 21, u: 1 },
  d1: { k: 'desconto', dono: 'p1', desc: 'Imposto', valor: 20000, dia: 21, u: 1 }, d2: { k: 'desconto', dono: 'p1', desc: 'Acordo Secreto', valor: 7777, dia: 21, u: 1 }, v: { k: 'divida', desc: 'Acordo Secreto', valor: 555555, u: 1 }, w: { k: 'divida', desc: 'Banco', valor: 999, u: 1 },
  pg: { k: 'pago', conta: 'd2', mes: '2026-12', valor: 8888, u: 2 }, cx: { k: 'caixa', pub: 'a', priv: 'segredo-da-caixa', u: 1 } } });
const tot = (d, visao) => C.calcular(d, { visao, dataRef: '2026-12-30', hoje: '2026-12-30' }).totais;
test('o outro vê só a soma, e os totais são iguais para os dois', async () => {
  const priv = K.novaChave(), d = R.prepara(base(), 'p1'), fora = await R.selar(d, 'p1', priv, new Map()), txt = JSON.stringify(fora);
  assert.ok(!/Acordo|Imposto|"valor":(7777|8888|555555|20000)\b|segredo/.test(txt)); assert.ok(!/Banco/.test(txt));
  for (const v of ['p1', 'nos']) assert.deepEqual([tot(fora, v).descontos, tot(fora, v).liquido, tot(fora, v).limiteHoje], [tot(d, v).descontos, tot(d, v).liquido, tot(d, v).limiteHoje]);
  assert.equal(tot(d, 'p1').descontos, 28888);
  const outro = await R.desselar(fora, 'p2', K.novaChave(), new Map()); assert.equal(outro.presos, 0); assert.ok(K.iguais(outro.dados, fora));
  const volta = await R.desselar(fora, 'p1', priv, new Map()); assert.ok(K.iguais(volta.dados, d)); assert.equal(volta.aberto, false); assert.ok(K.iguais(R.prepara(volta.dados, 'p1'), d));
  const semChave = await R.desselar(fora, 'p1', K.novaChave(), new Map()); assert.equal(semChave.presos, 6); assert.equal(tot(semChave.dados, 'p1').descontos, 28888);
});
test('a marca de reservado permanece, e só o que mudou é trancado de novo', async () => {
  const priv = K.novaChave(), c = new Map(), d = R.prepara(base(), 'p1'), a = await R.selar(d, 'p1', priv, c), e = { ...d, itens: { ...d.itens, d2: { k: 'desconto', x: true, u: 9 } } }, p = R.prepara(e, 'p1'), b = await R.selar(p, 'p1', priv, c);
  assert.equal(b.itens.v.k, 'selado'); assert.equal(a.itens.v, b.itens.v); assert.ok(b.itens.soma_p1.u > (a.itens.soma_p1.u)); assert.ok(!JSON.stringify(b).includes('Acordo'));
  const j = K.juntar(a, b); assert.equal(j.itens.d2.x, true);
});
test('a chave da parte reservada só abre com a senha da pessoa', async () => {
  const bruta = K.novaChave(), p1 = K.novaChave(), p2 = K.novaChave(), a1 = await K.novoAcesso(bruta, 'senha-da-ana-longa', V, p1), a2 = await K.novoAcesso(bruta, 'senha-da-bia-longa', V, p2);
  const c = K.lerCofre(await K.montarCofre(bruta, [a1, a2], { versao: 1, itens: {} })), x = await K.abrirComSenha(c, 'senha-da-bia-longa'); assert.deepEqual(x.priv, p2); assert.deepEqual((await K.abrirComSenha(c, 'senha-da-ana-longa')).priv, p1);
});
test('dias diferentes, data única e início: a soma por ciclo bate nas duas visões, mesmo com ciclos diferentes', async () => {
  const b = base(); b.itens.config.inicios = { p1: 5, p2: 1, nos: 21 };
  Object.assign(b.itens, { d3: { k: 'desconto', dono: 'p1', desc: 'A', valor: 300, dia: 3, u: 1 }, d4: { k: 'desconto', dono: 'p1', desc: 'B', valor: 50, data: '2027-01-15', u: 1 }, d5: { k: 'desconto', dono: 'p1', desc: 'C', valor: 7, dia: 28, de: '2027-02-01', u: 1 } });
  const d = R.prepara(b, 'p1'), fora = await R.selar(d, 'p1', K.novaChave(), new Map());
  for (const v of ['p1', 'nos']) for (const dataRef of ['2026-12-30', '2027-01-10', '2027-01-25', '2027-02-28', '2027-06-01']) { const t = (x) => C.calcular(x, { visao: v, dataRef, hoje: '2026-12-30' }).totais.descontos; assert.equal(t(fora), t(d), v + dataRef); }
});
test('pagamento de desconto já apagado também fica reservado', async () => {
  const b = base(); b.itens.d2 = { k: 'desconto', x: true, u: 3 };
  assert.equal((await R.selar(R.prepara(b, 'p1'), 'p1', K.novaChave(), new Map())).itens.pg.k, 'selado');
});
test('versão antiga não abre o cofre com parte reservada; a nova abre os dois', async () => {
  const bruta = K.novaChave(), a = await K.novoAcesso(bruta, 'senha-da-ana-longa', V, K.novaChave()), velho = await K.novoAcesso(bruta, 'senha-da-ana-longa', V), d = { versao: 1, itens: { a: { k: 'dia', u: 1 } } };
  const c2 = K.lerCofre(await K.montarCofre(bruta, [a], d)), c1 = K.lerCofre(await K.montarCofre(bruta, [velho], d));
  await assert.rejects(K.abrirDados(bruta, c2.dados)); assert.deepEqual(await K.abrirCofre(bruta, c2.dados), d); assert.deepEqual(await K.abrirDados(bruta, c1.dados), d); assert.deepEqual(await K.abrirCofre(bruta, c1.dados), d);
});
test('a posição do carimbo não conta como mudança; detalhe trancado não é sobrescrito por importação', () => {
  assert.ok(K.iguais({ itens: { a: { k: 'gasto', u: 1, valor: 2 } } }, { itens: { a: { k: 'gasto', valor: 2, u: 1 } } })); assert.ok(!K.iguais({ itens: { a: { u: 1, valor: 2 } } }, { itens: { a: { valor: 3, u: 1 } } }));
  const p = C.planejaEntrada({ itens: { d1: { k: 'selado', de: 'p1', iv: 'x', ct: 'y', u: 1 } } }, { d1: { k: 'desconto', dono: 'p1', desc: 'X', valor: 1 } }, false); assert.equal(p.regs.length, 0); assert.equal(p.mantidos.length, 1);
});
test('dívidas, atrasados e parcelas individuais não saem abertos; o outro vê só a amortização paga', async () => {
  const b = base(); Object.assign(b.itens, { at: { k: 'atrasado', desc: 'Fatura Velha', valor: 4321, obs: 'resto', u: 1 }, dc: { k: 'divida', dono: 'casal', desc: 'Reforma da Casa', valor: 1500, u: 1 }, dp: { k: 'divida', dono: 'p2', desc: 'Da Bia', valor: 10, u: 1 },
    f1: { k: 'fixa', dono: 'p1', desc: 'Credor Zeta', cat: 'Dívidas e previdência', valor: 3131, dia: 25, status: 'ativa', u: 1 }, f2: { k: 'fixa', dono: 'p1', desc: 'Credor Ypsilon', cat: 'Dívidas', valor: 6161, dia: 5, status: 'suspensa', u: 1 }, f3: { k: 'fixa', dono: 'p1', desc: 'Previdência', cat: 'Dívidas e previdência', valor: 10, dia: 5, u: 1 }, f4: { k: 'fixa', dono: 'p1', desc: 'Academia', cat: 'Saúde', valor: 90, dia: 5, u: 1 } });
  const priv = K.novaChave(), calc = (d, v) => C.calcular(d, { visao: v, dataRef: '2026-12-30', hoje: '2026-12-30' }), fix = (d, v) => calc(d, v).totais.fixas;
  let d = R.prepara(b, 'p1'), fora = await R.selar(d, 'p1', priv, new Map()), t = JSON.stringify(fora);
  assert.ok(!/Fatura Velha|resto|Banco|Zeta|Ypsilon|3131|6161|4321/.test(t)); assert.match(t, /Reforma da Casa/); assert.match(t, /Previdência/); assert.equal(d.itens.dp.so, undefined);
  assert.deepEqual([fix(d, 'p1'), fix(d, 'nos'), fix(fora, 'nos'), fix(fora, 'p1')], [3231, 100, 100, 100]);
  d.itens.pf = { k: 'pago', conta: 'f1', mes: '2026-12', valor: 3000, u: 5 }; d = R.prepara(d, 'p1'); fora = await R.selar(d, 'p1', priv, new Map()); t = JSON.stringify(fora);
  assert.deepEqual([fix(d, 'p1'), fix(d, 'nos'), fix(fora, 'nos'), fix(fora, 'p1')], [3100, 3100, 3100, 3100]); assert.ok(!/Zeta|3131/.test(t)); assert.deepEqual(fora.itens.amort_p1.lista, [['2026-12-25', 3000]]);
  for (const x of [d, fora]) assert.ok(calc(x, 'nos').fixas.some((f) => f.item.desc === 'Amortização de dívida' && f.item.valor === undefined)); assert.ok(!calc(d, 'nos').fixas.some((f) => /Zeta/.test(f.item.desc)));
  const volta = await R.desselar(fora, 'p1', priv, new Map()); assert.ok(K.iguais(volta.dados, d)); assert.ok(K.iguais(R.prepara(volta.dados, 'p1'), d));
  // para a outra pessoa vale o mesmo
  const pb = K.novaChave(), dois = await R.selar(R.prepara(fora, 'p2'), 'p2', pb, new Map()); assert.ok(!/Da Bia/.test(JSON.stringify(dois))); assert.equal((await R.desselar(dois, 'p1', priv, new Map())).dados.itens.dp.k, 'selado');
});
test('formato do cofre: abre os três e informa qual era', async () => {
  const bruta = K.novaChave(), a = await K.novoAcesso(bruta, 'senha-da-ana-longa', V, K.novaChave()), d = { versao: 1, itens: {} };
  for (const f of [1, 2, 3]) { const r = await K.abrirComSenha({ acessos: [a], dados: await K.fecharDados(bruta, d, 16384, `painel:dados:${f}`) }, 'senha-da-ana-longa'); assert.equal(r.formato, f); }
});
test('empate entre aberto e trancado: vence o trancado; importação não apaga o trancado; previsão não muda quem está ativo', () => {
  const s = { k: 'selado', de: 'p2', iv: 'a', ct: 'b', u: 5 }, c = { k: 'desconto', por: 'p1', dono: 'p2', valor: 1, u: 5 };
  for (const [a, b] of [[s, c], [c, s]]) assert.equal(K.juntar({ itens: { d: a } }, { itens: { d: b } }).itens.d.k, 'selado');
  const p = C.planejaEntrada({ itens: { d: s } }, { d: { k: 'divida', x: true } }, false); assert.equal(p.regs.length, 0);
  const b = base(); b.itens.pp = { k: 'fixa', dono: 'p2', desc: 'Z', cat: 'Dívidas', valor: 5, dia: 1, u: 1 }; assert.deepEqual(C.pessoasAtivas(b), ['p1']);
  assert.ok(C.ehParcela({ k: 'fixa', dono: 'p1', cat: 'Bancos', desc: 'Empréstimo novo' })); assert.ok(!C.ehParcela({ k: 'fixa', dono: 'p1', cat: 'Dívidas', parcela: false }));
});
test('reserva guardada no cartão: só o dono abre, não muda limite nem previsão, e compra posterior reduz o livre', async () => {
  const b = base(), calc = (d, v) => C.calcular(d, { visao: v, dataRef: '2026-12-30', hoje: '2026-12-30' }).totais, antes = ['p1', 'nos'].map((v) => calc(b, v));
  const r = { k: 'guardado', dono: 'p1', desc: 'Cofre Zeta', valor: 98765, usado: 10000, forma: 'Cartão Z', data: '2026-12-20', u: 1 }; b.itens.gz = r;
  assert.deepEqual(['p1', 'nos'].map((v) => calc(b, v)), antes);
  assert.deepEqual(C.posicaoGuardado(r, b), { guardado: 98765, usado: 10000, depois: 0, livre: 88765 });
  const g = { k: 'gasto', cartao: true, forma: 'Cartão Z', valor: 765, dono: 'p2', desc: 'x', cat: 'y' };
  assert.equal(C.posicaoGuardado(r, { itens: { a: { ...g, data: '2026-12-21' }, b: { ...g, data: '2026-12-20' }, c: { ...g, data: '2026-12-22', forma: 'Outro' } } }).livre, 88000);
  const fora = await R.selar(R.prepara(b, 'p1'), 'p1', K.novaChave(), new Map()); assert.ok(!/Cofre Zeta|98765/.test(JSON.stringify(fora)));
});
test('limite do cartão: avisa quando as cobranças automáticas não cabem, só o dono abre e nada muda na previsão', async () => {
  const b = base(), calc = (v) => C.calcular(b, { visao: v, dataRef: '2026-12-30', hoje: '2026-12-30' }).totais, antes = ['p1', 'nos'].map(calc);
  const r = { k: 'limite', dono: 'p1', desc: 'Cartão Zeta', forma: 'Zeta', total: 100000, valor: 54321, data: '2026-12-30', fecha: '2027-01-12', previstas: [{ dia: 31, desc: 'Assinatura Um', valor: 20000 }, { dia: 3, desc: 'Assinatura Dois', valor: 40000 }, { dia: 13, desc: 'Fora', valor: 5 }, { dia: 30, desc: 'Mesmo dia', valor: 5 }], u: 1 };
  b.itens.lz = r; assert.deepEqual(['p1', 'nos'].map(calc), antes);
  const x = C.posicaoLimite(r, b, '2026-12-30'); assert.deepEqual([x.livre, x.soma, x.passa, x.previstas.length, x.vencida], [54321, 60000, 5679, 2, false]);
  const y = C.posicaoLimite(r, { itens: { a: { k: 'gasto', cartao: true, forma: 'Zeta', data: '2027-01-04', valor: 40000, desc: 'ASSINATURA DOIS LTDA' } } }, '2027-01-13'); assert.deepEqual([y.livre, y.soma, y.passa, y.vencida], [14321, 20000, 5679, true]);
  const fora = await R.selar(R.prepara(b, 'p1'), 'p1', K.novaChave(), new Map()); assert.ok(!/Cart.o Zeta|54321|Assinatura/.test(JSON.stringify(fora)));
});
test('compra informada antes da fatura: a mesma compra na fatura não entra de novo', () => {
  const g = { k: 'gasto', dono: 'casal', cat: 'Alimentação', valor: 9060, data: '2026-12-30', desc: 'PADARIA MODELO', forma: 'Zeta', cartao: true, informado: true }, n = { k: 'gasto', dono: 'aberto', cat: 'Alimentação', valor: 9060, data: '2026-12-30', desc: 'PADARIA MODELO', forma: 'Zeta', cartao: true };
  const p = (x, y = {}) => C.planejaEntrada({ itens: { a: { ...g, ...y } } }, { b: { ...n, ...x } }, true);
  assert.deepEqual([p({}).repetidas.length, p({ data: '2026-12-31' }).duvidas.length, p({ data: '2026-12-31' }, { informado: undefined }).novos.length], [1, 1, 1]);
});
test('dinheiro até o próximo salário: saldo e reserva, menos contas e o que o cartão não cobre; gasto lançado diminui', async () => {
  const itens = { config: { k: 'config', inicios: { p1: 21, p2: 21, nos: 21 }, inicio: '2026-12-21' }, sc: { k: 'saldo', dono: 'p1', desc: 'Conta Zeta', forma: 'Conta Z', valor: 100000, data: '2026-12-30', u: 1 }, gz: { k: 'guardado', dono: 'p1', desc: 'Cofre', valor: 50000, usado: 10000, forma: 'Cartão G', data: '2026-12-30', u: 1 },
    lz: { k: 'limite', dono: 'p1', desc: 'Cartão', forma: 'Cartão Z', valor: 20000, data: '2026-12-30', fecha: '2027-01-12', previstas: [{ dia: 3, desc: 'Assinatura', valor: 15000 }, { dia: 15, desc: 'Outra', valor: 9000 }, { dia: 25, desc: 'Fora do prazo', valor: 900 }], u: 1 },
    f1: { k: 'fixa', dono: 'p1', desc: 'Conta de luz', cat: 'x', valor: 15000, dia: 10, status: 'ativa', u: 1 }, f2: { k: 'fixa', dono: 'p1', desc: 'No cartão', cat: 'x', valor: 15000, dia: 3, forma: 'Cartão Z', status: 'ativa', u: 1 }, f3: { k: 'fixa', dono: 'p1', desc: 'Não conta', cat: 'x', valor: 777, dia: 5, status: 'ativa', foraCaixa: true, u: 1 } };
  const D = (x, h, i = itens) => C.dinheiroAte({ itens: { ...i, ...x } }, 'p1', h), a = D({}, '2026-12-30');
  assert.deepEqual([a.total, a.dias, a.meta, a.cartao[0].falta, a.contas.length], [121000, 21, 5761, 4000, 2]);
  const g = (x) => ({ k: 'gasto', dono: 'p1', cat: 'y', desc: 'loja', valor: 3000, data: '2027-01-02', quem: 'p1', ...x });
  const b = D({ g1: g({ forma: 'conta z' }), g2: g({ forma: 'Dinheiro' }), g3: g({ forma: 'Cartão G' }), g4: g({ forma: 'Cartão Z' }), g5: g({ data: '2026-12-30' }) }, '2027-01-02');
  assert.deepEqual([b.total, b.dias, b.meta, b.gastoHoje], [109000, 19, 6368, 12000]);
  assert.equal(D({ p: { k: 'pago', conta: 'f1', mes: '2027-01', valor: 16000, u: 1e6 } }, '2027-01-02').total, 120000); // paga depois do saldo: continua descontada, pelo valor real
  assert.equal(D({ p: { k: 'pago', conta: 'f1', mes: '2027-01', valor: 16000, u: 2 } }, '2027-01-02').total, 136000); // já estava paga quando o saldo foi informado
  assert.equal(C.dinheiroAte({ itens }, 'p2', '2026-12-30'), null);
  const fora = await R.selar(R.prepara({ versao: 1, itens }, 'p1'), 'p1', K.novaChave(), new Map()); assert.ok(!/Conta Zeta|100000/.test(JSON.stringify(fora)));
});
test('envio repetido não volta atrás no saldo mais novo nem na escolha de contar uma conta', () => {
  const s = { k: 'saldo', dono: 'p1', desc: 'Conta Zeta', valor: 100, data: '2026-12-30' }, f = { k: 'fixa', dono: 'p1', desc: 'Conta', cat: 'x', valor: 5, dia: 3, foraCaixa: true };
  const D = (x) => ({ itens: { s: { ...s, ...x }, f: { ...f, foraCaixa: false } } });
  assert.equal(C.planejaEntrada(D({ valor: 70, data: '2027-01-02' }), { s, f }, true).regs.length, 0);
  assert.equal(C.planejaEntrada(D({ valor: 70 }), { s, f }, true).regs[0].valor, 100);
});
test('dívida corrigida por índice: posição, pagamento no meio e índice mais novo; fica só com o dono', async () => {
  const d = { k: 'divida', dono: 'p1', desc: 'Credor Zeta', valor: 100000, posicao: '2026-06-10', indices: [{ mes: '2026-08', valor: 22000 }, { mes: '2026-06', valor: 20000 }, { mes: '2026-05', valor: 1 }, { mes: '2027-01', valor: 99999 }], u: 1 };
  const x = C.corrigeDivida(d, '2026-12-30');
  assert.deepEqual([x.saldo, x.correcao, x.mes, x.atrasada], [110000, 10000, '2026-08', true]);
  const y = C.corrigeDivida({ ...d, pagos: [{ data: '2026-07-05', valor: 40000 }, { data: '2026-06-01', valor: 5 }] }, '2026-08-20');
  assert.deepEqual([y.saldo, y.pago, y.correcao, y.atrasada], [66000, 40000, 6000, false]);
  assert.equal(C.corrigeDivida({ ...d, indices: [] }, '2026-12-30').saldo, 100000);
  assert.equal(C.corrigeDivida({ k: 'divida', valor: 1 }, '2026-12-30'), null);
  const mais = { ...d, valor: 90000, posicao: '2026-12-01', indices: [{ mes: '2026-12', valor: 23000 }], pagos: [{ data: '2026-12-05', valor: 7 }] }, { u, ...envio } = d;
  const r = C.planejaEntrada({ itens: { d: mais } }, { d: envio }, true).regs[0];
  assert.deepEqual([r.valor, r.posicao, r.pagos.length, r.indices.length], [90000, '2026-12-01', 1, 5]);
  assert.throws(() => C.planejaEntrada({ itens: {} }, { d: { ...envio, indices: [{ mes: 'x', valor: 2 }] } }, true));
  const fora = await R.selar(R.prepara({ versao: 1, itens: { d } }, 'p1'), 'p1', K.novaChave(), new Map()); assert.ok(!/Credor Zeta|100000/.test(JSON.stringify(fora)));
});
