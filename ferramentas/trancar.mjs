// Tranca um arquivo de dados com o código público de envio e o acrescenta à caixa de entrada.
// Uso: node ferramentas/trancar.mjs <código> <dados.json> "<título>"
import fs from 'node:fs';
import * as K from '../js/cofre.js';
import { planejaEntrada } from '../js/calc.js';
const [codigo, arquivo, titulo] = process.argv.slice(2), pub = codigo.trim().replace(/^painel-envio:/, '');
if (K.deB64(pub).length !== 65) throw new Error('código de envio incompleto');
const destino = new URL('../caixa/caixa.json', import.meta.url), caixa = JSON.parse(fs.readFileSync(destino, 'utf8'));
const id = K.b64(crypto.getRandomValues(new Uint8Array(9))).replace(/[+/]/g, 'x');
const dados = { titulo, ...JSON.parse(fs.readFileSync(arquivo, 'utf8')) };
if (dados.formato !== 'painel-dados-2') throw new Error('formato');
// Registro que só completa outro já existente é conferido no painel; aqui, --parcial dispensa a conferência.
if (!process.argv.includes('--parcial')) planejaEntrada({ itens: {} }, dados.itens, true);
caixa.envios.push(await K.trancarEnvio(pub, id, dados));
fs.writeFileSync(destino, `${JSON.stringify(caixa)}\n`);
console.log(id);
