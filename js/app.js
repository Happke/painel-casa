import * as C from './calc.js';
import * as K from './cofre.js';
import { origem, lerNuvem, gravarNuvem, codigoDe, linkPessoal } from './nuvem.js';
import { interpretar, sugerirCategoria, textoDoArquivo } from './leitura.js';

const { reais, lerValor, lista } = C;
const TRANCA_MIN = 15;
// Cada abertura do painel tem a sua própria pendência; assim uma aba nunca apaga a de outra.
const PREFIXO = 'painel-casa.pendente.', PENDENTE = `${PREFIXO}${Date.now()}.${Math.random().toString(36).slice(2, 8)}`, COPIA = 'painel-casa.copia'; // sempre criptografados
const app = document.getElementById('app'), avisoEl = document.getElementById('aviso');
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
    const { id: _, ...resto } = r;
    S.dados.itens[id] = { ...resto, u: Math.max(Date.now(), (antes?.u || 0) + 1) };
  }
  marcaMudanca(); desenha();
}
const apaga = (id) => { const r = S.dados.itens[id]; S.dados.itens[id] = { k: r.k, x: true, u: Math.max(Date.now(), r.u + 1) }; marcaMudanca(); desenha(); };
const comId = (r) => ({ ...r, id: Object.entries(S.dados.itens).find(([, v]) => v === r)?.[0] });

const escrita = () => S.dados.itens.escrita?.chave;
const novaEscrita = () => ({ k: 'escrita', chave: K.b64(K.novaChave()), u: Date.now() });
let timer, fila = Promise.resolve();
function marcaMudanca() {
  S.mudou++;
  const s = S;
  fila = fila.then(async () => { if (S === s) guardaPendente(await K.montarCofre(s.bruta, s.acessos, s.dados)); }).catch(() => {});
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
    const t = await K.montarCofre(s.bruta, s.acessos, s.dados);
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
        let vindo;
        try { vindo = await K.abrirDados(s.bruta, cofre.dados); } catch { throw Object.assign(new Error(), { tipo: 'outrachave' }); }
        if (S !== s) return;
        const juntos = K.juntar(s.dados, vindo), veio = !K.iguais(juntos, s.dados);
        s.dados = juntos; acessos = cofre.acessos; igual = K.iguais(juntos, vindo);
        if (veio) desenha();
      }
      if (mudaAcessos) acessos = mudaAcessos(acessos);
      s.acessos = acessos;
      const marca = s.mudou;
      if (igual && !mudaAcessos) { guarda(COPIA, rem.texto); if (s.mudou === marca) limpaPendencia(s); break; }
      const texto = await K.montarCofre(s.bruta, acessos, s.dados);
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
  await fila; S = null; clearTimeout(timer); clearTimeout(inatividade);
  document.querySelectorAll('dialog').forEach((d) => d.close());
  inicio(motivo);
}
['pointerdown', 'keydown'].forEach((e) => addEventListener(e, mexeu, { passive: true }));
let saiuEm = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { saiuEm = Date.now(); return; }
  if (!S) return;
  if (saiuEm && Date.now() - saiuEm > TRANCA_MIN * 60000) tranca('Trancado por falta de uso.');
  else { mexeu(); sincroniza().catch(() => {}); }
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
        for (const [k, t] of pendencias()) try { r.dados = K.juntar(r.dados, await K.abrirDados(r.bruta, K.lerCofre(t).dados)); lidas.push([k, t]); } catch { presos.push([k, t]); }
        // O que não abriu sai da pendência desta aba, que será limpa na próxima gravação.
        for (const p of presos) if (p[0] === PENDENTE) { const k = `${PREFIXO}preso.${Date.now()}`; if (!guarda(k, p[1])) throw new Error('espaço'); p[0] = k; guarda(PENDENTE, null); }
        abreSessao({ ...r, acessos: cofre.acessos, lidas, presos });
        if (presos.length) avisa('Há lançamentos deste aparelho presos a uma senha anterior. Recupere-os em Ajustes.', 10000);
      } catch { erro.textContent = 'Não foi possível abrir. Recarregue a página e tente de novo.'; } finally { b.disabled = false; b.textContent = 'Entrar'; }
    } }, usuarioOculto(), campo('Senha', s), erro, b)));
  s.focus();
}
function abreSessao(r) {
  S = { ...r, mudou: 0, estado: '' };
  const minha = S.dados.itens[`acesso_${S.acesso}`]?.pessoa || 'p1';
  S.eu = minha; T = { aba: 'painel', visao: minha, filtro: 'tudo', ref: hojeOuInicio() };
  mexeu(); desenha(); sincroniza().catch(() => {});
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
        const bruta = K.novaChave(), ac = await K.novoAcesso(bruta, p.senha);
        dados.itens[`acesso_${ac.id}`] = { k: 'acesso', pessoa: 'p1', u: Date.now() };
        const texto = await K.montarCofre(bruta, [ac], dados);
        if (onde) await gravarNuvem(onde, dados.itens.escrita.chave, texto, 0);
        guardaPendente(texto);
        abreSessao({ bruta, acesso: ac.id, acessos: [ac], dados, lidas: [], presos: [] });
      } catch (e) { erro.textContent = e?.tipo === 'conflito' ? 'O cofre já existe. Recarregue a página para entrar nele.' : textoErro(e); } finally { b.disabled = false; b.textContent = 'Criar o cofre'; }
    } }, campo('Arquivo com os dados iniciais', arq), cs.nos, erro, b)));
}
function lerArquivoDados(t) {
  const j = JSON.parse(t); if (j.formato !== 'painel-dados' || typeof j.itens !== 'object') throw new Error('formato');
  const tipos = ['config', 'receita', 'desconto', 'fixa', 'media', 'gasto', 'dia', 'pago', 'atrasado', 'divida'], ok = {};
  for (const [id, r] of Object.entries(j.itens)) {
    if (!tipos.includes(r?.k)) throw new Error('formato');
    if ('valor' in r && !Number.isSafeInteger(r.valor)) throw new Error('formato');
    if (id === '__proto__') throw new Error('formato');
    ok[id] = r;
  }
  return ok;
}

/* ---------- telas ---------- */
const nomeDono = (d) => (d === 'casal' ? 'Casal' : C.config(S.dados).nomes[d]);
const opDonos = () => [['casal', 'Despesa do casal'], ['p1', `Individual: ${nomeDono('p1')}`], ['p2', `Individual: ${nomeDono('p2')}`]];
const categorias = () => [...new Set([...lista(S.dados, 'media'), ...lista(S.dados, 'gasto')].map((i) => i.cat).concat('Outros'))].sort((a, b) => a.localeCompare(b, 'pt-BR'));

let rolagem = {};
function vaiPara(aba) { rolagem[T.aba] = scrollY; T.aba = aba; desenha(); scrollTo(0, 0); }

function desenha() {
  if (!S) return;
  const cfg = C.config(S.dados), R = C.calcular(S.dados, { visao: T.visao, dataRef: T.ref, filtro: T.filtro, hoje: C.hojeLocal() });
  const seg = (atual, ops, muda, rot) => h('div', { class: 'seg', role: 'group', 'aria-label': rot }, ops.map(([v, t]) => h('button', { 'aria-pressed': String(v === atual), onclick: () => muda(v) }, t)));
  const y = scrollY;
  const cicloTopo = () => {
    const anterior = C.somaDias(R.ciclo.ini, -1), podeVoltar = !cfg.inicio || anterior >= cfg.inicio;
    return h('div', { class: 'ciclo' }, h('button', { 'aria-label': 'Ciclo anterior', disabled: !podeVoltar, onclick: () => { T.ref = anterior; desenha(); } }, '‹'),
      h('strong', {}, `${curta(R.ciclo.ini)} a ${curta(R.ciclo.fim)} ${R.ciclo.fim.slice(0, 4)}`), h('button', { 'aria-label': 'Próximo ciclo', onclick: () => { T.ref = C.somaDias(R.ciclo.fim, 1); desenha(); } }, '›'));
  };
  const controles = () => [seg(T.visao, [['p1', cfg.nomes.p1], ['p2', cfg.nomes.p2], ['nos', 'Conjunto']], (v) => { T.visao = v; desenha(); }, 'De quem'),
    seg(T.filtro, [['tudo', 'Tudo'], ['individual', 'Individuais'], ['casal', 'Do casal']], (v) => { T.filtro = v; desenha(); }, 'Quais despesas'), cicloTopo()];
  const abas = { painel: () => [controles(), telaPainel(R, cfg)], gastos: () => [controles(), telaGastos(R)], contas: () => [controles(), telaContas(R)], dividas: telaDividas, ajustes: telaAjustes };
  app.replaceChildren(h('header', { class: 'topo' }, h('h1', {}, { painel: 'Painel', gastos: 'Gastos', contas: 'Contas e receitas', dividas: 'Dívidas', ajustes: 'Ajustes' }[T.aba]),
    h('button', { id: 'estado', class: 'estado', onclick: () => { if (S.estado === 'local') vaiPara('ajustes'); else sincroniza().then(() => avisa('Tudo salvo.'), (e) => avisa(textoErro(e), 8000)); } })),
  h('main', {}, abas[T.aba]()),
  h('nav', { class: 'baixo', 'aria-label': 'Partes do painel' }, [['painel', 'Painel'], ['gastos', 'Gastos'], ['+', 'Lançar'], ['contas', 'Contas'], ['dividas', 'Dívidas'], ['ajustes', 'Ajustes']].map(([a, t]) => a === '+'
    ? h('button', { class: 'mais', onclick: () => abreLancar() }, t) : h('button', { 'aria-current': a === T.aba ? 'page' : null, onclick: () => vaiPara(a) }, t))));
  pintaEstado(); scrollTo(0, y);
}

const SINAL = { verde: ['↓', 'abaixo do limite'], amarelo: ['=', 'no limite'], vermelho: ['↑', 'acima do limite'] };
function telaPainel(R, cfg) {
  const t = R.totais, hoje = C.hojeLocal(), noCiclo = hoje >= R.ciclo.ini && hoje <= R.ciclo.fim;
  const vazio = !R.receitas.length && !R.fixas.length && !R.gastos.length && !t.media;
  if (vazio) return h('section', { class: 'folha' }, h('h2', {}, 'Ainda sem dados'), h('p', {}, `Nada foi lançado para ${T.visao === 'nos' ? 'o casal' : nomeDono(T.visao)}. As receitas e contas entram em Contas; os gastos do dia, em Lançar.`), h('button', { class: 'forte', onclick: () => vaiPara('contas') }, 'Cadastrar receitas e contas'));
  const falta = R.calendario.filter((d) => d.atrasadoLancar).length;
  const limite = Math.max(0, t.limiteHoje), acabou = t.diasAbertos === 0;
  const topo = h('section', { class: 'folha' },
    h('div', { class: 'meta' }, h('div', {}, h('div', { class: 'leve' }, acabou ? 'Gasto variável do ciclo' : 'Limite por dia para caber no ciclo'), h('div', { class: 'grande num' }, reais(acabou ? t.real : limite)), noCiclo && t.gastoHoje !== 0 && h('div', {}, `Hoje: ${reais(t.gastoHoje)}. ${t.gastoHoje > limite ? `Passou ${reais(t.gastoHoje - limite)}.` : `Ainda cabem ${reais(limite - t.gastoHoje)}.`}`)),
      h('div', {}, h('div', { class: 'leve peq' }, 'Média de gasto por dia'), h('strong', { class: 'num' }, reais(t.mediaDia)))),
    h('p', { class: `previsao ${t.saldo < 0 ? 'falta' : 'sobra'}` }, acabou
      ? (t.saldo < 0 ? `O ciclo fechou ${reais(-t.saldo)} acima do que cabia.` : `O ciclo fechou com sobra de ${reais(t.saldo)}.`)
      : t.saldo < 0 ? `Se os gastos seguirem a média, faltam ${reais(-t.saldo)} até ${curta(R.ciclo.fim)}.` : `Se os gastos seguirem a média, sobram ${reais(t.saldo)} em ${curta(R.ciclo.fim)}.`),
    noCiclo && falta > 0 && h('p', { class: 'peq' }, h('br'), `${falta === 1 ? 'Falta 1 dia já passado' : `Faltam ${falta} dias já passados`} para lançar. Até lá, ${falta === 1 ? 'ele conta' : 'eles contam'} como previsão.`, T.visao === 'nos' && C.pessoasAtivas(S.dados).length > 1 && ' No conjunto, o dia só fica com a cor forte quando os dois lançam ou marcam “dia sem gasto”.'),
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
  const blocos = new Map(); for (const d of R.descontos) blocos.set(d.item.bloco || 'Descontos em folha', (blocos.get(d.item.bloco || 'Descontos em folha') || 0) + d.parte);
  const max = Math.max(t.receita, 1);
  const barra = (rot, v, cl) => h('div', { class: 'barra' }, h('div', { class: 'cab' }, h('span', {}, rot), h('strong', { class: 'num' }, reais(v))), h('div', { class: 'trilho' }, h('span', { class: cl, larg: `${Math.min(100, (Math.abs(v) / max) * 100)}%` })));
  const sobraFinal = t.disponivel - (T.filtro === 'tudo' ? t.projecao : C.calcular(S.dados, { visao: T.visao, dataRef: T.ref, hoje }).totais.projecao);
  const caminho = h('section', { class: 'folha' }, h('h2', {}, 'Caminho do dinheiro no ciclo'), barra('Receita bruta', t.receita, 't-real'), [...blocos].map(([n, v]) => barra(`− ${n}`, v, 't-sai')), barra('= Receita líquida', t.liquido, 't-real'),
    barra('− Contas fixas', t.fixas, 't-sai'), barra('− Variáveis (real + previsão)', t.disponivel - sobraFinal, 't-sai'), barra(sobraFinal < 0 ? '= Falta' : '= Sobra', Math.abs(sobraFinal), sobraFinal < 0 ? 't-falta' : 't-sobra'),
    T.visao !== 'nos' && h('p', { class: 'peq leve' }, `${nomeDono(T.visao)} assume ${T.visao === 'p1' ? cfg.divisaoP1 : 100 - cfg.divisaoP1}% das despesas do casal. Muda-se em Ajustes.`));
  const mc = Math.max(1, ...R.categorias.map((c) => Math.max(c.media, c.real)));
  const cats = h('section', { class: 'folha' }, h('h2', {}, 'Variáveis por categoria'), R.categorias.length ? R.categorias.map((c) => h('div', { class: 'barra' }, h('div', { class: 'cab' }, h('span', {}, c.cat), h('span', { class: 'num' }, h('strong', {}, reais(c.real)), h('span', { class: 'leve' }, ` de ${reais(c.media)}`))),
    h('div', { class: 'trilho' }, h('span', { class: 't-prev', larg: `${(Math.max(0, c.media) / mc) * 100}%` }), h('span', { class: 't-real', larg: `${(Math.max(0, c.real) / mc) * 100}%` })))) : h('p', { class: 'leve' }, 'Sem gastos variáveis nesta visão.'),
  R.categorias.length > 0 && h('p', { class: 'peq leve' }, 'Barra forte: já gasto. Barra fraca: média do mês.'));
  return [topo, h('div', { class: 'grade' }, h('div', {}, cal), h('div', {}, caminho, cats))];
}

function abreDia(data) {
  const hoje = C.hojeLocal(), R = C.calcular(S.dados, { visao: T.visao, dataRef: data, filtro: T.filtro, hoje }), d = R.calendario.find((x) => x.data === data);
  const eu = T.visao === 'nos' ? S.eu : T.visao, idDia = `dia_${eu}_${data}`, fechado = S.dados.itens[idDia] && !S.dados.itens[idDia].x;
  const gs = R.gastos.filter((g) => g.data === data);
  const dlg = dialogo(longa(data), h('div', {}, h('p', {}, d.concretizado ? `Gasto: ${reais(d.gasto)}. ` : `Previsão: ${reais(d.previsto)}${d.gasto ? `, com ${reais(d.gasto)} já lançados` : ''}. `, `Limite do dia: ${reais(Math.max(0, d.limite))}. `, h('strong', {}, `${SINAL[d.cor][0]} ${SINAL[d.cor][1]}`)),
    gs.map((g) => h('button', { class: 'item', onclick: () => { dlg.close(); formGasto(comId(g.item)); } }, h('span', {}, g.item.desc, h('small', {}, `${g.item.cat} · ${nomeDono(g.item.dono)}`)), h('span', { class: 'num' }, reais(g.parte)))),
    d.contas.length > 0 && h('p', { class: 'grupo' }, 'Contas fixas do dia'), d.contas.map((f) => h('div', { class: 'item' }, h('span', {}, f.item.desc, h('small', {}, f.real !== null ? 'paga' : 'prevista')), h('span', { class: 'num' }, reais(f.parte)))),
    h('div', { class: 'fim' }, h('button', { onclick: () => dlg.close() }, 'Fechar'),
      data <= hoje && (fechado || !d.concretizado) && h('button', { onclick: () => { dlg.close(); if (fechado) apaga(idDia); else grava({ id: idDia, k: 'dia', dono: eu, data }); } }, fechado ? 'Reabrir o dia' : gs.length ? 'Fechar o dia' : 'Dia sem gasto'),
      h('button', { class: 'forte', onclick: () => { dlg.close(); formGasto({ data }); } }, 'Lançar gasto'))));
}

function telaGastos(R) {
  const porDia = new Map(); for (const g of [...R.gastos].sort((a, b) => (b.data > a.data ? 1 : b.data < a.data ? -1 : b.item.u - a.item.u))) { if (!porDia.has(g.data)) porDia.set(g.data, []); porDia.get(g.data).push(g); }
  return h('section', { class: 'folha' }, h('h2', {}, `Gastos lançados: ${reais(R.totais.real)}`), porDia.size ? [...porDia].map(([d, l]) => [h('div', { class: 'grupo' }, h('span', {}, longa(d)), h('span', { class: 'num' }, reais(l.reduce((a, g) => a + g.parte, 0)))),
    l.map((g) => h('button', { class: 'item', onclick: () => formGasto(comId(g.item)) }, h('span', {}, g.item.desc, h('small', {}, [g.item.cat, nomeDono(g.item.dono), g.item.forma].filter(Boolean).join(' · '))), h('span', { class: 'num' }, reais(g.parte))))])
    : h('p', { class: 'leve' }, 'Nenhum gasto neste ciclo. Toque em Lançar para registrar o primeiro.'));
}

const ESTADOS = [['ativa', 'Ativa'], ['suspensa', 'Suspensa por enquanto'], ['quitada', 'Quitada']];
function telaContas(R) {
  const bloco = (titulo, k, ocs, total) => {
    const parados = lista(S.dados, k).filter((i) => i.status && i.status !== 'ativa' && (T.visao === 'nos' || i.dono === T.visao || i.dono === 'casal'));
    const grupos = new Map(); for (const o of ocs) { const g = o.item.cat || o.item.bloco || titulo; if (!grupos.has(g)) grupos.set(g, []); grupos.get(g).push(o); }
    return h('section', { class: 'folha' }, h('div', { class: 'linha' }, h('h2', {}, `${titulo}: ${reais(total)}`)), [...grupos].map(([g, l]) => [h('div', { class: 'grupo' }, h('span', {}, g), h('span', { class: 'num' }, reais(l.reduce((a, o) => a + o.parte, 0)))),
      l.map((o) => h('div', { class: 'par' }, h('button', { class: 'item', onclick: () => formConta(o.item.k, comId(o.item)) }, h('span', {}, o.item.desc, h('small', {}, `${curta(o.data)} · ${nomeDono(o.item.dono)}`)), h('span', { class: 'num' }, reais(o.parte))),
        h('button', { class: o.real !== null ? 'pago' : '', onclick: () => formReal(o.item.k, comId(o.item), o) }, o.real !== null ? (k === 'fixa' ? '✓ Paga' : '✓ Real') : (k === 'fixa' ? 'Pagar' : 'Confirmar'))))]),
    !ocs.length && h('p', { class: 'leve' }, 'Nada cadastrado nesta visão.'),
    parados.length > 0 && h('details', {}, h('summary', {}, `Suspensas ou quitadas (${parados.length})`), parados.map((i) => h('button', { class: 'item', onclick: () => formConta(k, comId(i)) }, h('span', {}, i.desc, h('small', {}, ESTADOS.find(([v]) => v === i.status)?.[1])), h('span', { class: 'num leve' }, reais(i.valor))))),
    h('p', {}, h('br'), h('button', { onclick: () => formConta(k, {}) }, k === 'receita' ? 'Nova receita' : k === 'desconto' ? 'Novo desconto' : 'Nova conta fixa')));
  };
  const meds = lista(S.dados, 'media').filter((m) => (T.visao === 'nos' || m.dono === T.visao || m.dono === 'casal') && (T.filtro === 'tudo' || (T.filtro === 'casal') === (m.dono === 'casal')));
  const s = (l) => l.reduce((a, o) => a + o.parte, 0);
  return [bloco('Contas fixas', 'fixa', R.fixasF, s(R.fixasF)), bloco('Receitas', 'receita', R.receitas, R.totais.receita), bloco('Descontos em folha', 'desconto', R.descontos, R.totais.descontos),
    h('section', { class: 'folha' }, h('h2', {}, 'Médias mensais das variáveis'), h('p', { class: 'peq leve' }, 'São o ponto de partida da previsão. Ciclos encerrados e lançados por inteiro passam a entrar na média sozinhos.'),
      meds.map((m) => h('button', { class: 'item', onclick: () => formMedia(comId(m)) }, h('span', {}, m.cat, h('small', {}, nomeDono(m.dono))), h('span', { class: 'num' }, reais(m.valor)))), h('p', {}, h('br'), h('button', { onclick: () => formMedia({}) }, 'Nova média')))];
}

function telaDividas() {
  const at = lista(S.dados, 'atrasado').sort((a, b) => (a.venc || '9') < (b.venc || '9') ? -1 : 1), dv = lista(S.dados, 'divida').sort((a, b) => b.valor - a.valor);
  const abertos = at.filter((a) => !a.pago), grupos = new Map(); for (const a of at) { const g = a.grupo || 'Outros'; if (!grupos.has(g)) grupos.set(g, []); grupos.get(g).push(a); }
  const viva = dv.filter((d) => d.status !== 'quitada');
  return h('div', { class: 'grade' }, h('section', { class: 'folha' }, h('h2', {}, `Pagamentos atrasados: ${reais(abertos.reduce((s, a) => s + a.valor, 0))}`),
    [...grupos].map(([g, l]) => [h('div', { class: 'grupo' }, h('span', {}, g), h('span', { class: 'num' }, reais(l.filter((a) => !a.pago).reduce((s, a) => s + a.valor, 0)))), l.map((a) => h('button', { class: 'item', onclick: () => formAtrasado(comId(a)) }, h('span', {}, a.desc, h('small', {}, [a.pago ? '✓ pago' : a.venc ? `venceu em ${curta(a.venc)} ${a.venc.slice(0, 4)}` : 'sem data', a.obs].filter(Boolean).join(' · '))), h('span', { class: 'num' }, reais(a.valor))))]),
    !at.length && h('p', { class: 'leve' }, 'Nenhum pagamento atrasado lançado.'), h('p', {}, h('br'), h('button', { onclick: () => formAtrasado({}) }, 'Novo atrasado')), h('p', { class: 'peq leve' }, 'Os atrasados não entram no limite diário.')),
  h('section', { class: 'folha' }, h('h2', {}, `Saldo das dívidas: ${reais(viva.reduce((s, d) => s + d.valor, 0))}`), dv.map((d) => h('button', { class: 'item', onclick: () => formDivida(comId(d)) }, h('span', {}, d.desc, h('small', {}, [ESTADOS.find(([v]) => v === d.status)?.[1], d.obs].filter(Boolean).join(' · '))), h('span', { class: 'num' }, reais(d.valor)))),
    !dv.length && h('p', { class: 'leve' }, 'Nenhuma dívida cadastrada.'), h('p', {}, h('br'), h('button', { onclick: () => formDivida({}) }, 'Nova dívida'))));
}

/* ---------- formulários ---------- */
const txt = (v = '', p = {}) => h('input', { type: 'text', value: v, maxlength: 120, ...p });
const din = (v) => h('input', { type: 'text', inputmode: 'decimal', value: paraCampo(v), placeholder: '0,00' });
const dt = (v) => h('input', { type: 'date', value: v || '' });
function catCampo(v) { const id = `cats${Math.random()}`; const i = txt(v, { list: id }); return { i, no: [campo('Categoria', i), h('datalist', { id }, categorias().map((c) => h('option', { value: c })))] }; }
const donoPadrao = () => (T.filtro === 'casal' ? 'casal' : T.visao === 'nos' ? S.eu : T.visao);

function formGasto(g) {
  const data = dt(g.data || C.hojeLocal()), valor = din(g.valor), desc = txt(g.desc), dono = escolhe(g.dono || donoPadrao(), opDonos()), forma = txt(g.forma, { placeholder: 'cartão, Pix, dinheiro…' }), cat = catCampo(g.cat || '');
  desc.addEventListener('change', () => { if (!cat.i.value && desc.value) cat.i.value = sugerirCategoria(desc.value, lista(S.dados, 'gasto')); });
  formulario(g.id ? 'Editar gasto' : 'Novo gasto', [h('div', { class: 'dois' }, campo('Valor (R$)', valor), campo('Data', data)), campo('Onde ou o quê', desc), campo('De quem é a despesa', dono), cat.no, campo('Forma de pagamento (opcional)', forma)], () => {
    const v = lerValor(valor.value); if (!v) return 'Confira o valor. Exemplo: 45,90'; if (!C.dataValida(data.value)) return 'Escolha a data.'; if (data.value > C.hojeLocal()) return 'A data está no futuro. Lance no dia em que gastar.'; if (!desc.value.trim()) return 'Escreva onde ou o que foi.';
    grava({ id: g.id, k: 'gasto', data: data.value, valor: v, desc: desc.value.trim(), dono: dono.value, cat: cat.i.value.trim() || 'Outros', forma: forma.value.trim() }); avisa('Gasto lançado.');
  }, { apagar: g.id && (() => apaga(g.id)) });
  if (!g.id) valor.focus();
}
function formConta(k, c) {
  const nomeK = { fixa: 'conta fixa', receita: 'receita', desconto: 'desconto em folha' }[k];
  const desc = txt(c.desc), valor = din(c.valor), dia = h('input', { type: 'number', inputmode: 'numeric', min: 1, max: 31, value: c.dia || '' }), data = dt(c.data), dono = escolhe(c.dono || donoPadrao(), k === 'fixa' ? opDonos() : opDonos().slice(1).map(([v]) => [v, nomeDono(v)])), st = escolhe(c.status || 'ativa', ESTADOS), grupo = txt(k === 'desconto' ? c.bloco : c.cat), transf = h('input', { type: 'checkbox', checked: !!c.transf });
  formulario(`${c.id ? 'Editar' : 'Incluir'} ${nomeK}`, [campo('Descrição', desc), h('div', { class: 'dois' }, campo('Valor mensal (R$)', valor), campo('Dia do mês', dia)), campo('De quem é', dono), campo('Grupo', grupo), campo('Situação', st), campo('Data única (só se não se repete todo mês)', data), k === 'fixa' && h('label', { class: 'marca' }, transf, 'É dinheiro que uma pessoa do casal passa para a outra. No conjunto, não conta como despesa.')], () => {
    const v = lerValor(valor.value), d = dia.value === '' ? null : +dia.value; if (!desc.value.trim()) return 'Escreva a descrição.'; if (v === null) return 'Confira o valor.'; if (d !== null && !(Number.isInteger(d) && d >= 1 && d <= 31)) return 'O dia vai de 1 a 31.';
    grava({ ...c, k, desc: desc.value.trim(), valor: v, dia: d, data: data.value || null, dono: dono.value, status: st.value, ...(k === 'fixa' ? { transf: transf.checked && dono.value !== 'casal' } : {}), [k === 'desconto' ? 'bloco' : 'cat']: grupo.value.trim() });
  }, { apagar: c.id && (() => apaga(c.id)) });
}
function formReal(k, c, o) {
  const valor = din(o.real ?? o.item.valor);
  formulario(k === 'fixa' ? `Pagar: ${c.desc}` : `Valor real: ${c.desc}`, [h('p', { class: 'leve' }, `Previsto em ${curta(o.data)}: ${reais(c.valor)}. O valor informado aqui vale só para este mês.`), campo('Valor de verdade (R$)', valor)], () => {
    const v = lerValor(valor.value); if (v === null) return 'Confira o valor.'; grava({ id: `pago_${c.id}_${o.chave}`, k: 'pago', conta: c.id, mes: o.chave, valor: v });
  }, { rotulo: k === 'fixa' ? 'Marcar como paga' : 'Confirmar', apagar: o.real !== null && (() => apaga(`pago_${c.id}_${o.chave}`)) });
}
function formMedia(m) {
  const cat = catCampo(m.cat || ''), valor = din(m.valor), dono = escolhe(m.dono || donoPadrao(), opDonos());
  formulario(m.id ? 'Editar média' : 'Nova média', [cat.no, campo('Média por mês (R$)', valor), campo('De quem é', dono)], () => { const v = lerValor(valor.value); if (v === null || !cat.i.value.trim()) return 'Preencha a categoria e o valor.'; grava({ ...m, k: 'media', cat: cat.i.value.trim(), valor: v, dono: dono.value, meses: m.meses || 1 }); }, { apagar: m.id && (() => apaga(m.id)) });
}
function formAtrasado(a) {
  const desc = txt(a.desc), grupo = txt(a.grupo), valor = din(a.valor), venc = dt(a.venc), obs = txt(a.obs), pago = h('input', { type: 'checkbox', checked: !!a.pago });
  formulario(a.id ? 'Editar atrasado' : 'Novo atrasado', [campo('Descrição', desc), campo('Credor ou grupo', grupo), h('div', { class: 'dois' }, campo('Valor (R$)', valor), campo('Venceu em', venc)), campo('Observação', obs), h('label', { class: 'marca' }, pago, 'Já foi pago')], () => { const v = lerValor(valor.value); if (v === null || !desc.value.trim()) return 'Preencha a descrição e o valor.'; grava({ ...a, k: 'atrasado', desc: desc.value.trim(), grupo: grupo.value.trim(), valor: v, venc: venc.value || null, obs: obs.value.trim(), pago: pago.checked }); }, { apagar: a.id && (() => apaga(a.id)) });
}
function formDivida(d) {
  const desc = txt(d.desc), valor = din(d.valor), st = escolhe(d.status || 'ativa', ESTADOS), obs = txt(d.obs, { maxlength: 300 });
  formulario(d.id ? 'Editar dívida' : 'Nova dívida', [campo('Credor', desc), campo('Saldo devedor (R$)', valor), campo('Situação', st), campo('Observação', obs)], () => { const v = lerValor(valor.value); if (v === null || !desc.value.trim()) return 'Preencha o credor e o saldo.'; grava({ ...d, k: 'divida', desc: desc.value.trim(), valor: v, status: st.value, obs: obs.value.trim() }); }, { apagar: d.id && (() => apaga(d.id)) });
}

/* ---------- lançar ---------- */
function abreLancar() {
  const hoje = C.hojeLocal();
  const arq = h('input', { type: 'file', accept: 'image/*,application/pdf,.csv,.txt,.ofx,.xml', onchange: async () => {
    const f = arq.files[0]; if (!f) return; const est = d.querySelector('.lendo'); est.textContent = 'Lendo…';
    try {
      const t = await textoDoArquivo(f, { avisa: (m) => { est.textContent = m; }, pedirSenha: pedeSenhaPdf });
      if (!d.open || !S) return;
      const r = interpretar(t, { hoje }); d.close();
      revisar(r.itens, r.itens.length ? 'Confira antes de lançar' : 'Não achei valores', t);
    } catch (e) { est.textContent = e?.message === 'formato' ? 'Esse formato não é lido. Use foto, PDF, texto, CSV, OFX ou XML.' : 'Não consegui ler esse arquivo. Você pode lançar digitando.'; arq.value = ''; }
  } });
  const d = dialogo('Lançar', h('div', {}, h('p', {}, h('button', { class: 'forte', larg: '100%', onclick: () => { d.close(); formGasto({}); } }, 'Digitar um gasto')),
    h('p', {}, h('button', { larg: '100%', onclick: () => { d.close(); T.visao = T.visao === 'nos' ? S.eu : T.visao; T.ref = hojeOuInicio(); vaiPara('contas'); } }, 'Registrar pagamento de conta fixa')),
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
    const ciclo = C.cicloDe(C.config(S.dados).inicios[S.eu], T.ref), r = C.lerLista(a.value, { dono: donoPadrao(), ciclo, hoje: C.hojeLocal() });
    const itens = r.gastos.length ? r.gastos.map((g) => ({ ...g, marcar: true, cat: g.cat === 'Outros' ? null : g.cat })) : interpretar(a.value, { hoje: C.hojeLocal() }).itens;
    if (!itens.length) return 'Não reconheci nenhuma linha. Siga o exemplo.';
    setTimeout(() => revisar(itens, 'Confira antes de lançar', null, r.gastos.length ? r.erros : []));
  }, { rotulo: 'Continuar' });
}
function revisar(itens, titulo, texto, erros = []) {
  const jaTem = lista(S.dados, 'gasto'), hoje = C.hojeLocal(), donoG = escolhe(donoPadrao(), opDonos()), forma = txt('', { placeholder: 'cartão, Pix…' }), usados = new Set(), ini = C.cicloDe(C.config(S.dados).inicios[S.eu], hoje).ini;
  const antigas = itens.filter((i) => i.data < ini).length, passa = dt('');
  const linhas = itens.map((i) => {
    const rep = jaTem.find((g) => !usados.has(g) && C.mesmaCompra(g, { ...i, desc: i.desc })); if (rep) usados.add(rep);
    const m = h('input', { type: 'checkbox', checked: i.marcar && !rep }), desc = txt(i.desc), valor = din(i.valor), data = dt(i.data), dono = escolhe('', [['', 'Como acima'], ...opDonos()]), cat = catCampo(i.cat || sugerirCategoria(i.desc, jaTem));
    return { m, desc, valor, data, dono, cat: cat.i, no: h('div', { class: 'revisa' }, h('label', { class: 'marca' }, m, h('span', {}, h('strong', {}, `${i.desc}: ${reais(i.valor)}`), rep && h('small', { class: 'erro' }, ' Parece já lançado.'), i.data < ini && h('small', { class: 'leve' }, ` ${curta(i.data)}, antes do ciclo atual.`))), h('details', { open: itens.length === 1 }, h('summary', {}, `${curta(i.data)} · ajustar`), h('br'), h('div', { class: 'dois' }, campo('Valor (R$)', valor), campo('Data', data)), campo('Descrição', desc), cat.no, campo('De quem é', dono))) };
  });
  if (!linhas.length) { const d = dialogo(titulo, h('div', {}, h('p', {}, 'O documento foi lido, mas nenhum valor ficou claro. Lance digitando.'), texto && h('details', {}, h('summary', {}, 'Ver o texto lido'), h('p', { class: 'peq' }, texto.slice(0, 3000))), h('div', { class: 'fim' }, h('button', { onclick: () => d.close() }, 'Fechar'), h('button', { class: 'forte', onclick: () => { d.close(); formGasto({}); } }, 'Digitar')))); return; }
  formulario(titulo, [h('p', {}, itens.length === 1 ? 'Li este valor. Corrija se preciso.' : `Li ${itens.length} linhas. Desmarque o que não for gasto do dia a dia, como contas fixas, para não contar em dobro.`), erros.length > 0 && h('p', { class: 'erro' }, `${erros.length} linha(s) não reconhecida(s): ${erros.map((e) => e.linha).join(', ')}.`),
    campo('De quem são', donoG), campo('Forma de pagamento (opcional)', forma), antigas > 0 && [campo(`${antigas} ${antigas === 1 ? 'compra é' : 'compras são'} de antes de ${curta(ini)}. Para contar no ciclo atual (parcelas, por exemplo), escolha a data`, passa), h('p', { class: 'peq leve' }, 'Sem escolher, elas ficam na data original e não pesam no limite de agora.')], linhas.map((l) => l.no)], () => {
    const novos = [];
    for (const l of linhas) { if (!l.m.checked) continue; const v = lerValor(l.valor.value); if (!v || !C.dataValida(l.data.value) || !l.desc.value.trim()) return `Confira a linha “${l.desc.value || 'sem descrição'}”.`; if (l.data.value > hoje) return `A data de “${l.desc.value}” está no futuro.`; if (passa.value > hoje) return 'A data escolhida para as compras antigas está no futuro.'; novos.push({ k: 'gasto', data: passa.value && l.data.value < ini ? passa.value : l.data.value, valor: v, desc: l.desc.value.trim(), dono: l.dono.value || donoG.value, cat: l.cat.value.trim() || 'Outros', forma: forma.value.trim() }); }
    if (!novos.length) return 'Marque pelo menos uma linha.'; grava(...novos); avisa(`${novos.length} ${novos.length === 1 ? 'gasto lançado' : 'gastos lançados'}.`);
  }, { rotulo: 'Lançar marcados' });
}

/* ---------- ajustes ---------- */
function baixar(nome, texto) { const u = URL.createObjectURL(new Blob([texto], { type: 'application/json' })), a = h('a', { href: u, download: nome }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 10000); }
async function copia(t, ok) { try { await navigator.clipboard.writeText(t); avisa(ok); } catch { dialogo('Copie o texto', h('div', {}, h('textarea', { value: t, readonly: true }), h('p', { class: 'peq leve' }, 'Selecione tudo e copie. Toque fora ou em Esc para sair.'), h('form', { method: 'dialog' }, h('button', {}, 'Fechar')))); } }

function telaAjustes() {
  const cfg = C.config(S.dados);
  const n1 = txt(cfg.nomes.p1), n2 = txt(cfg.nomes.p2), num = (v, min, max) => h('input', { type: 'number', inputmode: 'numeric', value: v, min, max }), i1 = num(cfg.inicios.p1, 1, 28), i2 = num(cfg.inicios.p2, 1, 28), ic = num(cfg.inicios.nos, 1, 28), dv = num(cfg.divisaoP1, 0, 100), tol = num(cfg.tolerancia, 0, 50), e1 = h('p', { class: 'erro', role: 'alert' });
  const acessos = S.acessos.map((a) => S.dados.itens[`acesso_${a.id}`]?.pessoa).filter(Boolean);
  const outro = S.eu === 'p1' ? 'p2' : 'p1';
  return h('div', { class: 'grade' }, h('div', {},
    h('section', { class: 'folha' }, h('h2', {}, 'Pessoas e ciclos'), h('form', { novalidate: true, onsubmit: (ev) => { ev.preventDefault(); const dias = [i1, i2, ic].map((x) => +x.value); if (!dias.every((d) => Number.isInteger(d) && d >= 1 && d <= 28)) { e1.textContent = 'O ciclo pode começar do dia 1 ao 28.'; return; } const p = +dv.value, t = +tol.value; if (dv.value === '' || p < 0 || p > 100 || tol.value === '' || t < 0 || t > 50) { e1.textContent = 'Confira os percentuais.'; return; }
      grava({ ...S.dados.itens.config, id: 'config', k: 'config', nomes: { p1: n1.value.trim() || 'Pessoa 1', p2: n2.value.trim() || 'Pessoa 2' }, inicios: { p1: dias[0], p2: dias[1], nos: dias[2] }, divisaoP1: p, tolerancia: t }); avisa('Ajustes salvos.'); } },
    h('div', { class: 'dois' }, campo('Primeira pessoa', n1), campo('Segunda pessoa', n2), campo('Dia em que o ciclo dela começa', i1), campo('Dia em que o ciclo dela começa', i2)), campo('Dia em que começa o ciclo conjunto', ic), campo(`Parte das despesas do casal paga por ${cfg.nomes.p1} (%)`, dv), campo('Margem para contar como empate (%)', tol), e1, h('button', { class: 'forte' }, 'Salvar'))),
    h('section', { class: 'folha' }, h('h2', {}, 'Senhas'), h('p', {}, acessos.length > 1 ? 'Cada um já tem a própria senha.' : `Só ${nomeDono(S.eu)} tem senha por enquanto.`), h('div', { class: 'linha' }, h('button', { onclick: () => formSenhaOutro(outro) }, acessos.includes(outro) ? `Refazer a senha de ${nomeDono(outro)}` : `Criar a senha de ${nomeDono(outro)}`), h('button', { onclick: formMinhaSenha }, 'Trocar a minha senha'), h('button', { onclick: () => tranca('Trancado.') }, 'Trancar agora')), S.presos.length > 0 && h('p', {}, h('br'), h('button', { class: 'forte', onclick: formPresos }, 'Recuperar lançamentos presos à senha anterior')), h('p', { class: 'peq leve' }, h('br'), 'Não existe “esqueci a senha”. Se um esquecer, o outro entra e cria uma nova para ele.'))),
  h('div', {}, onde && h('section', { class: 'folha' }, h('h2', {}, 'Usar no iPhone'), h('p', {}, 'Abra o link pessoal no Safari, toque em Compartilhar e em Adicionar à Tela de Início. O link serve para os dois; cada um entra com a própria senha.'), h('button', { onclick: () => copia(linkPessoal(onde), 'Link copiado.') }, 'Copiar o link pessoal')),
    h('section', { class: 'folha' }, h('h2', {}, 'Arquivos'), h('div', { class: 'linha' }, h('button', { onclick: importar }, 'Importar dados'), h('button', { onclick: async () => baixar(`cofre-${C.hojeLocal()}.json`, await K.montarCofre(S.bruta, S.acessos, S.dados)) }, 'Baixar cópia com senha'), h('button', { onclick: exportarAberto }, 'Baixar cópia aberta')))));
}
function formPresos() {
  const i = h('input', { type: 'password', autocomplete: 'off' });
  formulario('Recuperar lançamentos', [h('p', {}, 'Este aparelho guardou lançamentos que não chegaram à planilha antes de a senha mudar. Digite a senha que você usava antes.'), campo('Senha anterior', i)], async () => {
    const abertos = [];
    for (const [k, t] of S.presos) { let v = null; try { v = await K.abrirComSenha(K.lerCofre(t), i.value); } catch { /* cópia ilegível: fica onde está */ } if (v) abertos.push([k, t, v.dados]); }
    if (!abertos.length) return 'Essa senha não abriu os lançamentos guardados.';
    for (const [k, t, d] of abertos) {
      for (const [id, reg] of Object.entries(d.itens)) if (!['acesso', 'escrita', 'config'].includes(reg.k)) S.dados = K.juntar(S.dados, { itens: { [id]: reg } });
      S.lidas.push([k, t]); S.presos = S.presos.filter(([x]) => x !== k);
    }
    marcaMudanca(); desenha(); avisa('Lançamentos recuperados.');
  }, { rotulo: 'Recuperar' });
}
function formSenhaOutro(p) {
  const cs = camposSenha();
  formulario(`Senha de ${nomeDono(p)}`, [h('p', {}, `Passe o aparelho para ${nomeDono(p)} digitar a senha.`), cs.nos], async () => {
    const r = cs.ler(); if (r.erro) return r.erro; const novo = await K.novoAcesso(S.bruta, r.senha), velhos = Object.entries(S.dados.itens).filter(([id, i]) => id.startsWith('acesso_') && !i.x && i.pessoa === p).map(([id]) => id.slice(7));
    S.dados.itens[`acesso_${novo.id}`] = { k: 'acesso', pessoa: p, u: Date.now() }; S.mudou++; await sincroniza((l) => [...l.filter((a) => !velhos.includes(a.id)), novo]); avisa('Senha criada.'); desenha();
  }, { rotulo: 'Criar senha' });
}
function formMinhaSenha() {
  const at = h('input', { type: 'password', autocomplete: 'current-password' }), cs = camposSenha(), refaz = h('input', { type: 'checkbox' });
  formulario('Trocar a minha senha', [campo('Senha atual', at), cs.nos, h('label', { class: 'marca' }, refaz, h('span', {}, 'Alguém pode ter descoberto a senha antiga: refazer também a chave do cofre. ', h('small', { class: 'leve' }, `${nomeDono(S.eu === 'p1' ? 'p2' : 'p1')} terá de criar a senha de novo. As versões antigas guardadas na planilha continuam abrindo com a senha antiga.`)))], async () => {
    const r = cs.ler(); if (r.erro) return r.erro; const meu = S.acessos.filter((a) => a.id === S.acesso); if (!(await K.abrirComSenha({ acessos: meu, dados: await K.fecharDados(S.bruta, S.dados) }, at.value))) return 'A senha atual não confere.';
    if (!refaz.checked) { const novo = await K.novoAcesso(S.bruta, r.senha), velho = S.acesso; S.dados.itens[`acesso_${novo.id}`] = { k: 'acesso', pessoa: S.eu, u: Date.now() }; S.mudou++; await sincroniza((l) => [...l.filter((a) => a.id !== velho), novo]); S.acesso = novo.id; avisa('Senha trocada.'); return; }
    await sincroniza(); // traz o que o outro lançou antes de mudar a chave
    const s0 = S, velha = escrita(), nova = novaEscrita(), bruta = K.novaChave(), novo = await K.novoAcesso(bruta, r.senha);
    let dados;
    for (let i = 0; ; i++) {
      const rem = onde ? await lerNuvem(onde) : null;
      if (rem && i > 0) { // a resposta anterior pode ter se perdido depois de gravada
        const jaFoi = await K.abrirDados(bruta, K.lerCofre(rem.texto).dados).catch(() => null);
        if (jaFoi) { dados = jaFoi; guarda(COPIA, rem.texto); guarda(PENDENTE, null); break; }
      }
      if (rem) s0.dados = K.juntar(s0.dados, await K.abrirDados(s0.bruta, K.lerCofre(rem.texto).dados));
      dados = structuredClone(s0.dados);
      for (const id of Object.keys(dados.itens)) if (/^acesso_/.test(id)) dados.itens[id] = { k: dados.itens[id].k, x: true, u: Date.now() };
      dados.itens[`acesso_${novo.id}`] = { k: 'acesso', pessoa: s0.eu, u: Date.now() };
      dados.itens.escrita = nova;
      const texto = await K.montarCofre(bruta, [novo], dados);
      if (!rem) { if (!guarda(PENDENTE, texto)) return 'Este navegador não deixou guardar o cofre novo. Nada mudou.'; guarda(COPIA, null); break; }
      try { await gravarNuvem(onde, velha, texto, rem.rev, nova.chave); guarda(COPIA, texto); guarda(PENDENTE, null); break; } catch (e) { if (!['conflito', 'rede', 'chave'].includes(e.tipo) || i >= 4) throw e; await new Promise((ok) => setTimeout(ok, 1000 * (i + 1))); }
    }
    if (S !== s0) return;
    Object.assign(S, { bruta, acesso: novo.id, acessos: [novo], dados }); desenha(); avisa('Cofre refeito com a nova senha.', 7000);
  }, { rotulo: 'Trocar' });
}
function importar() {
  const a = h('input', { type: 'file', accept: '.json,application/json' });
  let novo = null; const res = h('p', {}); a.addEventListener('change', async () => { novo = null; try { novo = lerArquivoDados(await a.files[0].text()); const ids = Object.keys(novo), sub = ids.filter((i) => S.dados.itens[i] && !S.dados.itens[i].x).length; res.textContent = `${ids.length - sub} registro(s) novo(s) e ${sub} atualização(ões).`; } catch { res.textContent = 'Esse arquivo não é de dados do painel.'; } });
  formulario('Importar dados', [campo('Arquivo preparado para o painel', a), res], () => { if (!novo) return 'Escolha um arquivo válido.'; grava(...Object.entries(novo).map(([id, r]) => ({ ...r, id }))); avisa('Dados importados.'); }, { rotulo: 'Importar' });
}
function exportarAberto() {
  formulario('Baixar cópia aberta', [h('p', {}, 'Este arquivo sai sem criptografia: quem o tiver lê tudo. Serve para conferência ou para montar planilhas. Não o deixe em pasta compartilhada.')], () => { const itens = Object.fromEntries(Object.entries(S.dados.itens).filter(([, r]) => !r.x && !['escrita', 'acesso'].includes(r.k)).map(([id, { u, ...r }]) => [id, r])); baixar(`painel-aberto-${C.hojeLocal()}.json`, JSON.stringify({ formato: 'painel-dados', itens }, null, 1)); }, { rotulo: 'Baixar mesmo assim' });
}

inicio();
