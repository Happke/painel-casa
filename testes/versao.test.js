// A versão precisa ser a mesma em todos os lugares, senão o navegador mistura arquivos novos e antigos.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
test('versão única em todos os arquivos', () => {
  const le = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'), v = JSON.parse(le('versao.json')).versao;
  const achadas = [...(le('index.html') + le('js/app.js') + le('js/reserva.js') + le('js/leitura.js')).matchAll(/\.(?:js|css)\?v=(\d+)/g)].map((m) => +m[1]);
  assert.equal(achadas.length, 10); assert.ok(achadas.every((x) => x === v));
});
