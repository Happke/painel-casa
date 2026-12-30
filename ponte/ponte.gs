/**
 * Ponte entre o painel e esta planilha. Roda dentro da planilha, na conta de quem a criou.
 * Só recebe e devolve o cofre já criptografado: aqui ninguém consegue ler os dados.
 * A linha abaixo limita a autorização a esta única planilha.
 * @OnlyCurrentDoc
 */
var PEDACO = 45000, MAXIMO = 3000000, COPIAS = 60;

function doGet() { return responde(function () { var a = le(); return { rev: a.rev, cofre: a.cofre }; }); }
function doPost(e) {
  return responde(function () {
    var p = JSON.parse(e.postData.contents);
    if (typeof p.cofre !== 'string' || p.cofre.length > MAXIMO || typeof p.escrita !== 'string' || p.escrita.length < 40) return { erro: 'formato' };
    var c = JSON.parse(p.cofre);
    if (c.painel !== 1 || !c.dados || !c.dados.ct || !c.acessos || !c.acessos.length) return { erro: 'formato' };
    var trava = LockService.getScriptLock();
    if (!trava.tryLock(20000)) return { erro: 'ocupado' };
    try {
      var atual = le();
      if (atual.dono && atual.dono !== resumo(p.escrita)) return { erro: 'chave' };
      if (atual.rev !== p.rev) return { erro: 'conflito' };
      grava(atual.rev + 1, resumo(p.novaEscrita || p.escrita), p.cofre);
      return { rev: atual.rev + 1 };
    } finally { trava.releaseLock(); }
  });
}
function responde(f) {
  var r; try { r = f(); } catch (x) { r = { erro: 'interno' }; }
  return ContentService.createTextOutput(JSON.stringify(r)).setMimeType(ContentService.MimeType.JSON);
}
function resumo(t) { return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, t)); }
function aba(nome) {
  var p = SpreadsheetApp.getActiveSpreadsheet(), a = p.getSheetByName(nome);
  return a || p.insertSheet(nome);
}
function le() {
  var a = aba('cofre'), larg = a.getLastColumn();
  if (a.getLastRow() < 1 || larg < 5) return { rev: 0, cofre: null };
  var l = a.getRange(1, 1, 1, larg).getValues()[0], n = Number(l[1]);
  return { rev: Number(l[0]), dono: String(l[3]).slice(1), cofre: l.slice(4, 4 + n).map(function (s) { return String(s).slice(1); }).join('') };
}
// Cada pedaço começa com "~" para a planilha nunca confundir o texto com fórmula ou número.
// Tudo vai em uma linha só, gravada de uma vez: revisão, pedaços, hora, autorização e cofre.
function grava(rev, dono, texto) {
  var ped = []; for (var i = 0; i < texto.length; i += PEDACO) ped.push('~' + texto.substr(i, PEDACO));
  var quando = Utilities.formatDate(new Date(), 'America/Sao_Paulo', "yyyy-MM-dd'T'HH:mm"), linha = [rev, ped.length, quando, '~' + dono].concat(ped);
  var a = aba('cofre'), larg = Math.max(linha.length, a.getLastColumn());
  cabe(a, larg);
  while (linha.length < larg) linha.push('');
  a.getRange(1, 1, 1, larg).setValues([linha]);
  SpreadsheetApp.flush(); // só libera a vez do outro aparelho depois de gravar de verdade
  try { historico(linha, quando); SpreadsheetApp.flush(); } catch (x) { /* a cópia do dia não pode impedir a gravação */ }
}
// Guarda a última versão de cada dia, por 60 dias de uso.
function historico(linha, quando) {
  var v = aba('versoes'), larg = Math.max(linha.length, v.getLastColumn());
  var ult = v.getLastRow(), dia = ult ? String(v.getRange(ult, 3).getValue()).slice(1, 11) : '';
  var copia = linha.slice(); copia[2] = '~' + quando; copia[3] = ''; while (copia.length < larg) copia.push(''); cabe(v, larg);
  v.getRange(dia === quando.slice(0, 10) ? ult : ult + 1, 1, 1, larg).setValues([copia]);
  if (v.getLastRow() > COPIAS) v.deleteRow(1);
}
function cabe(a, n) { if (a.getMaxColumns() < n) a.insertColumnsAfter(a.getMaxColumns(), n - a.getMaxColumns()); }
