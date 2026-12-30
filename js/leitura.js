// Leitura de notas, faturas e contas, feita inteiramente dentro do aparelho.
// Nenhum documento é enviado para a internet. O resultado é sempre uma sugestão, para a pessoa conferir.
import { lerValor, dataValida, somaDias } from './calc.js?v=32';

const MESES = { jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12 };
const VALOR = String.raw`(?:[-−–](?=\d|R\$))?(?:R\$\s*[-−–]?)?(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2}[-−–]?`; // sinal só vale colado ao valor
const DATA = String.raw`(\d{1,2})(?:[\/.\-](?=\d)|(?:\s+de\s+|[\s\/.\-]+)(?=[a-z]))(\d{1,2}|(?:jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-zç]*)\.?(?:(?:[\/.\-]|\s+de\s+)(\d{4}|\d{2})(?!\d))?`;
const semAcento = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function valorDe(txt) {
  const neg = /[-−–]/.test(txt);
  const v = lerValor(txt.replace(/[-−–+]/g, ''));
  return v === null ? null : neg ? -v : v;
}
/** Sem ano escrito, vale a data mais recente que não passe de hoje. */
function dataDe(d, m, a, hoje) {
  const mes = MESES[String(m).slice(0, 3)] || +m;
  const monta = (ano) => `${ano}-${String(mes).padStart(2, '0')}-${String(+d).padStart(2, '0')}`;
  let iso;
  if (a) iso = monta(a.length === 2 ? `20${a}` : a);
  else { iso = monta(hoje.slice(0, 4)); if (iso > somaDias(hoje, 1)) iso = monta(+hoje.slice(0, 4) - 1); }
  return dataValida(iso) && iso >= '2000' && +iso.slice(0, 4) <= +hoje.slice(0, 4) + 1 ? iso : null;
}

const NAO_E_COMPRA = /^fatura |pagamento (recebido|efetuado|em|da fatura|de fatura|on ?line)|pagto|obrigad|saldo (anterior|da fatura|financiado|total|do dia)|total (da|desta|de|a)|limite|valor total|^pagamento$|^encargos|^anuidade|\bjuros\b|^multa( |$)|credito rotativo|^iof (rotativo|de financ|financ|atraso|adicional)|parcelamento (de|da) fatura|^saldo|^total|subtotal/;

/** Fatura exportada em planilha: "dd/mm/aaaa;hh:mm;loja;R$ 1,00;portador;…" ou "aaaa-mm-dd;loja .CIDADE UF;"1,00";categoria;final". */
function linhaDeCartao(l) {
  let m = /^(\d{2})\/(\d{2})\/(\d{4});\d{2}:\d{2};([^;]+);R\$ ?(-?[\d.]*\d,\d{2});([^;]*);/.exec(l), data, desc, valor, portador = null;
  if (m) { data = `${m[3]}-${m[2]}-${m[1]}`; desc = m[4]; valor = lerValor(m[5]); portador = m[6].trim(); } else {
    m = /^(\d{4}-\d{2}-\d{2});"?([^;"]+)"?;"?(-?[\d.]*\d,\d{2})"?;[^;]*;\d*$/.exec(l); if (!m) return null;
    data = m[1]; desc = m[2].replace(/ \.[^.]*$/, ''); valor = lerValor(m[3]);
  }
  if (!dataValida(data) || valor === null) return null;
  desc = desc.replace(/\s+/g, ' ').trim();
  return { data, desc, valor, portador, marcar: !NAO_E_COMPRA.test(semAcento(desc)) };
}

/** Extrato de conta com hora, tipo e origem ou destino: 'aaaa-mm-dd,hh:mm,"Pix enviado","FULANO","−R$ 10,00","Com saldo"'.
 *  O motivo diz por que uma linha não vem marcada: é dinheiro que muda de lugar, não gasto. */
function linhaDeConta(l) {
  const m = /^(\d{4}-\d{2}-\d{2}),\d{2}:\d{2},"?([^",]*)"?,"?([^"]*?)"?,"([+\-−–])R\$ ?([\d.]*\d,\d{2})"/.exec(l); if (!m || !dataValida(m[1])) return null;
  const tipo = semAcento(m[2]), desc = m[3].replace(/\s+Bra$/, '').replace(/\s+/g, ' ').trim(), sai = m[4] !== '+', v = lerValor(m[5]); if (!v) return null;
  const motivo = /cofrinho|guardado|resgatado/.test(`${tipo} ${semAcento(desc)}`) ? 'Dinheiro guardado ou resgatado: não é gasto.' : /^fatura /i.test(desc) ? 'Pagamento de fatura: as compras dela já contam uma a uma.'
    : /^pagamento/.test(tipo) && /\bbanco\b|unicred|sicredi|sicoob|nubank|itau|bradesco|santander|caixa econ/i.test(desc) ? 'Pagamento a banco: pode ser fatura ou dívida já lançada.' : !sai ? 'Entrada de dinheiro.' : null;
  return { data: m[1], desc: desc || m[2], valor: sai ? v : -v, conta: true, motivo, marcar: sai && !motivo };
}

/** Extrato com coluna de saldo: "dd/mm/aaaa DESCRIÇÃO - R$ 10,00 R$ 90,00". O primeiro valor é o lançamento; o segundo é só o saldo que ficou. */
function linhaComSaldo(l) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4}) (.+?) ([-−–+] ?)?R\$ ?([-−–] ?)?([\d.]*\d,\d{2}) (?:[-−–] ?)?R\$ ?(?:[-−–] ?)?[\d.]*\d,\d{2}$/.exec(l); if (!m) return null;
  const data = `${m[3]}-${m[2]}-${m[1]}`, v = lerValor(m[7]), sai = /[-−–]/.test(`${m[5] || ''}${m[6] || ''}`), desc = m[4].replace(/\s*\($/, '').trim();
  if (!dataValida(data) || !v) return null;
  const barra = NAO_E_COMPRA.test(semAcento(desc)) ? 'Pode ser pagamento ou encargo já lançado.' : null, motivo = sai ? barra : 'Entrada de dinheiro.';
  return { data, desc, valor: sai ? v : -v, conta: true, motivo, marcar: !motivo };
}

const DEVOLVE = /\b(estorn|devol|cancelad)/;
const palavras = (d) => semAcento(d).split(/[^a-z0-9]+/).filter((p) => p.length > 3 && !DEVOLVE.test(p));
/** Débito e estorno do mesmo dia, do mesmo valor e com o mesmo nome se anulam: nenhum dos dois é gasto nem receita. */
function semEstornos(itens) {
  const fora = new Set();
  itens.forEach((e, i) => {
    if (e.valor >= 0 || !DEVOLVE.test(semAcento(e.desc))) return;
    const nomes = palavras(e.desc), j = itens.findIndex((d, k) => !fora.has(k) && d.valor === -e.valor && d.data === e.data && palavras(d.desc).some((p) => nomes.includes(p)));
    if (j >= 0) fora.add(i).add(j);
  });
  return { itens: itens.filter((_, i) => !fora.has(i)), anulados: fora.size / 2 };
}

export function interpretar(texto, { hoje }) {
  if (/<STMTTRN>/i.test(texto)) return { tipo: 'extrato', ...semEstornos(lerOfx(texto)) };
  if (/<(nfeProc|NFe|infNFe)[\s>]/.test(texto)) { const n = lerNfe(texto); if (n) return { tipo: 'nota', itens: [n] }; }
  const linhas = texto.split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const re = new RegExp(`^${DATA}\\s+(.+?)\\s+(${VALOR})$`, 'i');
  const compras = [], temSaldo = linhas.some((l) => /\bvalor\b.*\bsaldo\b/i.test(l) && !/\d,\d{2}/.test(l));
  for (const [n, l] of linhas.entries()) {
    // Em alguns PDFs a descrição de duas linhas fica acima e abaixo da linha da data: o nome vem da linha de cima.
    const solta = temSaldo && /^(\d{2}\/\d{2}\/\d{4}) ((?:[-−–+] ?)?R\$.*)$/.exec(l), acima = linhas[n - 1] || '';
    const saldo = temSaldo && linhaComSaldo(solta && !/\d,\d{2}|^data\b/i.test(acima) ? `${solta[1]} ${acima} ${solta[2]}` : l); if (saldo) { compras.push(saldo); continue; }
    const conta = linhaDeConta(l); if (conta) { compras.push(conta); continue; }
    const cartao = linhaDeCartao(l);
    if (cartao) { if (cartao.valor) compras.push(cartao); continue; }
    const csv = /^"?(\d{4}-\d{2}-\d{2})"?[,;]"?(.+?)"?[,;]"?(-?\d+(?:\.\d{1,2})?)"?$/.exec(l); // planilha exportada do banco
    if (csv && dataValida(csv[1])) {
      const v = Math.round(Number(csv[3]) * 100);
      if (v) compras.push({ data: csv[1], desc: csv[2], valor: v, marcar: v > 0 && !NAO_E_COMPRA.test(semAcento(csv[2])) });
      continue;
    }
    const m = re.exec(l.replace(/\s*[;|]\s*/g, ' '));
    if (!m) continue;
    const data = dataDe(m[1], semAcento(m[2]), m[3], hoje), valor = valorDe(m[5]);
    const desc = m[4].replace(new RegExp(`\\s+${VALOR}$`, 'i'), '').trim();
    if (!data || !valor || !/[a-zA-ZÀ-ú]{2}/.test(desc)) continue;
    compras.push({ data, desc, valor, marcar: !NAO_E_COMPRA.test(semAcento(desc)) });
  }
  if (compras.length >= 2 || (compras.length === 1 && linhas.length <= 3)) {
    for (const c of compras) if (c.conta && c.valor < 0 && !/cofrinho/i.test(c.motivo) && compras.some((x) => x.marcar && x.desc === c.desc)) c.motivo = 'Parece devolução de uma compra deste extrato: marque para abater.';
    return compras.some((c) => c.conta) ? { tipo: 'extrato', ...semEstornos(compras) } : { tipo: 'fatura', itens: compras };
  }
  const nota = lerNota(linhas, hoje);
  if (nota) return { tipo: 'nota', itens: [nota] };
  return { tipo: 'nada', itens: compras };
}

function lerNota(linhas, hoje) {
  const reV = new RegExp(VALOR, 'gi');
  const chaves = [/valor a pagar|total a pagar|valor cobrado|valor pago|valor do pagamento|valor total|valor do documento|total geral/, /^total(?! de itens)|total r\$|\btotal\b/, /\bvalor\b/];
  let valor = null;
  for (const ch of chaves) {
    const achados = [];
    linhas.forEach((l, i) => {
      const s = semAcento(l);
      if (!ch.test(s) || /tribut|imposto|troco|desconto|economi/.test(s)) return;
      const vs = l.match(reV) || (linhas[i + 1] || '').match(reV) || [];
      if (vs.length) achados.push(Math.abs(valorDe(vs[vs.length - 1])));
    });
    if (achados.length) { valor = Math.max(...achados); break; }
  }
  if (valor === null) { const t = linhas.flatMap((l) => l.match(reV) || []).map((v) => Math.abs(valorDe(v))); if (t.length) valor = Math.max(...t); }
  if (!valor) return null;
  const reD = /(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4}|\d{2})(?!\d)/;
  const comData = linhas.map((l) => ({ s: semAcento(l), m: reD.exec(l) })).filter((x) => x.m);
  const escolhida = comData.find((x) => /pagamento|emissao|data/.test(x.s) && !/vencimento/.test(x.s)) || comData[0];
  const data = (escolhida && dataDe(escolhida.m[1], escolhida.m[2], escolhida.m[3], hoje)) || hoje;
  const nome = linhas.find((l) => (l.match(/[a-zA-ZÀ-ú]/g) || []).length >= 5 && !/cnpj|cpf|documento auxiliar|danfe|nota fiscal|cupom|comprovante|consumidor|https?:/i.test(l));
  return { data, desc: (nome || 'Documento lido').slice(0, 60), valor, marcar: true };
}

function lerOfx(t) {
  const campo = (b, n) => (new RegExp(`<${n}>([^<\\r\\n]*)`, 'i').exec(b)?.[1] || '').trim();
  return t.split(/<STMTTRN>/i).slice(1).map((b) => {
    const d = campo(b, 'DTPOSTED'), n = Number(campo(b, 'TRNAMT').replace(',', '.'));
    const data = `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
    const desc = campo(b, 'MEMO') || campo(b, 'NAME') || 'Lançamento';
    // No extrato, saída de dinheiro vem negativa. Entradas aparecem desmarcadas.
    return { data, desc, valor: Math.round(-n * 100), marcar: n < 0 && !NAO_E_COMPRA.test(semAcento(desc)) };
  }).filter((i) => dataValida(i.data) && i.valor);
}
function lerNfe(t) {
  const c = (n) => (new RegExp(`<${n}>([^<]*)</${n}>`).exec(t)?.[1] || '').trim();
  const valor = Math.round(Number(c('vNF')) * 100), data = c('dhEmi').slice(0, 10) || c('dEmi');
  return valor && dataValida(data) ? { data, desc: (c('xFant') || c('xNome') || 'Nota fiscal').replace(/&amp;/g, '&'), valor, marcar: true } : null;
}

const PISTAS = [
  ['Alimentação', /mercad|super|padar|panif|restaur|lanch|ifood|pizza|burger|cafe|acoug|hortifr|sushi|atacad|bebida|sorvet|bistek|angeloni|giassi/],
  ['Transporte e viagens', /uber|\b99\b|99app|posto|combust|gasol|estacion|pedag|sem parar|latam|azul|\bgol\b|hotel|passag|auto ?posto/],
  ['Saúde', /farmac|drogar|droga|clinic|hospital|laborat|medic|odont|otica|psico/],
  ['Compras e manutenção da casa', /amazon|mercado ?livre|shopee|temu|ferrag|constru|leroy|casa|moveis|eletro/],
  ['Lazer', /cinema|ingress|show|bar\b|teatro|clube|evento|steam/],
  ['Aplicativos avulsos', /apple\.com|google|assinat|openai|supabase/],
];
export function sugerirCategoria(desc, gastos) {
  const s = semAcento(desc);
  const igual = gastos.filter((g) => semAcento(g.desc) === s).sort((a, b) => b.u - a.u)[0];
  if (igual) return igual.cat;
  return PISTAS.find(([, re]) => re.test(s))?.[0] || 'Outros';
}

/* ---------- do arquivo para o texto ---------- */
let pdfjs, ocr;
const base = new URL('../lib/', import.meta.url).href;
async function abreOcr() {
  if (!ocr) {
    ocr = (async () => {
      const mod = await import('../lib/ocr/tesseract.esm.min.js');
      const T = mod.default || mod;
      return T.createWorker('por', 1, { workerPath: `${base}ocr/worker.min.js`, corePath: `${base}ocr`, langPath: `${base}ocr`, workerBlobURL: false, gzip: true });
    })();
    ocr.catch(() => { ocr = null; });
  }
  return ocr;
}
async function lerImagem(fonte) { const w = await abreOcr(); return (await w.recognize(fonte)).data.text; }

async function reduz(arquivo) {
  const url = URL.createObjectURL(arquivo);
  try {
    const img = new Image(); img.src = url; await img.decode();
    const f = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * f); c.height = Math.round(img.naturalHeight * f);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally { URL.revokeObjectURL(url); }
}

/** pedirSenha é chamada quando o PDF é protegido (faturas costumam ser). */
async function lerPdf(arquivo, pedirSenha, avisa) {
  if (!pdfjs) { pdfjs = await import('../lib/pdf/pdf.min.mjs'); pdfjs.GlobalWorkerOptions.workerSrc = `${base}pdf/pdf.worker.min.mjs`; }
  const tarefa = pdfjs.getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()), isEvalSupported: false, wasmUrl: `${base}pdf/wasm/` });
  tarefa.onPassword = async (segue, motivo) => { const s = await pedirSenha(motivo === 2); if (s === null) tarefa.destroy(); else segue(s); };
  const doc = await tarefa.promise;
  try {
    const partes = [];
    for (let p = 1; p <= Math.min(doc.numPages, 30); p++) {
      avisa(`Lendo página ${p} de ${doc.numPages}…`);
      const pag = await doc.getPage(p);
      const { items } = await pag.getTextContent();
      const linhas = [];
      for (const it of items) {
        if (!it.str?.trim()) continue;
        const x = it.transform[4], y = it.transform[5];
        let l = linhas.find((q) => Math.abs(q.y - y) < 3);
        if (!l) linhas.push((l = { y, pedacos: [] }));
        l.pedacos.push({ x, s: it.str });
      }
      let txt = linhas.sort((a, b) => b.y - a.y).map((l) => l.pedacos.sort((a, b) => a.x - b.x).map((q) => q.s).join(' ')).join('\n');
      if (txt.replace(/\s/g, '').length < 20 && p <= 5) { // página é só imagem
        const v = pag.getViewport({ scale: 2 }), c = document.createElement('canvas');
        c.width = v.width; c.height = v.height;
        await pag.render({ canvas: c, viewport: v }).promise;
        txt = await lerImagem(c);
      }
      partes.push(txt);
    }
    return partes.join('\n');
  } finally { tarefa.destroy(); }
}

export async function textoDoArquivo(arquivo, { pedirSenha, avisa }) {
  const nome = arquivo.name.toLowerCase();
  if (arquivo.type === 'application/pdf' || nome.endsWith('.pdf')) return lerPdf(arquivo, pedirSenha, avisa);
  if (arquivo.type.startsWith('image/') || /\.(jpe?g|png|heic|heif|webp)$/.test(nome)) { avisa('Lendo a imagem. Na primeira vez, demora um pouco mais…'); return lerImagem(await reduz(arquivo)); }
  if (/\.(txt|csv|ofx|xml|tsv)$/.test(nome) || arquivo.type.startsWith('text/')) {
    const b = await arquivo.arrayBuffer();
    try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); }
  }
  throw new Error('formato');
}
