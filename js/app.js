import * as C from './calc.js?v=39';
import * as K from './cofre.js?v=39';
import * as R from './reserva.js?v=39';
import { origem, lerNuvem, gravarNuvem, codigoDe, linkPessoal } from './nuvem.js?v=39';
import { interpretar, sugerirCategoria, textoDoArquivo } from './leitura.js?v=39';

const { reais, lerValor, lista } = C;
const TRANCA_MIN = 15;
// Cada abertura do painel tem a sua própria pendência; assim uma aba nunca apaga a de outra.
const PREFIXO = 'painel-casa.pendente.', PENDENTE = `${PREFIXO}${Date.now()}.${Math.random().toString(36).slice(2, 8)}`, COPIA = 'painel-casa.copia'; // sempre criptografados
const app = document.getElementById('app'), avisoEl = document.getElementById('aviso');
// A versão aparece no rodapé de todas as telas. Ela vem do endereço deste arquivo (?v=), que muda a cada publicação.
const VERSAO = +new URL(import.meta.url).searchParams.get('v') || 0;
document.getElementById('versao').textContent = `Versão ${VERSAO}`;
async function confereVersao() {
  let nova; try { nova = (await (await fetch(new URL(`../versao.json?t=${Date.now()}`, import.meta.url), { cache: 'no-store' })).json()).versao; } catch { return; }
  if (!(nova > VERSAO)) return;
  // O endereço com ?v= obriga o navegador a buscar a página nova, em vez da cópia guardada.
  document.getElementById('versao').replaceChildren(`Versão ${VERSAO}. `, h('button', { class: 'link', onclick: async () => { if (S) { try { await sincroniza(); } catch { avisa('Sem conexão agora. Tente de novo em instantes.'); return; } } location.replace(`${location.pathname}?v=${nova}${location.hash}`); } }, `Atualizar para a versão ${nova}`));
}
let onde = origem();
let S = null; // sessão aberta: { bruta, acesso, acessos, dados, mudou, sinc }
let T = { aba: 'painel', visao: 'nos', filtro: 'tudo', ref: C.hojeLocal() };

/* ---------- ajudantes de tela (nunca montam HTML a partir de texto) ---------- */
function h(tag, props, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'larg') e.style.width = v;
    else if (['value', 'checked', 'disabled', 'hidden', 'selected', 'multiple'].includes(k)) e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...filhos.flat(9).filter((f) => f !== null && f !== undefined && f !== false));
  return e;
}
const campo = (rotulo, ctl) => h('label', { class: 'campo' }, rotulo, ctl);
const escolhe = (valor, opcoes, props = {}) => h('select', props, opcoes.map(([v, t]) => h('option', { value: v, selected: String(v) === String(valor) }, t)));
let avisoT;
function avisa(t, ms = 4500) { avisoEl.textContent = t; clearTimeout(avisoT); if (ms) avisoT = setTimeout(() => { avisoEl.textContent = ''; }, ms); }
const nomeMes = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const curta = (d) => `${+d.slice(8, 10)} ${nomeMes[+d.slice(5, 7) - 1]}`;
const longa = (d) => `${['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'][C.diaSemana(d)]}, ${curta(d)} ${d.slice(0, 4)}`;
const inteiro = (c) => { const n = Math.round(c / 100); return Math.abs(n) >= 10000 ? `${(n / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} mil` : n.toLocaleString('pt-BR'); };
const paraCampo = (c) => (c === null || c === undefined ? '' : (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

function dialogo(titulo, corpo, { aoFechar } = {}) {
  const d = h('dialog', { 'aria-label': titulo }, h('h2', {}, titulo), corpo);
  d.addEventListener('close', () => { d.remove(); aoFechar?.(); });
  document.body.append(d); d.showModal();
  return d;
}
/** Formulário padrão: salvar(form) devolve texto de erro ou nada. */
function formulario(titulo, campos, salvar, { apagar, rotulo = 'Salvar' } = {}) {
  const erro = h('p', { class: 'erro', role: 'alert' });
  let certeza = false;
  const f = h('form', { novalidate: true, onsubmit: async (ev) => {
    ev.preventDefault(); const b = f.querySelector('.forte'); if (b.disabled) return; b.disabled = true;
    try { const m = await salvar(); if (m) erro.textContent = m; else d.close(); } catch (e) { erro.textContent = textoErro(e); } finally { b.disabled = false; }
  } }, campos, erro, h('div', { class: 'fim' },
    apagar && h('button', { type: 'button', class: 'perigo', onclick: (ev) => { if (!certeza) { certeza = true; ev.target.textContent = 'Confirmar exclusão'; } else { apagar(); d.close(); } } }, 'Excluir'),
    h('button', { type: 'button', onclick: () => d.close() }, 'Cancelar'), h('button', { class: 'forte' }, rotulo)));
  const d = dialogo(titulo, f);
  return d;
}
function textoErro(e) {
  if (e?.tipo === 'chave') return 'A planilha recusou a gravação. O cofre pode ter sido refeito em outro aparelho: tranque e entre de novo.';
  if (e?.tipo === 'rede') return 'Sem conexão com a planilha agora. Tente de novo em instantes.';
  if (e?.tipo === 'outrachave') return 'A senha do cofre foi refeita em outro aparelho. Tranque e entre de novo.';
  return 'Algo não funcionou. Tente de novo.';
}

/* ---------- guardar e sincronizar ---------- */
const novoId = () => K.b64(crypto.getRandomValues(new Uint8Array(12))).replace(/\+/g, '-').replace(/\//g, '_');
const guarda = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); return true; } catch { return false; } };
const pega = (k) => { try { return localStorage.getItem(k); } catch { return null; } };

const pendencias = () => { try { return Object.keys(localStorage).filter((k) => k.startsWith(PREFIXO)).sort().map((k) => [k, localStorage.getItem(k)]); } catch { return []; } };
const soltaPendencias = (lidas) => { for (const [k, t] of lidas) if (k !== PENDENTE && pega(k) === t) guarda(k, null); };

function grava(...registros) {
  for (const r of registros) {
    const id = r.id || novoId(), antes = S.dados.itens[id];
    const { id: _, u: _u, ...resto } = r;
    S.dados.itens[id] = { ...resto, u: Math.max(Date.now(), (antes?.u || 0) + 1) };
  }
  reserva(); marcaMudanca(); desenha();
}
// A marca de reservado é posta antes de desenhar, para a tela não ficar com registros já trocados.
const reserva = () => { if (S.priv) S.dados = R.prepara(S.dados, S.eu, !S.semDetalhe); };
const apaga = (id) => { const r = S.dados.itens[id]; S.dados.itens[id] = { k: r.k, x: true, ...(r.so ? { so: r.so } : {}), u: Math.max(Date.now(), r.u + 1) }; reserva(); marcaMudanca(); desenha(); };
const comId = (r) => ({ ...r, id: Object.entries(S.dados.itens).find(([, v]) => v === r)?.[0] });

const escrita = () => S.dados.itens.escrita?.chave;
// f: formato que valia quando a chave do cofre foi feita. Menor que o atual: as cópias antigas da planilha ainda abrem com ela.
const novaEscrita = () => ({ k: 'escrita', chave: K.b64(K.novaChave()), f: K.FORMATO, u: Date.now() });
const chaveAntiga = (dados) => (dados.itens.escrita?.f || 0) < K.FORMATO;
/** Cofre pronto para sair do aparelho: a parte reservada vai trancada. Sem a chave dela (cofre antigo), nada muda. */
async function montar(s, acessos = s.acessos) {
  if (s.priv) s.dados = R.prepara(s.dados, s.eu, !s.semDetalhe);
  return K.montarCofre(s.bruta, acessos, s.priv ? await R.selar(s.dados, s.eu, s.priv, s.selos) : s.dados);
}
/** Lê uma versão do cofre e abre o que é desta pessoa. */
async function abrir(s, cx) {
  const cru = await K.abrirCofre(s.bruta, cx); if (!s.priv) return { dados: cru, aberto: false };
  const r = await R.desselar(cru, s.eu, s.priv, s.selos); s.semDetalhe = r.presos; r.dados = R.prepara(r.dados, s.eu, false); return r;
}
let timer, fila = Promise.resolve();
function marcaMudanca() {
  S.mudou++;
  const s = S;
  fila = fila.then(async () => { if (S === s) guardaPendente(await montar(s)); }).catch(() => {});
  clearTimeout(timer); timer = setTimeout(() => sincroniza().catch(() => {}), 1500);
}
function guardaPendente(t) { if (!guarda(PENDENTE, t)) avisa('Este navegador não deixou guardar a cópia local. Não feche antes de sincronizar.', 9000); }

const limpaPendencia = (s) => { guarda(PENDENTE, null); soltaPendencias(s.lidas); s.lidas = []; };
let emCurso = null;
function sincroniza(mudaAcessos) {
  clearTimeout(timer);
  const roda = (emCurso || Promise.resolve()).catch(() => {}).then(() => fazSincronia(mudaAcessos));
  emCurso = roda;
  return roda;
}
async function fazSincronia(mudaAcessos) {
  const s = S; if (!s) return;
  if (!onde) {
    if (mudaAcessos) { s.acessos = mudaAcessos(s.acessos); }
    const t = await montar(s);
    if (S === s) { if (guarda(PENDENTE, t)) { soltaPendencias(s.lidas); s.lidas = []; } else avisa('Este navegador não deixou guardar os dados. Baixe uma cópia em Ajustes.', 9000); s.estado = 'local'; pintaEstado(); }
    return;
  }
  s.estado = 'enviando'; pintaEstado();
  try {
    for (let i = 0; i < 6; i++) {
      const rem = await lerNuvem(onde);
      if (S !== s) return;
      let acessos = s.acessos, igual = false;
      if (rem) {
        const cofre = K.lerCofre(rem.texto);
        let vindo, aberto;
        try { ({ dados: vindo, aberto } = await abrir(s, cofre.dados)); } catch { throw Object.assign(new Error(), { tipo: 'outrachave' }); }
        if (S !== s) return;
        let juntos = K.juntar(s.priv ? R.prepara(s.dados, s.eu, false) : s.dados, vindo); if (s.priv) juntos = R.prepara(juntos, s.eu, !s.semDetalhe);
        const veio = !K.iguais(juntos, s.dados);
        s.dados = juntos; acessos = cofre.acessos; igual = !aberto && K.iguais(juntos, vindo);
        if (veio) desenha();
      }
      if (mudaAcessos) acessos = mudaAcessos(acessos);
      s.acessos = acessos;
      const marca = s.mudou;
      if (igual && !mudaAcessos) { guarda(COPIA, rem.texto); if (s.mudou === marca) limpaPendencia(s); break; }
      const texto = await montar(s, acessos);
      try { await gravarNuvem(onde, escrita(), texto, rem?.rev); } catch (e) { if (e.tipo === 'conflito' && i < 5) { await new Promise((ok) => setTimeout(ok, 300 + Math.random() * 900 * (i + 1))); continue; } throw e; }
      guarda(COPIA, texto); mudaAcessos = null;
      if (s.mudou === marca) { await fila; if (s.mudou === marca) limpaPendencia(s); break; }
    }
    s.estado = 'ok'; s.quando = new Date();
  } catch (e) { s.estado = e.tipo === 'rede' ? 'espera' : 'erro'; s.erro = textoErro(e); throw e; } finally { if (S === s) pintaEstado(); }
}
function pintaEstado() {
  const b = document.getElementById('estado'); if (!b || !S) return;
  const t = { ok: `Salvo às ${S.quando?.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`, enviando: 'Salvando…', local: 'Só neste aparelho', espera: 'Sem internet: envio depois', erro: 'Não salvou: toque aqui' }[S.estado] || '';
  b.textContent = t; b.className = `estado${['local', 'espera', 'erro'].includes(S.estado) ? ' pend' : ''}`;
}

/* ---------- entrada ---------- */
let inatividade;
function mexeu() { clearTimeout(inatividade); if (S) inatividade = setTimeout(() => tranca('Trancado por falta de uso.'), TRANCA_MIN * 60000); }
async function tranca(motivo) {
  await fila; S = null; telaClassificar.abertas = null; // o rascunho (só códigos, sem valores) espera a pessoa voltar
  clearTimeout(timer); clearTimeout(inatividade);
  document.querySelectorAll('dialog').forEach((d) => d.close());
  inicio(motivo);
}
['pointerdown', 'keydown'].forEach((e) => addEventListener(e, mexeu, { passive: true }));
let saiuEm = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { saiuEm = Date.now(); return; }
  confereVersao();
  if (!S) return;
  if (saiuEm && Date.now() - saiuEm > TRANCA_MIN * 60000) tranca('Trancado por falta de uso.');
  else { mexeu(); sincroniza().catch(() => {}).then(buscaCaixa); }
});

let soAqui = false;
function telaLink() {
  const i = h('input', { type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' }), erro = h('p', { class: 'erro', role: 'alert' });
  app.replaceChildren(h('main', { class: 'entrada' }, h('h1', {}, 'Painel'), h('p', {}, 'Abra pelo seu link pessoal, ou cole-o aqui.'), h('form', { onsubmit: (ev) => { ev.preventDefault(); const c = codigoDe(i.value); if (!c) { erro.textContent = 'Esse link não está completo.'; return; } history.replaceState(null, '', `#${c}`); inicio(); } }, campo('Link pessoal', i), erro, h('button', { class: 'forte' }, 'Continuar')),
    h('p', {}, h('button', { class: 'link', onclick: () => { soAqui = true; inicio(); } }, 'Experimentar só neste aparelho'))));
}
addEventListener('hashchange', () => { if (!S) inicio(); });
async function inicio(motivo) {
  app.replaceChildren(h('p', { class: 'carregando' }, 'Abrindo…'));
  onde = origem();
  let texto = null, falhou = false;
  if (onde) try { texto = (await lerNuvem(onde))?.texto ?? null; } catch { falhou = true; }
  const pend = pendencias(), copia = pega(COPIA);
  // Sem a planilha, a senha é testada na última cópia e também em cada pendência deste aparelho.
  const outros = texto ? [] : pend.map(([, t]) => t).reverse();
  if (!texto) texto = copia || outros.shift() || null;
  if (!texto && falhou) return telaSemRede();
  if (!texto && !onde && !soAqui) return telaLink();
  if (!texto) return telaPrimeira();
  try { telaSenha([K.lerCofre(texto), ...outros.flatMap((t) => { try { return [K.lerCofre(t)]; } catch { return []; } })], motivo || (falhou ? 'Sem conexão: abrindo a cópia deste aparelho.' : '')); } catch { telaSemRede('O arquivo do cofre está ilegível. Nada foi apagado: a planilha guarda as versões anteriores.'); }
}
function telaSemRede(t = 'Não consegui falar com a planilha e este aparelho ainda não tem uma cópia.') {
  app.replaceChildren(h('main', { class: 'entrada' }, h('h1', {}, 'Sem acesso agora'), h('p', {}, t), h('button', { class: 'forte', onclick: () => inicio() }, 'Tentar de novo')));
}
const usuarioOculto = () => h('input', { type: 'text', name: 'username', autocomplete: 'username', value: 'painel', hidden: true });

function telaSenha(cofres, motivo) {
  const s = h('input', { type: 'password', autocomplete: 'current-password', required: true });
  const erro = h('p', { class: 'erro', role: 'alert' }), b = h('button', { class: 'forte' }, 'Entrar');
  app.replaceChildren(h('main', { class: 'entrada' }, h('h1', {}, 'Painel'), h('p', { class: 'leve' }, motivo || 'Digite a sua senha para abrir os dados.'),
    h('form', { onsubmit: async (ev) => {
      ev.preventDefault(); if (b.disabled) return; b.disabled = true; b.textContent = 'Abrindo…'; erro.textContent = '';
      await new Promise((ok) => setTimeout(ok, 30));
      try {
        let r = null, cofre;
        for (cofre of cofres) { r = await K.abrirComSenha(cofre, s.value); if (r) break; }
        if (!r) { erro.textContent = 'Senha não confere.'; return; }
        const lidas = [], presos = [];
        const eu = r.dados.itens[`acesso_${r.acesso}`]?.pessoa || 'p1', sel = new Map();
        const abreMeu = async (bruta, priv, cx) => { const cru = await K.abrirCofre(bruta, cx); return priv ? R.desselar(cru, eu, priv, sel) : { dados: cru, presos: 0 }; };
        const base = r.priv ? await R.desselar(r.dados, eu, r.priv, sel) : { dados: r.dados, presos: 0 };
        r.dados = base.dados; let mudou = false;
        for (const [k, t] of pendencias()) {
          try {
            const cp = K.lerCofre(t); let d;
            try { d = (await abreMeu(r.bruta, r.priv, cp.dados)).dados; } catch { // guardada antes de a chave do cofre mudar: a mesma senha ainda pode abri-la
              const a = await K.abrirComSenha(cp, s.value); if (!a) throw new Error('presa');
              d = a.priv ? (await R.desselar(a.dados, eu, a.priv, new Map())).dados : a.dados;
              d = { itens: Object.fromEntries(Object.entries(d.itens).filter(([, x]) => !['acesso', 'escrita', 'caixa', 'selado'].includes(x.k))) }; mudou = true;
            }
            r.dados = K.juntar(r.dados, d); lidas.push([k, t]);
          } catch { presos.push([k, t]); }
        }
        // O que não abriu sai da pendência desta aba, que será limpa na próxima gravação.
        for (const p of presos) if (p[0] === PENDENTE) { const k = `${PREFIXO}preso.${Date.now()}`; if (!guarda(k, p[1])) throw new Error('espaço'); p[0] = k; guarda(PENDENTE, null); }
        let sessao = { ...r, acessos: cofre.acessos, lidas, presos, selos: sel, semDetalhe: base.presos };
        if (onde && (!r.priv || (cofre.acessos.length === 1 && chaveAntiga(r.dados)))) { b.textContent = 'Salvando com segurança…'; sessao = (await criaReserva(sessao, eu, s.value)) || sessao; }
        abreSessao(sessao); if (mudou) marcaMudanca();
        if (presos.length) avisa('Há lançamentos deste aparelho presos a uma senha anterior. Recupere-os em Ajustes.', 10000);
      } catch { erro.textContent = 'Não foi possível abrir. Recarregue a página e tente de novo.'; } finally { b.disabled = false; b.textContent = 'Entrar'; }
    } }, usuarioOculto(), campo('Senha', s), erro, b)));
  s.focus();
}
/** Cofre de formato antigo, sem toda a parte reservada: cria a chave dela e, se só esta pessoa tem senha, troca também a chave do cofre,
 *  para as versões guardadas na planilha até aqui continuarem abrindo só com a senha dela. Falhou: entra como antes e tenta na próxima. */
async function criaReserva(s, eu, senha) {
  try {
    const rem = await lerNuvem(onde); if (!rem) return null;
    const cofre = K.lerCofre(rem.texto), meu = cofre.acessos.find((a) => a.id === s.acesso); const so = cofre.acessos.length === 1; if (!meu || (meu.reserva && !so)) return null;
    const cru = await K.abrirCofre(s.bruta, cofre.dados), dados = K.juntar(s.dados, s.priv ? (await R.desselar(cru, eu, s.priv, new Map())).dados : cru);
    const velha = dados.itens.escrita?.chave, priv = s.priv || K.novaChave(), bruta = so ? K.novaChave() : s.bruta, novo = await K.novoAcesso(bruta, senha, K.VOLTAS, priv), agora = Date.now();
    dados.itens[`acesso_${s.acesso}`] = { k: 'acesso', x: true, u: agora }; dados.itens[`acesso_${novo.id}`] = { k: 'acesso', pessoa: eu, u: agora };
    if (so) dados.itens.escrita = novaEscrita();
    const n = { ...s, bruta, priv, acesso: novo.id, acessos: [...cofre.acessos.filter((a) => a.id !== s.acesso), novo], dados: R.prepara(dados, eu, !s.semDetalhe), selos: new Map(), semDetalhe: s.semDetalhe || 0, formato: K.FORMATO, eu };
    const texto = await K.montarCofre(bruta, n.acessos, await R.selar(n.dados, eu, priv, n.selos));
    // Antes de gravar, abre o cofre novo com a senha e confere que nada se perdeu.
    const prova = await K.abrirComSenha(K.lerCofre(texto), senha), volta = prova?.priv && (await R.desselar(prova.dados, eu, prova.priv, new Map()));
    if (!volta || volta.presos !== n.semDetalhe || !K.iguais(volta.dados, n.dados)) return null;
    await gravarNuvem(onde, velha, texto, rem.rev, dados.itens.escrita.chave);
    guarda(COPIA, texto); return n;
  } catch { return null; }
}
function abreSessao(r) {
  S = { ...r, mudou: 0, estado: '' };
  const minha = S.dados.itens[`acesso_${S.acesso}`]?.pessoa || 'p1';
  S.eu = minha; T = { aba: 'painel', visao: minha, filtro: 'tudo', ref: hojeOuInicio() }; reserva();
  mexeu(); desenha(); sincroniza().catch(() => {}).then(() => { if (S) acertaNomes(); return buscaCaixa(); });
}
function hojeOuInicio() { const c = C.config(S.dados), h0 = C.hojeLocal(); return c.inicio && h0 < c.inicio ? c.inicio : h0; }

function camposSenha() {
  const a = h('input', { type: 'password', autocomplete: 'new-password' }), b = h('input', { type: 'password', autocomplete: 'new-password' });
  const sug = h('div', { hidden: true });
  const bot = h('button', { type: 'button', onclick: () => { const p = K.sugerirSenha(); a.value = b.value = p; sug.hidden = false; sug.replaceChildren(h('p', { class: 'senha-sug' }, p), h('p', { class: 'peq leve' }, 'Guarde agora nas Senhas do iPhone ou em papel seguro. Ninguém consegue recuperá-la.')); } }, 'Sugerir uma senha forte');
  return { nos: [usuarioOculto(), campo('Senha (16 caracteres ou mais)', a), campo('Repita a senha', b), h('p', {}, bot), sug],
    ler: () => { const p = K.problemaSenha(a.value); if (p) return { erro: p }; if (a.value !== b.value) return { erro: 'As duas senhas estão diferentes.' }; return { senha: a.value }; } };
}
function dadosVazios() { return { versao: 1, itens: { config: { k: 'config', u: 1, inicios: { p1: 21, p2: 1, nos: 21 }, nomes: { p1: 'Pessoa 1', p2: 'Pessoa 2' }, divisaoP1: 100, tolerancia: 5, inicio: C.hojeLocal() } } }; }

function telaPrimeira() {
  const arq = h('input', { type: 'file', accept: '.json,application/json' }), cs = camposSenha();
  const erro = h('p', { class: 'erro', role: 'alert' }), b = h('button', { class: 'forte' }, 'Criar o cofre');
  app.replaceChildren(h('main', { class: 'entrada' }, h('h1', {}, 'Primeiro acesso'), h('p', {}, 'Aqui nasce o cofre. Os dados são embaralhados neste aparelho, com a sua senha, antes de ir para a planilha.'),
    h('form', { novalidate: true, onsubmit: async (ev) => {
      ev.preventDefault(); if (b.disabled) return; erro.textContent = '';
      const p = cs.ler(); if (p.erro) { erro.textContent = p.erro; return; }
      b.disabled = true; b.textContent = 'Criando…';
      try {
        const dados = dadosVazios();
        if (arq.files[0]) { let j; try { j = lerArquivoDados(await arq.files[0].text()); } catch { erro.textContent = 'Esse arquivo não é o de dados iniciais.'; return; } for (const [id, r] of Object.entries(j)) dados.itens[id] = { ...r, u: Date.now() }; }
        if (onde && (await lerNuvem(onde))) { erro.textContent = 'O cofre já existe. Recarregue a página para entrar nele.'; return; }
        dados.itens.escrita = novaEscrita();
        const bruta = K.novaChave(), priv = K.novaChave(), ac = await K.novoAcesso(bruta, p.senha, K.VOLTAS, priv);
        dados.itens[`acesso_${ac.id}`] = { k: 'acesso', pessoa: 'p1', u: Date.now() };
        const nova = { bruta, priv, eu: 'p1', acesso: ac.id, acessos: [ac], dados, lidas: [], presos: [], selos: new Map(), semDetalhe: 0 }, texto = await montar(nova);
        if (onde) await gravarNuvem(onde, dados.itens.escrita.chave, texto, 0);
        guardaPendente(texto);
        abreSessao(nova);
      } catch (e) { erro.textContent = e?.tipo === 'conflito' ? 'O cofre já existe. Recarregue a página para entrar nele.' : textoErro(e); } finally { b.disabled = false; b.textContent = 'Criar o cofre'; }
    } }, campo('Arquivo com os dados iniciais', arq), cs.nos, erro, b)));
}
const lerArquivoDados = (t) => lerDados(JSON.parse(t));
function lerDados(j) {
  // 'painel-dados-2' traz registros parciais, que completam os existentes; versões antigas do painel o recusam.
  if (!['painel-dados', 'painel-dados-2'].includes(j.formato) || typeof j.itens !== 'object') throw new Error('formato');
  const tipos = ['config', 'receita', 'desconto', 'fixa', 'media', 'gasto', 'dia', 'pago', 'atrasado', 'divida', 'guardado', 'limite', 'saldo', 'regra', 'ressarc', 'ressconf', 'emfolha'], ok = {};
  for (const [id, r] of Object.entries(j.itens)) {
    if (!tipos.includes(r?.k)) throw new Error('formato');
    if ('valor' in r && !Number.isSafeInteger(r.valor)) throw new Error('formato');
    if (id === '__proto__' || /^(escrita$|caixa$|acesso_|receb_|soma_|amort_)/.test(id) || (id === 'config') !== (r.k === 'config')) throw new Error('formato'); // registros internos nunca vêm de fora
    const { so, ...x } = r; ok[id] = x; // a marca de reservado é refeita aqui, pelo dono
  }
  return ok;
}

/** Aplica dados recebidos por arquivo. O que eles não trazem fica como está. */
function incorpora(novo) {
  for (const [id, r] of Object.entries(novo)) if ((r.k === 'divida' || r.k === 'atrasado') && !r.dono && !S.dados.itens[id]?.dono) novo = { ...novo, [id]: { ...r, dono: S.eu } };
  const p = C.planejaEntrada(S.dados, novo); grava(...p.regs); acertaNomes(); return p; }

/* ---------- caixa de entrada: envios preparados na conversa, já trancados ---------- */
async function buscaCaixa() {
  const s = S, par = s?.dados.itens.caixa; if (!par || par.k !== 'caixa' || par.x) return;
  let envios;
  try { const resp = await fetch(new URL(`../caixa/caixa.json?t=${Date.now()}`, import.meta.url), { cache: 'no-store' }); if (!resp.ok) return; envios = (await resp.json()).envios; } catch { return; }
  if (!Array.isArray(envios)) return;
  const chegou = []; let presos = 0, ruins = 0;
  for (const e of envios) {
    if (typeof e?.id !== 'string' || !/^[\w-]{1,40}$/.test(e.id)) continue;
    if (s.dados.itens[`receb_${e.id}`] && !s.dados.itens[`receb_${e.id}`].x) continue;
    let j; try { j = await K.abrirEnvio(par, e); } catch { presos++; continue; }
    try { const itens = lerDados(j); C.planejaEntrada(s.dados, itens, true); chegou.push({ id: e.id, titulo: String(j.titulo || 'Lançamentos'), itens }); } catch { ruins++; }
  }
  if (S !== s) return;
  const mudou = JSON.stringify(chegou) !== JSON.stringify(s.chegou || []) || presos !== (s.caixaPresos || 0) || ruins !== (s.caixaRuins || 0);
  s.chegou = chegou; s.caixaPresos = presos; s.caixaRuins = ruins;
  if (mudou && !document.querySelector('dialog[open]')) desenha();
}
const novosDaCaixa = () => (S.chegou || []).filter((e) => { const r = S.dados.itens[`receb_${e.id}`]; return !r || r.x; });
const nomeProprio = (e, a, d) => (Object.values(e.itens).some((r) => r.k === 'regra' && r.nome && r.nome === d.desc) ? { ...a, desc: d.desc } : a); // o nome antigo não aparece nem no resumo
const NOMES = { config: 'Ajustes', receita: 'Receita', desconto: 'Desconto', fixa: 'Conta fixa', media: 'Média', dia: 'Dia sem gasto', pago: 'Pagamento', atrasado: 'Atrasado', divida: 'Dívida', guardado: 'Reserva', limite: 'Limite do cartão', saldo: 'Saldo em conta', regra: 'Regra de loja', gasto: 'Gasto', ressarc: 'Pedido de ressarcimento', ressconf: 'Limite do ressarcimento de saúde', emfolha: 'Descontado em folha' };
const planoDe = (e) => { try { const { [RECOMECO]: _, ...itens } = e.itens, p = C.planejaEntrada(S.dados, itens, true), r = planoRecomeco(e), junto = { ...S.dados.itens };
  for (const x of r?.compras || []) junto[x.id] = x.depois; for (const { id, ...x } of p.regs) junto[id] = x;
  const cor = C.corrigidas(junto, p.regs.filter((x) => x.k === 'regra')); for (const x of cor) junto[x.id] = { ...x.g, ...x.novo };
  const pont = itens[PONTUAIS] && !S.dados.itens[PONTUAIS] ? C.pontuaisDe({ itens: junto }) : []; return { ...p, pont, cor, rec: r && r.compras.length + r.regras.length ? r : null, marca: r }; } catch { return null; } };
const resumoPlano = (p) => JSON.stringify([p.regs, p.duvidas, p.repetidas.length, p.mantidos.length, p.rec, p.pont, p.cor]);
const PONTUAIS = 'pontuais_1';
/** Troca pelo nome próprio da regra os lançamentos que ainda trazem o nome do banco, em qualquer aparelho. */
function acertaNomes() {
  const regras = lista(S.dados, 'regra').filter((r) => r.nome); if (!regras.length) return;
  const l = Object.entries(S.dados.itens).filter(([, g]) => g.k === 'gasto' && !g.x).map(([id, g]) => [id, g, C.comNome(g, regras)]).filter(([, g, n]) => n !== g).map(([id, , n]) => ({ ...n, id }));
  if (l.length) grava(...l);
}
async function respondeEnvio(e, sim, visto, extras = []) {
  const s = S, reg = { id: `receb_${e.id}`, k: 'recebido', sim, em: C.hojeLocal() };
  avisa('Conferindo com a planilha…', 0);
  try { await sincroniza(); } catch { avisa('Sem conexão com a planilha. Nada mudou; tente de novo em instantes.', 8000); return; }
  if (S !== s) return;
  if (!novosDaCaixa().some((x) => x.id === e.id)) { desenha(); avisa('Este envio já foi respondido no outro aparelho.', 7000); return; }
  if (!sim) { grava(reg); avisa('Recusado. Nada entrou no painel. Dá para rever em Ajustes.', 7000); return; }
  const p = planoDe(e);
  if (!p || resumoPlano(p) !== visto) { desenha(); avisa('O painel mudou nesse meio-tempo. Confira o resumo de novo.', 8000); return; }
  const rec = p.marca && aplicaRecomeco(p.marca);
  grava(...(rec ? [rec] : []), ...p.regs, ...p.duvidas.filter(([id]) => extras.includes(id)).map(([, r]) => r), reg); acertaNomes();
  const cor = p.cor.filter((x) => S.dados.itens[x.id] && !S.dados.itens[x.id].x), feita = (x) => rec && S.dados.itens[x.id].u === rec.ate + 1; // as que acabaram de recomeçar guardam a data do recomeço, para ainda dar para desfazer
  for (const x of cor.filter(feita)) S.dados.itens[x.id] = { ...S.dados.itens[x.id], ...x.novo };
  if (cor.length) grava(...cor.map((x) => (feita(x) ? null : { ...S.dados.itens[x.id], id: x.id, ...x.novo })).filter(Boolean), reg);
  if (p.pont.length) grava(...p.pont.filter((x) => S.dados.itens[x.id] && !S.dados.itens[x.id].x).map((x) => ({ ...S.dados.itens[x.id], id: x.id, pontual: true, motP: x.motivo })));
  avisa('Incluído no painel.');
}
const duvidasMarcadas = {}; // as marcas sobrevivem a um redesenho da tela
function folhaCaixa() {
  return novosDaCaixa().map((e) => {
    const p = planoDe(e); if (!p) return h('section', { class: 'folha' }, h('h2', {}, `Chegou da conversa: ${e.titulo}`), h('p', { class: 'erro' }, 'Este envio não combina com o que está no painel. Avise na conversa.'), h('button', { onclick: () => respondeEnvio(e, false) }, 'Recusar'));
    const visto = resumoPlano(p), n = (q, um, varios) => q > 0 && `${q} ${q === 1 ? um : varios}`;
    const nome = (r) => r.desc || r.cat || (r.conta && (S.dados.itens[r.conta]?.desc || e.itens[r.conta]?.desc)) || '';
    const mostra = (c, v) => (v === null || v === undefined || v === '' ? 'vazio' : c === 'valor' ? reais(v) : c === 'data' || c === 'venc' ? curta(v) : c === 'dono' ? nomeDono(v) : c === 'local' ? nomeLocal(v) : typeof v === 'object' ? '' : String(v));
    const CAMPOS = { valor: 'valor', data: 'data', venc: 'vencimento', dono: 'de quem é', local: 'local', desc: 'nome', cat: 'categoria', status: 'situação', dia: 'dia' };
    const muda = (a, d) => { const l = Object.keys(CAMPOS).filter((c) => (a[c] ?? null) !== (d[c] ?? null)).map((c) => `${CAMPOS[c]}: de ${mostra(c, a[c])} para ${mostra(c, d[c])}`); if (d.k === 'config' && JSON.stringify(a.excecoes) !== JSON.stringify(d.excecoes)) l.push(...listaExcecoes(d).map((x) => `${x.quem}: ciclo começa em ${curta(x.data)}`)); if (d.k === 'config') { l.push(...['p1', 'p2'].filter((q) => C.cobertoAte(a, q) !== C.cobertoAte(d, q) && C.cobertoAte(d, q)).map((q) => `${nomeDono(q)}: extratos lançados até ${curta(C.cobertoAte(d, q))}; antes disso, dia sem compra conta como zero`)); const regra = (c, q) => { const n = c.inicios?.[q] || 1, u = c.diaUtil?.[q]; return (u && n === 1 ? 'no primeiro dia útil do mês' : `no dia ${n}${u ? ' ou no dia útil seguinte' : ''}`) + (c.recesso?.[q] ? '; em dezembro, antes do recesso' : ''); }; l.push(...['p1', 'p2', 'nos'].filter((q) => regra(a, q) !== regra(d, q)).map((q) => `${nomeCiclo(q)}: o ciclo passa a começar ${regra(d, q)}`)); } return l.join('; ') || 'outros detalhes'; };
    const linha = (r) => !mostraDetalhe({ ...r }) ? `${NOMES[r.k]} (abra a visão individual para ver)` : [NOMES[r.k], r.data && curta(r.data), nome(r), typeof r.valor === 'number' && reais(r.valor), r.k === 'gasto' && nomeDono(r.dono)].filter(Boolean).join(' · ');
    const duv = p.duvidas.map(([id, r, g]) => ({ id, r, g, c: (duvidasMarcadas[`${e.id}:${id}`] ||= h('input', { type: 'checkbox' })) }));
    const gastos = p.novos.map(([, r]) => r).filter((r) => r.k === 'gasto'), outros = p.novos.length - gastos.length;
    return h('section', { class: 'folha' }, h('h2', {}, `Chegou da conversa: ${e.titulo}`),
      h('p', {}, [gastos.length > 0 && `${n(gastos.length, 'gasto novo', 'gastos novos')}, ${reais(gastos.reduce((a, g) => a + g.valor, 0))}`, n(outros, 'outro registro novo', 'outros registros novos'), n(p.retirados.length, 'registro a retirar', 'registros a retirar')].filter(Boolean).join('; ') || (p.alterados.length || p.duvidas.length || p.rec || p.pont.length || p.cor.length ? '' : 'Nada novo: tudo isto já está no painel.')),
      p.rec?.compras.length > 0 && h('p', {}, h('strong', {}, 'Recomeça a classificação. '), `${p.rec.compras.length} ${p.rec.compras.length === 1 ? 'compra já classificada volta' : 'compras já classificadas voltam'} para “a classificar”, com a sugestão pronta. Valores e datas não mudam, e dá para desfazer em Classificar compras. Depois disso, vale sempre o que vocês marcarem.`),
      p.cor.length > 0 && h('div', {}, h('p', {}, h('strong', {}, `Pelas novas regras de loja (${p.cor.length}). `), 'Valem também para as compras já classificadas. Valores e datas não mudam.'), h('ul', { class: 'peq' }, [...p.cor.reduce((m, x) => { const c = `${x.g.desc}: ${muda(x.g, { ...x.g, ...x.novo })}`; return m.set(c, [...(m.get(c) || []), x.g.valor]); }, new Map())].map(([c, l]) => h('li', {}, `${c}. ${l.length} ${l.length === 1 ? 'compra' : 'compras'}, ${reais(l.reduce((a, v) => a + v, 0))}.`)))),
      p.pont.length > 0 && h('div', {}, h('p', {}, h('strong', {}, `Viram pontuais (${p.pont.length}: ${reais(p.pont.reduce((a, x) => a + x.g.valor, 0))}). `), 'Saem da média dos próximos meses e continuam no gasto do ciclo em que aconteceram. Para mudar, abra a compra.'), h('details', {}, h('summary', {}, 'Ver quais e por quê'), h('ul', { class: 'peq' }, p.pont.map(({ g, motivo }) => h('li', {}, `${curta(g.data)} · ${g.desc}: ${reais(g.valor)}. Motivo: ${motivo}.`))))),
      p.alterados.length > 0 && h('div', {}, h('p', {}, h('strong', {}, `Muda o que já está no painel (${p.alterados.length}):`)), h('ul', { class: 'peq' }, p.alterados.map(([, a0, d]) => [nomeProprio(e, a0, d), d]).map(([a, d]) => h('li', {}, d.k === 'regra' && a.desc !== d.desc ? `Regra de loja atualizada: ${d.desc}` : mostraDetalhe(a) && mostraDetalhe(d) ? `${[NOMES[d.k], nome(a) || nome(d)].filter(Boolean).join(' ')}: ${muda(a, d)}` : linha(d))))),
      duv.length > 0 && h('div', {}, h('p', {}, h('strong', {}, `Podem ser repetidas (${duv.length}). `), 'Marque só as que são outra compra; as desmarcadas não entram.'), duv.map(({ r, g, c }) => h('label', { class: 'marca' }, c, h('span', {}, `${curta(r.data)} · ${r.desc}: ${reais(r.valor)}. `, h('small', { class: 'leve' }, `Já existe em ${curta(g.orig || g.data)}: ${g.desc}${g.forma ? `, ${g.forma}` : ''}.`))))),
      (p.repetidas.length > 0 || p.mantidos.length > 0) && h('p', { class: 'peq leve' }, [n(p.repetidas.length, 'compra já lançada não será repetida', 'compras já lançadas não serão repetidas'), n(p.mantidos.length, 'registro que vocês já classificaram ou apagaram fica como está', 'registros que vocês já classificaram ou apagaram ficam como estão')].filter(Boolean).join('; ')),
      p.novos.length + p.retirados.length > 0 && h('details', {}, h('summary', {}, 'Ver tudo antes de incluir'), h('ul', { class: 'peq' }, p.novos.map(([, r]) => h('li', {}, linha(r))), p.retirados.map(([, r]) => h('li', {}, `Retira: ${linha(r)}`)))),
      h('div', { class: 'linha' }, h('button', { class: 'forte', onclick: () => respondeEnvio(e, true, visto, duv.filter((x) => x.c.checked).map((x) => x.id)) }, p.regs.length + duv.length || p.rec || p.pont.length ? 'Incluir no painel' : 'Entendi'), (p.regs.length + duv.length > 0 || p.rec || p.pont.length > 0) && h('button', { onclick: () => respondeEnvio(e, false) }, 'Recusar')));
  });
}
function folhaCodigo() {
  if (S.eu !== 'p1') return null; // a chave da caixa fica na parte reservada de quem usa a conversa
  const par = S.dados.itens.caixa, ligada = par?.k === 'caixa' && !par.x, recusados = Object.entries(S.dados.itens).filter(([, r]) => r.k === 'recebido' && !r.x && !r.sim);
  const liga = async () => { const p = await K.novoPar(); S.chegou = []; grava({ id: 'caixa', k: 'caixa', ...p }); copia(`painel-envio:${p.pub}`, 'Código copiado. Cole na conversa.'); };
  return h('section', { class: 'folha' }, h('h2', {}, 'Receber da conversa'), h('p', {}, ligada ? 'Ligado. O que você mandar na conversa chega trancado e aparece no Painel, para incluir com um toque.' : 'Crie o código de envio e cole na conversa. Ele só serve para trancar dados para este painel: não abre nada e não é a sua senha.'),
    h('div', { class: 'linha' }, ligada ? h('button', { onclick: () => copia(`painel-envio:${par.pub}`, 'Código copiado. Cole na conversa.') }, 'Copiar o código de envio') : h('button', { class: 'forte', onclick: liga }, 'Criar e copiar o código de envio'),
      ligada && h('button', { onclick: () => buscaCaixa().then(() => { const n = novosDaCaixa().length; if (n) vaiPara('painel'); else avisa('Nada novo por enquanto.'); }) }, 'Procurar agora'),
      recusados.length > 0 && h('button', { onclick: () => { grava(...recusados.map(([id, r]) => ({ id, k: r.k, x: true }))); buscaCaixa().then(() => vaiPara('painel')); } }, 'Rever os recusados')),
    S.caixaPresos > 0 && h('p', { class: 'erro' }, `${S.caixaPresos} ${S.caixaPresos === 1 ? 'envio não abriu' : 'envios não abriram'}: foram trancados com um código antigo. Avise na conversa.`), S.caixaRuins > 0 && h('p', { class: 'erro' }, `${S.caixaRuins} ${S.caixaRuins === 1 ? 'envio veio incompleto' : 'envios vieram incompletos'} e não será usado. Avise na conversa.`));
}

/* ---------- telas ---------- */
/** De quem é um registro reservado: descontos em folha, dívidas, atrasados e parcelas individuais. null = visível a todos. */
const reservadoDe = (r) => r.so || (['somadesc', 'amort', 'guardado', 'limite', 'saldo'].includes(r.k) ? r.dono : (r.k === 'desconto' || C.ehParcela(r)) && (r.dono === 'p1' || r.dono === 'p2') ? r.dono : (r.k === 'divida' || r.k === 'atrasado') && r.dono !== 'casal' ? r.dono || 'p1' : null);
/** O detalhe reservado só aparece para o dono, e só na visão individual dele. Nos dados gravados, quem garante isso é a parte reservada (reserva.js). */
const mostraDetalhe = (r) => { const d = reservadoDe(r); return !d || (S.eu === d && T.visao === d); };
const nomeDono = (d) => (d === 'casal' ? 'Casal' : d === 'aberto' ? 'A classificar' : C.config(S.dados).nomes[d]);
const opDonos = () => [['casal', 'Despesa do casal'], ['p1', `Individual: ${nomeDono('p1')}`], ['p2', `Individual: ${nomeDono('p2')}`]];
const temLocais = () => !!S.dados.itens.config?.locais;
const nomeLocal = (l) => C.config(S.dados).locais[l]?.nome;
const pct = (p1) => { const { nomes } = C.config(S.dados), f = (n) => `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`; return p1 === null ? '–' : `${nomes.p1} ${f(p1)} · ${nomes.p2} ${f(Math.round((100 - p1) * 10) / 10)}`; };
const quemPagou = (r) => (r?.quem === 'dois' ? 'pagaram os dois' : r?.quem ? `pagou ${nomeDono(r.quem)}` : null);
/** Texto curto sob cada despesa: de quem é, onde e quem pagou. */
const selo = (i, r) => (i.dono !== 'casal' ? [nomeDono(i.dono), r?.quem ? r.quem !== i.dono && quemPagou(r) : i.pagador && i.pagador !== i.dono && `quem paga é ${nomeDono(i.pagador)}`, i.ress && r?.quem !== i.dono && 'já ressarcido'].filter(Boolean).join(' · ') : ['Casal', nomeLocal(i.local) || (temLocais() && 'local a definir'), quemPagou(r)].filter(Boolean).join(' · '));
const opDonosGasto = () => [...opDonos(), ['aberto', 'A classificar depois']];
const categorias = () => [...new Set([...lista(S.dados, 'media'), ...lista(S.dados, 'gasto')].map((i) => i.cat).concat('Outros'))].sort((a, b) => a.localeCompare(b, 'pt-BR'));

let rolagem = {};
function vaiPara(aba) { if (T.aba === 'classificar' && aba !== 'classificar' && rascunho.size) avisa('Suas escolhas ainda não foram salvas: volte a Classificar compras.', 7000);
  const { inicio } = C.config(S.dados); if (aba !== 'gastos' && inicio && T.ref < inicio) T.ref = hojeOuInicio(); rolagem[T.aba] = scrollY; T.aba = aba; desenha(); scrollTo(0, 0); }

function desenha() {
  if (!S) return;
  const cfg = C.config(S.dados), R = comChave(C.calcular(S.dados, { visao: T.visao, dataRef: T.ref, filtro: T.filtro, hoje: C.hojeLocal() }));
  const seg = (atual, ops, muda, rot) => h('div', { class: 'seg', role: 'group', 'aria-label': rot }, ops.map(([v, t]) => h('button', { 'aria-pressed': String(v === atual), onclick: () => muda(v) }, t)));
  const y = scrollY;
  const cicloTopo = () => {
    const anterior = C.somaDias(R.ciclo.ini, -1), podeVoltar = !cfg.inicio || anterior >= cfg.inicio || (T.aba === 'gastos' && lista(S.dados, 'gasto').some((g) => g.data <= anterior));
    return h('div', { class: 'ciclo' }, h('button', { 'aria-label': 'Ciclo anterior', disabled: !podeVoltar, onclick: () => { T.ref = anterior; desenha(); } }, '‹'),
      h('strong', {}, `${curta(R.ciclo.ini)} a ${curta(R.ciclo.fim)} ${R.ciclo.fim.slice(0, 4)}`), h('button', { 'aria-label': 'Próximo ciclo', onclick: () => { T.ref = C.somaDias(R.ciclo.fim, 1); desenha(); } }, '›'));
  };
  const controles = () => [seg(T.visao, [['p1', cfg.nomes.p1], ['p2', cfg.nomes.p2], ['nos', 'Conjunto']], (v) => { T.visao = v; desenha(); }, 'De quem'),
    seg(T.filtro, [['tudo', 'Tudo'], ['individual', 'Individuais'], ['casal', 'Do casal']], (v) => { T.filtro = v; desenha(); }, 'Quais despesas'), cicloTopo()];
  const abas = { painel: () => [controles(), telaPainel(R, cfg)], gastos: () => [controles(), telaGastos(R)], contas: () => [controles(), telaContas(R)], dividas: () => [seg(T.visao, [['p1', cfg.nomes.p1], ['p2', cfg.nomes.p2], ['nos', 'Conjunto']], (v) => { T.visao = v; desenha(); }, 'De quem'), telaDividas()], ajustes: telaAjustes, relatorio: () => [cicloTopo(), telaRelatorio()], classificar: telaClassificar };
  app.replaceChildren(h('header', { class: 'topo' }, h('h1', {}, { painel: 'Painel', gastos: 'Gastos', contas: 'Contas e receitas', dividas: 'Dívidas', ajustes: 'Ajustes', relatorio: 'Relatório do casal', classificar: 'Classificar compras' }[T.aba]),
    h('button', { id: 'estado', class: 'estado', onclick: () => { if (S.estado === 'local') vaiPara('ajustes'); else sincroniza().then(() => avisa('Tudo salvo.'), (e) => avisa(textoErro(e), 8000)); } })),
  h('main', {}, abas[T.aba]()),
  h('nav', { class: 'baixo', 'aria-label': 'Partes do painel' }, [['painel', 'Painel'], ['gastos', 'Gastos'], ['+', 'Lançar'], ['contas', 'Contas'], ['dividas', 'Dívidas'], ['ajustes', 'Ajustes']].map(([a, t]) => a === '+'
    ? h('button', { class: 'mais', onclick: () => abreLancar() }, t) : h('button', { 'aria-current': a === T.aba ? 'page' : null, onclick: () => vaiPara(a) }, t))));
  pintaEstado(); scrollTo(0, y);
}

const tabela = (cab, corpo) => h('div', { class: 'rola' }, h('table', {}, h('thead', {}, h('tr', {}, cab.map((t) => h('th', { scope: 'col' }, t)))), h('tbody', {}, corpo.map((l) => h('tr', {}, l.map((t) => h('td', {}, [t].flat().map((x) => (typeof x === 'string' ? x.replace(/R\$ /g, 'R$\u00a0') : x)))))))));
let remaneja = false; // a chave dos remanejamentos começa desligada, com os valores originais
const comChave = (R) => (remaneja && T.filtro === 'tudo' ? C.comRemanejo(R) : R);
/** Chave do orçamento: original ou com os gastos pontuais cobertos pelo que resta nos outros tipos. */
function folhaChave(R) {
  if (T.filtro !== 'tudo') return null;
  const M = R.remanejo || C.remanejo(R); if (!M.itens.length) return null;
  const bt = h('button', { class: 'chave', role: 'switch', 'aria-checked': String(remaneja), onclick: () => { remaneja = !remaneja; desenha(); } }, h('span', {}, h('strong', {}, 'Ver com remanejamentos'), h('small', {}, remaneja ? 'Ligada: os gastos pontuais saem de outros tipos.' : 'Desligada: valores originais.')), h('i', { 'aria-hidden': 'true' }));
  return h('section', { class: 'folha' }, bt, remaneja && h('p', { class: 'peq espaco' }, `${M.itens.length === 1 ? 'Há 1 gasto pontual' : `Há ${M.itens.length} gastos pontuais`}, somando ${rs(M.total)}. ${M.falta ? `O que resta nos outros tipos cobre ${rs(M.coberto)}. Faltam ${rs(M.falta)}, que continuam pesando no ciclo.` : 'O que resta nos outros tipos cobre tudo.'}`));
}
function folhaRemanejo(R) {
  const M = R.remanejo; if (!M || !M.itens.length) return null;
  const l = M.tipos.filter((t) => t.cede > 0).sort((a, b) => b.cede - a.cede);
  return h('section', { class: 'folha', id: 'remanejo' }, h('h2', {}, 'De onde saem os gastos pontuais'),
    l.length ? tabela(['Tipo', 'Cede', 'Fica'], l.map((t) => [[t.cat, h('small', { class: 'leve quebra' }, `restavam ${rs(t.restava)}`)], rs(t.cede), rs(t.restava - t.cede)])) : h('p', {}, 'Nenhum tipo que possa ceder tem dinheiro sobrando.'),
    M.falta > 0 && h('p', { class: 'erro' }, `Sem cobertura: ${rs(M.falta)}.`),
    h('h3', { class: 'espaco' }, 'Cada gasto pontual'), M.itens.map(({ g, cede, falta }) => h('button', { class: 'item borda', onclick: () => formGasto(comId(g.item)) }, h('span', {}, g.item.desc, h('small', {}, [`${curta(g.data)}. `, cede.length ? `${g.item.cede ? 'Sai, por escolha, de' : 'Sai de'} ${cede.map((c) => `${c.cat} ${rs(c.valor)}`).join(', ')}.` : '', falta ? ` Sem cobertura: ${rs(falta)}.` : ''])), h('span', { class: 'num' }, rs(g.parte)))),
    h('p', { class: 'peq leve' }, 'Sem escolha sua, sai primeiro do gasto que ele substituiu, como o carro no lugar do ônibus, depois do mesmo tipo e, no que faltar, de todos os outros. Toque em um gasto para escolher de onde ele sai. O gasto de um sai do orçamento dele; o do casal sai do orçamento do casal e, se faltar, do de quem pagou.'),
    h('p', {}, h('button', { onclick: () => formCedem(R) }, 'Tipos que podem ceder')));
}
function formCedem(R) {
  const cfg = C.config(S.dados), cats = [...new Set(R.bolsos.filter((b) => b.media > 0).map((b) => b.cat))].sort((a, b) => a.localeCompare(b, 'pt-BR')), l = cats.map((c) => [c, h('input', { type: 'checkbox', checked: C.podeCeder(c, cfg) })]);
  formulario('Tipos que podem ceder', [h('p', {}, 'Marque os gastos que dá para reduzir. Os desmarcados ficam protegidos e só cedem se você escolher isso em um gasto. Vale para os dois.'), l.map(([c, m]) => h('label', { class: 'marca' }, m, c))],
    () => { grava({ ...S.dados.itens.config, id: 'config', k: 'config', cedem: { ...cfg.cedem, ...Object.fromEntries(l.map(([c, m]) => [c, m.checked])) } }); avisa('Tipos salvos.'); });
}
let verBruta = false; // no Caminho do dinheiro: começa fechado, na receita líquida
const SINAL = { verde: ['↓', 'abaixo do limite'], amarelo: ['=', 'no limite'], vermelho: ['↑', 'acima do limite'] };
const textoJuros = (a) => { const x = C.estimaJuros(a); return `Estimativa, com taxa de ${String(a.taxaMes / 100).replace('.', ',')}% ao mês: cerca de ${reais(x.porDia)} por dia. Até ${curta(a.jurosAte)}, por volta de ${reais(x.juros)} de juros e ${reais(x.iof)} de IOF.`; };
/** Atrasados não entram no limite nem na falta prevista. O valor individual só aparece na visão do dono; no conjunto, o aviso não traz valor. */
function foraDaConta() {
  if (T.visao === 'nos') return h('p', { class: 'peq leve' }, h('br'), 'Dívidas e pagamentos atrasados não entram nesta conta.');
  const l = lista(S.dados, 'atrasado').filter((a) => !a.pago && a.dono !== 'casal' && mostraDetalhe(a)), v = l.reduce((s, a) => s + a.valor, 0);
  const j = l.map((a) => [a, C.estimaJuros(a)]).filter(([, x]) => x);
  return T.visao === S.eu && v > 0 && h('p', { class: 'peq' }, h('br'), `Não inclui ${reais(v)} em pagamentos atrasados${j.length ? `, nem os juros deles, estimados em ${reais(j.reduce((s, [, x]) => s + x.porDia, 0))} por dia` : ''}. `, h('button', { onclick: () => vaiPara('dividas') }, 'Ver atrasados'));
}
function telaPainel(R, cfg) {
  const t = R.totais, hoje = C.hojeLocal(), noCiclo = hoje >= R.ciclo.ini && hoje <= R.ciclo.fim;
  const vazio = !R.receitas.length && !R.fixas.length && !R.gastos.length && !t.media;
  const ab = lista(S.dados, 'gasto').filter((g) => g.dono === 'aberto'), abC = ab.filter((g) => g.data >= R.ciclo.ini && g.data <= R.ciclo.fim), som = (l) => reais(l.reduce((a, g) => a + g.valor, 0));
  const pend = ab.length > 0 && h('section', { class: 'folha' }, h('h2', {}, `${ab.length} ${ab.length === 1 ? 'compra' : 'compras'} a classificar: ${som(ab)}`), h('p', {}, `Falta dizer se são individuais ou do casal: ${som(abC)} neste ciclo e ${som(ab.filter((g) => g.data < R.ciclo.ini))} em ciclos anteriores, que formam a média. Todas já pesam no limite, nas metas e no calendário. Por enquanto contam para o dono do cartão ou da conta; ao classificar, passam para o lugar certo. `, T.visao !== 'nos' && `Nas contas de ${nomeDono(T.visao)} entram ${som(abC.filter((g) => C.donoNaConta(g) === T.visao))} deste ciclo.`), h('button', { class: 'forte', onclick: () => vaiPara('classificar') }, 'Classificar compras'));
  if (vazio) return [folhaCaixa(), pend, h('section', { class: 'folha' }, h('h2', {}, 'Ainda sem dados'), h('p', {}, `Nada foi lançado para ${T.visao === 'nos' ? 'o casal' : nomeDono(T.visao)}. As receitas e contas entram em Contas; os gastos do dia, em Lançar.`), h('button', { class: 'forte', onclick: () => vaiPara('contas') }, 'Cadastrar receitas e contas'))];
  const falta = R.calendario.filter((d) => d.atrasadoLancar).map((d) => d.data);
  const limite = Math.max(0, t.limiteHoje), acabou = t.diasAbertos === 0;
  const topo = h('section', { class: 'folha' },
    h('div', { class: 'meta' }, h('div', {}, h('div', { class: 'leve' }, acabou ? 'Gasto variável do ciclo' : 'Limite por dia para caber no ciclo (orçamento)'), h('div', { class: 'grande num' }, reais(acabou ? t.real : limite)), noCiclo && t.gastoHoje !== 0 && h('div', {}, `Hoje: ${reais(t.gastoHoje)}. ${t.gastoHoje > limite ? `Passou ${reais(t.gastoHoje - limite)}.` : `Ainda cabem ${reais(limite - t.gastoHoje)}.`}`), !acabou && t.limiteHoje < 0 && h('div', { class: 'erro peq' }, `O gasto já passou ${reais(t.real - t.disponivelF)} do que cabia no ciclo.`)),
      h('div', {}, h('div', { class: 'leve peq' }, t.mediaAntes === undefined ? 'Média de gasto por dia' : 'Previsto por dia, com remanejo'), h('strong', { class: 'num' }, reais(t.mediaDia)), t.mediaAntes !== undefined && h('div', { class: 'leve peq' }, `sem remanejo: ${reais(t.mediaAntes)}`))),
    !acabou && t.mediaAntes !== undefined ? h('p', { class: `previsao ${t.saldo < 0 ? 'falta' : 'sobra'}` }, `${t.saldo < 0 ? `Mesmo com os remanejamentos, faltam ${rs(-t.saldo)} até` : `Com os remanejamentos, sobram ${rs(t.saldo)} em`} ${curta(R.ciclo.fim)}. Isso só acontece se o gasto comum cair para ${rs(t.mediaDia)} por dia. Sem eles, ${t.saldoAntes < 0 ? `faltariam ${rs(-t.saldoAntes)}` : `sobrariam ${rs(t.saldoAntes)}`}.`) : h('p', { class: `previsao ${t.saldo < 0 ? 'falta' : 'sobra'}` }, acabou
      ? (t.saldo < 0 ? `O ciclo fechou ${reais(-t.saldo)} acima do que cabia.` : `O ciclo fechou com sobra de ${reais(t.saldo)}.`)
      : t.saldo < 0 ? `Se os gastos seguirem a média, faltam ${reais(-t.saldo)} até ${curta(R.ciclo.fim)}.` : `Se os gastos seguirem a média, sobram ${reais(t.saldo)} em ${curta(R.ciclo.fim)}.`),
    foraDaConta(),
    noCiclo && falta.length > 0 && listaFalta(falta, t.mediaDia),
    T.filtro !== 'tudo' && h('p', { class: 'peq leve' }, h('br'), t.media ? 'Com este filtro, o limite é a parte que cabe a essas despesas, na proporção da média.' : 'Ainda não há médias para repartir o limite; este é o limite de todas as despesas.'));
  const cal = h('section', { class: 'folha' }, h('h2', {}, 'Dia a dia do ciclo'), h('div', { class: 'cal' }, ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'].map((d) => h('div', { class: 'sem' }, d)),
    Array.from({ length: C.diaSemana(R.ciclo.ini) }, () => h('span')), R.calendario.map((d) => {
      const v = d.concretizado ? d.gasto : d.previsto;
      return h('button', { class: `dia ${d.concretizado ? 'c' : 'p'} ${d.cor}${d.data === hoje ? ' hoje' : ''}`, onclick: () => abreDia(d.data),
        'aria-label': `${longa(d.data)}: ${d.concretizado ? 'gasto' : 'previsão'} ${reais(v)}, ${SINAL[d.cor][1]} de ${reais(Math.max(0, d.limite))}${d.contas.length ? `, ${d.contas.length} conta(s) no dia` : ''}` },
      h('span', { class: 'n' }, +d.data.slice(8, 10)), h('span', { class: 'v' }, inteiro(v)), h('span', { class: 's', 'aria-hidden': 'true' }, SINAL[d.cor][0]), d.contas.length > 0 && h('i', { class: 'conta' }));
    })),
  h('div', { class: 'legenda' }, h('span', {}, h('i', { class: 'a' }), '↓ abaixo'), h('span', {}, h('i', { class: 'b' }), '= empatou'), h('span', {}, h('i', { class: 'c' }), '↑ acima'), h('span', {}, h('i', { class: 'd' }), 'cor fraca: previsão'), h('span', {}, h('i', { class: 'e' }), 'há conta fixa no dia')));
  const soma = (l) => l.reduce((a, o) => a + o.parte, 0);
  const max = Math.max(verBruta ? t.receita : t.liquido, 1);
  const barra = (rot, v, cl) => h('div', { class: 'barra' }, h('div', { class: 'cab' }, h('span', {}, rot), h('strong', { class: 'num' }, reais(v))), h('div', { class: 'trilho' }, h('span', { class: cl, larg: `${Math.min(100, (Math.abs(v) / max) * 100)}%` })));
  const sobraFinal = t.disponivel - (T.filtro === 'tudo' ? t.projecao : C.calcular(S.dados, { visao: T.visao, dataRef: T.ref, hoje }).totais.projecao);
  const caminho = h('section', { class: 'folha' }, h('h2', {}, 'Caminho do dinheiro no ciclo'), verBruta && t.descontos !== 0 && [barra('Receita bruta', t.receita, 't-real'), barra('− Descontos legais', t.descontos, 't-sai')],
    barra([t.descontos !== 0 && h('button', { class: 'mm', 'aria-expanded': String(verBruta), 'aria-label': verBruta ? 'Esconder receita bruta e descontos legais' : 'Mostrar receita bruta e descontos legais', onclick: () => { verBruta = !verBruta; desenha(); } }, verBruta ? '−' : '+'), verBruta && t.descontos !== 0 ? '= Receita líquida' : 'Receita líquida'], t.liquido, 't-real'),
    barra('− Contas fixas', t.fixas, 't-sai'), barra('− Variáveis (real + previsão)', t.disponivel - sobraFinal, 't-sai'), barra(sobraFinal < 0 ? '= Falta' : '= Sobra', Math.abs(sobraFinal), sobraFinal < 0 ? 't-falta' : 't-sobra'),
    T.visao !== 'nos' && h('p', { class: 'peq leve' }, `Das despesas do casal entra aqui a parte de ${nomeDono(T.visao)}: o que pagou de fato ou, enquanto isso não for anotado, o que lhe cabe pela regra do local.`));
  const cats = folhaVariaveis(R, hoje);
  return [folhaCaixa(), folhaConferir(), noCiclo && T.visao === S.eu && folhaDinheiro(), folhaChave(R), topo, avisoRessarc(), pend, h('div', { class: 'grade' }, h('div', {}, cal, T.filtro !== 'individual' && folhaCasal()), h('div', {}, caminho, T.visao === S.eu && [folhaLimite(), folhaGuardado()], folhaRemanejo(R), cats))];
}

const svg = (tag, props, ...filhos) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(props)) e.setAttribute(k, v); e.append(...filhos.flat(3).filter(Boolean)); return e; };
/** Pizza de duas fatias. `fracao` é a parte já feita; `clF` e `clR` são as cores do feito e do que resta. */
function pizza(fracao, clF, clR, diz) {
  const f = fracao > 0 && fracao < 0.015 ? 0.015 : fracao < 1 && fracao > 0.985 ? 0.985 : fracao, pt = (r, a) => `${(60 + r * Math.sin(a * 2 * Math.PI)).toFixed(2)} ${(60 - r * Math.cos(a * 2 * Math.PI)).toFixed(2)}`;
  const fatia = (a, b, cl) => (b - a >= 1 ? svg('circle', { cx: 60, cy: 60, r: 57, class: cl }) : b > a ? svg('path', { d: `M60 60L${pt(57, a)}A57 57 0 ${b - a > 0.5 ? 1 : 0} 1 ${pt(57, b)}Z`, class: cl }) : null);
  const rot = (a, b, cl) => { if (b - a < 0.12) return null; const [x, y] = b - a >= 1 ? [60, 60] : pt(34, (a + b) / 2).split(' '); return svg('text', { x, y: +y + 5, 'text-anchor': 'middle', class: `t-${cl}` }, `${Math.round((b - a) * 100)}%`); };
  return svg('svg', { viewBox: '0 0 120 120', role: 'img', 'aria-label': diz, class: 'pizza' }, fatia(0, f, clF), fatia(f, 1, clR), fracao < 1 && rot(0, f, clF), rot(f, 1, clR), fracao >= 1 && svg('text', { x: 60, y: 65, 'text-anchor': 'middle', class: `t-${clF}` }, '100%'));
}
const rs = (v) => reais(v).replace(' ', '\u00a0'); // o valor não se separa do R$ na quebra de linha
const catAberta = new Set(); // categorias abertas no quadro das variáveis
const ESTADO = { dentro: ['✓', 'dentro'], perto: ['=', 'quase na média'], passou: ['↑', 'passou'], semmedia: ['•', 'sem média'], pontual: ['•', 'só pontual'], regular: ['•', 'pagamento regular'] };
/** Variáveis por categoria: duas pizzas do total e, embaixo, cada categoria fechada, com + para ver a pizza e os gastos dela. */
function folhaVariaveis(R, hoje) {
  const Q = C.quadroVariaveis(R), titulo = h('h2', {}, 'Variáveis por categoria'); if (!Q.cats.length) return h('section', { class: 'folha' }, titulo, h('p', { class: 'leve' }, 'Sem gastos variáveis nesta visão.'));
  const leg = (cl, nome, v) => h('div', { class: 'leg' }, h('i', { class: `cor k-${cl}` }), h('span', {}, nome, h('strong', { class: 'num' }, rs(v))));
  const acabou = hoje > R.ciclo.fim, dias = Math.min(R.ciclo.n, Math.max(0, Math.round((Date.parse(hoje) - Date.parse(R.ciclo.ini)) / 864e5) + 1)), tempo = Math.round((dias / R.ciclo.n) * 100);
  const quadro = (nome, sobre, x, clF, clR, rF, rR, rP, rT) => h('div', { class: 'duo' }, h('h3', {}, nome), h('p', { class: 'peq leve' }, sobre), pizza(x.fracao, clF, clR, `${nome}. ${rF}: ${rs(x.feito)}. ${x.passou ? `${rP}: ${rs(x.passou)}` : `${rR}: ${rs(x.resta)}`}. ${rT}: ${rs(x.total)}.`),
    leg(clF, rF, x.feito), !x.passou && leg(clR, rR, x.resta), x.passou > 0 && h('p', { class: 'passou' }, h('strong', {}, `↑ ${rP} ${rs(x.passou)}`)), h('p', { class: 'peq leve' }, `${rT}: ${rs(x.total)}`));
  const din = !acabou && dias > 0 && T.visao === S.eu && T.filtro === 'tudo' ? C.dinheiroAte(S.dados, S.eu, hoje) : null;
  const cat = (c) => {
    const [s, diz] = ESTADO[c.estado], corpo = h('div', { class: 'dentro' }), bt = h('button', { class: 'item cat', onclick: () => { if (!catAberta.delete(c.cat)) catAberta.add(c.cat); mostra(); } });
    const mostra = () => {
      const ab = catAberta.has(c.cat); bt.setAttribute('aria-expanded', String(ab)); corpo.hidden = !ab;
      bt.replaceChildren(h('span', { class: 'sinal', 'aria-hidden': 'true' }, ab ? '−' : '+'), h('span', {}, h('strong', {}, c.cat), h('small', {}, c.estado === 'regular' ? `${rs(c.pontual)}, com previsão em Contas` : c.estado === 'pontual' ? rs(c.pontual) : [c.total > 0 ? `${rs(c.feito)} de ${rs(c.total)}` : rs(c.feito), c.pontual !== 0 && `, mais ${rs(c.pontual)} pontual`])), h('span', { class: `estado e-${c.estado}` }, `${s} ${diz}`, c.passou > 0 && c.total > 0 && ` ${rs(c.passou)}`));
      if (ab && !corpo.childNodes.length) corpo.append(...[c.total > 0 ? h('div', { class: 'pz' }, pizza(c.fracao, 'vm', 'vd', `${c.cat}: gasto ${rs(c.feito)} de ${rs(c.total)}`), h('div', {}, leg('vm', 'Já gasto', c.feito), c.passou ? h('p', { class: 'passou' }, h('strong', {}, `↑ Passou ${rs(c.passou)} da média`)) : leg('vd', 'Ainda cabe na média', c.resta), h('p', { class: 'peq leve' }, c.cedeu || c.recebeu ? `Com remanejo: ${rs(c.total)}. Média do mês: ${rs(c.total + c.cedeu - c.recebeu)}${c.cedeu ? `, cedeu ${rs(c.cedeu)}` : ''}${c.recebeu ? `, recebeu ${rs(c.recebeu)}` : ''}` : `Média do mês: ${rs(c.total)}`))) : h('p', { class: 'peq leve' }, c.estado === 'regular' ? 'Pagamento regular com previsão própria nas contas do ciclo, por isso não usa média.' : 'Esta categoria não tem média do mês, então não há pizza para comparar.'),
        c.pontual !== 0 && c.total > 0 && h('p', { class: 'peq leve' }, `Os pontuais (${rs(c.pontual)}) ficam fora desta pizza, porque não entram na média.`),
        ...c.gastos.map((g) => h('button', { class: `item borda${corDe(g.item)}`, onclick: () => formGasto(comId(g.item)) }, h('span', {}, g.item.desc, sinalDe(g.item), h('small', {}, `${curta(g.data)} · ${selo(g.item, g.reg)}${g.item.regular ? ' · regular' : g.item.pontual ? ' · pontual' : ''}`)), h('span', { class: 'num' }, rs(g.parte)))),
        !c.gastos.length && h('p', { class: 'peq leve' }, 'Nenhum gasto lançado neste ciclo.'),
        ...c.idas.map((i) => { const prox = i.datas.filter((d) => d > hoje), n = String(Math.round(i.porMes * 10) / 10).replace('.', ','); return h('p', { class: 'peq' }, h('strong', {}, `${i.desc}${c.idas.length > 1 || i.dono !== T.visao ? `, ${i.dono === 'casal' ? 'do casal' : `de ${nomeDono(i.dono)}`}` : ''}: `), `cerca de ${n} ${n === '1' ? 'ida' : 'idas'} por mês, ${rs(i.valor)} cada. ${acabou ? '' : prox.length ? `Próximas previstas: ${prox.map(curta).join(', ')}.` : 'Nenhuma outra prevista neste ciclo.'}`); })].filter(Boolean));
    };
    mostra(); return h('div', { class: 'catg' }, bt, corpo);
  };
  return h('section', { class: 'folha' }, titulo, h('div', { class: 'duos' },
    quadro('Realizado x estimado', 'O gasto do dia a dia diante da média do mês.', Q.estimado, 'az', 'azf', 'Realizado', 'Falta para a média', 'Passou da média em', 'Estimado'),
    quadro(acabou ? 'Gasto x o que sobrou' : 'Gasto x ainda dá para gastar', 'Tudo que já saiu diante do que cabe no orçamento do ciclo.', Q.orcamento, 'vm', 'vd', 'Já gasto', acabou ? 'Sobrou' : 'Ainda dá para gastar', 'Passou do que cabia em', 'Cabe no ciclo')),
  !acabou && dias > 0 && h('p', { class: 'peq' }, `Já ${dias === 1 ? 'passou 1 dia' : `passaram ${dias} dias`} de ${R.ciclo.n} (${tempo}% do ciclo).`),
  din && din.total < Q.orcamento.resta && h('p', { class: 'peq' }, `A fatia verde é pelo orçamento. No dinheiro que existe até ${curta(din.fim)}, cabem ${rs(Math.max(0, din.total))}. Siga o menor dos dois.`),
  Q.pontual !== 0 && h('p', { class: 'peq leve' }, `Os lançamentos pontuais e os regulares com previsão própria (${rs(Q.pontual)}) entram só na segunda pizza, porque não fazem parte da média.`),
  h('h3', { class: 'espaco' }, 'Cada categoria'), Q.cats.map(cat));
}

/* ---------- classificar compras ---------- */
let rascunho = new Map(), verTodas = false; // id -> escolha ainda não salva: { v: 'p1' | 'p2' | 'casal|l1'…, u: versão da compra quando foi marcada }
const opPara = () => [['p1', `Individual: ${nomeDono('p1')}`], ['p2', `Individual: ${nomeDono('p2')}`], ...C.LOCAIS.map((l) => [`casal|${l}`, `Casal: ${nomeLocal(l)}`]), ['casal|', 'Casal: local a definir']];
const rotuloPara = (v) => opPara().find(([x]) => x === v)?.[1] || 'A classificar';
const paraDe = (g) => (g.dono === 'aberto' ? '' : g.dono === 'casal' ? `casal|${g.local || ''}` : g.dono);
const vale = (id) => { const g = S.dados.itens[id]; return !!g && !g.x && g.u === rascunho.get(id).u; }; // se o outro mudou a compra nesse meio-tempo, vale a dele
/** Grava escolhas [id, para]. Marca que foi uma pessoa que decidiu; quem pagou, se não há anotação, é o dono do cartão. */
function classifica(pares, ...juntoCom) {
  grava(...pares.filter(([id]) => S.dados.itens[id] && !S.dados.itens[id].x).map(([id, v]) => { const [dono, local] = v.split('|'), g = S.dados.itens[id]; return { ...g, id, man: true, quem: g.quem || g.portador || null, dono: dono || 'aberto', local: dono === 'casal' ? local || null : undefined, suporta: dono === 'casal' ? g.suporta : undefined }; }), ...juntoCom);
}
/** Compras parecidas que ninguém ajustou à mão ainda (as com palpite e já com dono foram classificadas por uma pessoa): pergunta se a mesma escolha vale para elas. Nada muda sem o sim. */
function perguntaSimilares(base, v, aplica, livre = () => true) {
  const ids = new Set(base.map((g) => g.id)), desc = base[0].desc;
  const achadas = Object.entries(S.dados.itens).map(([id, g]) => ({ ...g, id })).filter((g) => g.k === 'gasto' && !g.x && !g.man && (g.dono === 'aberto' || (g.cartao && !g.sug)) && !ids.has(g.id) && paraDe(g) !== v && livre(g) && C.similar(g.desc, desc)).sort((a, b) => (a.data < b.data ? 1 : -1));
  if (!achadas.length) return;
  const gen = C.lojaGenerica(desc), linhas = achadas.map((g) => ({ g, c: h('input', { type: 'checkbox', checked: !gen }) })), res = h('p', {});
  const conta = () => { const m = linhas.filter((l) => l.c.checked); res.textContent = m.length ? `Marcadas: ${m.length}, ${reais(m.reduce((a, l) => a + l.g.valor, 0))}.` : 'Nenhuma marcada.'; };
  for (const l of linhas) l.c.addEventListener('change', conta); conta();
  const todas = (sim) => { for (const l of linhas) l.c.checked = sim; conta(); };
  formulario('Aplicar às parecidas?', [h('p', {}, `${achadas.length === 1 ? 'Há mais 1 compra parecida' : `Há mais ${achadas.length} compras parecidas`} com “${desc}” sem ajuste de vocês, somando ${reais(achadas.reduce((a, g) => a + g.valor, 0))}. Marcar também como “${rotuloPara(v)}”?`),
    gen && h('p', { class: 'erro' }, 'Este nome cobre compras de tipos diferentes. Por isso nenhuma veio marcada.'), res, h('div', { class: 'linha' }, h('button', { type: 'button', onclick: () => todas(true) }, 'Marcar todas'), h('button', { type: 'button', onclick: () => todas(false) }, 'Desmarcar todas')),
    linhas.map(({ g, c }) => h('div', { class: 'revisa' }, h('label', { class: 'marca' }, c, h('span', {}, `${curta(g.data)} · ${g.desc}: ${reais(g.valor)}`, g.portador && h('small', { class: 'leve' }, ` ${deOnde(g)}`)))))],
  () => { const m = new Set(linhas.filter((l) => l.c.checked).map((l) => l.g.id)); if (!m.size) return 'Marque alguma, ou toque em Cancelar.'; aplica(m); }, { rotulo: 'Aplicar às marcadas' });
}
function telaClassificar() {
  const regrasNome = lista(S.dados, 'regra');
  const todas = Object.entries(S.dados.itens).filter(([, g]) => g.k === 'gasto' && !g.x && (verTodas || g.dono === 'aberto')).map(([id, g]) => ({ ...g, id, sug: C.sugestaoDe(g, regrasNome), rg: !!C.regraDeNome(regrasNome, g.desc, g) }));
  for (const id of rascunho.keys()) if (!vale(id)) rascunho.delete(id);
  const atual = (g) => rascunho.get(g.id)?.v ?? paraDe(g), marca = (l, v) => { for (const g of l) if (v === paraDe(g)) rascunho.delete(g.id); else rascunho.set(g.id, { v, u: g.u }); };
  const comum = (l, f) => { const v = f(l[0]); return l.every((g) => f(g) === v) ? v : '*'; };
  const seletor = (l, rot, muda) => { const v = comum(l, atual); return h('select', { 'aria-label': rot, onchange: (ev) => { const v = ev.target.value; if (v === '*') return; marca(l, v); muda(); if (v && rot.slice(0, 9) !== 'Todas de ') perguntaSimilares(l, v, (ids) => { marca([...ids].map((id) => ({ ...S.dados.itens[id], id })), v); muda(); }, (g) => !rascunho.has(g.id)); } }, [...(v === '*' ? [['*', 'Escolhas diferentes']] : []), ['', 'A classificar'], ...opPara()].map(([a, t]) => h('option', { value: a, selected: a === v }, t))); };
  const estadoCl = (l) => { const n = l.filter((g) => atual(g) !== '').length; return n === l.length ? 'ja-cl' : n ? 'meio-cl' : 'falta-cl'; };
  const etiqueta = (l) => { const n = l.filter((g) => atual(g) !== '').length, r = l.some((g) => rascunho.has(g.id)); return h('small', { class: `etq ${estadoCl(l)}` }, n === l.length ? (r ? '✓ escolhida, falta salvar' : '✓ classificada') : n ? `${l.length - n} de ${l.length} a classificar` : '? a classificar'); };
  const soma = (l) => reais(l.reduce((a, g) => a + g.valor, 0)), junta = (l, f) => { const m = new Map(); for (const g of l) { const c = f(g); if (!m.has(c)) m.set(c, []); m.get(c).push(g); } return [...m.values()].sort((a, b) => b.reduce((x, g) => x + g.valor, 0) - a.reduce((x, g) => x + g.valor, 0)); };
  const abertasAntes = telaClassificar.abertas ||= new Set();
  const dobra = (ch, titulo, dentro) => { const c = h('div'), enche = () => { if (!c.firstChild) c.append(...[dentro()].flat(3)); }, d = h('details', { open: abertasAntes.has(ch), ontoggle: () => { if (d.open) { abertasAntes.add(ch); enche(); } else abertasAntes.delete(ch); } }, h('summary', {}, titulo), c); if (abertasAntes.has(ch)) enche(); return d; };
  const usaSug = (l) => { for (const g of l) if (g.sug && atual(g) === '') marca([g], g.sug); desenha(); };
  const sugDe = (l) => { if (!l.some((g) => g.sug)) return null; const v = comum(l, (g) => g.sug || ''); return v === '*' ? 'Sugestão: varia conforme a compra' : `${l.every((g) => g.rg) ? 'Pela sua regra' : 'Sugestão'}: ${rotuloPara(v)}`; };
  const salvar = () => {
    const mud = [...rascunho].filter(([id]) => vale(id)).map(([id, r]) => [id, r.v]), perdidas = rascunho.size - mud.length, regras = [];
    const tocadas = new Set(mud.map(([id]) => C.chaveLoja(S.dados.itens[id].desc))), porId = new Map(mud);
    // a escolha só vira regra da loja quando todas as compras já classificadas dela concordam
    for (const l of junta(Object.entries(S.dados.itens).filter(([, g]) => g.k === 'gasto' && !g.x && tocadas.has(C.chaveLoja(g.desc))).map(([id, g]) => ({ ...g, id, para: porId.get(id) ?? paraDe(g) })).filter((g) => g.para), (g) => C.chaveLoja(g.desc))) { const v = comum(l, (g) => g.para), loja = C.chaveLoja(l[0].desc); if (v !== '*' && !C.lojaGenerica(l[0].desc) && !l.some((g) => C.regraDeNome(regrasNome, g.desc, g))) regras.push({ id: `regra_${loja}`, k: 'regra', loja, para: v }); }
    rascunho = new Map();
    classifica(mud, ...regras);
    avisa(`${mud.length} ${mud.length === 1 ? 'compra classificada' : 'compras classificadas'}.${perdidas ? ` ${perdidas} mudaram no outro aparelho e ficaram como estão lá.` : ''}`);
  };
  const porRegra = todas.filter((g) => g.rg && g.sug && atual(g) === '');
  const ac = S.dados.itens[RECOMECO];
  return [ac && !ac.x && ac.antes?.length > 0 && h('section', { class: 'folha' }, h('p', {}, `A classificação recomeçou em ${ac.antes.length} ${ac.antes.length === 1 ? 'compra' : 'compras'}. `, h('button', { onclick: desfazRecomeco }, 'Voltar às anteriores'))), h('section', { class: 'folha' }, h('h2', {}, todas.length ? `${todas.length} ${todas.length === 1 ? 'compra' : 'compras'}${verTodas ? '' : ' a classificar'}: ${soma(todas)}` : 'Tudo classificado'), h('p', {}, 'Marque uma categoria inteira, uma loja ou uma compra só. A escolha da loja fica guardada para as próximas faturas. As sugestões são palpites pelo nome da loja e pela data: confira.'),
    h('p', {}, h('button', { onclick: () => { verTodas = !verTodas; desenha(); } }, verTodas ? 'Ver só as que faltam' : 'Rever também as já classificadas')),
    verTodas && h('p', {}, h('small', { class: 'etq falta-cl' }, `? ${todas.filter((g) => g.dono === 'aberto').length} a classificar: ${soma(todas.filter((g) => g.dono === 'aberto'))}`)),
    porRegra.length > 0 && h('p', {}, h('button', { onclick: () => usaSug(porRegra) }, `Usar minhas regras de loja (${porRegra.length}: ${soma(porRegra)})`)),
    todas.some((g) => g.sug && atual(g) === '') && h('p', {}, h('button', { onclick: () => usaSug(todas) }, 'Preencher tudo com as sugestões')), h('p', { class: 'peq leve' }, 'Até lá, cada uma já pesa no limite do dono do cartão ou da conta. Nada muda até você tocar em Salvar.')),
  rascunho.size > 0 && h('div', { class: 'salvar' }, h('button', { class: 'forte', onclick: salvar }, `Salvar ${rascunho.size} ${rascunho.size === 1 ? 'escolha' : 'escolhas'}`), h('button', { onclick: () => { rascunho = new Map(); desenha(); } }, 'Desfazer')),
  junta(todas, (g) => g.cat).map((lc) => h('section', { class: 'folha' }, h('h2', {}, `${lc[0].cat}: ${soma(lc)}`), campo('Todas desta categoria', seletor(lc, `Todas de ${lc[0].cat}`, desenha)), lc.some((g) => g.sug && atual(g) === '') && h('p', {}, h('button', { onclick: () => usaSug(lc) }, 'Usar as sugestões nesta categoria')),
    dobra(`c:${lc[0].cat}`, `Ver por loja (${junta(lc, (g) => C.chaveLoja(g.desc)).length})`, () => junta(lc, (g) => C.chaveLoja(g.desc)).map((l) => h('div', { class: `loja borda ${estadoCl(l)}` }, h('div', { class: 'cab' }, h('strong', {}, l[0].desc), h('span', { class: 'num' }, soma(l))), h('small', { class: 'leve' }, [`${l.length} ${l.length === 1 ? 'compra' : 'compras'}`, l.length === 1 && curta(l[0].data), l.length === 1 && l[0].portador && deOnde(l[0]), sugDe(l)].filter(Boolean).join(' · ')), etiqueta(l), seletor(l, l[0].desc, desenha),
      l.length > 1 && dobra(`l:${lc[0].cat}:${l[0].desc}`, 'Uma por uma', () => l.sort((a, b) => (a.data < b.data ? 1 : -1)).map((g) => h('div', { class: `loja borda ${estadoCl([g])}` }, h('div', { class: 'cab' }, h('span', {}, `${curta(g.data)}${g.portador ? ` · ${deOnde(g)}` : ''}`), h('span', { class: 'num' }, reais(g.valor))), etiqueta([g]), seletor([g], `${g.desc}, ${curta(g.data)}`, desenha)))))))))];
}

/* ---------- despesas do casal: por local e por quem pagou ---------- */
const resumo = (ref = T.ref) => C.resumoCasal(S.dados, { dataRef: ref, hoje: C.hojeLocal() });
const NOMES_GRUPO = () => [...C.LOCAIS.map((l) => [l, nomeLocal(l)]), ['nenhum', 'Local a definir']];
function faixa(p1, titulo) {
  return h('div', { class: 'parte' }, h('div', { class: 'cab' }, h('span', {}, titulo), h('strong', {}, pct(p1))), p1 !== null && h('div', { class: 'duas', 'aria-hidden': 'true' }, h('span', { class: 'd1', larg: `${p1}%` }), h('span', { class: 'd2', larg: `${100 - p1}%` })));
}
const semQuem = (g) => `${g.qtdSemQuem} ${g.qtdSemQuem === 1 ? 'despesa' : 'despesas'} (${reais(g.semQuem)})`;
function textoDiferenca(g) {
  if (!g.base) return null;
  const { nomes } = C.config(S.dados), d = g.diferenca;
  return d === 0 ? 'O que cada um pagou está igual à regra.' : `Em relação à regra, ${d > 0 ? nomes.p1 : nomes.p2} pagou ${reais(Math.abs(d))} a mais.`;
}
const avisoReceita = (rc) => h('p', { class: 'peq' }, `Pela receita: pendente. Falta cadastrar a receita de ${rc.falta.map(nomeDono).join(' e de ') || 'cada um'} neste ciclo.${rc.falta.length ? ' O repasse entre vocês, sozinho, não conta.' : ''}`);
const baseReceita = (cfg) => `Receita ${cfg.rendaBase === 'bruta' ? 'bruta' : 'líquida, depois dos descontos em folha'}. O repasse de um para o outro ${cfg.rendaRepasse ? 'sai da receita de quem paga e entra na de quem recebe' : 'não entra na conta'}. Muda-se em Ajustes.`;
/** Despesas do casal já pagas sem anotação de quem pagou: cada uma com nome, abrindo direto no lugar de anotar. */
const listaSemQuem = (r) => r.linhas.filter((l) => l.pago && l.efetivo === null).map((l) => h('button', { class: 'item', onclick: () => (l.tipo === 'gasto' ? formGasto(comId(l.item)) : formReal('fixa', comId(l.item), { item: l.item, data: l.data, chave: l.chave, real: l.valor, reg: l.reg })) },
  h('span', {}, l.item.desc, h('small', {}, `${curta(l.data)} · Toque para anotar quem pagou`)), h('span', { class: 'num' }, reais(l.valor))));
function folhaCasal() {
  const faltam = C.semLocal(S.dados).length, r = resumo();
  return h('section', { class: 'folha' }, h('h2', {}, 'Despesas do casal por local'), h('p', { class: 'peq leve' }, `Ciclo conjunto: ${curta(r.ciclo.ini)} a ${curta(r.ciclo.fim)}.`),
    (!temLocais() || faltam > 0) && h('div', { class: 'previsao falta espaco' }, h('p', {}, !temLocais() ? 'Diga quais são os dois locais e a qual pertence cada despesa.' : `${faltam === 1 ? 'Falta 1 despesa' : `Faltam ${faltam} despesas`} sem local.`), h('button', { class: 'forte', onclick: formLocais }, 'Definir locais')),
    temLocais() && [NOMES_GRUPO().filter(([l]) => r.grupos[l].previsto || r.grupos[l].pago).map(([l, n]) => { const g = r.grupos[l]; return h('div', { class: 'local' }, h('div', { class: 'grupo' }, h('span', {}, n), h('span', { class: 'num' }, reais(g.previsto))), faixa(g.pctPrevisto, 'Pela regra'), faixa(g.pctEfetivo, `Pago de fato (${reais(g.base)})`)); }),
      h('div', { class: 'local' }, h('div', { class: 'grupo' }, h('span', {}, 'Total do casal'), h('span', { class: 'num' }, reais(r.total.previsto))), faixa(r.total.pctPrevisto, 'Pela regra dos locais'), r.receita.pct !== null && faixa(r.receita.pct, 'Pela receita de cada um'), faixa(r.total.pctEfetivo, `Pago de fato (${reais(r.total.base)})`)),
      h('p', { class: 'peq' }, textoDiferenca(r.total)), r.receita.pct === null && avisoReceita(r.receita),
      r.total.qtdSemQuem > 0 && h('p', { class: 'peq erro' }, `Falta anotar quem pagou em ${semQuem(r.total)}:`), listaSemQuem(r),
      h('p', { class: 'peq leve' }, 'O valor de cada local é a previsão do ciclo: contas fixas mais a média das variáveis.'),
      h('button', { onclick: () => { T.visao = 'nos'; vaiPara('relatorio'); } }, 'Ver relatório do casal')]);
}
function telaRelatorio() {
  const r = resumo(), cfg = r.cfg, hoje = C.hojeLocal(), nome = (p1, v) => (v === 0 ? '–' : p1 === v ? cfg.nomes.p1 : p1 === 0 ? cfg.nomes.p2 : `${cfg.nomes.p1} ${reais(p1)}, ${cfg.nomes.p2} ${reais(v - p1)}`);
  const ciclos = []; let c = C.cicloEm(cfg, 'nos', cfg.inicio || hoje);
  while (c.ini <= hoje && ciclos.length < 240) { ciclos.push(c); c = C.cicloEm(cfg, 'nos', C.somaDias(c.fim, 1)); }
  const sob = (a, b) => [a, h('small', {}, b)];
  const rc = r.receita, pp = rc.pessoas, prop = (v) => (v === null ? '–' : `${v.toLocaleString('pt-BR')}%`), dif = (v) => (v === 0 ? 'igual' : `${reais(Math.abs(v))} a ${v > 0 ? 'mais' : 'menos'}`);
  const comp = (rot, f) => [rot, f(pp.p1, rc.pct), f(pp.p2, Math.round((100 - rc.pct) * 10) / 10)];
  return [h('p', { class: 'so-tela' }, h('button', { onclick: () => vaiPara('painel') }, '‹ Voltar ao painel'), ' ', h('button', { onclick: () => print() }, 'Imprimir ou salvar em PDF')),
    h('section', { class: 'folha' }, h('h2', {}, `Quanto coube a cada um, de ${curta(r.ciclo.ini)} a ${curta(r.ciclo.fim)}`), tabela(['Local', 'Previsto, pela regra', 'Pago de fato'], [...NOMES_GRUPO().map(([l, n]) => [n, r.grupos[l]]).filter(([, g]) => g.previsto || g.pago), ['Total', r.total]].map(([n, g]) => [n, sob(reais(g.previsto), pct(g.pctPrevisto)), sob(reais(g.base), pct(g.pctEfetivo))])),
      h('p', { class: 'peq' }, textoDiferenca(r.total)), r.total.qtdSemQuem > 0 && h('p', { class: 'peq erro' }, `O pago de fato não inclui ${semQuem(r.total)} sem anotação de quem pagou:`), listaSemQuem(r)),
    h('section', { class: 'folha' }, h('h2', {}, 'Estimado pela receita e real'), pp ? [tabela(['', cfg.nomes.p1, cfg.nomes.p2], [comp('Receita no ciclo', (x) => reais(x.renda)), comp('Parte na soma das receitas', (_, q) => prop(q)), comp('Caberia do previsto no ciclo', (x) => reais(x.previsto)), comp('Caberia do que já foi pago', (x) => reais(x.caberia)), comp('Pagou de fato', (x) => reais(x.pagou)), comp('Diferença', (x) => dif(x.diferenca)), comp('Da própria receita, destinaria (previsto)', (x) => prop(x.destinaria)), comp('Da própria receita, já destinou', (x) => prop(x.destinou))]), r.total.qtdSemQuem > 0 && h('p', { class: 'peq erro' }, `Fora da comparação: ${semQuem(r.total)} sem anotação de quem pagou.`)] : avisoReceita(rc), h('p', { class: 'peq leve' }, baseReceita(cfg))),
    NOMES_GRUPO().map(([l, n]) => [n, r.linhas.filter((x) => (x.local || 'nenhum') === l)]).filter(([, x]) => x.length).map(([n, x]) => h('section', { class: 'folha' }, h('h2', {}, n), tabela(['Despesa', 'Valor', 'Cabe a', 'Pagou'], x.map((i) => [sob(i.item.desc, curta(i.data)), reais(i.valor), nome(i.regra, i.valor), !i.pago ? 'a pagar' : i.efetivo === null ? 'sem anotação' : nome(i.efetivo, i.valor)])))),
    (r.peloOutro.p1 !== 0 || r.peloOutro.p2 !== 0) && h('section', { class: 'folha' }, h('h2', {}, 'Despesas individuais que o outro pagou'), r.peloOutro.p1 !== 0 && h('p', {}, `${cfg.nomes.p1} pagou ${reais(r.peloOutro.p1)} de despesas individuais de ${cfg.nomes.p2}.`), r.naFolha.map((o) => h('p', { class: 'peq' }, `Inclui ${o.item.desc}: saúde de ${nomeDono(o.item.dono)}, paga por ${nomeDono(o.item.pagador)}, ${rs(o.valor)} descontados em folha.`)), r.peloOutro.p2 !== 0 && h('p', {}, `${cfg.nomes.p2} pagou ${reais(r.peloOutro.p2)} de despesas individuais de ${cfg.nomes.p1}.`), h('p', { class: 'peq leve' }, 'Não entram na divisão das despesas do casal.')),
    ciclos.length > 0 && h('section', { class: 'folha' }, h('h2', {}, 'Ciclo a ciclo'), tabela(['Ciclo', 'Regra dos locais', 'Pela receita', 'Pago de fato'], ciclos.reverse().map((k) => { const { total: t, receita } = resumo(k.ini); return [`${curta(k.ini)} a ${curta(k.fim)} ${k.fim.slice(0, 4)}`, pct(t.pctRegraPago), receita.pct === null ? 'pendente' : pct(receita.pct), sob(reais(t.base), pct(t.pctEfetivo))]; })), h('p', { class: 'peq leve' }, 'A regra dos locais e o pago de fato consideram só o que já foi pago e tem anotação de quem pagou.'))];
}
function formLocais() {
  const cfg = C.config(S.dados), n1 = txt(temLocais() ? cfg.locais.l1.nome : ''), n2 = txt(temLocais() ? cfg.locais.l2.nome : ''), ordem = { fixa: 0, media: 1, gasto: 2 };
  const todas = Object.entries(S.dados.itens).filter(([, i]) => !i.x && i.dono === 'casal' && ((i.k === 'fixa' && (!i.status || i.status === 'ativa')) || i.k === 'media' || (i.k === 'gasto' && !C.LOCAIS.includes(i.local)))).map(([id, i]) => ({ ...i, id })).sort((a, b) => ordem[a.k] - ordem[b.k] || (a.desc || a.cat).localeCompare(b.desc || b.cat, 'pt-BR'));
  const ops = () => [['', 'A definir'], ['l1', n1.value.trim() || `Local de ${cfg.nomes.p1}`], ['l2', n2.value.trim() || `Local de ${cfg.nomes.p2}`], ['l3', cfg.locais.l3.nome]];
  const linhas = todas.map((i) => ({ i, s: escolhe(i.local || '', ops()) }));
  for (const n of [n1, n2]) n.addEventListener('input', () => { for (const { s } of linhas) ops().forEach(([, t], k) => { s.options[k].textContent = t; }); });
  formulario('Locais das despesas do casal', [h('p', {}, 'Pela regra geral, cada um arca com as despesas de um dos locais. As de outras cidades, de passagem, cabem a quem lançou: o dono do cartão ou da conta, ou quem digitou. As exceções se marcam em cada despesa.'),
    campo(`Local com despesas de ${cfg.nomes.p1}`, n1), campo(`Local com despesas de ${cfg.nomes.p2}`, n2),
    linhas.length > 0 && [h('p', {}, 'A qual local pertence cada uma?'), linhas.map(({ i, s }) => campo(`${i.desc || `Média: ${i.cat}`} (${reais(i.valor)})`, s))]], () => {
    const a = n1.value.trim(), b = n2.value.trim(); if (!a || !b) return 'Escreva o nome dos dois locais.'; if (a.toLowerCase() === b.toLowerCase()) return 'Os dois locais precisam de nomes diferentes.';
    // Relê cada registro na hora de gravar: ele pode ter mudado no outro aparelho com a janela aberta.
    const mudadas = linhas.filter(({ i, s }) => s.value !== (i.local || '')).map(({ i, s }) => [i.id, s.value]).filter(([id]) => S.dados.itens[id] && !S.dados.itens[id].x).map(([id, l]) => ({ ...S.dados.itens[id], id, local: l || null }));
    const atual = S.dados.itens.config, lc = C.config(S.dados).locais;
    grava({ ...atual, id: 'config', k: 'config', locais: { l1: { ...lc.l1, nome: a }, l2: { ...lc.l2, nome: b } } }, ...mudadas); avisa('Locais salvos.');
  });
}
/** Campos que só valem para despesa do casal: local, exceção à regra e, se pedido, quem pagou. */
function camposCasal(i, dono, { quem = false, valor, padraoQuem = '' } = {}) {
  const cfg = C.config(S.dados), local = escolhe(i.local || '', [['', 'A definir'], ...C.LOCAIS.map((l) => [l, cfg.locais[l].nome])]);
  const sup = escolhe(i.suporta ?? '', [['', 'Pela regra do local'], [100, cfg.nomes.p1], [0, cfg.nomes.p2], [50, 'Metade para cada um'], ...([undefined, null, 100, 0, 50].includes(i.suporta) ? [] : [[i.suporta, `${cfg.nomes.p1} com ${i.suporta}%`]])]);
  const q = quem && camposQuem(i, valor, padraoQuem);
  const soCasal = h('div', {}, campo('Local', local), h('details', { open: i.suporta !== undefined && i.suporta !== null }, h('summary', {}, 'Exceção à regra do local'), campo('Quem deve arcar com esta despesa', sup))), no = h('div', { class: 'casal' }, soCasal, q && q.no);
  const ajusta = () => { soCasal.hidden = dono.value !== 'casal'; no.hidden = !q && dono.value !== 'casal'; }; dono.addEventListener('change', ajusta); ajusta();
  return { no, ler: () => {
    if (dono.value !== 'casal') return { local: undefined, suporta: undefined, ...(q ? q.ler() : {}) };
    if (!i.id && quem && temLocais() && !local.value) return { erro: 'Escolha o local desta despesa do casal.' };
    return { local: local.value || null, suporta: sup.value === '' ? null : +sup.value, ...(q ? q.ler() : {}) };
  } };
}
function camposQuem(r, valor, padrao = '') {
  const { nomes } = C.config(S.dados), q = escolhe(r.quem ?? padrao, [['', 'Ainda não sei'], ['p1', nomes.p1], ['p2', nomes.p2], ['dois', 'Os dois, cada um uma parte']]), vp1 = din(r.quem === 'dois' ? r.vp1 : null), cx = campo(`Quanto ${nomes.p1} pagou (R$)`, vp1);
  const ajusta = () => { cx.hidden = q.value !== 'dois'; }; q.addEventListener('change', ajusta); ajusta();
  return { no: h('div', {}, campo('Quem pagou de fato', q), cx), ler: () => {
    if (q.value !== 'dois') return { quem: q.value || null, vp1: undefined };
    const v = lerValor(valor.value), a = lerValor(vp1.value); if (a === null || v === null || (v >= 0 ? a < 0 || a > v : a > 0 || a < v)) return { erro: `A parte de ${nomes.p1} deve ficar entre zero e o valor total.` };
    return { quem: 'dois', vp1: a };
  } };
}

const idDoDia = (data) => `dia_${T.visao === 'nos' ? S.eu : T.visao}_${data}`, diaFechado = (data) => { const r = S.dados.itens[idDoDia(data)]; return !!r && !r.x; };
function fechaDia(data) { grava({ id: idDoDia(data), k: 'dia', dono: T.visao === 'nos' ? S.eu : T.visao, data }); }
/** Dias passados sem nenhum lançamento: diz quais são e deixa resolver ali mesmo. */
function listaFalta(dias, mediaDia) {
  const quem = T.visao === 'nos' ? S.eu : T.visao, um = dias.length === 1;
  const semExtrato = (d) => C.extratosQueFaltam(C.config(S.dados), quem, d);
  const linha = (d) => h('div', { class: 'faltadia' }, h('strong', {}, longa(d)), diaFechado(d) ? h('small', { class: 'leve' }, `Falta só ${nomeDono(quem === 'p1' ? 'p2' : 'p1')} dizer se gastou.`) : [
    semExtrato(d).length > 0 ? h('small', { class: 'leve' }, `Ainda sem extrato desta data: ${semExtrato(d).join(', ')}.`) : null,
    h('div', { class: 'linha' }, h('button', { onclick: () => { fechaDia(d); avisa(`${curta(d)}: dia sem gasto. Para desfazer, toque no dia, no calendário.`); } }, 'Não gastei nada'), h('button', { onclick: () => formGasto({ data: d }) }, 'Lançar gasto'))]);
  return h('div', { class: 'faltam' }, h('p', { class: 'peq' }, um ? `Em ${curta(dias[0])} não há nenhum gasto lançado. Enquanto isso, esse dia conta pela média, ${reais(mediaDia)}.` : `Há ${dias.length} dias já passados sem nenhum gasto lançado. Enquanto isso, cada um conta pela média, ${reais(mediaDia)}.`),
    dias.slice(0, 2).map(linha), dias.length > 2 && h('details', {}, h('summary', {}, dias.length === 3 ? 'Ver o outro dia' : `Ver os outros ${dias.length - 2} dias`), dias.slice(2).map(linha)));
}
function abreDia(data) {
  const hoje = C.hojeLocal(), R = C.calcular(S.dados, { visao: T.visao, dataRef: data, filtro: T.filtro, hoje }), d = comChave(R).calendario.find((x) => x.data === data);
  const fechado = diaFechado(data);
  const gs = R.gastos.filter((g) => g.data === data);
  const dlg = dialogo(longa(data), h('div', {}, h('p', {}, d.concretizado ? `Gasto: ${reais(d.gasto)}. ` : `Previsão: ${reais(d.previsto)}${d.gasto ? `, com ${reais(d.gasto)} já lançados` : ''}. `, `Limite do dia: ${reais(Math.max(0, d.limite))}. `, h('strong', {}, `${SINAL[d.cor][0]} ${SINAL[d.cor][1]}`)),
    gs.map((g) => h('button', { class: `item borda${corDe(g.item)}`, onclick: () => { dlg.close(); formGasto(comId(g.item)); } }, h('span', {}, g.item.desc, sinalDe(g.item), h('small', {}, `${g.item.cat} · ${selo(g.item, g.reg)}`)), h('span', { class: 'num' }, reais(g.parte)))),
    !d.concretizado && d.idas.length > 0 && h('p', { class: 'peq' }, `A previsão inclui ${d.idas.map((i) => `${i.desc.toLowerCase()} (${reais(i.valor)})`).join(' e ')}, pela frequência das últimas idas.`),
    d.contas.length > 0 && h('p', { class: 'grupo' }, 'Contas fixas do dia'), d.contas.map((f) => h('div', { class: 'item' }, h('span', {}, f.item.desc, h('small', {}, f.real !== null ? 'paga' : 'prevista')), h('span', { class: 'num' }, reais(f.parte)))),
    h('div', { class: 'fim' }, h('button', { onclick: () => dlg.close() }, 'Fechar'),
      data <= hoje && (fechado || !d.concretizado) && h('button', { onclick: () => { dlg.close(); if (fechado) apaga(idDoDia(data)); else fechaDia(data); } }, fechado ? 'Reabrir o dia' : gs.length ? 'Fechar o dia' : 'Dia sem gasto'),
      h('button', { class: 'forte', onclick: () => { dlg.close(); formGasto({ data }); } }, 'Lançar gasto'))));
}

/** Recomeço único da classificação. Vem num envio, vale com o mesmo toque dele e dá para desfazer. */
const RECOMECO = 'recomeco_1';
function planoRecomeco(e) {
  const m = e.itens[RECOMECO], a = S.dados.itens[RECOMECO]; if (!m || (a && !a.x)) return null;
  const regras = Object.fromEntries(Object.entries(e.itens).filter(([, r]) => r.k === 'regra' && r.nomes)); return { m, ...C.recomeco({ itens: { ...S.dados.itens, ...regras } }, m) };
}
function aplicaRecomeco(p) {
  for (const x of p.compras) S.dados.itens[x.id] = x.depois;
  for (const { id } of p.regras) S.dados.itens[id] = { k: 'regra', x: true, u: p.m.ate + 1 };
  return { id: RECOMECO, k: 'regra', loja: 'recomeco:1', para: 'feito', ate: p.m.ate, desc: 'Recomeço da classificação', antes: p.compras.map(({ id, antes: { dono, local, suporta, cat, man, quem, vp1 } }) => ({ id, dono, local, suporta, cat, man, quem, vp1 })), regras: p.regras.map(({ id, antes: { u, ...r } }) => ({ ...r, id })) };
}
function desfazRecomeco() {
  const a = S.dados.itens[RECOMECO], meu = ({ id }) => S.dados.itens[id]?.u === a.ate + 1, volta = a.antes.filter(meu), n = volta.length;
  const antes = Object.fromEntries(volta.map((v) => [v.id, { ...S.dados.itens[v.id], ...v }]));
  for (const x of C.corrigidas(antes, lista(S.dados, 'regra'))) Object.assign(antes[x.id], x.novo);
  grava(...Object.values(antes), ...a.regras.filter(meu), { ...a, id: RECOMECO, antes: undefined, regras: undefined }); avisa(`${n} ${n === 1 ? 'compra voltou' : 'compras voltaram'} ao que era.${a.antes.length > n ? ' As que vocês mudaram depois ficaram como estão.' : ''}`, 7000);
}
/** Sinal de classificação das compras de cartão: cor e ícone próprios, diferentes das cores do calendário. */
const deOnde = (g) => `${g.conta ? 'conta de' : 'cartão com'} ${nomeDono(g.portador)}`;
const sinalDe = (g) => (g.dono === 'aberto' ? h('small', { class: 'etq falta-cl' }, '? a classificar') : g.cartao ? h('small', { class: 'etq ja-cl' }, '✓ classificada') : null);
const corDe = (g) => (g.dono === 'aberto' ? ' falta-cl' : g.cartao ? ' ja-cl' : '');
function telaGastos(R) {
  const ab = R.gastos.filter((g) => g.item.dono === 'aberto');
  const porDia = new Map(); for (const g of [...R.gastos].sort((a, b) => (b.data > a.data ? 1 : b.data < a.data ? -1 : b.item.u - a.item.u))) { if (!porDia.has(g.data)) porDia.set(g.data, []); porDia.get(g.data).push(g); }
  return h('section', { class: 'folha' }, h('p', {}, h('button', { onclick: () => vaiPara('classificar') }, 'Classificar compras')), h('h2', {}, `Gastos lançados: ${reais(R.totais.real)}`), ab.length > 0 && h('p', {}, h('small', { class: 'etq falta-cl' }, `? ${ab.length} a classificar: ${reais(ab.reduce((a, g) => a + g.parte, 0))}`), ' Já contam no total; por enquanto, para o dono do cartão ou da conta.'), porDia.size ? [...porDia].map(([d, l]) => [h('div', { class: 'grupo' }, h('span', {}, longa(d)), h('span', { class: 'num' }, reais(l.reduce((a, g) => a + g.parte, 0)))),
    l.map((g) => h('button', { class: `item borda${corDe(g.item)}`, onclick: () => formGasto(comId(g.item)) }, h('span', {}, g.item.desc, sinalDe(g.item), h('small', {}, [g.item.cat, g.item.dono !== 'aberto' && selo(g.item, g.reg), g.item.forma, g.item.portador && deOnde(g.item), g.item.pontual && (g.item.regular ? 'pagamento regular, com previsão própria' : `pontual${g.item.motP ? `: ${g.item.motP}` : ''}`)].filter(Boolean).join(' · '))), h('span', { class: 'num' }, reais(g.parte))))])
    : h('p', { class: 'leve' }, 'Nenhum gasto neste ciclo. Toque em Lançar para registrar o primeiro.'));
}

const avisoPreso = () => [h('p', {}, 'Há registros feitos com a sua senha anterior que a atual não abre. Para lançá-los de novo, descarte os antigos.'), h('button', { onclick: descartaDetalhe }, 'Descartar os antigos')];
function descartaDetalhe() {
  formulario('Descartar os registros antigos?', [h('p', {}, 'Os descontos, dívidas, atrasados e parcelas feitos com a senha anterior serão apagados. A soma dos descontos também sai das contas até você cadastrar de novo. Não dá para desfazer.')], () => {
    for (const [id, r] of Object.entries(S.dados.itens)) if (r.k === 'selado' && !r.x && r.de === S.eu) S.dados.itens[id] = { k: 'selado', x: true, u: Math.max(Date.now(), r.u + 1) };
    S.semDetalhe = 0; reserva(); marcaMudanca(); desenha(); avisa('Registros antigos descartados.');
  }, { rotulo: 'Descartar' });
}
const ESTADOS = [['ativa', 'Ativa'], ['suspensa', 'Suspensa por enquanto'], ['quitada', 'Quitada'], ['encerrada', 'Encerrada']];
function telaContas(R) {
  const bloco = (titulo, k, ocs, total) => {
    const parados = lista(S.dados, k).filter((i) => i.status && i.status !== 'ativa' && (k === 'desconto' || mostraDetalhe(i)) && (T.visao === 'nos' || i.dono === T.visao || i.dono === 'casal'));
    const grupos = new Map(); for (const o of ocs) { const g = o.item.cat || o.item.bloco || titulo; if (!grupos.has(g)) grupos.set(g, []); grupos.get(g).push(o); }
    if (k === 'desconto' && [...ocs.map((o) => o.item), ...parados].some((i) => i.k === 'somadesc' || !mostraDetalhe(i))) return h('section', { class: 'folha' }, h('h2', {}, `Descontos legais: ${reais(total)}`), S.semDetalhe > 0 && T.visao === S.eu && avisoPreso());
    return h('section', { class: 'folha' }, h('div', { class: 'linha' }, h('h2', {}, `${titulo}: ${reais(total)}`)), [...grupos].map(([g, l]) => [h('div', { class: 'grupo' }, h('span', {}, g), h('span', { class: 'num' }, reais(l.reduce((a, o) => a + o.parte, 0)))),
      l.map((o) => h('div', { class: 'par' }, h('button', { class: 'item', onclick: () => (o.item.k === 'amort' ? avisa('Este é um pagamento de dívida individual.', 6000) : formConta(o.item.k, comId(o.item))) }, h('span', {}, o.item.desc, h('small', {}, `${curta(o.data)} · ${selo(o.item, o.reg)}`), mostraDetalhe(o.item) && [o.reg?.obs, o.item.obs].filter(Boolean).map((x) => h('small', {}, x))), h('span', { class: 'num' }, reais(o.parte))),
        o.item.k !== 'amort' && h('button', { class: o.real !== null ? 'pago' : '', onclick: () => formReal(o.item.k, comId(o.item), o) }, o.real !== null ? (k === 'fixa' ? '✓ Paga' : '✓ Real') : (k === 'fixa' ? 'Pagar' : 'Confirmar'))))]),
    !ocs.length && h('p', { class: 'leve' }, 'Nada cadastrado nesta visão.'),
    parados.length > 0 && h('details', {}, h('summary', {}, `Suspensas, quitadas ou encerradas (${parados.length})`), parados.map((i) => h('button', { class: 'item', onclick: () => formConta(k, comId(i)) }, h('span', {}, i.desc, h('small', {}, ESTADOS.find(([v]) => v === i.status)?.[1])), h('span', { class: 'num leve' }, reais(i.valor))))),
    h('p', {}, h('br'), h('button', { onclick: () => formConta(k, {}) }, k === 'receita' ? 'Nova receita' : k === 'desconto' ? 'Novo desconto' : 'Nova conta fixa')));
  };
  const meds = lista(S.dados, 'media').filter((m) => (T.visao === 'nos' || m.dono === T.visao || m.dono === 'casal') && (T.filtro === 'tudo' || (T.filtro === 'casal') === (m.dono === 'casal')));
  const s = (l) => l.reduce((a, o) => a + o.parte, 0);
  return [bloco('Contas fixas', 'fixa', R.fixasF, s(R.fixasF)), bloco('Receitas', 'receita', R.receitas, R.totais.receita), bloco('Descontos em folha', 'desconto', R.descontos, R.totais.descontos), folhaContracheques(), folhaNaFolha(R), folhaRessarc(),
    h('section', { class: 'folha' }, h('h2', {}, 'Médias mensais das variáveis'), h('p', { class: 'peq leve' }, 'São o ponto de partida da previsão. Ciclos encerrados e lançados por inteiro passam a entrar na média sozinhos.'),
      meds.map((m) => h('button', { class: 'item', onclick: () => formMedia(comId(m)) }, h('span', {}, m.cat, h('small', {}, selo(m), m.de && m.de > C.hojeLocal() ? ` · a partir de ${curta(m.de)}` : '')), h('span', { class: 'num' }, reais(m.valor)))), h('p', {}, h('br'), h('button', { onclick: () => formMedia({}) }, 'Nova média')))];
}

/** Dinheiro guardado que serve de limite no próprio cartão. Fica fora do limite diário e da falta prevista. */
function folhaGuardado(sempre) {
  const l = lista(S.dados, 'guardado').filter((r) => r.dono === S.eu); if (!l.length && !sempre) return null;
  const p = l.map((r) => [r, C.posicaoGuardado(r, S.dados)]);
  return h('section', { class: 'folha' }, h('h2', {}, `Reserva disponível: ${reais(p.reduce((t, [, x]) => t + x.livre, 0))}`),
    p.map(([r, x]) => h('button', { class: 'item', onclick: () => formGuardado(comId(r)) }, h('span', {}, r.desc, h('small', {}, `Guardado ${reais(x.guardado)} · usado no cartão ${reais(x.usado)} · posição de ${curta(r.data)} ${r.data.slice(0, 4)}`), x.depois > 0 && h('small', {}, `Já desconta ${reais(x.depois)} em compras lançadas depois dessa data.`), r.obs && h('small', {}, r.obs)), h('span', { class: 'num' }, reais(x.livre)))),
    h('p', { class: 'peq leve' }, 'Não entra no limite diário nem na falta prevista. O que está livre para saque é o mesmo dinheiro que dá limite ao cartão: se sacar, o limite diminui. Só você vê este quadro.'),
    sempre && h('p', {}, h('br'), h('button', { onclick: () => formGuardado({}) }, 'Nova reserva'), ' ', h('button', { onclick: () => formSaldo({}) }, 'Novo saldo em conta')));
}
function formGuardado(r) {
  const desc = txt(r.desc), valor = din(r.valor), usado = din(r.usado), forma = txt(r.forma), data = dt(r.data || C.hojeLocal()), obs = txt(r.obs, { maxlength: 300 });
  formulario(r.id ? 'Atualizar reserva' : 'Nova reserva', [campo('Nome', desc), h('div', { class: 'dois' }, campo('Total guardado (R$)', valor), campo('Já usado no cartão (R$)', usado)), campo('Data desta posição', data), campo('Cartão ligado a ela (opcional)', forma), h('p', { class: 'peq leve' }, 'As compras lançadas nesse cartão depois da data reduzem a parte livre.'), campo('Observação', obs)],
    () => { const v = lerValor(valor.value), u = usado.value.trim() ? lerValor(usado.value) : 0; if (v === null || u === null || !desc.value.trim() || !C.dataValida(data.value)) return 'Preencha o nome, o total guardado e a data.'; grava({ ...r, k: 'guardado', dono: S.eu, desc: desc.value.trim(), valor: v, usado: u, data: data.value, forma: forma.value.trim(), obs: obs.value.trim() }); }, { apagar: r.id && (() => apaga(r.id)) });
}
const dinAberto = {}; // o que ele deixou aberto no quadro do dinheiro continua aberto depois de um toque
/** Quanto dá para gastar por dia com o dinheiro que existe, até a véspera do próximo salário. */
function folhaDinheiro() {
  const x = C.dinheiroAte(S.dados, S.eu, C.hojeLocal()); if (!x) return null;
  const linha = (nome, det, valor, onclick) => h(onclick ? 'button' : 'div', { class: 'item', ...(onclick ? { onclick } : {}) }, h('span', {}, nome, det && h('small', {}, det)), h('span', { class: 'num' }, reais(valor)));
  const abre = (n) => ({ open: !!dinAberto[n], ontoggle: (e) => { dinAberto[n] = e.target.open; } });
  const pos = (r) => `informado em ${curta(r.data)}. Toque para atualizar`, fora = x.contas.filter((c) => c.fora), jur = lista(S.dados, 'atrasado').filter((a) => !a.pago && mostraDetalhe(a) && a.jurosAte && a.jurosAte <= x.fim && a.jurosAte >= C.hojeLocal()).map((a) => [a, C.estimaJuros(a)]).filter(([, j]) => j);
  return h('section', { class: 'folha' }, h('h2', {}, 'Dinheiro até o próximo salário'),
    h('div', { class: 'leve' }, 'Meta por dia, com o dinheiro que existe'), h('div', { class: 'grande num' }, reais(x.meta)),
    h('p', { class: 'peq' }, `De ${curta(x.de)} a ${curta(x.fim)}, ${x.dias === 1 ? '1 dia' : `${x.dias} dias`}.`, x.comecou && x.gastoHoje !== 0 && ` Hoje já foram ${reais(x.gastoHoje)}: ${x.gastoHoje > x.meta ? `${reais(x.gastoHoje - x.meta)} acima da meta.` : `ainda cabem ${reais(x.meta - x.gastoHoje)}.`}`),
    x.total <= 0 && h('div', { class: 'previsao falta espaco' }, h('p', {}, `O dinheiro não cobre o que vence até ${curta(x.fim)}: faltam ${reais(-x.total)}.`)),
    h('p', { class: 'peq leve' }, 'Esta meta olha o dinheiro disponível. O limite do orçamento, logo abaixo, conta o salário inteiro do ciclo. Siga a menor das duas.'),
    h('details', abre('conta'), h('summary', {}, `Ver a conta: ${reais(x.total)}`),
      x.emConta.map(({ r, livre }) => linha(r.desc, pos(r), livre, () => formSaldo(comId(r)))), x.reservas.map(({ r, livre }) => linha(r.desc, `parte livre, ${pos(r)}`, livre, () => formGuardado(comId(r)))),
      x.entradas > 0 && linha('Entradas depois dessa data', '', x.entradas), x.outros > 0 && linha('Outros gastos lançados depois dessa data', '', -x.outros),
      x.contas.filter((c) => !c.fora).map((c) => linha(c.desc, `${c.paga ? 'paga' : c.data < x.de ? 'sem pagamento anotado' : 'vence'}, ${curta(c.data)}. Toque para não contar`, -c.valor, () => contaNoCaixa(c, false))),
      x.cartao.filter((c) => c.falta > 0).map((c) => linha(`${c.r.desc}: o que o limite não cobre`, `livre ${reais(c.livre)}, cobranças automáticas ${reais(c.soma)}`, -c.falta, () => formLimite(comId(c.r)))),
      linha('Disponível', '', x.total)),
    fora.length > 0 && h('details', abre('fora'), h('summary', {}, `Não contei ${reais(fora.reduce((t, c) => t + c.valor, 0))} em ${fora.length === 1 ? '1 conta' : `${fora.length} contas`}`), fora.map((c) => linha(c.desc, `${curta(c.data)}. Toque para contar`, c.valor, () => contaNoCaixa(c, true)))),
    x.cartao.map((c) => h('p', { class: 'peq' }, c.falta > 0 ? `${c.r.desc}: o limite livre já está comprometido com as cobranças automáticas. Não conte com ele.` : `${c.r.desc}: ${reais(c.sobra)} de limite livre, fora desta conta, porque limite é dívida.`)),
    jur.map(([a, j]) => h('p', { class: 'peq' }, `Em ${curta(a.jurosAte)} entram por volta de ${reais(j.juros + j.iof)} em juros e IOF na fatura (${a.desc}). Esse valor também ocupa espaço no cartão.`)));
}
function contaNoCaixa(c, sim) { grava({ ...S.dados.itens[c.id], id: c.id, foraCaixa: !sim }); avisa(sim ? 'Agora entra na conta do dinheiro.' : 'Não entra mais na conta do dinheiro. Continua no orçamento.'); }
function formSaldo(r) {
  const desc = txt(r.desc), valor = din(r.valor), data = dt(C.hojeLocal()), forma = txt(r.forma);
  formulario(r.id ? 'Atualizar saldo' : 'Novo saldo em conta', [campo('Conta', desc), campo('Saldo (R$)', valor), campo('Data do saldo', data), campo('Como aparece na forma de pagamento (opcional)', forma), h('p', { class: 'peq leve' }, 'Informe o saldo do fim do dia, já com os gastos dessa data. Depois, cada gasto lançado diminui o disponível.')],
    () => { const v = lerValor(valor.value); if (v === null || !desc.value.trim() || !C.dataValida(data.value)) return 'Preencha a conta, o saldo e a data.'; grava({ ...r, k: 'saldo', dono: S.eu, desc: desc.value.trim(), valor: v, data: data.value, forma: forma.value.trim() }); }, { apagar: r.id && (() => apaga(r.id)) });
}
function folhaConferir() {
  const l = T.visao === S.eu ? C.aConferir(S.dados).filter(({ g }) => C.donoNaConta(g) === S.eu || g.portador === S.eu || g.dono === 'casal') : []; if (!l.length) return null;
  return h('section', { class: 'folha' }, h('h2', {}, l.length === 1 ? 'Confira esta cobrança' : 'Confira estas cobranças'), l.map(({ id, g, r }) => h('div', { class: 'previsao falta espaco' }, h('p', {}, h('strong', {}, `${g.desc}, ${curta(g.data)}, ${reais(g.valor)}. `), r.alerta), h('button', { onclick: () => grava({ ...S.dados.itens[id], id, visto: true }) }, 'Já conferi'))));
}
/** Limite livre do cartão de crédito, com aviso quando as cobranças automáticas até o fechamento não cabem nele. */
function folhaLimite(sempre) {
  const l = lista(S.dados, 'limite').filter((r) => r.dono === S.eu); if (!l.length && !sempre) return null;
  return h('section', { class: 'folha' }, h('h2', {}, 'Limite do cartão'), l.map((r) => {
    const x = C.posicaoLimite(r, S.dados, C.hojeLocal());
    return h('div', {}, h('button', { class: 'item', onclick: () => formLimite(comId(r)) }, h('span', {}, r.desc, h('small', {}, `Livre em ${curta(r.data)} ${r.data.slice(0, 4)}${r.total ? `, de ${reais(r.total)}` : ''} · fecha em ${curta(r.fecha)}`), x.depois > 0 && h('small', {}, `Já desconta ${reais(x.depois)} em compras lançadas depois dessa data.`), r.obs && h('small', {}, r.obs)), h('span', { class: 'num' }, reais(x.livre))),
      x.vencida ? h('p', { class: 'peq' }, 'A fatura já fechou. Toque no cartão e atualize o limite livre.')
        : x.passa > 0 ? h('div', { class: 'previsao falta espaco' }, h('p', {}, x.soma ? `As cobranças automáticas até ${curta(r.fecha)} somam ${reais(x.soma)}: ${reais(x.passa)} a mais do que o limite livre. Alguma pode ser recusada.` : `O limite foi ultrapassado em ${reais(x.passa)}.`))
        : x.soma > 0 && h('p', { class: 'peq' }, `As cobranças automáticas até ${curta(r.fecha)} somam ${reais(x.soma)} e cabem no limite. Sobram ${reais(x.livre - x.soma)} para outras compras.`),
      !x.vencida && x.previstas.length > 0 && h('details', {}, h('summary', {}, `Ver as ${x.previstas.length} cobranças previstas`), x.previstas.map((p) => h('div', { class: 'item' }, h('span', {}, p.desc, h('small', {}, curta(p.data))), h('span', { class: 'num' }, reais(p.valor))))));
  }), h('p', { class: 'peq leve' }, 'Limite de cartão não é dinheiro seu: não entra no limite diário nem na falta prevista. Só você vê este quadro.'),
    sempre && h('p', {}, h('br'), h('button', { onclick: () => formLimite({}) }, 'Novo cartão')));
}
function formLimite(r) {
  const desc = txt(r.desc), forma = txt(r.forma), total = din(r.total), valor = din(r.valor), data = dt(r.data || C.hojeLocal()), fecha = dt(r.fecha), obs = txt(r.obs, { maxlength: 300 });
  const cob = h('textarea', { value: (r.previstas || []).map((p) => `${p.dia}; ${p.desc}; ${paraCampo(p.valor)}`).join('\n'), placeholder: '3; Internet; 100,00' });
  formulario(r.id ? 'Atualizar cartão' : 'Novo cartão', [campo('Nome', desc), campo('Como aparece na forma de pagamento', forma), h('div', { class: 'dois' }, campo('Limite total (R$)', total), campo('Limite livre (R$)', valor)), h('div', { class: 'dois' }, campo('Data desta posição', data), campo('A fatura fecha em', fecha)), campo('Cobranças automáticas, uma por linha: dia; nome; valor', cob), campo('Observação', obs)], () => {
    const v = lerValor(valor.value), t = total.value.trim() ? lerValor(total.value) : undefined, prev = [];
    if (v === null || t === null || !desc.value.trim() || !forma.value.trim() || !C.dataValida(data.value) || !C.dataValida(fecha.value)) return 'Preencha o nome, a forma de pagamento, o limite livre e as datas.';
    for (const linha of cob.value.split('\n').map((x) => x.trim()).filter(Boolean)) { const [d, n, c] = linha.split(';').map((x) => x.trim()), vc = lerValor(c); if (!(+d >= 1 && +d <= 31 && Number.isInteger(+d)) || !n || vc === null) return `Confira a linha “${linha}”. Use dia; nome; valor.`; prev.push({ dia: +d, desc: n, valor: vc }); }
    grava({ ...r, k: 'limite', dono: S.eu, desc: desc.value.trim(), forma: forma.value.trim(), total: t, valor: v, data: data.value, fecha: fecha.value, previstas: prev, obs: obs.value.trim() });
  }, { apagar: r.id && (() => apaga(r.id)) });
}
function telaDividas() {
  const vejo = (r) => (r.dono === 'casal' && !r.so ? T.visao === 'nos' : mostraDetalhe(r)), outro = S.eu === 'p1' ? 'p2' : 'p1';
  if (T.visao === outro) return h('section', { class: 'folha' }, h('h2', {}, 'Dívidas'), h('p', {}, 'Esta visão não mostra dívidas individuais.'));
  const at = lista(S.dados, 'atrasado').filter(vejo).sort((a, b) => (a.venc || '9') < (b.venc || '9') ? -1 : 1), dv = lista(S.dados, 'divida').filter(vejo).sort((a, b) => b.valor - a.valor);
  const abertos = at.filter((a) => !a.pago), grupos = new Map(); for (const a of at) { const g = a.grupo || 'Outros'; if (!grupos.has(g)) grupos.set(g, []); grupos.get(g).push(a); }
  const viva = dv.filter((d) => !['quitada', 'encerrada'].includes(d.status)), hoje = C.hojeLocal(), saldoDe = (d) => C.corrigeDivida(d, hoje)?.saldo ?? d.valor;
  return h('div', { class: 'grade' }, h('section', { class: 'folha' }, h('h2', {}, `${T.visao === 'nos' ? 'Atrasados do casal' : 'Pagamentos atrasados'}: ${reais(abertos.reduce((s, a) => s + a.valor, 0))}`),
    [...grupos].map(([g, l]) => [h('div', { class: 'grupo' }, h('span', {}, g), h('span', { class: 'num' }, reais(l.filter((a) => !a.pago).reduce((s, a) => s + a.valor, 0)))), l.map((a) => h('button', { class: 'item', onclick: () => formAtrasado(comId(a)) }, h('span', {}, a.desc, h('small', {}, [a.pago ? '✓ pago' : a.venc ? `venceu em ${curta(a.venc)} ${a.venc.slice(0, 4)}` : 'sem data', a.obs].filter(Boolean).join(' · ')), !a.pago && C.estimaJuros(a) && h('small', {}, textoJuros(a))), h('span', { class: 'num' }, reais(a.valor))))]),
    !at.length && h('p', { class: 'leve' }, T.visao === 'nos' ? 'Nenhum atrasado do casal lançado.' : 'Nenhum pagamento atrasado lançado.'), h('p', {}, h('br'), h('button', { onclick: () => formAtrasado({}) }, 'Novo atrasado')), h('p', { class: 'peq leve' }, 'Os atrasados não entram no limite diário.')),
  h('section', { class: 'folha' }, h('h2', {}, `${T.visao === 'nos' ? 'Dívidas do casal' : 'Saldo das dívidas'}: ${reais(viva.reduce((s, d) => s + saldoDe(d), 0))}`), dv.map((d) => h('button', { class: 'item', onclick: () => formDivida(comId(d)) }, h('span', {}, d.desc, h('small', {}, [ESTADOS.find(([v]) => v === d.status)?.[1], d.posicao && 'saldo corrigido, estimativa', d.obs].filter(Boolean).join(' · '))), h('span', { class: 'num' }, reais(saldoDe(d))))),
    S.semDetalhe > 0 && T.visao === S.eu && avisoPreso(),
    !dv.length && h('p', { class: 'leve' }, T.visao === 'nos' ? 'Nenhuma dívida do casal cadastrada.' : 'Nenhuma dívida cadastrada.'), h('p', {}, h('br'), h('button', { onclick: () => formDivida({}) }, 'Nova dívida'))), viva.filter((d) => d.posicao).map(folhaCorrigida), T.visao === S.eu && [folhaLimite(true), folhaGuardado(true)]);
}

/* ---------- ressarcimento de saúde ---------- */
const mesExt = (m) => `${nomeMes[+m.slice(5, 7) - 1]}/${m.slice(0, 4)}`, SIT = { apedir: ['○', 'a pedir'], pedido: ['…', 'pedido'], recebido: ['✓', 'recebido'], negado: ['×', 'negado'] };
let ressTodas = false;
/** Contracheques já lançados: só na visão individual do dono. */
function folhaContracheques() {
  const l = T.visao === S.eu ? C.contracheques(S.dados, S.eu) : []; if (!l.length) return null;
  const linha = (sinal) => (x) => h('div', { class: 'item' }, h('span', {}, x.desc), h('span', { class: 'num' }, `${sinal}${rs(x.valor)}`));
  return h('section', { class: 'folha' }, h('h2', {}, 'Contracheques lançados'), l.map((m) => h('details', {}, h('summary', {}, `${mesExt(m.mes)}: líquido de ${rs(m.liquido)}`), m.receita.map(linha('')), m.desconto.map(linha('− ')))));
}
/** Saúde que já sai na folha: a parte paga pelo outro aparece para os dois; o detalhe das demais, só para o dono da folha. Não muda nenhum total. */
function folhaNaFolha(R) {
  const comum = C.pagoNaFolha(S.dados, R.ciclo).map((o) => [o.item.desc, `saúde de ${nomeDono(o.item.dono)}, paga por ${nomeDono(o.item.pagador)}`, o.valor]);
  const meu = R.descontos.filter((o) => o.item.detalhe && mostraDetalhe(o.item)).flatMap((o) => o.item.detalhe.map((x) => [x.desc, x.obs, x.valor])), l = [...meu, ...comum]; if (!l.length) return null;
  return h('section', { class: 'folha' }, h('h2', {}, `Saúde descontada em folha: ${rs(l.reduce((t, x) => t + x[2], 0))}`), l.map(([a, b, v]) => h('div', { class: 'item' }, h('span', {}, a, h('small', {}, `${b} · descontado em folha`)), h('span', { class: 'num' }, rs(v)))), h('p', { class: 'peq leve' }, 'Só para mostrar quem paga. Este dinheiro já saiu no salário líquido e não é somado de novo.'));
}
/** Nome de uma despesa de saúde: por inteiro para o dono dela ou se for do casal; para o outro, só o tipo. */
const nomeSaude = (d) => (d.de === S.eu || d.de === 'casal' || !d.de ? d.desc : d.tipo);
/** Aviso discreto na última semana do mês: sobra limite e há despesa marcada para pedir. */
function avisoRessarc() {
  const hoje = C.hojeLocal(), mes = hoje.slice(0, 7), l = C.limiteRessarc(S.dados, S.eu, mes);
  if (T.visao !== S.eu || !l.livre || !l.qtdAPedir || C.somaDias(hoje, 7).slice(0, 7) === mes) return null;
  return h('section', { class: 'folha' }, h('p', {}, `Ressarcimento de saúde: em ${mesExt(mes)} ainda cabem ${rs(l.livre)}, e há ${l.qtdAPedir === 1 ? '1 pedido por fazer' : `${l.qtdAPedir} pedidos por fazer`}. `, h('button', { onclick: () => vaiPara('contas') }, 'Ver')));
}
function folhaRessarc() {
  const mes = C.hojeLocal().slice(0, 7), ds = C.despesasSaude(S.dados), com = ds.filter((d) => d.partes.length), sem = ds.filter((d) => !d.partes.length); if (!ds.length) return null;
  const topo = (q) => { const l = C.limiteRessarc(S.dados, q, mes); return h('div', { class: 'ress' }, h('h3', {}, nomeDono(q)),
    l.limite === null ? h('p', {}, 'Limite por mês ainda não informado. ', h('button', { onclick: () => vaiPara('ajustes') }, 'Informar')) : [h('div', { class: 'trilho cheio', role: 'img', 'aria-label': `${rs(l.usado)} usados de ${rs(l.limite)}` }, h('span', { class: 't-real', larg: `${l.limite > 0 ? Math.min(100, (l.usado / l.limite) * 100) : 0}%` })), h('p', {}, h('strong', {}, `Ainda cabem ${rs(l.livre)}`), ` em ${mesExt(mes)}. Usados ${rs(l.usado)} de ${rs(l.limite)}.`)],
    h('p', { class: 'peq leve' }, `Pedido e ainda não recebido: ${rs(l.esperando)}. A pedir: ${rs(l.aPedir)}.`)); };
  const linhaP = (d, p) => h('small', { class: `ress-${p.sit}` }, `${SIT[p.sit][0]} ${SIT[p.sit][1]} por ${nomeDono(p.por)} · ${rs(p.valor)} · ${mesExt(p.mes)}${p.sit === 'recebido' && p.folha && p.por === S.eu ? ` · veio ${rs(p.recebido)} na folha de ${mesExt(p.folha)}` : ''}`);
  const linha = (d) => h('button', { class: 'item', onclick: () => abreRessarc(d.id) }, h('span', {}, nomeSaude(d), h('small', {}, `${curta(d.data)} ${d.data.slice(0, 4)} · ${d.de === 'casal' ? 'gasto do casal' : d.de === 'dep' ? `gasto de ${C.limiteRessarc(S.dados, 'p1', mes).terceiro || 'dependente'}` : d.de ? `gasto de ${nomeDono(d.de)}` : 'de quem é: a definir'}`), d.partes.map((p) => linhaP(d, p))), h('span', { class: 'num' }, rs(d.valor)));
  return h('section', { class: 'folha' }, h('h2', {}, 'Ressarcimento de saúde'), h('div', { class: 'duos' }, topo('p1'), topo('p2')),
    com.length > 0 && [h('h3', {}, 'Com pedido'), com.map(linha)],
    sem.length > 0 && h('details', { open: ressTodas, ontoggle: (e) => { ressTodas = e.target.open; } }, h('summary', {}, `Despesas de saúde sem pedido (${sem.length})`), sem.map(linha)),
    h('p', { class: 'peq leve' }, 'Este quadro é dos dois, para a mesma despesa não ser pedida duas vezes. O valor pedido só conta como receita quando cair na folha.'));
}
const acheDespesa = (id) => C.despesasSaude(S.dados).find((d) => d.id === id);
const textoImpede = (m) => ({ outro: () => `Já pedido por ${nomeDono(m.por)}. Só dá para pedir de novo se aquele pedido for cancelado ou negado.`, dividir: () => 'Esta despesa já tem um pedido. Para pedir o resto em outro mês, informe em Ajustes que o órgão aceita dividir.', despesa: () => `O pedido passa do valor da despesa. Cabem ${rs(m.cabe)}.`, limite: () => `Passa do limite do mês. Cabem ${rs(m.cabe)}. Reduza o valor ou escolha outro mês.` })[m.motivo]();
/** Uma despesa: os pedidos dela e, se couber, um novo. */
function abreRessarc(id) {
  const d = acheDespesa(id); if (!d) return;
  if (!d.partes.length) return formRessarc(id, null);
  const podeMais = d.item && d.resta > 0 && (!d.ativas.length || C.limiteRessarc(S.dados, d.por, C.hojeLocal().slice(0, 7)).divide === true);
  const dlg = dialogo(nomeSaude(d), h('div', {}, h('p', {}, `${rs(d.valor)}, em ${curta(d.data)} ${d.data.slice(0, 4)}.`), d.por && h('p', {}, h('strong', {}, `Já marcado para ${nomeDono(d.por)}.`), ` ${nomeDono(d.por === 'p1' ? 'p2' : 'p1')} não pode pedir esta despesa.`),
    d.partes.map((p) => h('button', { class: 'item', onclick: () => { dlg.close(); formRessarc(id, p); } }, h('span', {}, `${SIT[p.sit][0]} ${SIT[p.sit][1]} por ${nomeDono(p.por)}`, h('small', {}, `Mês do pedido: ${mesExt(p.mes)}${p.pedido ? ` · pedido em ${curta(p.pedido)}` : ''}. Toque para atualizar`)), h('span', { class: 'num' }, rs(p.valor)))),
    h('div', { class: 'fim' }, h('button', { onclick: () => dlg.close() }, 'Fechar'), podeMais && h('button', { class: 'forte', onclick: () => { dlg.close(); formRessarc(id, null); } }, d.ativas.length ? 'Pedir o resto' : 'Pedir de novo'))));
}
function formRessarc(id, p0) {
  const d = acheDespesa(id), hoje = C.hojeLocal(), p = p0 || { por: d.por || S.eu, mes: hoje.slice(0, 7), sit: 'apedir' }, livre = C.limiteRessarc(S.dados, p.por, p.mes).livre;
  const por = escolhe(p.por, [['p1', nomeDono('p1')], ['p2', nomeDono('p2')]]), sit = escolhe(p.sit, C.SITUACOES_RESS.map((s) => [s, SIT[s][1][0].toUpperCase() + SIT[s][1].slice(1)])), mes = h('input', { type: 'month', value: p.mes }), valor = din(p.valor ?? Math.min(d.resta, livre || d.resta)), ped = dt(p.pedido);
  const lim = C.limiteRessarc(S.dados, p.por, p.mes), outra = lim.terceiro, de = d.de && !outra ? null : escolhe(d.de || '', [['', 'Escolha'], ['p1', nomeDono('p1')], ['p2', nomeDono('p2')], ...(outra ? [['dep', outra]] : []), ['casal', 'Do casal']]);
  const rec = din(p.recebido), quando = dt(p.receita ? S.dados.itens[p.receita]?.data : p.folha ? `${p.folha}-01` : ''), folha = h('input', { type: 'month', value: p.folha || '' }), como = escolhe(p.sit === 'recebido' ? (p.receita ? 'nova' : 'ja') : '', [['', 'Escolha'], ['ja', 'Já está dentro de uma receita lançada'], ['nova', 'Ainda não está: lançar como receita']]);
  quando.addEventListener('change', () => { if (!folha.value && quando.value) folha.value = quando.value.slice(0, 7); });
  const cPed = campo('Data do pedido', ped), cRec = h('div', {}, h('div', { class: 'dois' }, campo('Valor recebido (R$)', rec), campo('Dia em que caiu', quando), campo('Folha de', folha)), campo('Este crédito no painel', como), h('p', { class: 'peq leve' }, 'Se a folha já foi lançada com este valor dentro, escolha a primeira opção, para não somar duas vezes.'));
  const ve = () => { cPed.hidden = sit.value === 'apedir'; cRec.hidden = sit.value !== 'recebido'; if (sit.value === 'pedido' && !ped.value) ped.value = hoje; }; sit.addEventListener('change', ve); ve();
  const iguais = p0 ? [] : C.saudeParecidas(d, C.despesasSaude(S.dados)), presa = iguais.some((o) => o.ativas.length), certeza = h('input', { type: 'checkbox' });
  formulario(p0 ? 'Atualizar pedido' : 'Pedir ressarcimento', [h('p', {}, `${nomeSaude(d)}: ${rs(d.valor)}, em ${curta(d.data)} ${d.data.slice(0, 4)}.`),
    iguais.length > 0 && h('div', { class: 'previsao falta espaco' }, h('p', {}, h('strong', {}, 'Pode ser a mesma despesa lançada duas vezes.')), iguais.map((o) => h('p', { class: 'peq' }, `${nomeSaude(o)}, ${rs(o.valor)}, em ${curta(o.data)}${o.por ? `, já marcada para ${nomeDono(o.por)}` : ''}.`)), h('label', { class: 'marca' }, certeza, 'Conferi: são despesas diferentes')),
    de && campo('De quem é o gasto', de), campo('Quem pede', por), campo('Situação', sit), h('div', { class: 'dois' }, campo('Valor do pedido (R$)', valor), campo('Mês do limite', mes)), cPed, cRec], () => {
    const v = lerValor(valor.value), at = acheDespesa(id); if (!at) return 'Esta despesa não está mais no painel.';
    if (!v || v < 0) return 'Confira o valor do pedido.'; if (!/^\d{4}-\d{2}$/.test(mes.value)) return 'Escolha o mês do limite.'; if (de && !de.value) return 'Diga de quem é o gasto.'; if (de?.value === 'dep' && lim.terceiroPor && por.value !== lim.terceiroPor) return `As despesas de ${lim.terceiro}, por enquanto, só ${nomeDono(lim.terceiroPor)} pode pedir.`; if (iguais.length && !certeza.checked) return presa ? 'Uma despesa parecida já foi marcada. Confira e marque a caixa se forem diferentes.' : 'Confira se não é a mesma despesa e marque a caixa.';
    const nova = { id: p.id || novoId(), por: por.value, mes: mes.value, valor: v, sit: sit.value }, guardaRec = S.dados.itens[p.receita];
    if (nova.sit !== 'apedir') { if (!C.dataValida(ped.value) || ped.value > hoje) return 'Confira a data do pedido.'; nova.pedido = ped.value; }
    const m = C.impedeRessarc(S.dados, at, nova); if (m) return textoImpede(m);
    const junto = [];
    if (nova.sit === 'recebido') {
      const r = lerValor(rec.value); if (!r || r < 0) return 'Confira o valor recebido.'; if (!C.dataValida(quando.value) || quando.value > hoje) return 'Confira o dia em que o valor caiu.'; if (!/^\d{4}-\d{2}$/.test(folha.value)) return 'Escolha a folha.'; if (!como.value) return 'Diga se este crédito já está em uma receita lançada.';
      nova.recebido = r; nova.folha = folha.value;
      if (como.value === 'nova') { nova.receita = p.receita || `ressrec_${nova.id}`; junto.push({ ...(guardaRec && !guardaRec.x ? guardaRec : {}), id: nova.receita, k: 'receita', dono: nova.por, desc: 'Crédito em folha (ressarcimento)', valor: r, data: quando.value, cat: 'Indenizatória', status: 'ativa' }); }
    }
    if (p.receita && !nova.receita && guardaRec && !guardaRec.x) junto.push({ id: p.receita, k: 'receita', x: true });
    const partes = at.partes.some((x) => x.id === nova.id) ? at.partes.map((x) => (x.id === nova.id ? nova : x)) : [...at.partes, nova];
    grava({ id: `ress_${id}`, k: 'ressarc', de: de ? de.value : at.de, valor: at.valor, data: at.data, partes }, ...junto); avisa('Pedido salvo.');
  }, { apagar: p0 && (() => { const at = acheDespesa(id), resto = at.partes.filter((x) => x.id !== p0.id), r = S.dados.itens[p0.receita]; grava(resto.length ? { ...S.dados.itens[`ress_${id}`], id: `ress_${id}`, partes: resto } : { id: `ress_${id}`, k: 'ressarc', x: true }, ...(r && !r.x ? [{ id: p0.receita, k: 'receita', x: true }] : [])); avisa('Pedido cancelado.'); }) });
}
function folhaAjusteRessarc() {
  const c = S.dados.itens.ressconf && !S.dados.itens.ressconf.x ? S.dados.itens.ressconf : { limites: {}, divide: {} }, op = [['', 'Ainda não sei'], ['s', 'Sim'], ['n', 'Não']], linha = (q) => { const v = din(c.limites?.[q] ?? null), dv = escolhe(c.divide?.[q] === true ? 's' : c.divide?.[q] === false ? 'n' : '', op); return { q, v, dv, no: h('div', { class: 'dois' }, campo(`Limite por mês, ${nomeDono(q)} (R$)`, v), campo('Aceita dividir um gasto em meses?', dv)) }; }, ls = ['p1', 'p2'].map(linha), erro = h('p', { class: 'erro', role: 'alert' });
  return h('section', { class: 'folha' }, h('h2', {}, 'Ressarcimento de saúde'), h('form', { novalidate: true, onsubmit: (ev) => { ev.preventDefault(); const limites = {}, divide = {}; for (const l of ls) { const x = l.v.value.trim() ? lerValor(l.v.value) : null; if (l.v.value.trim() && (x === null || x < 0)) { erro.textContent = 'Confira os limites.'; return; } limites[l.q] = x; divide[l.q] = l.dv.value === '' ? null : l.dv.value === 's'; } grava({ ...c, id: 'ressconf', k: 'ressconf', limites, divide }); avisa('Limites salvos.'); } }, ls.map((l) => l.no), erro, h('button', { class: 'forte' }, 'Salvar limites')));
}

/* ---------- formulários ---------- */
const txt = (v = '', p = {}) => h('input', { type: 'text', value: v, maxlength: 120, ...p });
const din = (v) => h('input', { type: 'text', inputmode: 'decimal', value: paraCampo(v), placeholder: '0,00' });
const dt = (v) => h('input', { type: 'date', value: v || '' });
function catCampo(v) { const id = `cats${Math.random()}`; const i = txt(v, { list: id }); return { i, no: [campo('Categoria', i), h('datalist', { id }, categorias().map((c) => h('option', { value: c })))] }; }
const donoPadrao = () => (T.filtro === 'casal' ? 'casal' : T.visao === 'nos' ? S.eu : T.visao);

/** Compra que mistura coisas (mercado, casa, pessoal): separa em partes, cada uma com valor, categoria e dono. */
function formDividir(g) {
  const partes = [], cx = h('div'), res = h('p', { role: 'status' });
  const conta = () => { const s = partes.reduce((a, p) => a + (lerValor(p.v.value) || 0), 0), r = g.valor - s; res.textContent = `Fica na compra original: ${reais(r)}, em ${g.cat}, ${rotuloPara(paraDe(g)).toLowerCase() === 'a classificar' ? 'a classificar' : rotuloPara(paraDe(g))}.`; };
  const mais = () => { const v = din(null), c = catCampo(''), d = txt(''), para = escolhe(paraDe(g), [['', 'A classificar'], ...opPara()]); v.addEventListener('input', conta); partes.push({ v, c: c.i, d, para });
    cx.append(h('div', { class: 'revisa' }, h('strong', {}, `Parte ${partes.length}`), h('div', { class: 'dois' }, campo('Valor (R$)', v), campo('O que é (opcional)', d)), c.no, campo('De quem é', para))); conta(); };
  mais();
  formulario('Dividir em partes', [h('p', {}, `${g.desc}, ${curta(g.data)}: ${reais(g.valor)}. Separe o que tem outro destino; o resto continua na compra original.`), cx, h('p', {}, h('button', { type: 'button', onclick: mais }, 'Mais uma parte')), res], () => {
    const l = partes.filter((p) => p.v.value.trim()); if (!l.length) return 'Preencha o valor de uma parte.';
    if (l.some((p) => !lerValor(p.v.value))) return 'Confira os valores. Exemplo: 45,90';
    const regs = C.divide(g, l.map((p) => { const [dono, local] = p.para.value.split('|'); return { valor: lerValor(p.v.value), desc: p.d.value.trim() ? `${g.desc}: ${p.d.value.trim()}` : g.desc, cat: p.c.value.trim() || g.cat, dono: dono || 'aberto', local: dono === 'casal' ? local || null : undefined, suporta: dono === 'casal' ? g.suporta : undefined, sug: undefined, man: dono ? true : undefined }; }));
    if (!regs) return 'A soma das partes precisa ser menor que o valor da compra.';
    grava(...regs); avisa(`Compra dividida em ${regs.length} partes.`);
  }, { rotulo: 'Dividir' });
}
/** Apagar uma parte devolve o valor à compra original; apagar a original leva as partes junto. */
function apagaGasto(g) {
  const mae = g.parte && S.dados.itens[g.parte], filhas = Object.entries(S.dados.itens).filter(([, x]) => x.k === 'gasto' && !x.x && x.parte === g.id);
  if (mae && !mae.x) { grava({ id: g.id, k: 'gasto', x: true }, { ...mae, id: g.parte, valor: mae.valor + g.valor, ...(mae.quem === 'dois' ? { quem: null, vp1: undefined } : {}) }); avisa('A parte voltou para a compra original.'); return; }
  if (filhas.length) { grava(...[g.id, ...filhas.map(([id]) => id)].map((id) => ({ id, k: 'gasto', x: true }))); avisa('Compra e partes apagadas.'); return; }
  apaga(g.id);
}
function formGasto(g) {
  const data = dt(g.data || C.hojeLocal()), valor = din(g.valor), desc = txt(g.desc), dono = escolhe(g.dono || donoPadrao(), opDonosGasto()), pontual = h('input', { type: 'checkbox', checked: !!g.pontual }), forma = txt(g.forma, { placeholder: 'cartão, Pix, dinheiro…' }), cat = catCampo(g.cat || ''), cc = camposCasal(g, dono, { quem: true, valor, padraoQuem: g.id ? '' : S.eu }), ress = h('input', { type: 'checkbox', checked: !!g.ress }), ressNo = h('label', { class: 'marca' }, ress, 'Já foi ressarcido: a despesa é de um, o outro pagou e recebeu de volta'), veRess = () => { ressNo.hidden = !['p1', 'p2'].includes(dono.value); };
  dono.addEventListener('change', veRess); veRess();
  desc.addEventListener('change', () => { if (!cat.i.value && desc.value) cat.i.value = C.regraDeNome(lista(S.dados, 'regra'), desc.value, { forma: forma.value, portador: g.portador || S.eu })?.cat || sugerirCategoria(desc.value, lista(S.dados, 'gasto')); });
  const diz = C.avaliaPontual(lista(S.dados, 'gasto'), lista(S.dados, 'media').map((m) => m.cat)), porque = h('p', { class: 'peq leve' }); let motivo = g.pontual ? g.motP : null, tocou = !!g.id;
  const avalia = () => { if (!tocou) { motivo = diz({ desc: desc.value, cat: cat.i.value.trim() || 'Outros', valor: lerValor(valor.value) || 0, data: C.dataValida(data.value) ? data.value : C.hojeLocal() }); if (!valor.value || !desc.value.trim()) motivo = null; pontual.checked = !!motivo; } porque.textContent = pontual.checked && motivo ? `Parece pontual: ${motivo}. Desmarque se não for.` : ''; };
  for (const c of [valor, desc, cat.i, data]) c.addEventListener('change', avalia); pontual.addEventListener('change', () => { tocou = true; if (!pontual.checked) motivo = null; avalia(); }); avalia();
  const tipos = categorias().filter((c) => c !== 'Outros'), c0 = g.cede, ce1 = escolhe(Array.isArray(c0) ? c0[0] || '-' : '', [['', 'Automático: primeiro o que ele substituiu'], ...tipos.map((c) => [c, c]), ['-', 'Não remanejar']]), ce2 = escolhe(c0?.[1] || '', [['', 'Nenhum outro'], ...tipos.map((c) => [c, c])]), ce2no = campo('E também de', ce2), ceno = h('div', {}, campo('No remanejamento, sai de', ce1), ce2no);
  const veCede = () => { ceno.hidden = !pontual.checked || !!g.regular; ce2no.hidden = ['', '-'].includes(ce1.value); }; for (const c of [pontual, ce1, valor, desc, cat.i, data]) c.addEventListener('change', veCede); veCede();
  const lerCede = () => (!pontual.checked || !ce1.value ? undefined : ce1.value === '-' ? [] : [...new Set([ce1.value, ce2.value].filter(Boolean))]);
  const fg = formulario(g.id ? 'Editar gasto' : 'Novo gasto', [h('div', { class: 'dois' }, campo('Valor (R$)', valor), campo('Data', data)), campo('Onde ou o quê', desc), campo('De quem é a despesa', dono), cc.no, ressNo, cat.no, campo('Forma de pagamento (opcional)', forma), h('label', { class: 'marca' }, pontual, g.regular ? 'Pagamento regular com previsão própria: não entra na média das variáveis' : 'Compra pontual: não entra na média dos próximos meses'), porque, ceno, g.id && h('p', {}, h('button', { type: 'button', onclick: () => { fg.close(); formDividir(g); } }, 'Dividir em partes'), g.cat === 'Saúde' && [' ', h('button', { type: 'button', onclick: () => { fg.close(); abreRessarc(g.id); } }, 'Ressarcimento')]), g.id && (g.parte || g.tot !== undefined) && h('p', { class: 'peq leve' }, g.parte ? 'É parte de uma compra dividida. Se excluir, o valor volta para a original.' : `Compra dividida; o total era ${reais(g.tot)}. Se excluir, as partes saem junto.`)], () => {
    const v = lerValor(valor.value); if (!v) return 'Confira o valor. Exemplo: 45,90'; if (!C.dataValida(data.value)) return 'Escolha a data.'; if (data.value > C.hojeLocal()) return 'A data está no futuro. Lance no dia em que gastar.'; if (!desc.value.trim()) return 'Escreva onde ou o que foi.';
    const x = cc.ler(); if (x.erro) return x.erro;
    grava(C.comNome({ ...g, ...x, k: 'gasto', pontual: pontual.checked || undefined, motP: pontual.checked && motivo ? motivo : undefined, cede: lerCede(), pm: tocou && pontual.checked !== !!g.pontual ? true : g.pm, ress: (ress.checked && !ressNo.hidden) || undefined, por: g.por || S.eu, man: dono.value === 'aberto' && !g.man ? undefined : true, data: data.value, valor: v, desc: desc.value.trim(), dono: dono.value, cat: cat.i.value.trim() || 'Outros', forma: forma.value.trim() }, lista(S.dados, 'regra'))); avisa(g.id ? 'Gasto salvo.' : 'Gasto lançado.');
    const para = paraDe({ dono: dono.value, local: x.local }); if (g.id && para && para !== paraDe(g)) setTimeout(() => S && perguntaSimilares([{ ...g, desc: desc.value.trim() }], para, (ids) => { classifica([...ids].map((id) => [id, para])); avisa(`${ids.size} ${ids.size === 1 ? 'compra parecida classificada' : 'compras parecidas classificadas'}.`); }), 0);
  }, { apagar: g.id && (() => apagaGasto(g)) });
  if (!g.id) valor.focus();
}
function formConta(k, c) {
  const nomeK = { fixa: 'conta fixa', receita: 'receita', desconto: 'desconto em folha' }[k];
  const desc = txt(c.desc), valor = din(c.valor), dia = h('input', { type: 'number', inputmode: 'numeric', min: 1, max: 31, value: c.dia || '' }), data = dt(c.data), dono = escolhe(c.dono || donoPadrao(), k === 'fixa' ? opDonos() : c.so ? [[c.dono, nomeDono(c.dono)]] : opDonos().slice(1).map(([v]) => [v, nomeDono(v)])), st = escolhe(c.status || 'ativa', ESTADOS), grupo = txt(k === 'desconto' ? c.bloco : c.cat), transf = h('input', { type: 'checkbox', checked: !!c.transf }), parcela = h('input', { type: 'checkbox', checked: C.ehParcela({ ...c, k }) }), cc = k === 'fixa' ? camposCasal(c, dono) : null;
  const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'], repete = escolhe(Number.isInteger(c.semana) ? String(c.semana) : '', [['', 'Todo mês'], ...SEMANA.map((d, n) => [String(n), `Toda semana: ${d}`])]), cDia = campo('Dia do mês', dia), util = h('input', { type: 'checkbox', checked: !!c.util }), cUtil = h('label', { class: 'marca' }, util, 'Se cair em fim de semana ou feriado, passa para o dia útil seguinte'), vai = () => { cDia.hidden = repete.value !== ''; cUtil.hidden = k !== 'fixa' || repete.value !== ''; }; repete.addEventListener('change', vai); vai();
  // Enquanto a pessoa não mexe na caixa, ela acompanha o grupo e a descrição: uma parcela nunca é gravada como conta comum sem aviso.
  let tocou = typeof c.parcela === 'boolean'; parcela.addEventListener('change', () => { tocou = true; });
  if (k === 'fixa') for (const e of [desc, grupo, dono, transf]) for (const t of ['input', 'change']) e.addEventListener(t, () => { if (!tocou) parcela.checked = C.ehParcela({ k, dono: dono.value, transf: transf.checked, cat: grupo.value, desc: desc.value }); });
  formulario(`${c.id ? 'Editar' : 'Incluir'} ${nomeK}`, [campo('Descrição', desc), h('div', { class: 'dois' }, campo(k === 'fixa' ? 'Valor de cada vez (R$)' : 'Valor mensal (R$)', valor), cDia), k === 'fixa' && campo('Repete', repete), cUtil, campo('De quem é', dono), cc && cc.no, campo('Grupo', grupo), campo('Situação', st), campo('Data única (só se não se repete todo mês)', data), k === 'fixa' && h('label', { class: 'marca' }, transf, 'É dinheiro que uma pessoa do casal passa para a outra. No conjunto, não conta como despesa.'), k === 'fixa' && h('label', { class: 'marca' }, parcela, 'É parcela de dívida individual.')], () => {
    const v = lerValor(valor.value), d = dia.value === '' ? null : +dia.value; if (!desc.value.trim()) return 'Escreva a descrição.'; if (v === null) return 'Confira o valor.'; if (d !== null && !(Number.isInteger(d) && d >= 1 && d <= 31)) return 'O dia vai de 1 a 31.';
    if (k === 'fixa' && parcela.checked && (dono.value !== S.eu || transf.checked)) return dono.value === S.eu ? 'Uma parcela de dívida não pode ser também repasse entre vocês.' : 'Parcela de dívida individual só a própria pessoa cadastra. O cadastro precisa ser feito com a senha dela.';
    if (k === 'fixa' && c.so && !parcela.checked) { delete c.so; for (const [id, p] of Object.entries(S.dados.itens)) if (p.k === 'pago' && p.conta === c.id && p.so) { const { so, ...x } = p; S.dados.itens[id] = { ...x, u: Math.max(Date.now(), p.u + 1) }; } }
    grava({ ...c, por: c.por || S.eu, ...(cc ? cc.ler() : {}), ...(k === 'fixa' ? { parcela: tocou ? parcela.checked : undefined } : {}), k, desc: desc.value.trim(), valor: v, dia: repete.value === '' ? d : null, util: (k === 'fixa' && repete.value === '' && util.checked) || undefined, semana: k === 'fixa' && repete.value !== '' ? +repete.value : undefined, data: repete.value === '' ? data.value || null : null, dono: dono.value, status: st.value, ...(k === 'fixa' ? { transf: transf.checked && dono.value !== 'casal' } : {}), [k === 'desconto' ? 'bloco' : 'cat']: grupo.value.trim() });
  }, { apagar: c.id && (() => apaga(c.id)) });
}
function formReal(k, c, o) {
  const valor = din(o.real ?? o.item.valor), regra = C.pctRegra(c, C.config(S.dados)), definido = c.suporta != null || C.LOCAIS.includes(c.local);
  const q = k === 'fixa' && c.dono === 'casal' ? camposQuem(o.reg || {}, valor, o.reg || !definido ? '' : regra === 100 ? 'p1' : regra === 0 ? 'p2' : '') : null;
  formulario(k === 'fixa' ? `Pagar: ${c.desc}` : `Valor real: ${c.desc}`, [h('p', { class: 'leve' }, `Previsto em ${curta(o.data)}: ${reais(c.valor)}. O valor informado aqui vale só para este mês.`), campo('Valor de verdade (R$)', valor), q && q.no], () => {
    const v = lerValor(valor.value); if (v === null) return 'Confira o valor.'; const x = q ? q.ler() : c.pagador ? { quem: c.pagador } : {}; if (x.erro) return x.erro; grava({ ...x, id: `pago_${c.id}_${o.chave}`, k: 'pago', conta: c.id, mes: o.chave, valor: v });
  }, { rotulo: k === 'fixa' ? 'Marcar como paga' : 'Confirmar', apagar: o.real !== null && (() => apaga(`pago_${c.id}_${o.chave}`)) });
}
function formMedia(m) {
  const cat = catCampo(m.cat || ''), valor = din(m.valor), dono = escolhe(m.dono || donoPadrao(), opDonos()), cc = camposCasal(m, dono);
  formulario(m.id ? 'Editar média' : 'Nova média', [cat.no, campo('Média por mês (R$)', valor), campo('De quem é', dono), cc.no], () => { const v = lerValor(valor.value); if (v === null || !cat.i.value.trim()) return 'Preencha a categoria e o valor.'; grava({ ...m, por: m.por || S.eu, ...cc.ler(), k: 'media', cat: cat.i.value.trim(), valor: v, dono: dono.value, meses: m.meses || 1 }); }, { apagar: m.id && (() => apaga(m.id)) });
}
/** Dívida e atrasado são de quem cadastra, trancados com a senha dele, ou do casal, visíveis aos dois. */
const donoDivida = (d) => escolhe(d.id ? (d.dono === 'casal' ? 'casal' : S.eu) : T.visao === 'nos' ? 'casal' : S.eu, [[S.eu, `Individual: ${nomeDono(S.eu)}`], ['casal', 'Do casal']]);
const comDono = (d, dono) => { const { so, ...x } = d; return { ...x, dono }; };
function formAtrasado(a) {
  const desc = txt(a.desc), grupo = txt(a.grupo), valor = din(a.valor), venc = dt(a.venc), obs = txt(a.obs), pago = h('input', { type: 'checkbox', checked: !!a.pago }), dono = donoDivida(a);
  formulario(a.id ? 'Editar atrasado' : 'Novo atrasado', [campo('Descrição', desc), campo('De quem é', dono), campo('Credor ou grupo', grupo), h('div', { class: 'dois' }, campo('Valor (R$)', valor), campo('Venceu em', venc)), campo('Observação', obs), h('label', { class: 'marca' }, pago, 'Já foi pago')], () => { const v = lerValor(valor.value); if (v === null || !desc.value.trim()) return 'Preencha a descrição e o valor.'; grava({ ...comDono(a, dono.value), k: 'atrasado', desc: desc.value.trim(), grupo: grupo.value.trim(), valor: v, venc: venc.value || null, obs: obs.value.trim(), pago: pago.checked }); }, { apagar: a.id && (() => apaga(a.id)) });
}
/** Dívida acompanhada por posição do credor, índice mensal e pagamentos. É a mesma dívida da lista, não outra. */
function folhaCorrigida(d) {
  const x = C.corrigeDivida(d, C.hojeLocal()), r = comId(d), nome = d.indice || 'índice', mes = (m) => `${m.slice(5)}/${m.slice(0, 4)}`, cheia = (s) => s.split('-').reverse().join('/');
  const linha = (a, det, v) => h('div', { class: 'item' }, h('span', {}, a, det && h('small', {}, det)), h('span', { class: 'num' }, reais(v)));
  return h('section', { class: 'folha' }, h('h2', {}, `${d.desc}: ${reais(x.saldo)}`),
    h('p', { class: 'peq leve' }, x.mes ? `Estimativa corrigida pelo ${nome} de ${mes(x.mes)}, sem juros nem multa. Vale o valor que o credor informar.` : `Sem correção: falta o ${nome} do mês da posição.`),
    linha('Posição do credor', cheia(d.posicao), d.valor), (d.titulos || []).length > 0 && h('details', {}, h('summary', {}, `Ver os ${d.titulos.length} títulos dessa posição`), d.titulos.map((t) => linha(`Vencimento ${cheia(t.venc)}`, '', t.valor))),
    linha(`Correção pelo ${nome}`, x.mes ? `${((x.fator - 1) * 100).toFixed(2).replace('.', ',')}% desde a posição` : '', x.correcao),
    x.pagos.map((p) => h('button', { class: 'item', onclick: () => formPagoDivida(r, p) }, h('span', {}, 'Pagamento', h('small', {}, cheia(p.data))), h('span', { class: 'num' }, reais(-p.valor)))),
    linha('Saldo estimado', '', x.saldo), x.atrasada && h('p', { class: 'peq' }, `O último ${nome} cadastrado é de ${mes(x.mes)}. Acrescente o do mês para atualizar.`),
    h('p', {}, h('br'), h('button', { onclick: () => formPagoDivida(r) }, 'Pagamento'), ' ', h('button', { onclick: () => formPosicao(r) }, 'Nova posição'), ' ', h('button', { onclick: () => formIndice(r) }, 'Índice do mês')),
    h('p', { class: 'peq leve' }, 'Não entra nas metas nem no limite diário. O pagamento anotado aqui só diminui a dívida; para contar no orçamento, lance também o gasto.'));
}
function formPagoDivida(d, p) {
  const valor = din(p?.valor), data = dt(p?.data || C.hojeLocal()), sem = (d.pagos || []).filter((x) => !p || x.data !== p.data || x.valor !== p.valor);
  formulario(p ? 'Editar pagamento' : 'Pagamento da dívida', [campo('Valor pago (R$)', valor), campo('Data', data)], () => { const v = lerValor(valor.value); if (!(v > 0) || !C.dataValida(data.value)) return 'Preencha o valor e a data.'; if (data.value <= d.posicao) return 'Este pagamento é anterior à posição do credor, que já deve trazê-lo descontado.'; if (data.value > C.hojeLocal()) return 'A data ainda não chegou.'; grava({ ...d, pagos: [...sem, { data: data.value, valor: v }] }); }, { apagar: p && (() => grava({ ...d, pagos: sem })) });
}
function formPosicao(d) {
  const valor = din(), data = dt(C.hojeLocal());
  formulario('Nova posição do credor', [campo('Saldo informado (R$)', valor), campo('Data da posição', data), h('p', { class: 'peq leve' }, 'Ela substitui a anterior. Os pagamentos feitos até essa data deixam de ser descontados, porque o saldo novo já os considera.')], () => { const v = lerValor(valor.value); if (!(v > 0) || !C.dataValida(data.value)) return 'Preencha o saldo e a data.'; grava({ ...d, valor: v, posicao: data.value, titulos: [] }); });
}
function formIndice(d) {
  const mes = h('input', { type: 'month', value: C.hojeLocal().slice(0, 7) }), valor = din(d.indices?.find((i) => i.mes === C.hojeLocal().slice(0, 7))?.valor);
  formulario(`${d.indice || 'Índice'} do mês`, [campo('Mês (aaaa-mm)', mes), campo('Valor do índice', valor)], () => { const v = lerValor(valor.value), m = mes.value.trim(); if (!(v > 0) || !/^\d{4}-(0[1-9]|1[0-2])$/.test(m)) return 'Preencha o mês e o valor.'; grava({ ...d, indices: [...(d.indices || []).filter((i) => i.mes !== m), { mes: m, valor: v }] }); });
}
function formDivida(d) {
  const desc = txt(d.desc), valor = din(d.valor), st = escolhe(d.status || 'ativa', ESTADOS), obs = txt(d.obs, { maxlength: 300 }), dono = donoDivida(d);
  formulario(d.id ? 'Editar dívida' : 'Nova dívida', [campo('Credor', desc), campo('De quem é', dono), campo('Saldo devedor (R$)', valor), campo('Situação', st), campo('Observação', obs)], () => { const v = lerValor(valor.value); if (v === null || !desc.value.trim()) return 'Preencha o credor e o saldo.'; grava({ ...comDono(d, dono.value), k: 'divida', desc: desc.value.trim(), valor: v, status: st.value, obs: obs.value.trim() }); }, { apagar: d.id && (() => apaga(d.id)) });
}

/* ---------- lançar ---------- */
function abreLancar() {
  const hoje = C.hojeLocal();
  const arq = h('input', { type: 'file', accept: 'image/*,application/pdf,.csv,.txt,.ofx,.xml,.json,application/json', onchange: async () => {
    const f = arq.files[0]; if (!f) return; const est = d.querySelector('.lendo'); est.textContent = 'Lendo…';
    try {
      if (/\.json$/i.test(f.name) || f.type === 'application/json') { // arquivo preparado para o painel: segue para Importar dados
        const novo = lerArquivoDados(await f.text()); if (!d.open || !S) return; d.close(); importar(novo); return;
      }
      const t = await textoDoArquivo(f, { avisa: (m) => { est.textContent = m; }, pedirSenha: pedeSenhaPdf });
      if (!d.open || !S) return;
      const r = interpretar(t, { hoje }); d.close();
      if (r.anulados) avisa(`${r.anulados} ${r.anulados > 1 ? 'débitos estornados' : 'débito estornado'} no mesmo dia: não entram como gasto nem como receita.`);
      revisar(r.itens, r.itens.length > 1 ? (r.tipo === 'extrato' ? 'Confira o extrato' : 'Confira a fatura') : r.itens.length ? 'Confira antes de lançar' : 'Não achei valores', t);
    } catch (e) { est.textContent = e?.message === 'formato' ? 'Esse formato não é lido. Use foto, PDF, texto, CSV, OFX ou XML.' : 'Não consegui ler esse arquivo. Você pode lançar digitando.'; arq.value = ''; }
  } });
  const d = dialogo('Lançar', h('div', {}, h('p', {}, h('button', { class: 'forte', larg: '100%', onclick: () => { d.close(); formGasto({}); } }, 'Digitar um gasto')),
    h('p', {}, h('button', { larg: '100%', onclick: () => { d.close(); T.visao = 'nos'; T.filtro = 'tudo'; T.ref = hojeOuInicio(); vaiPara('contas'); } }, 'Registrar pagamento de conta fixa')),
    h('p', {}, h('button', { larg: '100%', onclick: () => { d.close(); colarLista(); } }, 'Colar uma lista')),
    campo('Foto, nota, fatura ou conta', arq), h('p', { class: 'lendo', role: 'status' }), h('p', { class: 'peq leve' }, 'A leitura acontece neste aparelho. O documento não é enviado nem guardado.'),
    h('div', { class: 'fim' }, h('button', { onclick: () => d.close() }, 'Fechar'))));
}
function pedeSenhaPdf(errou) {
  return new Promise((ok) => { const i = h('input', { type: 'password', autocomplete: 'off' }); let v = null; const f = h('form', { onsubmit: (ev) => { ev.preventDefault(); v = i.value; d.close(); } }, h('p', {}, errou ? 'Essa senha não abriu o PDF.' : 'Este PDF tem senha. Em faturas, costuma ser parte do CPF. Ela não é guardada.'), campo('Senha do PDF', i), h('div', { class: 'fim' }, h('button', { type: 'button', onclick: () => d.close() }, 'Cancelar'), h('button', { class: 'forte' }, 'Abrir'))); const d = dialogo('PDF protegido', f, { aoFechar: () => ok(v) }); });
}
function colarLista() {
  const a = h('textarea', { placeholder: '22/12; Mercado; 180,50; Alimentação' });
  formulario('Colar uma lista', [h('p', { class: 'leve' }, 'Uma compra por linha: data; descrição; valor; categoria. A categoria é opcional. Também aceita linhas copiadas de uma fatura.'), campo('Lançamentos', a)], () => {
    const ciclo = C.cicloEm(C.config(S.dados), S.eu, T.ref), r = C.lerLista(a.value, { dono: donoPadrao(), ciclo, hoje: C.hojeLocal() });
    const itens = r.gastos.length ? r.gastos.map((g) => ({ ...g, marcar: true, cat: g.cat === 'Outros' ? null : g.cat })) : interpretar(a.value, { hoje: C.hojeLocal() }).itens;
    if (!itens.length) return 'Não reconheci nenhuma linha. Siga o exemplo.';
    setTimeout(() => revisar(itens, 'Confira antes de lançar', null, r.gastos.length ? r.erros : []));
  }, { rotulo: 'Continuar' });
}
function revisar(itens, titulo, texto, erros = []) {
  itens = itens.map((i) => C.comNome(i, lista(S.dados, 'regra')));
  const jaTem = lista(S.dados, 'gasto'), hoje = C.hojeLocal(), donoG = escolhe(itens.length > 1 ? 'aberto' : donoPadrao(), opDonosGasto()), regrasNome = lista(S.dados, 'regra'), regras = new Map(regrasNome.filter((x) => !x.nomes).map((x) => [x.loja, x.para])), nomeP2 = C.config(S.dados).nomes.p2.toLowerCase(), banco = !itens.some((i) => i.conta) && /picpay/i.test(texto || '') && !/unicred/i.test(texto) ? 'PicPay' : '', forma = txt(itens.some((i) => i.conta) ? 'Conta' : banco, { placeholder: 'cartão, Pix…' }), ini = C.cicloEm(C.config(S.dados), S.eu, hoje).ini;
  const antigas = itens.filter((i) => i.data < ini).length, passa = dt(''), locOps = C.LOCAIS.map((l) => [l, nomeLocal(l)]), localG = escolhe('', [['', 'Escolha'], ...locOps]), quemG = escolhe(itens.some((i) => i.portador) ? '' : S.eu, [['', itens.some((i) => i.portador) ? 'O dono de cada cartão' : 'Ainda não sei'], ['p1', nomeDono('p1')], ['p2', nomeDono('p2')]]);
  const daConta = itens.some((i) => i.conta), nomes = Object.values(C.config(S.dados).nomes).map((x) => x.toLowerCase().split(' ')[0]), proprio = (i) => i.conta && nomes.some((x) => x.length > 2 && i.desc.toLowerCase().split(/\s+/).includes(x));
  const vistos = C.cruza(jaTem, itens), diz = C.avaliaPontual([...jaTem, ...itens.filter((i, n) => i.marcar && !vistos.has(n)).map((i) => ({ ...i, cat: i.cat || C.regraDeNome(regrasNome, i.desc)?.cat || sugerirCategoria(i.desc, jaTem) }))], lista(S.dados, 'media').map((m) => m.cat));
  const linhas = itens.map((i, n) => {
    const visto = vistos.get(n), rep = visto?.certeza, duv = visto && !rep ? visto.g : null, motivo = proprio(i) ? 'Transferência entre vocês ou entre contas da mesma pessoa.' : i.motivo;
    const fixa = !rep && itens.length > 1 && (C.pareceFixa(S.dados, i) || (/^iof trans/i.test(i.desc) && itens.map((x) => Math.abs(Math.round(x.valor * 0.035) - i.valor) <= 1 && C.pareceFixa(S.dados, x)).find(Boolean))), titular = i.portador ? (i.portador.toLowerCase().includes(nomeP2) ? 'p2' : 'p1') : S.eu, rn = C.regraDeNome(regrasNome, i.desc, { forma: banco, portador: titular }), [rDono, rLocal] = ((rn ? rn.define && rn.para : regras.get(C.chaveLoja(i.desc))) || '').split('|');
    const m = h('input', { type: 'checkbox', checked: i.marcar && !visto && !fixa && !motivo }), desc = txt(i.desc), valor = din(i.valor), data = dt(i.data), dono = escolhe(rDono || '', [['', 'Como acima'], ...opDonosGasto()]), cat = catCampo(i.cat || rn?.cat || sugerirCategoria(i.desc, jaTem)), local = escolhe(rLocal || '', [['', 'Como acima'], ...locOps]), portador = i.portador || i.conta ? titular : undefined;
    const mp = i.pontual ? null : diz({ ...i, cat: cat.i.value || 'Outros' }), pt = h('input', { type: 'checkbox', checked: !!(i.pontual || mp) });
    return { m, i, semLocal: !!rn?.define, portador, pt, mp, veio: `${rDono || ''}|${rLocal || ''}`, desc, valor, data, dono, local, cat: cat.i, no: h('div', { class: 'revisa' }, h('label', { class: 'marca' }, m, h('span', {}, h('strong', {}, `${i.desc}: ${reais(i.valor)}`), rep && h('small', { class: 'erro' }, ' Já lançado.'), duv && h('small', { class: 'erro' }, ` Pode ser a mesma compra já lançada em ${curta(duv.orig || duv.data)}: ${duv.desc}${duv.forma ? `, ${duv.forma}` : ''}. Marque só se for outra.`), motivo && !visto && h('small', { class: 'leve' }, ` ${motivo}`), fixa && h('small', { class: 'erro' }, ` Parece a conta fixa “${fixa.desc}”.`), rDono && !rn && h('small', { class: 'leve' }, ` ${rotuloPara(regras.get(C.chaveLoja(i.desc)))}, como da outra vez.`), mp && !visto && h('small', { class: 'leve' }, ` Pontual: ${mp}.`), rn && !visto && h('small', { class: 'leve' }, ` Sua regra ${rn.define ? 'define' : 'sugere'} ${rn.para === 'titular' ? 'individual, de quem é o cartão ou a conta' : rotuloPara(rn.para)}.`), i.data < ini && h('small', { class: 'leve' }, ` ${curta(i.data)}, antes do ciclo atual.`))), h('details', { open: itens.length === 1 }, h('summary', {}, `${curta(i.data)} · ajustar`), h('br'), h('div', { class: 'dois' }, campo('Valor (R$)', valor), campo('Data', data)), campo('Descrição', desc), cat.no, campo('De quem é', dono), campo('Local, se for do casal', local), h('label', { class: 'marca' }, pt, 'Pontual: não entra na média'))) };
  });
  // a regra de um cartão só vale depois de saber qual é o cartão; não mexe em linha que a pessoa já escolheu
  forma.addEventListener('change', () => { for (const l of linhas) { const r = C.regraDeNome(regrasNome.filter((x) => x.forma && x.define), l.i.desc, { forma: forma.value, portador: l.portador || S.eu }); if (r && !l.dono.value) { const [d, lc] = r.para.split('|'); l.dono.value = d; l.local.value = lc || ''; l.veio = `${d}|${lc || ''}`; l.semLocal = true; } } });
  if (!linhas.length) { const d = dialogo(titulo, h('div', {}, h('p', {}, 'O documento foi lido, mas nenhum valor ficou claro. Lance digitando.'), texto && h('details', {}, h('summary', {}, 'Ver o texto lido'), h('p', { class: 'peq' }, texto.slice(0, 3000))), h('div', { class: 'fim' }, h('button', { onclick: () => d.close() }, 'Fechar'), h('button', { class: 'forte', onclick: () => { d.close(); formGasto({}); } }, 'Digitar')))); return; }
  formulario(titulo, [h('p', {}, itens.length === 1 ? 'Li este valor. Corrija se preciso.' : `Li ${itens.length} linhas. Desmarque o que não for gasto do dia a dia, como contas fixas, para não contar em dobro.`), itens.length > 1 && vistos.size > 0 && h('p', {}, h('strong', {}, 'Período já lançado em parte. '), (() => { const c = [...vistos.values()].filter((v) => v.certeza).length, d = vistos.size - c; return `${c === itens.length ? 'Todas as linhas já estão no painel. ' : c ? `${c} ${c === 1 ? 'linha já está' : 'linhas já estão'} no painel e ${c === 1 ? 'veio desmarcada' : 'vieram desmarcadas'}. ` : ''}${d ? `${d} ${d === 1 ? 'pode ser repetida: confira o aviso nela' : 'podem ser repetidas: confira o aviso em cada uma'}.` : ''}`; })()), erros.length > 0 && h('p', { class: 'erro' }, `${erros.length} linha(s) não reconhecida(s): ${erros.map((e) => e.linha).join(', ')}.`),
    campo('De quem são', donoG), h('div', { class: 'dois' }, campo('Local, se for do casal', localG), campo('Quem pagou', quemG)), campo('Forma de pagamento (opcional)', forma), antigas > 0 && [campo(`${antigas} ${antigas === 1 ? 'compra é' : 'compras são'} de antes de ${curta(ini)}. Para contar no ciclo atual (parcelas, por exemplo), escolha a data`, passa), h('p', { class: 'peq leve' }, 'Sem escolher, elas ficam na data original e não pesam no limite de agora.')], linhas.map((l) => l.no)], () => {
    const novos = [];
    for (const l of linhas) { if (!l.m.checked) continue; const v = lerValor(l.valor.value); if (!v || !C.dataValida(l.data.value) || !l.desc.value.trim()) return `Confira a linha “${l.desc.value || 'sem descrição'}”.`; if (l.data.value > hoje) return `A data de “${l.desc.value}” está no futuro.`; if (passa.value > hoje) return 'A data escolhida para as compras antigas está no futuro.'; const dn = l.dono.value || donoG.value, lc = l.local.value || localG.value; if (dn === 'casal' && temLocais() && !lc && !(l.semLocal && l.dono.value)) return `Escolha o local de “${l.desc.value}”, que é despesa do casal.`; novos.push({ ...(dn === 'casal' ? { local: lc || null } : {}), quem: quemG.value || l.portador || null, portador: l.portador, por: S.eu, man: dn !== 'aberto' && (itens.length === 1 || (l.dono.value && `${l.dono.value}|${l.local.value}` !== l.veio)) ? true : undefined, cartao: itens.length > 1 || undefined, conta: l.i.conta, pontual: l.pt.checked || undefined, motP: l.pt.checked && l.mp ? l.mp : undefined, pm: l.pt.checked !== !!(l.i.pontual || l.mp) ? true : undefined, k: 'gasto', data: passa.value && l.data.value < ini ? passa.value : l.data.value, orig: passa.value && l.data.value < ini ? l.data.value : undefined, valor: v, desc: l.desc.value.trim(), dono: dn, cat: l.cat.value.trim() || 'Outros', forma: forma.value.trim() }); }
    if (!novos.length) return 'Marque pelo menos uma linha.'; if (itens.length > 1) for (const p of new Set(linhas.map((l) => l.portador || S.eu))) { const cb = C.avancaCobertura(C.config(S.dados), p, forma.value, itens.map((i) => i.data).filter((d) => d <= hoje).sort().pop() || ''); if (cb) grava({ ...S.dados.itens.config, id: 'config', coberto: cb }); }
    grava(...novos); avisa(`${novos.length} ${novos.length === 1 ? 'gasto lançado' : 'gastos lançados'}.`);
  }, { rotulo: 'Lançar marcados' });
}

/* ---------- ajustes ---------- */
function baixar(nome, texto) { const u = URL.createObjectURL(new Blob([texto], { type: 'application/json' })), a = h('a', { href: u, download: nome }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 10000); }
async function copia(t, ok) { try { await navigator.clipboard.writeText(t); avisa(ok); } catch { dialogo('Copie o texto', h('div', {}, h('textarea', { value: t, readonly: true }), h('p', { class: 'peq leve' }, 'Selecione tudo e copie. Toque fora ou em Esc para sair.'), h('form', { method: 'dialog' }, h('button', {}, 'Fechar')))); } }

function telaAjustes() {
  const cfg = C.config(S.dados);
  const n1 = txt(cfg.nomes.p1), n2 = txt(cfg.nomes.p2), num = (v, min, max) => h('input', { type: 'number', inputmode: 'numeric', value: v, min, max }), i1 = num(cfg.inicios.p1, 1, 28), i2 = num(cfg.inicios.p2, 1, 28), ic = num(cfg.inicios.nos, 1, 28), dv = num(cfg.divisaoP1, 0, 100), tol = num(cfg.tolerancia, 0, 50), rb = escolhe(cfg.rendaBase, [['liquida', 'Líquida, depois dos descontos em folha'], ['bruta', 'Bruta']]), rr = h('input', { type: 'checkbox', checked: !!cfg.rendaRepasse }), e1 = h('p', { class: 'erro', role: 'alert' });
  const marca = (v) => h('input', { type: 'checkbox', checked: !!v }), u1 = marca(cfg.diaUtil?.p1), u2 = marca(cfg.diaUtil?.p2), uc = marca(cfg.diaUtil?.nos), rec = marca(cfg.recesso?.p1), linhaUtil = (m, t) => h('label', { class: 'marca' }, m, t);
  const acessos = S.acessos.map((a) => S.dados.itens[`acesso_${a.id}`]?.pessoa).filter(Boolean);
  const outro = S.eu === 'p1' ? 'p2' : 'p1';
  return h('div', { class: 'grade' }, h('div', {},
    h('section', { class: 'folha' }, h('h2', {}, 'Pessoas e ciclos'), h('form', { novalidate: true, onsubmit: (ev) => { ev.preventDefault(); const dias = [i1, i2, ic].map((x) => +x.value); if (!dias.every((d) => Number.isInteger(d) && d >= 1 && d <= 28)) { e1.textContent = 'O ciclo pode começar do dia 1 ao 28.'; return; } const p = +dv.value, t = +tol.value; if (dv.value === '' || p < 0 || p > 100 || tol.value === '' || t < 0 || t > 50) { e1.textContent = 'Confira os percentuais.'; return; }
      grava({ ...S.dados.itens.config, id: 'config', k: 'config', nomes: { p1: n1.value.trim() || 'Pessoa 1', p2: n2.value.trim() || 'Pessoa 2' }, inicios: { p1: dias[0], p2: dias[1], nos: dias[2] }, diaUtil: { p1: u1.checked, p2: u2.checked, nos: uc.checked }, recesso: { p1: rec.checked, nos: rec.checked }, divisaoP1: p, tolerancia: t, rendaBase: rb.value, rendaRepasse: rr.checked }); avisa('Ajustes salvos.'); } },
    h('div', { class: 'dois' }, campo('Primeira pessoa', n1), campo('Segunda pessoa', n2), campo('Dia em que o ciclo dela começa', i1), campo('Dia em que o ciclo dela começa', i2)), campo('Dia em que começa o ciclo conjunto', ic), h('p', { class: 'peq' }, 'Se o dia cair em fim de semana ou feriado, começar no dia útil seguinte:'), linhaUtil(u1, cfg.nomes.p1), linhaUtil(u2, cfg.nomes.p2), linhaUtil(uc, 'Conjunto'), linhaUtil(rec, `Em dezembro, ${cfg.nomes.p1} e o conjunto começam no último dia útil antes do recesso judiciário (20/12)`), h('p', { class: 'peq leve' }, 'Contam os feriados nacionais, o Carnaval e Corpus Christi, calculados sozinhos a cada ano. Para mudar só um mês, use “Início diferente em um ciclo”.'), campo(`Despesas do casal sem local definido: parte de ${cfg.nomes.p1} (%)`, dv), campo('Margem para contar como empate (%)', tol), campo('Receita usada para dividir as despesas do casal', rb), h('label', { class: 'marca' }, rr, 'Nessa divisão, contar o repasse mensal como receita de quem recebe'), e1, h('button', { class: 'forte' }, 'Salvar'))),
    h('section', { class: 'folha' }, h('h2', {}, 'Senhas'), h('p', {}, acessos.length > 1 ? 'Cada um já tem a própria senha.' : `Só ${nomeDono(S.eu)} tem senha por enquanto.`), h('div', { class: 'linha' }, h('button', { onclick: () => formSenhaOutro(outro) }, acessos.includes(outro) ? `Refazer a senha de ${nomeDono(outro)}` : `Criar a senha de ${nomeDono(outro)}`), h('button', { onclick: formMinhaSenha }, 'Trocar a minha senha'), h('button', { onclick: () => tranca('Trancado.') }, 'Trancar agora')), S.presos.length > 0 && h('p', {}, h('br'), h('button', { class: 'forte', onclick: formPresos }, 'Recuperar lançamentos presos à senha anterior')), h('p', { class: 'peq leve' }, h('br'), 'Os descontos em folha e as dívidas individuais de cada pessoa abrem só com a senha dela. Nas outras visões entram a soma dos descontos e as parcelas de dívida já pagas.'), h('p', { class: 'peq leve' }, 'Não existe “esqueci a senha”. Se um esquecer, o outro entra e cria uma nova para ele; só os descontos em folha e as dívidas individuais de quem esqueceu precisam ser cadastrados de novo.'))),
  h('div', {}, h('section', { class: 'folha' }, h('h2', {}, 'Início diferente em um ciclo'), h('p', {}, 'Para o mês em que o ciclo começou antes ou depois do dia de sempre. Os outros meses não mudam.'),
    listaExcecoes(cfg).map((x) => h('div', { class: 'par' }, h('div', { class: 'item' }, h('span', {}, `Começa em ${longa(x.data)}`, h('small', {}, `${x.quem} · pela regra, seria ${curta(x.regra)}`))), h('button', { 'aria-label': `Voltar ao padrão: ${x.quem}, ${curta(x.data)}`, onclick: () => { gravaExcecao([x.q], x.mes, null); avisa('Voltou ao dia de sempre.'); } }, 'Tirar'))), h('p', {}, h('br'), h('button', { onclick: formExcecao }, 'Definir outro início'))),
    folhaAjusteRessarc(),
    h('section', { class: 'folha' }, h('h2', {}, 'Locais das despesas do casal'), h('p', {}, temLocais() ? `${cfg.locais.l1.nome}: cabe a ${cfg.nomes.p1}. ${cfg.locais.l2.nome}: cabe a ${cfg.nomes.p2}. ${cfg.locais.l3.nome}: cabe a quem lançou.` : 'Ainda não definidos.'), h('button', { onclick: formLocais }, 'Definir locais')), onde && h('section', { class: 'folha' }, h('h2', {}, 'Usar no iPhone'), h('p', {}, 'Abra o link pessoal no Safari, toque em Compartilhar e em Adicionar à Tela de Início. O link serve para os dois; cada um entra com a própria senha.'), h('button', { onclick: () => copia(linkPessoal(onde), 'Link copiado.') }, 'Copiar o link pessoal')),
    onde && folhaCodigo(),
    h('section', { class: 'folha' }, h('h2', {}, 'Arquivos'), h('div', { class: 'linha' }, h('button', { onclick: () => importar() }, 'Importar dados'), h('button', { onclick: async () => baixar(`cofre-${C.hojeLocal()}.json`, await montar(S)) }, 'Baixar cópia com senha'), h('button', { onclick: exportarAberto }, 'Baixar cópia aberta')))));
}
const nomeCiclo = (q) => (q === 'nos' ? 'Conjunto' : nomeDono(q));
/** Exceções em vigor, da mais recente para a mais antiga. */
function listaExcecoes(cfg) {
  const base = { ...C.config(S.dados), ...Object.fromEntries(['inicios', 'diaUtil', 'recesso'].filter((c) => cfg[c]).map((c) => [c, cfg[c]])) };
  return ['p1', 'p2', 'nos'].flatMap((q) => Object.entries(cfg.excecoes?.[q] || {}).filter(([, d]) => d).map(([mes, data]) => ({ q, quem: nomeCiclo(q), mes, data, regra: C.inicioRegra(base, q, mes) }))).filter((x) => x.data !== x.regra).sort((a, b) => (a.data < b.data ? 1 : -1));
}
function gravaExcecao(quais, mes, data) {
  const c = S.dados.itens.config, excecoes = { ...c.excecoes };
  for (const q of quais) { excecoes[q] = { ...excecoes[q] }; if (data) excecoes[q][mes] = data; else delete excecoes[q][mes]; }
  grava({ ...c, id: 'config', excecoes }); T.ref = hojeOuInicio(); desenha();
}
function formExcecao() {
  const cfg = C.config(S.dados), hoje = C.hojeLocal(), igual = cfg.inicios.nos === cfg.inicios[S.eu];
  const quem = escolhe(igual ? `${S.eu}+nos` : S.eu, [...(igual ? [[`${S.eu}+nos`, `${nomeDono(S.eu)} e conjunto`]] : []), ['p1', nomeDono('p1')], ['p2', nomeDono('p2')], ['nos', 'Conjunto']]), qual = h('select'), dia = dt(''), res = h('p', { role: 'status' });
  const q0 = () => quem.value.split('+')[0], regra = (n) => { let r = C.cicloDe(cfg.inicios[q0()], hoje); for (let i = 0; i < Math.abs(n); i++) r = C.cicloDe(cfg.inicios[q0()], n > 0 ? C.somaDias(r.fim, 1) : C.somaDias(r.ini, -1)); return r; };
  const padrao = (r) => C.inicioRegra(cfg, q0(), r.ini.slice(0, 7));
  const com = (r) => ({ ...cfg, excecoes: { ...cfg.excecoes, [q0()]: { ...cfg.excecoes?.[q0()], [r.ini.slice(0, 7)]: dia.value } } });
  const mostra = () => { const r = regra(+qual.value); if (!C.dataValida(dia.value) || Math.abs(C.difDias(r.ini, dia.value)) > C.MAX_DESVIO) { res.textContent = `Escolha uma data de ${curta(C.somaDias(r.ini, -C.MAX_DESVIO))} a ${curta(C.somaDias(r.ini, C.MAX_DESVIO))}.`; return false; }
    const c = C.cicloEm(com(r), q0(), dia.value), a = C.cicloEm(com(r), q0(), C.somaDias(dia.value, -1)); res.textContent = `O ciclo vai de ${curta(c.ini)} a ${curta(c.fim)} (${c.n} dias). O anterior termina em ${curta(a.fim)}.`; return true; };
  const troca = () => { const v = qual.value || '0'; qual.replaceChildren(...[-1, 0, 1, 2].map((n) => { const r = regra(n); return h('option', { value: n, selected: String(n) === v }, `${n === 0 ? 'Atual: ' : ''}${curta(padrao(r))} a ${curta(C.somaDias(padrao(regra(n + 1)), -1))}`); })); data(); };
  const data = () => { dia.value = C.cicloEm(cfg, q0(), regra(+qual.value).fim).ini; mostra(); };
  quem.addEventListener('change', troca); qual.addEventListener('change', data); dia.addEventListener('change', mostra); troca();
  formulario('Outro início de ciclo', [campo('Ciclo de quem', quem), campo('Qual ciclo, pela regra', qual), campo('Começa em', dia), res, h('p', { class: 'peq leve' }, 'Receitas, descontos e contas do mês continuam contando uma vez só. As compras seguem a data de cada uma.')], () => {
    if (!mostra()) return 'Confira a data.'; const r = regra(+qual.value); gravaExcecao(quem.value.split('+'), r.ini.slice(0, 7), dia.value === padrao(r) ? null : dia.value); avisa('Início do ciclo salvo.');
  });
}
function formPresos() {
  const i = h('input', { type: 'password', autocomplete: 'off' });
  formulario('Recuperar lançamentos', [h('p', {}, 'Este aparelho guardou lançamentos que não chegaram à planilha antes de a senha mudar. Digite a senha que você usava antes.'), campo('Senha anterior', i)], async () => {
    const abertos = [];
    for (const [k, t] of S.presos) { let v = null; try { v = await K.abrirComSenha(K.lerCofre(t), i.value); } catch { /* cópia ilegível: fica onde está */ } if (v) abertos.push([k, t, v.priv ? (await R.desselar(v.dados, S.eu, v.priv, new Map())).dados : v.dados]); }
    if (!abertos.length) return 'Essa senha não abriu os lançamentos guardados.';
    for (const [k, t, d] of abertos) {
      for (const [id, reg] of Object.entries(d.itens)) if (!['acesso', 'escrita', 'config', 'caixa', 'selado', 'somadesc', 'amort'].includes(reg.k)) { const at = S.dados.itens[id]; S.dados = K.juntar(S.dados, { itens: { [id]: at?.k === 'selado' && at.de === S.eu && reg.u >= at.u ? { ...reg, u: reg.u + 1 } : reg } }); }
      S.lidas.push([k, t]); S.presos = S.presos.filter(([x]) => x !== k);
    }
    if (S.semDetalhe) S.semDetalhe = Object.values(S.dados.itens).filter((r) => r.k === 'selado' && !r.x && r.de === S.eu).length;
    reserva(); marcaMudanca(); desenha(); avisa('Lançamentos recuperados.');
  }, { rotulo: 'Recuperar' });
}
function formSenhaOutro(p) {
  const cs = camposSenha();
  const refaz = S.acessos.some((a) => S.dados.itens[`acesso_${a.id}`]?.pessoa === p);
  formulario(`Senha de ${nomeDono(p)}`, [h('p', {}, `Passe o aparelho para ${nomeDono(p)} digitar a senha.`), refaz && h('p', { class: 'erro' }, `Atenção: os descontos e as dívidas individuais de ${nomeDono(p)} só abrem com a senha atual. Criando outra por aqui, eles se perdem; ficam só a soma dos descontos e as amortizações pagas. O resto continua igual.`), cs.nos], async () => {
    const r = cs.ler(); if (r.erro) return r.erro; if (!S.priv || (onde && S.acessos.length === 1 && chaveAntiga(S.dados))) return 'Falta concluir uma atualização de segurança. Toque em Trancar agora, entre de novo com internet e repita.'; const novo = await K.novoAcesso(S.bruta, r.senha, K.VOLTAS, K.novaChave()), velhos = Object.entries(S.dados.itens).filter(([id, i]) => id.startsWith('acesso_') && !i.x && i.pessoa === p).map(([id]) => id.slice(7));
    S.dados.itens[`acesso_${novo.id}`] = { k: 'acesso', pessoa: p, u: Date.now() }; S.mudou++; await sincroniza((l) => [...l.filter((a) => !velhos.includes(a.id)), novo]); avisa('Senha criada.'); desenha();
  }, { rotulo: 'Criar senha' });
}
function formMinhaSenha() {
  const at = h('input', { type: 'password', autocomplete: 'current-password' }), cs = camposSenha(), refaz = h('input', { type: 'checkbox' });
  formulario('Trocar a minha senha', [campo('Senha atual', at), cs.nos, h('label', { class: 'marca' }, refaz, h('span', {}, 'Alguém pode ter descoberto a senha antiga: refazer também a chave do cofre. ', h('small', { class: 'leve' }, `${nomeDono(S.eu === 'p1' ? 'p2' : 'p1')} terá de criar a senha de novo e de cadastrar outra vez os próprios descontos e dívidas individuais. As versões antigas guardadas na planilha continuam abrindo com a senha antiga.`)))], async () => {
    const r = cs.ler(); if (r.erro) return r.erro; const meu = S.acessos.filter((a) => a.id === S.acesso); if (!(await K.abrirComSenha({ acessos: meu, dados: await K.fecharDados(S.bruta, { itens: {} }) }, at.value))) return 'A senha atual não confere.';
    if (!refaz.checked) { const novo = await K.novoAcesso(S.bruta, r.senha, K.VOLTAS, S.priv), velho = S.acesso; S.dados.itens[`acesso_${novo.id}`] = { k: 'acesso', pessoa: S.eu, u: Date.now() }; S.mudou++; await sincroniza((l) => [...l.filter((a) => a.id !== velho), novo]); S.acesso = novo.id; avisa('Senha trocada.'); return; }
    await sincroniza(); // traz o que o outro lançou antes de mudar a chave
    const s0 = S, velha = escrita(), nova = novaEscrita(), bruta = K.novaChave(), priv = K.novaChave(), novo = await K.novoAcesso(bruta, r.senha, K.VOLTAS, priv), selos = new Map();
    if (s0.semDetalhe) return 'Há registros que a sua senha atual não abre. Refazer o cofre os apagaria; troque só a senha.';
    let dados;
    for (let i = 0; ; i++) {
      const rem = onde ? await lerNuvem(onde) : null;
      if (rem && i > 0) { // a resposta anterior pode ter se perdido depois de gravada
        const jaFoi = await K.abrirCofre(bruta, K.lerCofre(rem.texto).dados).catch(() => null);
        if (jaFoi) { dados = (await R.desselar(jaFoi, s0.eu, priv, selos)).dados; guarda(COPIA, rem.texto); guarda(PENDENTE, null); break; }
      }
      if (rem) s0.dados = K.juntar(s0.dados, (await abrir(s0, K.lerCofre(rem.texto).dados)).dados);
      dados = structuredClone(s0.dados);
      for (const id of Object.keys(dados.itens)) if (/^acesso_/.test(id)) dados.itens[id] = { k: dados.itens[id].k, x: true, u: Date.now() };
      dados.itens[`acesso_${novo.id}`] = { k: 'acesso', pessoa: s0.eu, u: Date.now() };
      dados.itens.escrita = nova;
      if (dados.itens.caixa) dados.itens.caixa = { k: 'caixa', x: true, u: Date.now() }; // chave antiga pode ter sido vista: exige novo código de envio
      dados = R.prepara(dados, s0.eu);
      const texto = await K.montarCofre(bruta, [novo], await R.selar(dados, s0.eu, priv, selos));
      if (!rem) { if (!guarda(PENDENTE, texto)) return 'Este navegador não deixou guardar o cofre novo. Nada mudou.'; guarda(COPIA, null); break; }
      try { await gravarNuvem(onde, velha, texto, rem.rev, nova.chave); guarda(COPIA, texto); guarda(PENDENTE, null); break; } catch (e) { if (!['conflito', 'rede', 'chave'].includes(e.tipo) || i >= 4) throw e; await new Promise((ok) => setTimeout(ok, 1000 * (i + 1))); }
    }
    if (S !== s0) return;
    Object.assign(S, { bruta, priv, selos, acesso: novo.id, acessos: [novo], dados }); desenha(); avisa('Cofre refeito com a nova senha.', 7000);
  }, { rotulo: 'Trocar' });
}
const contaArquivo = (novo) => { const ids = Object.keys(novo), sub = ids.filter((i) => S.dados.itens[i] && !S.dados.itens[i].x).length; return `${ids.length - sub} registro(s) novo(s) e ${sub} atualização(ões).`; };
/** pronto: dados já lidos, quando a pessoa escolheu o arquivo pelo botão Lançar. */
function importar(pronto) {
  let novo = pronto || null; const res = h('p', {}, novo ? contaArquivo(novo) : null), a = h('input', { type: 'file', accept: '.json,application/json' });
  a.addEventListener('change', async () => { novo = null; try { novo = lerArquivoDados(await a.files[0].text()); res.textContent = contaArquivo(novo); } catch { res.textContent = 'Esse arquivo não é de dados do painel.'; } });
  formulario('Importar dados', [pronto ? h('p', {}, 'Este arquivo foi preparado para o painel. Ele não é uma nota: traz vários registros de uma vez.') : campo('Arquivo preparado para o painel', a), res], () => { if (!novo) return 'Escolha um arquivo válido.'; const p = incorpora(novo), n = p.repetidas.length, d = p.duvidas.length;
    avisa(`Dados importados.${n ? ` ${n} compra(s) já lançada(s) não foram repetidas.` : ''}${d ? ` ${d} pode(m) ser repetida(s) e ficaram de fora: ${p.duvidas.slice(0, 3).map(([, r]) => `${curta(r.data)}, ${r.desc}`).join('; ')}${d > 3 ? '…' : ''}. Se for outra compra, lance em Lançar.` : ''}`, d ? 15000 : undefined); }, { rotulo: 'Importar' });
}
function exportarAberto() {
  formulario('Baixar cópia aberta', [h('p', {}, 'Este arquivo sai sem criptografia: quem o tiver lê tudo. Serve para conferência ou para montar planilhas. Não o deixe em pasta compartilhada.')], () => { const alheio = (r) => { const d = reservadoDe(r); return d && d !== S.eu; }, somas = lista(S.dados, 'somadesc').filter((r) => alheio(r)).map((r) => r.lista);
    const itens = Object.fromEntries(Object.entries(S.dados.itens).filter(([, r]) => !r.x && !alheio(r) && !['escrita', 'acesso', 'caixa', 'recebido', 'selado', 'somadesc', 'amort'].includes(r.k)).map(([id, { u, ...r }]) => [id, r])); baixar(`painel-aberto-${C.hojeLocal()}.json`, JSON.stringify({ formato: 'painel-dados', ...(somas.length ? { descontosLegaisSomados: somas } : {}), itens }, null, 1)); }, { rotulo: 'Baixar mesmo assim' });
}

inicio(); confereVersao();
