// Worker "colecao" (colecao.stephany.workers.dev)
// Serve o site publicado no GitHub Pages do repo viituux/stephany-colecao,
// liberando apenas as paginas (index.html / masculino.html) e as fotos.
// Deploy: PUT /accounts/{account_id}/workers/scripts/colecao (multipart)
const UP = "https://viituux.github.io/stephany-colecao";
const TYPES = { html: "text/html; charset=utf-8", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };
const IMG_V = "?v=7";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    let path = url.pathname === "/" ? "/index.html" : url.pathname;
    if (path === "/masculino" || path === "/masculino/") path = "/masculino.html";
    if (!/^\/(index\.html|masculino\.html|img\/[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)|img\/masc\/[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp))$/.test(path)) {
      return new Response("Nao encontrado", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
    }
    const isHtml = path.endsWith(".html");
    const key = "https://colecao.internal" + path + IMG_V;
    if (!isHtml) {
      const hit = await caches.default.match(new Request(key));
      if (hit) return hit;
    }
    const upstream = isHtml
      ? await fetch(UP + path + "?t=" + Date.now())
      : await fetch(UP + path + IMG_V, { cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": 86400, "404": 0, "500-599": 0 } } });
    if (!upstream.ok) {
      return new Response("Nao encontrado", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
    }
    const ext = path.split(".").pop().toLowerCase();
    const res = new Response(upstream.body, {
      status: 200,
      headers: {
        "content-type": TYPES[ext] || "application/octet-stream",
        "cache-control": isHtml ? "public, max-age=60" : "public, max-age=2592000",
        "x-content-type-options": "nosniff"
      }
    });
    if (!isHtml) ctx.waitUntil(caches.default.put(new Request(key), res.clone()));
    return res;
  }
};
