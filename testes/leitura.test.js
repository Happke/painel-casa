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
test('faturas de cartão em planilha', () => {
  const a = interpretar('Data;Horário;Descrição;Valor;Portador;Final do cartão;Valor em dólar;Cotação\n28/12/2026;12:19;LOJA   MODELO;R$ 1.072,71;FULANO DE TAL;0000;;\n18/12/2026;00:00;Pagamento Recebido;R$ -500,00;FULANO DE TAL;0000;;\n11/12/2026;00:00;Encargos ;R$ 62,46;FULANO DE TAL;0000;;', { hoje: '2026-12-30' }).itens;
  assert.deepEqual(a.map((i) => [i.data, i.desc, i.valor, i.marcar]), [['2026-12-28', 'LOJA MODELO', 107271, true], ['2026-12-18', 'Pagamento Recebido', -50000, false], ['2026-12-11', 'Encargos', 6246, false]]); assert.equal(a[0].portador, 'FULANO DE TAL');
  const b = interpretar('2026-12-28;MODELO.COM/X        .CIDADE GRA BRA;"1.017,00";Compras a vista;0000\n2026-12-18;PAGAMENTO DE FATURA;"6.813,86";Pagamentos;0000', { hoje: '2026-12-30' }).itens;
  assert.deepEqual(b.map((i) => [i.desc, i.valor, i.marcar]), [['MODELO.COM/X', 101700, true], ['PAGAMENTO DE FATURA', 681386, false]]);
});
test('juros, multa, rotativo e parcelamento da fatura não são compras', () => {
  const t = ['Juros de mora', 'Multa por atraso', 'IOF de financiamento', 'Crédito rotativo', 'Parcelamento de fatura', 'Pagamento', 'Encargos', 'Anuidade', 'LOJA MODELO'].map((d) => `28/12/2026;10:00;${d};R$ 10,00;FULANO;0000;;`).join('\n');
  assert.deepEqual(interpretar(t, { hoje: '2026-12-30' }).itens.filter((i) => i.marcar).map((i) => i.desc), ['LOJA MODELO']);
});
test('extrato de conta: separa gasto de dinheiro que só muda de lugar', () => {
  const t = '\ufeffdata,hora,tipo,"origem / destino",valor,"forma de pagamento"\n2026-10-03,10:00,"Pix enviado","FULANO DE TAL","−R$ 1.010,50","Com saldo"\n2026-10-03,10:01,"Pagamento realizado","Fatura Banco Card","−R$ 20,00","Com saldo"\n2026-10-03,10:02,"Pix recebido","FULANO DE TAL","+R$ 5,00",\n2026-10-03,10:03,"Guardado no cofrinho","Compra no crédito de R$ 7.00 em Loja","−R$ 3,00","Com saldo"\n2026-10-03,10:04,"Pagamento realizado",Escola,"−R$ 8,00","Com saldo"\n';
  const r = interpretar(t, { hoje: '2026-10-05' }); assert.equal(r.tipo, 'extrato'); assert.deepEqual(r.itens.map((i) => [i.valor, i.marcar]), [[101050, true], [2000, false], [-500, false], [300, false], [800, true]]); assert.ok(r.itens[1].motivo && !r.itens[0].motivo); assert.equal(r.itens[4].desc, 'Escola');
});
test('extrato com coluna de saldo: lê o valor do lançamento e anula débito estornado no mesmo dia', () => {
  const cab = 'Data Lançamentos Valor (R$) Saldo (R$)\n', deb = '07/10/2026 DEB MENSALID MODELO ( - R$ 50,00 -R$ 40,00\nDoc.: 1 )\n', est = '07/10/2026 ESTORNO MENSALID MODELO R$ 50,00 R$ 10,00\n';
  const r = interpretar(`${cab}${est}${deb}${deb}${est}${deb}08/10/2026 PIX FULANO - R$ 5,00 R$ 5,00\n09/10/2026 CREDITO MODELO R$ 1.000,00 R$ 1.005,00\n10/10/2026 ESTORNO OUTRA COISA R$ 5,00 R$ 1.010,00`, { hoje: '2026-10-12' });
  assert.equal(r.tipo, 'extrato'); assert.equal(r.anulados, 2);
  assert.deepEqual(r.itens.map((i) => [i.data, i.valor, i.marcar]), [['2026-10-07', 5000, true], ['2026-10-08', 500, true], ['2026-10-09', -100000, false], ['2026-10-10', -500, false]]);
});
test('extrato com saldo: descrição partida acima e abaixo da linha da data', () => {
  const r = interpretar('Data Lançamentos Valor (R$) Saldo (R$)\nDEB MENSALID MODELO (\n07/10/2026 - R$ 50,00 -R$ 40,00\nDoc.: 1 )\nESTORNO MENSALID\n07/10/2026 R$ 50,00 R$ 10,00\nMODELO ( Doc.: 1 )\nTARIFA DE\n08/10/2026 - R$ 3,00 R$ 7,00\nCONTA', { hoje: '2026-10-12' });
  assert.equal(r.anulados, 1); assert.deepEqual(r.itens.map((i) => [i.desc, i.valor]), [['TARIFA DE', 300]]);
});
