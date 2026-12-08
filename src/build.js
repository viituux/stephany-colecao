// Gera index.html + img/ na raiz do repositorio a partir de src/pecas.json,
// src/template.html e das fotos em src/img/web.
// Uso: node src/build.js
const fs = require('fs');
const path = require('path');

const src = __dirname;
const raiz = path.join(src, '..');

const dados = JSON.parse(fs.readFileSync(path.join(src, 'pecas.json'), 'utf8'));
const template = fs.readFileSync(path.join(src, 'template.html'), 'utf8');
const templateMasc = fs.readFileSync(path.join(src, 'template-masculino.html'), 'utf8');

const esc = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const brl = (n) =>
  'R$ ' + n.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');

const precoTexto = (p) => {
  if (p.preco == null) return 'Sob consulta';
  return typeof p.preco === 'number' ? brl(p.preco) : String(p.preco);
};

const card = (p) => {
  const precoTxt = precoTexto(p);
  const rotuloPreco = p.preco == null ? 'Preço' : typeof p.preco === 'number' ? 'Preço de venda' : 'Preço';
  const origem = p.origem
    ? `\n      <a class="ver-post" href="${esc(p.origem)}" target="_blank" rel="noopener">Ver no Instagram</a>`
    : '';
  return `    <article class="card">
      <div class="foto"><img src="img/${esc(p.foto)}" alt="${esc(p.nome)}" loading="lazy"></div>
      <h2>${esc(p.nome)}</h2>
      <p class="detalhe">${esc(p.detalhe || '')}</p>
      <p class="preco"><small>${rotuloPreco}</small>${precoTxt}</p>
      <a class="btn btn-zap" data-peca="${esc(p.nome)}" data-preco="${p.preco == null ? '' : precoTxt.replace('R$ ', '')}" data-foto="img/${esc(p.foto)}" href="#">Pedir no WhatsApp</a>${origem}
    </article>`;
};

const vazio = `    <div class="vazio">
      <h2>Peças novas chegando</h2>
      <p>A nova coleção está sendo montada. Chama no WhatsApp que eu te aviso assim que as primeiras peças entrarem aqui.</p>
      <a class="btn btn-zap" id="zap-vazio" href="#">Avisar quando chegar</a>
    </div>`;

const itens = dados.pecas.length ? dados.pecas.map(card).join('\n\n') : vazio;

const masculino = Array.isArray(dados.masculino) ? dados.masculino : [];
const itensMasc = masculino.length ? masculino.map(card).join('\n\n') : vazio;

const ogImage = dados.pecas.length
  ? `<meta property="og:image" content="img/${esc(dados.pecas[0].foto)}">`
  : '';

const ogImageMasc =
  masculino.length && !/\.webp$/i.test(masculino[0].foto)
    ? `<meta property="og:image" content="img/${esc(masculino[0].foto)}">`
    : '';

const html = template
  .replace(/\{\{ROTULO\}\}/g, esc(dados.rotulo))
  .replace('{{OG_IMAGE}}', ogImage)
  .replace('<!--ITENS-->', itens);

const htmlMasc = templateMasc
  .replace('{{OG_IMAGE}}', ogImageMasc)
  .replace('<!--ITENS-->', itensMasc);

const pastaImg = path.join(raiz, 'img');
fs.mkdirSync(pastaImg, { recursive: true });
fs.writeFileSync(path.join(raiz, 'index.html'), html, 'utf8');
fs.writeFileSync(path.join(raiz, 'masculino.html'), htmlMasc, 'utf8');

for (const p of dados.pecas) {
  const origem = path.join(src, 'img', 'web', p.foto);
  if (fs.existsSync(origem)) {
    fs.copyFileSync(origem, path.join(pastaImg, p.foto));
  }
}

// copia as fotos masculinas (img/masc) inteiras
const mascOrigem = path.join(src, 'img', 'masc');
const mascDestino = path.join(pastaImg, 'masc');
if (fs.existsSync(mascOrigem)) {
  fs.mkdirSync(mascDestino, { recursive: true });
  for (const nome of fs.readdirSync(mascOrigem)) {
    fs.copyFileSync(path.join(mascOrigem, nome), path.join(mascDestino, nome));
  }
}

// tira do img/ as fotos de pecas que nao existem mais
const usadas = new Set(dados.pecas.map((p) => p.foto));
for (const nome of fs.readdirSync(pastaImg)) {
  const caminho = path.join(pastaImg, nome);
  if (fs.statSync(caminho).isDirectory()) continue;
  if (!usadas.has(nome)) fs.unlinkSync(caminho);
}

console.log(
  'pecas:', dados.pecas.length,
  '| masculino:', masculino.length,
  '| bytes:', Buffer.byteLength(html) + Buffer.byteLength(htmlMasc)
);
