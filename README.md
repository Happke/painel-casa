# painel-casa

Página estática. Este repositório contém apenas o programa: nenhum dado, senha ou endereço de dados fica aqui.
Os dados são criptografados no navegador (AES-256-GCM, chave protegida por senha com PBKDF2-SHA-256) antes de sair do aparelho.

- `js/`: contas, criptografia, gravação, leitura de documentos e telas
- `ponte/ponte.gs`: programa instalado na planilha que guarda o cofre criptografado
- `lib/`: pdf.js e tesseract.js, sem alterações de funcionamento, com suas licenças
- parte reservada (`js/reserva.js`): descontos e dívidas individuais de cada pessoa só abrem com a senha dela; no cofre comum ficam a soma dos descontos por ciclo e as amortizações pagas
- `caixa/`: caixa de entrada; guarda só envios já trancados, que apenas o painel aberto com senha destranca
- `ferramentas/trancar.mjs`: tranca um arquivo de dados com o código público de envio
- `testes/`: rode com `npm test` (nomes e valores inventados)
