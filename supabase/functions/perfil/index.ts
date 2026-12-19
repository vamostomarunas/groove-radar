// Groove Radar · función "perfil"
// Lee una playlist pública de Spotify o YouTube, saca los artistas que escucha la persona
// y busca novedades parecidas en Deezer (API pública, sin clave). Guarda el resultado en
// la tabla user_profile de esa persona (con su propia sesión: RLS).
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });

type PTrack = { t: string; a: string[]; sp?: string; mix?: string };

/* ---------------- utilidades ---------------- */
const norm = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\(.*?\)|\[.*?\]/g, "")
    .replace(/feat\.?.*$|ft\.?.*$/, "").replace(/[^a-z0-9]+/g, " ").trim();
const splitArtists = (s: string) =>
  s.split(/\s*(?:,|&| x | X |\bfeat\.?|\bft\.?|\bvs\.?|\band\b)\s*/i).map((x) => x.trim()).filter(Boolean);
const splitMix = (title: string) => {
  const m = title.match(/^(.*?)\s*[\(\[]([^\)\]]*(?:mix|edit|remix|dub|version|rework|vip)[^\)\]]*)[\)\]]\s*$/i);
  return m ? { t: m[1].trim(), mix: m[2].trim() } : { t: title.trim(), mix: "" };
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ---------------- Deezer con límite de ritmo (50 peticiones / 5 s) ---------------- */
let last = 0;
const cache = new Map<string, unknown>();
async function dz(path: string): Promise<any> {
  if (cache.has(path)) return cache.get(path);
  for (let i = 0; i < 3; i++) {
    const wait = last + 115 - Date.now();
    last = Math.max(Date.now(), last + 115);
    if (wait > 0) await sleep(wait);
    try {
      const r = await fetch("https://api.deezer.com" + path, { headers: { "User-Agent": UA, "Accept-Language": "es" } });
      const j = await r.json();
      if (j?.error?.code === 4) { await sleep(1500); continue; } // cuota: esperar
      cache.set(path, j);
      return j;
    } catch (_) { await sleep(400); }
  }
  return null;
}
async function pool<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k]); }
  }));
  return out;
}

/* ---------------- lectura de playlists ---------------- */
async function readSpotify(id: string, kind: string): Promise<{ name: string; tracks: PTrack[] }> {
  const r = await fetch(`https://open.spotify.com/embed/${kind}/${id}`, { headers: { "User-Agent": UA, "Accept-Language": "es,en" } });
  if (!r.ok) throw new Error("Spotify no deja leer esa playlist (¿es pública?)");
  const html = await r.text();
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) throw new Error("No se pudo leer la playlist de Spotify");
  const data = JSON.parse(m[1]);
  const ent = data?.props?.pageProps?.state?.data?.entity;
  const list = ent?.trackList || [];
  const tracks: PTrack[] = list.map((x: any) => {
    const { t, mix } = splitMix(x.title || "");
    return { t, mix, a: splitArtists(x.subtitle || ""), sp: (x.uri || "").split(":").pop() };
  }).filter((x: PTrack) => x.t && x.a.length);
  return { name: ent?.name || ent?.title || "Tu playlist", tracks };
}
function walk(o: any, key: string, out: any[] = []): any[] {
  if (!o || typeof o !== "object") return out;
  if (Array.isArray(o)) { for (const v of o) walk(v, key, out); return out; }
  for (const k in o) { if (k === key) out.push(o[k]); else walk(o[k], key, out); }
  return out;
}
const txt = (x: any) => x?.simpleText || (x?.runs || []).map((r: any) => r.text).join("") || x?.content || "";
async function readYouTube(list: string): Promise<{ name: string; tracks: PTrack[] }> {
  const r = await fetch(`https://www.youtube.com/playlist?list=${list}&hl=en&gl=ES`, {
    headers: { "User-Agent": UA, "Accept-Language": "en", Cookie: "CONSENT=YES+cb; SOCS=CAI" },
  });
  if (!r.ok) throw new Error("YouTube no deja leer esa playlist (¿es pública?)");
  const html = await r.text();
  const m = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/) || html.match(/ytInitialData"\]\s*=\s*(\{[\s\S]*?\});/);
  if (!m) throw new Error("No se pudo leer la playlist de YouTube");
  const data = JSON.parse(m[1]);
  const name = txt(data?.metadata?.playlistMetadataRenderer?.title ? { simpleText: data.metadata.playlistMetadataRenderer.title } : null) || "Tu playlist";
  const rows: { title: string; ch: string }[] = [];
  for (const v of walk(data, "playlistVideoRenderer")) rows.push({ title: txt(v.title), ch: txt(v.shortBylineText) });
  for (const v of walk(data, "lockupViewModel")) {
    const md = v?.metadata?.lockupMetadataViewModel;
    if (md) rows.push({ title: txt(md.title), ch: txt(md?.metadata?.contentMetadataViewModel?.metadataRows?.[0]?.metadataParts?.[0]?.text) });
  }
  const tracks: PTrack[] = [];
  for (const { title, ch } of rows) {
    const clean = title.replace(/\s*[\(\[][^\)\]]*(official|video|audio|lyric|visuali[sz]er|\bhd\b|4k)[^\)\]]*[\)\]]/gi, "").trim();
    const p = clean.split(/\s[-–—]\s/);
    let a: string[], t: string;
    if (p.length >= 2) { a = splitArtists(p[0]); t = p.slice(1).join(" - "); }
    else { a = splitArtists(ch.replace(/\s*-\s*Topic$/i, "").replace(/VEVO$/i, "")); t = clean; }
    const ft = t.match(/\s+(?:ft\.?|feat\.?)\s+(.*)$/i);
    if (ft) { a = [...a, ...splitArtists(ft[1])]; t = t.slice(0, ft.index); }
    const s = splitMix(t);
    if (s.t && a.length) tracks.push({ t: s.t, mix: s.mix, a });
  }
  return { name, tracks };
}
function parseUrl(u: string): { src: "sp" | "yt"; id: string; kind: string } | null {
  u = u.trim();
  let m = u.match(/open\.spotify\.com\/(?:intl-[a-z]+\/)?(playlist|album)\/([A-Za-z0-9]+)/) || u.match(/spotify:(playlist|album):([A-Za-z0-9]+)/);
  if (m) return { src: "sp", kind: m[1], id: m[2] };
  m = u.match(/[?&]list=([A-Za-z0-9_-]+)/);
  if (m && /youtu/.test(u)) return { src: "yt", kind: "playlist", id: m[1] };
  return null;
}

/* ---------------- perfil y recomendaciones ---------------- */
async function build(url: string) {
  const p = parseUrl(url);
  if (!p) throw new Error("Pega el enlace de una playlist de Spotify o de YouTube");
  const pl = p.src === "sp" ? await readSpotify(p.id, p.kind) : await readYouTube(p.id);
  if (pl.tracks.length < 3) throw new Error("La playlist tiene muy pocos temas o no es pública");

  // artistas por número de temas
  const cnt = new Map<string, { name: string; n: number }>();
  for (const t of pl.tracks) for (const a of t.a.slice(0, 3)) {
    const k = norm(a); if (!k) continue;
    const o = cnt.get(k) || { name: a, n: 0 }; o.n++; cnt.set(k, o);
  }
  const topA = [...cnt.values()].sort((x, y) => y.n - x.n).slice(0, 22);
  const maxN = topA[0]?.n || 1;

  // artistas en Deezer
  const found = (await pool(topA, 4, async (a) => {
    const j = await dz(`/search/artist?q=${encodeURIComponent(a.name)}&limit=3`);
    const hit = (j?.data || []).find((x: any) => norm(x.name) === norm(a.name)) || null;
    return hit ? { id: hit.id, name: hit.name, fans: hit.nb_fan, w: a.n / maxN } : null;
  })).filter(Boolean) as { id: number; name: string; fans: number; w: number }[];
  if (!found.length) throw new Error("No reconozco a los artistas de esa playlist");
  const own = new Map(found.map((a) => [a.id, a]));

  // artistas parecidos
  const rel = new Map<number, { id: number; name: string; fans: number; w: number; via: string }>();
  await pool(found.slice(0, 12), 4, async (a) => {
    const j = await dz(`/artist/${a.id}/related?limit=10`);
    (j?.data || []).forEach((r: any, i: number) => {
      if (own.has(r.id)) return;
      const w = a.w * (1 - i * 0.06) * 0.8;
      const o = rel.get(r.id);
      if (!o || o.w < w) rel.set(r.id, { id: r.id, name: r.name, fans: r.nb_fan, w: Math.min(0.95, (o?.w || 0) * 0.3 + w), via: a.name });
    });
  });
  const relTop = [...rel.values()].sort((x, y) => y.w - x.w).slice(0, 34);

  // lanzamientos recientes
  const today = new Date();
  const ageD = (d: string) => (today.getTime() - new Date(d + "T12:00:00Z").getTime()) / 864e5;
  const genreN = new Map<string, number>();
  const albums: { id: number; artist: any; own: boolean }[] = [];
  await pool([...found.map((a) => ({ a, own: true })), ...relTop.map((a) => ({ a, own: false }))], 4, async ({ a, own: isOwn }) => {
    const j = await dz(`/artist/${a.id}/albums?limit=12`);
    for (const al of j?.data || []) {
      if (!al.release_date) continue;
      const d = ageD(al.release_date);
      if (d < -1 || d > 120) continue;
      albums.push({ id: al.id, artist: a, own: isOwn });
    }
  });
  const seenAl = new Set<number>();
  const albList = albums.filter((x) => !seenAl.has(x.id) && seenAl.add(x.id)).slice(0, 90);
  const details = await pool(albList, 4, async (x) => ({ x, d: await dz(`/album/${x.id}`) }));

  const NOGEN = /film|jeux|game|juego|cine|kids|enfant|infantil|bande originale|soundtrack|sonora/i;
  for (const { x, d } of details) if (x.own && d?.genres?.data) for (const g of d.genres.data) if (!NOGEN.test(g.name)) genreN.set(g.name, (genreN.get(g.name) || 0) + 1);
  // si las novedades de sus artistas no dan géneros, los saca de sus temas más escuchados
  if (genreN.size < 2) {
    await pool(found.slice(0, 6), 3, async (a) => {
      const j = await dz(`/artist/${a.id}/top?limit=3`);
      for (const t of j?.data || []) {
        const al = await dz(`/album/${t.album?.id}`);
        for (const g of al?.genres?.data || []) if (!NOGEN.test(g.name)) genreN.set(g.name, (genreN.get(g.name) || 0) + 1);
      }
    });
  }
  const gMax = Math.max(1, ...genreN.values());

  const have = new Set(pl.tracks.map((t) => norm(t.t) + "|" + norm(t.a[0])));
  const out: any[] = [];
  const seenT = new Set<string>();
  for (const { x, d } of details) {
    if (!d?.tracks?.data) continue;
    const genres: string[] = (d.genres?.data || []).map((g: any) => g.name).filter((g: string) => !NOGEN.test(g));
    if ((d.genres?.data || []).length && !genres.length) continue;
    if (/grand theft auto|\bgta ?(v|vi|6)\b|original score|soundtrack|banda sonora/i.test(d.title + " " + (d.artist?.name || ""))) continue;
    const gFit = Math.max(0, ...genres.map((g) => (genreN.get(g) || 0) / gMax));
    const tr = [...d.tracks.data].sort((a: any, b: any) => (b.rank || 0) - (a.rank || 0)).slice(0, d.record_type === "album" ? 2 : 3);
    for (const t of tr) {
      const title = t.title_short || t.title;
      const mix = (t.title_version || "").replace(/^\(|\)$/g, "");
      const k = norm(title) + "|" + norm(t.artist?.name || "");
      if (have.has(k) || seenT.has(k)) continue;
      if (/radio edit|short edit/i.test(mix) || /\(from [^)]*(gta|grand theft auto|soundtrack|motion picture)/i.test(t.title || "")) continue;
      seenT.add(k);
      const age = ageD(d.release_date);
      const aff = x.own ? 0.75 + 0.25 * x.artist.w : x.artist.w;
      const pop = Math.min(1, (t.rank || 0) / 600000);
      const s = Math.round(Math.min(99, 38 * aff + 24 * gFit + 20 * Math.max(0, 1 - age / 120) + 17 * pop));
      const why: string[] = [];
      if (x.own) why.push(norm(t.artist?.name || "") === norm(x.artist.name) ? `Artista de tu playlist: ${x.artist.name}` : `Novedad en la que sale ${x.artist.name}, de tu playlist`);
      else why.push(`Parecido a ${(x.artist as any).via}, que escuchas`);
      if (genres[0] && gFit > 0.3) why.push(`Género que más escuchas: ${genres[0]}`);
      why.push(age <= 14 ? "Acaba de salir" : `Salió hace ${Math.round(age)} días`);
      if (pop > 0.6) why.push("Muy escuchado ahora en Deezer");
      const fans = x.artist.fans || 0;
      const cat = (x.own ? "f" : "") + (pop > 0.55 ? "t" : "") + (!x.own && pop < 0.3 && fans < 80000 ? "u" : "");
      out.push({ dz: t.id, t: title, a: [t.artist?.name, ...((t.contributors || []).map((c: any) => c.name))].filter(Boolean).join(", "),
        mix, lab: d.label || "", date: d.release_date, g: genres[0] || "Otros", img: d.cover_medium || "", s, why, cat, pc: Math.round(pop * 100) });
    }
  }
  // variedad: cada tema extra del mismo artista baja un poco en el orden
  out.sort((a, b) => b.s - a.s);
  const perA = new Map<string, number>();
  for (const r of out) { const k = norm(r.a.split(",")[0]); const n = perA.get(k) || 0; perA.set(k, n + 1); r.o = r.s - n * 7; }
  out.sort((a, b) => b.o - a.o);
  const disc = out.slice(0, 160);
  // BPM de los mejores (Deezer lo da en el detalle del tema; a veces 0)
  await pool(disc.slice(0, 70), 4, async (r) => { const j = await dz(`/track/${r.dz}`); r.bpm = j?.bpm ? Math.round(j.bpm) : null; });

  const discRows = disc.map((r) => ["dz" + r.dz, r.t, r.a, r.mix, r.lab, r.date, r.g, r.bpm ?? null, null, r.img, r.s, r.why, r.cat || "", r.pc]);
  const libRows = pl.tracks.slice(0, 400).map((t, i) => ["pl" + i, t.t, t.a.join(", "), t.mix || "", "", "", "", null, null, null, null, t.sp || null, 1, null]);
  const topGenres = [...genreN.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map((g) => g[0]);
  return {
    name: pl.name, src: p.src, date: today.toISOString().slice(0, 10),
    lib: libRows, disc: discRows,
    summary: { tracks: pl.tracks.length, artists: found.slice(0, 8).map((a) => a.name), genres: topGenres, related: relTop.length },
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const auth = req.headers.get("Authorization") || "";
    const key = Deno.env.get("SUPABASE_ANON_KEY") || "sb_publishable_EE3jvaewBd4vD2plFTIfmg_6aiXPePr"; // clave pública
    const sb = createClient(Deno.env.get("SUPABASE_URL") || "https://ivtshphozwegldhynrie.supabase.co", key, { global: { headers: { Authorization: auth } } });
    const { data: u } = await sb.auth.getUser(auth.replace(/^Bearer\s+/i, ""));
    const body = await req.json();
    const url = body.url;
    if (!u?.user) {
      return json({ error: "Entra en tu cuenta primero" }, 401);
    }
    const prof = await build(String(url || ""));
    const row = { user_id: u.user.id, source_url: url, name: prof.name, src: prof.src, date: prof.date, lib: prof.lib, disc: prof.disc, summary: prof.summary, updated_at: new Date().toISOString() };
    const { error } = await sb.from("user_profile").upsert(row, { onConflict: "user_id" });
    if (error) throw new Error("No se pudo guardar el perfil: " + error.message);
    return json({ ok: true, profile: row });
  } catch (e) {
    return json({ error: String((e as Error).message || e) }, 400);
  }
});
