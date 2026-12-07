// Roda no GitHub Actions: abre o Instagram num Chromium de verdade, com o cookie
// de sessao guardado no segredo IG_SESSIONID, e coloca no catalogo as fotos novas
// do @stephany_fashion_.
// Variaveis: IG_SESSIONID (obrigatoria), IG_DS_USER_ID (recomendada), IG_USUARIO.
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

const lerJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
const dados = lerJson(pecasPath);
const vistos = fs.existsSync(vistosPath)
  ? lerJson(vistosPath)
  : { vistos: [] };
if (!Array.isArray(vistos.vistos)) vistos.vistos = [];
const vistosIniciais = vistos.vistos.length;

const limpar = (t) =>
  String(t)
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, '')
    .replace(/#\S+/g, '')
    .replace(/@\S+/g, '')
    .replace(/\s+/g, ' ')
    .trim();

function legendaLimpa(info) {
  const fontes = [info.desc, info.artigo, info.titulo];
  for (const fonte of fontes) {
    if (!fonte) continue;
    let s = String(fonte);
    const citado = s.match(/"([\s\S]+)"/);
    if (citado && citado[1].trim()) s = citado[1];
    s = s.replace(/^@[\w.]+ (no|on) Instagram:?\s*/i, '');
    s = s.replace(/^\d+ likes?, \d+ comments?[^:]*:\s*/i, '');
    s = s.replace(/^\d+ curtidas?, \d+ coment[^:]*:\s*/i, '');
    s = s.replace(/^"|"$/g, '').trim();
    if (s) return s;
  }
  return '';
}

function nomeDaPeca(legenda) {
  const primeira = String(legenda).split(/\n/)[0] || '';
  const frase = limpar(primeira).split(/[.!?;|]/)[0] || '';
  const nome = frase.trim();
  if (!nome) return 'Peça nova';
  return nome.length > 60 ? nome.slice(0, 57).trimEnd() + '...' : nome;
}

function precoDaPeca(legenda) {
  const texto = String(legenda);
  const padroes = [
    /(?:R\$|valor|pre[cç]o)\s*[:\-]?\s*(\d{1,3}(?:\.\d{3})*(?:,\d{2})?)/i,
    /(\d{1,3}(?:\.\d{3})*,\d{2})\s*(?:reais|brl)/i
  ];
  for (const re of padroes) {
    const m = texto.match(re);
    if (!m) continue;
    const n = Number(m[1].replace(/\./g, '').replace(',', '.'));
    if (Number.isFinite(n) && n > 0) return n;
  }
  return null;
}

function detalheDaPeca(legenda) {
  const linhas = String(legenda)
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(1)
    .filter((l) => !/(R\$|valor|pre[cç]o|reais)/i.test(l));
  const txt = linhas.join(' | ').replace(/\s+/g, ' ').trim();
  if (!txt) return '';
  const arrumado = txt.replace(/\btm\b\.?\s*[uú]nico/i, 'Tamanho único');
  return arrumado.length > 80 ? arrumado.slice(0, 77) + '...' : arrumado;
}

async function main() {
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const context = await browser.newContext({
    userAgent: UA,
    locale: 'pt-BR',
    timezoneId: 'America/Manaus',
    viewport: { width: 1280, height: 900 }
  });

  const cookies = [
    { name: 'sessionid', value: sessao, domain: '.instagram.com', path: '/', httpOnly: true, secure: true, sameSite: 'None' }
  ];
  if (dsUser) {
    cookies.push({ name: 'ds_user_id', value: dsUser, domain: '.instagram.com', path: '/', httpOnly: false, secure: true, sameSite: 'None' });
  }
  await context.addCookies(cookies);

  const page = await context.newPage();
  await page.goto('https://www.instagram.com/' + usuario + '/', { waitUntil: 'domcontentloaded', timeout: 60000 });

  let entrou = false;
  for (let i = 0; i < 45; i++) {
    const estado = await page
      .evaluate(() => ({
        tamanho: (document.body ? document.body.innerText : '').length,
        pronto: !!document.querySelector('main')
      }))
      .catch(() => ({ tamanho: 0, pronto: false }));
    if (estado.pronto || estado.tamanho > 0) {
      entrou = true;
      break;
    }
    await page.waitForTimeout(1000);
  }
  if (!entrou) {
    const onde = page.url();
    const titulo = await page.title().catch(() => '?');
    const corpo = await page.evaluate(() => (document.body ? document.body.innerText : '').replace(/\s+/g, ' ').slice(0, 220)).catch(() => '?');
    console.error('DIAG url: ' + onde);
    console.error('DIAG titulo: ' + titulo);
    console.error('DIAG texto: ' + corpo);
    console.error('FALHA: nao abriu o perfil (sessao expirada ou Instagram bloqueou o acesso).');
    await browser.close();
    process.exit(1);
  }

  const semSessao = await page.evaluate(() => /Entrar|Log in/i.test((document.body.innerText || '').slice(0, 400)) && !document.querySelector('main'));
  if (semSessao) {
    console.error('FALHA: sessao do Instagram expirada (a pagina pediu login).');
    await browser.close();
    process.exit(1);
  }

  // rola um pouco para carregar os posts mais recentes
  for (let i = 0; i < 3; i++) {
    await page.mouse.wheel(0, 1200);
    await page.waitForTimeout(1200);
  }

  const links = await page.evaluate(() => {
    const out = [];
    document.querySelectorAll('main a[href*="/p/"], main a[href*="/reel/"]').forEach((a) => {
      const m = a.getAttribute('href').match(/\/(?:p|reel)\/([A-Za-z0-9_-]+)/);
      if (m) out.push(m[1]);
    });
    return out;
  });
  const codigos = [...new Set(links)];
  console.log('posts encontrados no perfil: ' + codigos.length);

  const novos = codigos.filter((c) => !vistos.vistos.includes(c));
  const adicionadas = [];

  for (const codigo of novos) {
    const id = 'stephany-' + codigo;
    if (dados.pecas.some((p) => p.id === id)) {
      vistos.vistos.push(codigo);
      continue;
    }
    try {
      await page.goto('https://www.instagram.com/p/' + codigo + '/', { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForTimeout(3000);

      let info = null;
      for (let tent = 0; tent < 8; tent++) {
        info = await page.evaluate(() => {
          const meta = (p) => {
            const el = document.querySelector('meta[property="' + p + '"]');
            return el ? el.getAttribute('content') : '';
          };
          const art = document.querySelector('article');
          // og:image vem quadrada (corte 640x640); a img do artigo e a foto completa.
          const fotoGrande = (document.querySelector('article img[srcset]') || document.querySelector('article img[src*="fbcdn"]') || {}).src || '';
          return {
            foto: fotoGrande || meta('og:image'),
            desc: meta('og:description'),
            titulo: meta('og:title'),
            artigo: art ? art.innerText : ''
          };
        });
        if (info && ((info.desc || '').includes('"') || (info.artigo || '').length > 20)) break;
        await page.waitForTimeout(1500);
      }
      if (!info || !info.foto) {
        info = info || {};
      }

      if (!info.foto) throw new Error('sem foto no post');

      const resp = await context.request.get(info.foto, { headers: { referer: 'https://www.instagram.com/' } });
      if (!resp.ok()) throw new Error('foto HTTP ' + resp.status());
      const buf = await resp.body();
      if (buf.length < 2000) throw new Error('foto pequena demais');

      const nomeArquivo = codigo + '.jpg';
      fs.mkdirSync(path.join(src, 'img', 'web'), { recursive: true });
      fs.writeFileSync(path.join(src, 'img', 'web', nomeArquivo), buf);

      const legenda = legendaLimpa(info);
      const peca = {
        id,
        nome: nomeDaPeca(legenda),
        detalhe: detalheDaPeca(legenda),
        preco: precoDaPeca(legenda),
        foto: nomeArquivo,
        origem: 'https://www.instagram.com/p/' + codigo + '/'
      };
      dados.pecas.unshift(peca);
      adicionadas.push(peca);
      vistos.vistos.push(codigo);
    } catch (e) {
      console.error('pulei ' + codigo + ': ' + e.message);
    }
  }

  await browser.close();

  const mudouVistos = vistos.vistos.length !== vistosIniciais;
  vistos.vistos = vistos.vistos.slice(-200);
  vistos.atualizado = new Date().toISOString().slice(0, 10);
  if (mudouVistos) {
    fs.writeFileSync(vistosPath, JSON.stringify(vistos, null, 2) + '\n', 'utf8');
  }

  if (adicionadas.length) {
    dados.atualizado = new Date().toISOString().slice(0, 10);
    fs.writeFileSync(pecasPath, JSON.stringify(dados, null, 2) + '\n', 'utf8');
    require('./build.js');
    for (const p of adicionadas) {
      console.log('nova: ' + p.nome + ' | ' + (p.preco == null ? 'Sob consulta' : 'R$ ' + p.preco.toFixed(2)));
    }
  } else {
    console.log('sem peca nova');
  }
}

main().catch((e) => {
  console.error('FALHA: ' + e.message);
  process.exit(1);
});
