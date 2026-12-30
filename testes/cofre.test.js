import test from 'node:test'; import assert from 'node:assert/strict';
import * as K from '../js/cofre.js';
const V = 1000, dados = { versao: 1, itens: { a: { k: 'gasto', desc: 'Padaria São João + "aspas" 🍞', valor: 1234, u: 1 } } };
test('cada senha abre o mesmo cofre; senha errada não abre; nada aparece aberto', async () => {
  const b = K.novaChave(), a1 = await K.novoAcesso(b, 'primeira-senha-ç-longa', V), a2 = await K.novoAcesso(b, 'segunda+senha+longa', V);
  const t = await K.montarCofre(b, [a1, a2], dados), c = K.lerCofre(t);
  assert.ok(!/Padaria|1234|gasto/.test(t));
  assert.deepEqual((await K.abrirComSenha(c, 'primeira-senha-ç-longa')).dados, dados); assert.equal((await K.abrirComSenha(c, 'segunda+senha+longa')).acesso, a2.id);
  assert.equal(await K.abrirComSenha(c, 'outra'), null); assert.equal(await K.abrirComSenha(c, ''), null);
});
test('cofre adulterado é recusado', async () => { const b = K.novaChave(), c = await K.fecharDados(b, dados); const x = K.deB64(c.ct); x[5] ^= 1; await assert.rejects(K.abrirDados(b, { ...c, ct: K.b64(x) })); });
test('tamanho não revela a quantidade', async () => { const b = K.novaChave(); const p = await K.fecharDados(b, dados), q = await K.fecharDados(b, { versao: 1, itens: {} }); assert.equal(p.ct.length, q.ct.length); });
test('junção: vale a alteração mais nova e nenhum lançamento some', () => {
  const a = { itens: { x: { u: 1, v: 1 }, so_a: { u: 1 } } }, b = { itens: { x: { u: 2, v: 2 }, so_b: { u: 1 }, m: { u: 5, x: true } } };
  const j = K.juntar(a, b); assert.deepEqual(Object.keys(j.itens).sort(), ['m', 'so_a', 'so_b', 'x']); assert.equal(j.itens.x.v, 2); assert.ok(K.iguais(j, K.juntar(b, a)));
});
test('senhas: fracas recusadas, sugerida aceita', () => { assert.ok(K.problemaSenha('curta')); assert.ok(K.problemaSenha('aaaaaaaaaaaaaaaaaaa')); for (let i = 0; i < 200; i++) assert.equal(K.problemaSenha(K.sugerirSenha()), null); });
test('caixa de entrada: só a chave do painel abre; envio alterado ou trocado é recusado', async () => {
  const par = await K.novoPar(), outro = await K.novoPar(), e = await K.trancarEnvio(par.pub, 'e1', dados);
  assert.ok(!/Padaria|1234|gasto/.test(JSON.stringify(e))); assert.deepEqual(await K.abrirEnvio(par, e), dados);
  await assert.rejects(K.abrirEnvio(outro, e)); await assert.rejects(K.abrirEnvio(par, { ...e, id: 'e2' }));
  const x = K.deB64(e.ct); x[3] ^= 1; await assert.rejects(K.abrirEnvio(par, { ...e, ct: K.b64(x) }));
});
