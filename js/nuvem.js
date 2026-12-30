// Leitura e gravação do cofre na planilha do Google Drive, pela ponte (ponte/ponte.gs).
// Só trafega o cofre já criptografado. O código da ponte não fica neste repositório:
// ele vem no link pessoal, depois do #, parte do endereço que o navegador não envia ao site.
export class ErroNuvem extends Error { constructor(tipo) { super(tipo); this.tipo = tipo; } }
const GUARDADO = 'painel-casa.ponte';
export const codigoDe = (t) => { const m = /(?:^|\/s\/|#)([A-Za-z0-9_-]{40,150})(?:\/exec)?\/?$/.exec(String(t || '').trim()); return m ? m[1] : null; };

export function origem() {
  const doLink = codigoDe(location.hash);
  let c = doLink; try { if (c) localStorage.setItem(GUARDADO, c); else c = localStorage.getItem(GUARDADO); } catch { /* sem armazenamento: vale o link */ }
  if (c && !doLink) history.replaceState(null, '', `#${c}`); // mantém o código no endereço, para "Adicionar à Tela de Início"
  return c ? { codigo: c } : null;
}
export const linkPessoal = (o) => `${location.origin}${location.pathname}#${o.codigo}`;

async function pede(o, op) {
  let j;
  try {
    const r = await fetch(`https://script.google.com/macros/s/${o.codigo}/exec`, { signal: AbortSignal.timeout(40000), cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'follow', ...op });
    j = await r.json();
  } catch { throw new ErroNuvem('rede'); }
  if (j.erro) throw new ErroNuvem(['conflito', 'chave'].includes(j.erro) ? j.erro : 'rede');
  return j;
}
/** Devolve { texto, rev } ou null, se o cofre ainda não existe. */
export async function lerNuvem(o) { const j = await pede(o); if (!Number.isInteger(j.rev)) throw new ErroNuvem('rede'); return j.cofre ? { texto: j.cofre, rev: j.rev } : null; }
export async function gravarNuvem(o, escrita, texto, rev, novaEscrita) {
  // Texto simples, para o navegador não exigir uma consulta prévia que o Google não responde.
  await pede(o, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ rev: rev || 0, escrita, novaEscrita, cofre: texto }) });
}
