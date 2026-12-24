// SG Cyber Watch Worker. index.html and other files are served as static assets.
// This code handles /videos (page), /videos/<id> (one video), /videos/media/<file> (R2 objects)
// and /briefings/ (two static pages in this repo, with their data and media in R2).
// The bucket is private: visitors can only read videos listed in catalog.json and the files under briefings/.

const SECURITY = {
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
};
const PAGE_CSP = "default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self'; media-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'self' https://*.sharepoint.com https://teams.microsoft.com https://*.teams.microsoft.com https://*.cloud.microsoft; upgrade-insecure-requests";
const BRIEFING_CSP = "default-src 'none'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self'; media-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self' https://*.sharepoint.com https://teams.microsoft.com https://*.teams.microsoft.com https://*.cloud.microsoft; upgrade-insecure-requests";
const KINDS = { daily: "Daily", weekly: "Weekly digest", special: "Special" };
const ID = /^[a-z0-9][a-z0-9-]{0,80}$/;
const TYPES = { mp4: "video/mp4", jpg: "image/jpeg", json: "application/json; charset=utf-8" };
const BRIEFING_FILE = /^\/(briefings)\/media\/((?:ops-room|commanders-brief)\/(?:data\.json|[0-9a-f]{32}\.(?:mp4|jpg)))$/;

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function text(status, body, extra = {}) {
  return new Response(body, { status, headers: { ...SECURITY, "Content-Type": "text/plain; charset=utf-8", "Content-Security-Policy": "default-src 'none'", "Cache-Control": "no-store", ...extra } });
}

async function loadCatalog(env) {
  const obj = await env.VIDEOS.get("catalog.json");
  if (!obj) return [];
  const list = (await obj.json()).videos;
  return (Array.isArray(list) ? list : [])
    .filter((v) => v && ID.test(v.id) && KINDS[v.kind] && /^\d{4}-\d{2}-\d{2}$/.test(v.date))
    .sort((a, b) => b.date.localeCompare(a.date) || a.kind.localeCompare(b.kind));
}

const niceDate = (d) => new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const length = (s) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, "0")}` : "");
const meta = (v) => [KINDS[v.kind], niceDate(v.date), length(v.seconds)].filter(Boolean).map(esc).join(" · ");

function page(videos, current) {
  const title = current ? `${current.title} · SG Cyber Watch` : "SG Cyber Watch videos";
  const player = current
    ? `<p class="k">${meta(current)}</p><h1>${esc(current.title)}</h1>
<video controls playsinline preload="metadata" poster="/videos/media/${current.id}.jpg" src="/videos/media/${current.id}.mp4"></video>
<p class="sum">${esc(current.summary)}</p>
<p><a class="btn" href="/videos/media/${current.id}.mp4?download=1">Download MP4</a></p>`
    : `<h1>Videos</h1><p class="sum">No videos are published yet.</p>`;
  const rows = videos.map((v) => `<li${v === current ? ' class="on" aria-current="page"' : ""}><a href="/videos/${v.id}">${esc(v.title)}</a><span>${meta(v)}</span></li>`).join("\n");
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(current ? current.summary : "Short video briefings on Singapore cyber incidents and advisories.")}">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Red+Hat+Display:wght@700&family=Red+Hat+Text:wght@400;700&display=swap">
<style>
:root{color-scheme:light dark;--bg:light-dark(#fff,#070f26);--ink:light-dark(#14161a,#eef1f8);--mute:light-dark(#5a6275,#a3abc0);--line:light-dark(#dfe3ec,#26304d);--link:light-dark(#1240b0,#8fb0ff)}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 "Red Hat Text",system-ui,sans-serif}
.bar{background:#0b1f4b;padding:14px max(5vw,16px)}.bar a{color:#fff;font-weight:700;text-decoration:none}
main{max-width:960px;margin:0 auto;padding:28px 16px 56px}
h1,h2{font-family:"Red Hat Display",system-ui,sans-serif;letter-spacing:-.02em;line-height:1.15;margin:0 0 16px}
h1{font-size:clamp(26px,4vw,40px)}h2{font-size:22px;margin-top:40px}
.k{margin:0 0 6px;color:var(--mute);font-size:14px}.sum{max-width:70ch}
video{display:block;width:100%;aspect-ratio:16/9;background:#000;border-radius:6px}
a{color:var(--link)}.btn{display:inline-block;border:1px solid var(--line);border-radius:4px;padding:10px 16px;text-decoration:none}
ul{list-style:none;margin:0;padding:0}li{padding:12px 0 12px 12px;border-top:1px solid var(--line);border-left:3px solid transparent}
li.on{border-left-color:#e0115f}li a{font-weight:700}li span{display:block;color:var(--mute);font-size:14px}
a:focus-visible,video:focus-visible{outline:3px solid #e0115f;outline-offset:2px}
</style></head><body>
<div class="bar"><a href="/">&larr; Singapore Cyber Watch</a></div>
<main>${player}${rows ? `<h2>All videos</h2><ul>${rows}</ul>` : ""}</main></body></html>`;
}

async function media(request, env, url, videos) {
  const m = /^\/videos\/media\/([a-z0-9-]+)\.(mp4|jpg)$/.exec(url.pathname);
  if (!m || !videos.some((v) => v.id === m[1])) return text(404, "Not found");
  return serve(request, env, url, `${m[1]}.${m[2]}`, `sg-cyber-watch-${m[1]}.${m[2]}`);
}

async function briefing(request, env, url) {
  if (url.pathname.startsWith("/briefings/media/")) {
    const m = BRIEFING_FILE.exec(url.pathname);
    return m ? serve(request, env, url, `${m[1]}/${m[2]}`, `sg-cyber-watch-${m[2].replace("/", "-")}`) : text(404, "Not found");
  }
  const res = await env.ASSETS.fetch(request);
  const out = new Response(res.body, res);
  out.headers.set("Content-Security-Policy", BRIEFING_CSP);
  return out;
}

// Sends one R2 object, with ranges, ETags and an optional download name.
async function serve(request, env, url, key, name) {
  const type = key.split(".").pop();
  const headers = new Headers({ ...SECURITY, "Content-Type": TYPES[type], "Content-Security-Policy": "default-src 'none'; media-src 'self'", "Cache-Control": type === "json" ? "public, max-age=300, must-revalidate" : "public, max-age=3600", "Accept-Ranges": "bytes" });
  if (url.searchParams.has("download")) headers.set("Content-Disposition", `attachment; filename="${name}"`);

  if (request.method === "HEAD") {
    const head = await env.VIDEOS.head(key);
    if (!head) return text(404, "Not found");
    headers.set("ETag", head.httpEtag);
    headers.set("Content-Length", String(head.size));
    return new Response(null, { headers });
  }

  let ranged = /^bytes=(\d+-\d*|-\d+)$/.test(request.headers.get("Range") || "");
  const ifRange = request.headers.get("If-Range");
  if (ranged && ifRange) ranged = (await env.VIDEOS.head(key))?.httpEtag === ifRange;
  let obj;
  try {
    obj = await env.VIDEOS.get(key, { onlyIf: request.headers, ...(ranged ? { range: request.headers } : {}) });
  } catch (e) {
    if (!ranged || !/\(10039\)/.test(String(e?.message))) throw e;
    const size = (await env.VIDEOS.head(key))?.size ?? 0;
    return text(416, "Range not satisfiable", { "Content-Range": `bytes */${size}` });
  }
  if (!obj) return text(404, "Not found");
  headers.set("ETag", obj.httpEtag);
  if (!obj.body) {
    const cached = request.headers.has("If-None-Match") || request.headers.has("If-Modified-Since");
    return new Response(null, { status: cached ? 304 : 412, headers });
  }
  if (ranged && obj.range) {
    const { offset = 0, length: len = obj.size - offset } = obj.range;
    headers.set("Content-Range", `bytes ${offset}-${offset + len - 1}/${obj.size}`);
    headers.set("Content-Length", String(len));
    return new Response(obj.body, { status: 206, headers });
  }
  headers.set("Content-Length", String(obj.size));
  return new Response(obj.body, { headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const isBriefing = url.pathname.startsWith("/briefings/");
    if (!isBriefing && url.pathname !== "/videos" && !url.pathname.startsWith("/videos/")) return env.ASSETS.fetch(request);
    if (request.method !== "GET" && request.method !== "HEAD") return text(405, "Method not allowed", { Allow: "GET, HEAD" });

    if (isBriefing) return briefing(request, env, url);

    const videos = await loadCatalog(env);
    if (url.pathname.startsWith("/videos/media/")) return media(request, env, url, videos);

    const id = url.pathname.slice("/videos/".length);
    const current = id ? videos.find((v) => v.id === id) : videos[0];
    if (id && !current) return text(404, "Video not found");
    return new Response(request.method === "HEAD" ? null : page(videos, current), {
      headers: { ...SECURITY, "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": PAGE_CSP, "Cache-Control": "public, max-age=300, must-revalidate" },
    });
  },
};
