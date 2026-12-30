// Cofre: tudo o que sai deste navegador passa por aqui e sai embaralhado (criptografado).
// Uma chave interna aleatória fecha os dados; cada pessoa tem sua senha, que abre essa chave.
// Usa só as funções de segurança do próprio navegador (Web Crypto): AES-256-GCM e PBKDF2-SHA-256.

export const VOLTAS = 1_000_000; // repetições que tornam lenta cada tentativa de adivinhar a senha
const BLOCO = 16384; // o tamanho é arredondado, para o arquivo não revelar quanto foi lançado
const cod = new TextEncoder(), dec = new TextDecoder();
const sorteia = (n) => crypto.getRandomValues(new Uint8Array(n));

export function b64(bytes) { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(s); }
export function deB64(t) { const s = atob(t); const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; }

async function chaveDaSenha(senha, sal, voltas) {
  const base = await crypto.subtle.importKey('raw', cod.encode(senha.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: voltas }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
const chaveDados = (bruta) => crypto.subtle.importKey('raw', bruta, 'AES-GCM', false, ['encrypt', 'decrypt']);
async function fecha(chave, bytes, contexto) {
  const iv = sorteia(12);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: cod.encode(contexto) }, chave, bytes);
  return { iv: b64(iv), ct: b64(new Uint8Array(ct)) };
}
async function abre(chave, cx, contexto) {
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deB64(cx.iv), additionalData: cod.encode(contexto) }, chave, deB64(cx.ct)));
}

export const novaChave = () => sorteia(32);

/** priv: chave da parte reservada da pessoa. Só a senha dela a abre; ninguém mais a recebe. */
export async function novoAcesso(bruta, senha, voltas = VOLTAS, priv = null) {
  const id = b64(sorteia(9)).replace(/[+/]/g, 'x'), sal = sorteia(16);
  const chave = await chaveDaSenha(senha, sal, voltas), cx = await fecha(chave, bruta, `painel:acesso:1:${id}:${voltas}`);
  return { id, voltas, sal: b64(sal), ...cx, ...(priv ? { reserva: await fecha(chave, priv, `painel:reserva:1:${id}:${voltas}`) } : {}) };
}

export async function fecharDados(bruta, dados, bloco = BLOCO, contexto = 'painel:dados:1') {
  const corpo = cod.encode(JSON.stringify(dados));
  const total = Math.ceil((corpo.length + 4) / bloco) * bloco;
  const buf = new Uint8Array(total);
  new DataView(buf.buffer).setUint32(0, corpo.length);
  buf.set(corpo, 4);
  return fecha(await chaveDados(bruta), buf, contexto);
}
export async function abrirDados(bruta, cx, contexto = 'painel:dados:1') {
  const buf = await abre(await chaveDados(bruta), cx, contexto);
  const n = new DataView(buf.buffer, buf.byteOffset).getUint32(0);
  return JSON.parse(dec.decode(buf.subarray(4, 4 + n)));
}

// Cofre com parte reservada usa outro contexto: páginas antigas, que não a conhecem, não o abrem nem gravam por cima.
// 1: sem parte reservada; 2: descontos reservados; 3: também as dívidas individuais.
export const FORMATO = 3;
export async function abrirCofre(bruta, cx) { return (await abrirFormato(bruta, cx)).dados; }
async function abrirFormato(bruta, cx) {
  for (let f = FORMATO; ; f--) try { return { dados: await abrirDados(bruta, cx, `painel:dados:${f}`), formato: f }; } catch (e) { if (f === 1) throw e; }
}

export const trancarSelo = (priv, registro, contexto) => fecharDados(priv, registro, 1024, contexto);
export const abrirSelo = (priv, selo, contexto) => abrirDados(priv, selo, contexto);

export async function montarCofre(bruta, acessos, dados) {
  return JSON.stringify({ painel: 1, acessos, dados: await fecharDados(bruta, dados, BLOCO, `painel:dados:${acessos.some((a) => a.reserva) ? FORMATO : 1}`) });
}
export function lerCofre(texto) {
  const c = JSON.parse(texto);
  if (c?.painel !== 1 || !Array.isArray(c.acessos) || !c.dados?.ct) throw new Error('formato');
  for (const a of c.acessos) if (!(a.voltas >= 1 && a.voltas <= 10_000_000)) throw new Error('formato');
  return c;
}
/** Tenta a senha em cada acesso. Devolve null se nenhuma abrir. */
export async function abrirComSenha(cofre, senha) {
  for (const a of cofre.acessos) {
    let bruta, chave, priv = null;
    try { chave = await chaveDaSenha(senha, deB64(a.sal), a.voltas); bruta = await abre(chave, a, `painel:acesso:1:${a.id}:${a.voltas}`); } catch { continue; }
    if (a.reserva) try { priv = await abre(chave, a.reserva, `painel:reserva:1:${a.id}:${a.voltas}`); } catch { /* o cofre comum abre mesmo assim */ }
    return { bruta, priv, acesso: a.id, ...(await abrirFormato(bruta, cofre.dados)) };
  }
  return null;
}

const LETRAS = 'abcdefghijkmnpqrstuvwxyz23456789'; // 32 sinais, sem l, o, 0 e 1, que se confundem
export function sugerirSenha() { return Array.from({ length: 5 }, () => Array.from(sorteia(4), (b) => LETRAS[b & 31]).join('')).join('-'); }
export function problemaSenha(s) {
  if (s.length < 16) return 'Use pelo menos 16 caracteres.';
  if (new Set(s.toLowerCase()).size < 8) return 'Use letras e números mais variados.';
  return null;
}

/** Texto do registro para comparar: a posição do carimbo (u) entre os campos não importa. */
const texto = ({ u, ...r }) => JSON.stringify(r) + u;
/** Junta duas versões: em cada registro vale a alteração mais recente. */
export function juntar(a, b) {
  const itens = { ...a.itens };
  for (const [id, r] of Object.entries(b.itens)) {
    const atual = itens[id];
    // Empate: o registro trancado vence o mesmo registro ainda aberto, para nenhum aparelho o devolver aberto ao cofre.
    const fr = r.k === 'selado', fa = atual?.k === 'selado';
    if (!atual || r.u > atual.u || (r.u === atual.u && (fr !== fa ? fr : texto(r) > texto(atual)))) itens[id] = r;
  }
  return { versao: 1, itens };
}
export const iguais = (a, b) => {
  const ka = Object.keys(a.itens), kb = Object.keys(b.itens);
  return ka.length === kb.length && ka.every((k) => b.itens[k] && texto(a.itens[k]) === texto(b.itens[k]));
};

/* Caixa de entrada: quem tem o código público só consegue trancar; só quem abre o cofre (onde fica a parte privada) destranca.
   Cada envio usa um par de chaves próprio, que é descartado: ECDH P-256 + HKDF-SHA-256 + AES-256-GCM. */
const CURVA = { name: 'ECDH', namedCurve: 'P-256' };
export async function novoPar() {
  const p = await crypto.subtle.generateKey(CURVA, true, ['deriveBits']);
  return { pub: b64(new Uint8Array(await crypto.subtle.exportKey('raw', p.publicKey))), priv: b64(new Uint8Array(await crypto.subtle.exportKey('pkcs8', p.privateKey))) };
}
async function chaveDoEnvio(priv, pubOutro, id, epk, pub) {
  const outro = await crypto.subtle.importKey('raw', deB64(pubOutro), CURVA, false, []);
  const base = await crypto.subtle.importKey('raw', await crypto.subtle.deriveBits({ name: 'ECDH', public: outro }, priv, 256), 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: cod.encode(`painel:caixa:1:${id}:${epk}:${pub}`) }, base, 256));
}
export async function trancarEnvio(pub, id, dados) {
  const p = await crypto.subtle.generateKey(CURVA, true, ['deriveBits']), epk = b64(new Uint8Array(await crypto.subtle.exportKey('raw', p.publicKey)));
  return { id, epk, ...(await fecharDados(await chaveDoEnvio(p.privateKey, pub, id, epk, pub), dados)) };
}
export async function abrirEnvio({ pub, priv }, envio) {
  const chave = await crypto.subtle.importKey('pkcs8', deB64(priv), CURVA, false, ['deriveBits']);
  return abrirDados(await chaveDoEnvio(chave, envio.epk, envio.id, envio.epk, pub), envio);
}
