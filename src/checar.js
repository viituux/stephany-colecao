// Roda no GitHub Actions: ve se o @stephany_fashion_ publicou foto nova,
// adiciona a peca em src/pecas.json e reconstroi o site.
// Precisa do segredo IG_SESSIONID (cookie de sessao do Instagram) e, de
// preferencia, IG_DS_USER_ID. Sem sessao valida o script falha com aviso claro.
const fs = require('fs');
const path = require('path');

const src = __dirname;
const pecasPath = path.join(src, 'pecas.json');
const vistosPath = path.join(src, 'vistos.json');

const usuario = (process.env.IG_USUARIO || 'stephany_fashion_').trim();
const sessao = (process.env.IG_SESSIONID || '').trim();
const dsUser = (process.env.IG_DS_USER_ID || '').trim();

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

if (!sessao) {
  console.error('FALHA: falta o segredo IG_SESSIONID (cookie de sessao do Instagram).');
  process.exit(1);
}

const cookies = 'sessionid=' + sessao + (dsUser ? '; ds_user_id=' + dsUser : '');

const dados = JSON.parse(fs.readFileSync(pecasPath, 'utf8'));
const vistos = fs.existsSync(vistosPath)
  ? JSON.parse(fs.readFileSync(vistosPath, 'utf8'))
  : { vistos: [] };
if (!Array.isArray(vistos.vistos)) vistos.vistos = [];

const limpar = (t) =>
  String(t)
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, '')
    .replace(/#\S+/g, '')
    .replace(/@\S+/g, '')
    .replace(/\s+/g, ' ')
    .trim();

function nomeDaPeca(legenda) {
  const primeira = String(legenda).split(/\n/)[0] || '';
  const frase = limpar(primeira).split(/[.!?;|]/)[0] || '';
  const nome = frase.trim();
  if (!nome) return 'Peça nova';
  return nome.length > 60 ? nome.slice(0, 57).trimEnd() + '...' : nome;
}

function precoDaPeca(legenda) {
  const m = String(legenda).match(/R\$\s?(\d{1,3}(?:\.\d{3})*(?:,\d{2})?)/);
  if (!m) return null;
  const n = Number(m[1].replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
}

async function perfil() {
  const url =
    'https://www.instagram.com/api/v1/users/web_profile_info/?username=' +
    encodeURIComponent(usuario);
  const r = await fetch(url, {
    headers: {
      'user-agent': UA,
      'x-ig-app-id': '936619743392459',
      'x-requested-with': 'XMLHttpRequest',
      accept: '*/*',
      'accept-language': 'pt-BR,pt;q=0.9',
      cookie: cookies,
      referer: 'https://www.instagram.com/' + usuario + '/'
    }
  });
  const txt = await r.text();
  if (!r.ok) {
    throw new Error('perfil HTTP ' + r.status + ': ' + txt.slice(0, 160));
  }
  let j;
  try {
    j = JSON.parse(txt);
  } catch (e) {
    throw new Error('resposta nao era JSON (sessao expirada?): ' + txt.slice(0, 120));
  }
  const u = j && j.data && j.data.user;
  if (!u) throw new Error('perfil sem dados (sessao expirada?)');
  const edges = (u.edge_owner_to_timeline_media && u.edge_owner_to_timeline_media.edges) || [];
  return edges.map((e) => ({
    codigo: e.node.shortcode,
    legenda:
      (e.node.edge_media_to_caption &&
        e.node.edge_media_to_caption.edges &&
        e.node.edge_media_to_caption.edges[0] &&
        e.node.edge_media_to_caption.edges[0].node.text) ||
      '',
    foto: e.node.display_url
  }));
}

async function adicionar(post) {
  const id = 'stephany-' + post.codigo;
  if (dados.pecas.some((p) => p.id === id)) return null;

  const resp = await fetch(post.foto, {
    headers: { 'user-agent': UA, referer: 'https://www.instagram.com/' }
  });
  if (!resp.ok) throw new Error('foto ' + post.codigo + ' HTTP ' + resp.status);
  const buf = Buffer.from(await resp.arrayBuffer());
  if (buf.length < 2000) throw new Error('foto ' + post.codigo + ' pequena demais');

  const nomeArquivo = post.codigo + '.jpg';
  fs.mkdirSync(path.join(src, 'img', 'web'), { recursive: true });
  fs.writeFileSync(path.join(src, 'img', 'web', nomeArquivo), buf);

  const peca = {
    id,
    nome: nomeDaPeca(post.legenda),
    detalhe: '',
    preco: precoDaPeca(post.legenda),
    foto: nomeArquivo,
    origem: 'https://www.instagram.com/p/' + post.codigo + '/'
  };
  dados.pecas.unshift(peca);
  return peca;
}

(async () => {
  const posts = await perfil();
  const novos = posts.filter((p) => p.codigo && !vistos.vistos.includes(p.codigo));
  const adicionadas = [];

  for (const post of novos) {
    try {
      const peca = await adicionar(post);
      if (peca) adicionadas.push(peca);
      vistos.vistos.push(post.codigo);
    } catch (e) {
      console.error('pulei ' + post.codigo + ': ' + e.message);
    }
  }

  vistos.vistos = vistos.vistos.slice(-200);
  vistos.atualizado = new Date().toISOString().slice(0, 10);
  fs.writeFileSync(vistosPath, JSON.stringify(vistos, null, 2) + '\n', 'utf8');

  if (adicionadas.length) {
    dados.atualizado = new Date().toISOString().slice(0, 10);
    fs.writeFileSync(pecasPath, JSON.stringify(dados, null, 2) + '\n', 'utf8');
    require('./build.js');
    for (const p of adicionadas) {
      console.log('nova: ' + p.nome + ' | ' + (p.preco == null ? 'Sob consulta' : 'R$ ' + p.preco.toFixed(2)));
    }
  } else {
    console.log('sem peca nova (' + posts.length + ' posts no perfil, ' + novos.length + ' novos)');
  }
})().catch((e) => {
  console.error('FALHA: ' + e.message);
  process.exit(1);
});
