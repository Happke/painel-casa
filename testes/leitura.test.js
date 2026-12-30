// Documentos inventados.
import test from 'node:test'; import assert from 'node:assert/strict';
import { interpretar, sugerirCategoria } from '../js/leitura.js';
const hoje = '2026-12-30';
test('fatura de cartão', () => {
  const r = interpretar('Banco Fictício\nVencimento 20/01/2027\n22/12 MERCADO MODELO 180,50\n23 dez UBER *VIAGEM R$ 25,00\n24/12 LOJA 10/12 1.200,00\n26/12 PAGAMENTO RECEBIDO -500,00\n05/11 ESTORNO TAL 10,00-\nTotal da fatura 1.405,50', { hoje });
  assert.equal(r.tipo, 'fatura'); assert.deepEqual(r.itens.map((i) => [i.data, i.valor, i.marcar]), [['2026-12-22', 18050, true], ['2026-12-23', 2500, true], ['2026-12-24', 120000, true], ['2026-12-26', -50000, false], ['2026-11-05', -1000, true]]);
});
test('cupom', () => { const r = interpretar('PADARIA EXEMPLO LTDA\nCNPJ 00.000.000/0001-00\nPao 5,00\nBolo 20,00\nVALOR TOTAL R$ 25,00\nValor pago R$ 25,00\nTributos totais 4,10\nEmissão: 29/12/2026 10:11', { hoje }); assert.deepEqual(r.itens[0], { data: '2026-12-29', desc: 'PADARIA EXEMPLO LTDA', valor: 2500, marcar: true }); });
test('extrato OFX, planilha e nota eletrônica', () => {
  assert.deepEqual(interpretar('<OFX><STMTTRN><DTPOSTED>20261222120000<TRNAMT>-45.90<MEMO>FARMACIA</STMTTRN><STMTTRN><DTPOSTED>20261221<TRNAMT>1000.00<MEMO>SALARIO</STMTTRN>', { hoje }).itens.map((i) => [i.valor, i.marcar]), [[4590, true], [-100000, false]]);
  assert.deepEqual(interpretar('date,title,amount\n2026-12-22,Mercado,45.90\n2026-12-23,Bar,10', { hoje }).itens.map((i) => i.valor), [4590, 1000]);
  assert.equal(interpretar('<nfeProc><NFe><infNFe><dhEmi>2026-12-28T10:00:00-03:00</dhEmi><xNome>Loja X</xNome><vNF>99.90</vNF></infNFe></NFe></nfeProc>', { hoje }).itens[0].valor, 9990);
});
test('texto sem valor não inventa', () => { assert.equal(interpretar('bom dia\nsem numeros', { hoje }).itens.length, 0); assert.equal(interpretar('', { hoje }).itens.length, 0); });
test('categoria', () => { assert.equal(sugerirCategoria('FARMÁCIA CENTRAL', []), 'Saúde'); assert.equal(sugerirCategoria('zzz', [{ desc: 'ZZZ', cat: 'Q', u: 1 }]), 'Q'); });
test('hífen solto não vira valor negativo nem ano', () => {
  const r = interpretar('22/12 Mercado - 50,00\n22/12 - 99 POP 25,00\n15/08 LOJA PARC 05/10 100,00\n23/12 AJUSTE -R$ 5,00', { hoje });
  assert.deepEqual(r.itens.map((i) => [i.data, i.valor]), [['2026-12-22', 5000], ['2026-12-22', 2500], ['2026-08-15', 10000], ['2026-12-23', -500]]);
});
