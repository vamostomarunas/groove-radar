#!/usr/bin/env python3
"""Genera la web propia de Groove Radar a partir de la página del panel (index.html del artifact).
Uso: python3 build-web.py <carpeta del panel> <carpeta de salida>"""
import sys, shutil, pathlib
src, out = map(pathlib.Path, sys.argv[1:3])
out.mkdir(parents=True, exist_ok=True)
s = (src/'index.html').read_text()
inj = '<script src="supabase.js"></script>\n<script src="config.js"></script>\n<script src="gr-auth.js"></script>\n</head>'
assert s.count('</head>') == 1; s = s.replace('</head>', inj)
for a, b in [
  ("ac.querySelector('i').textContent='?';ac.querySelector('b').textContent='Invitado'",
   "ac.querySelector('i').textContent='→';ac.querySelector('b').textContent='Entrar'"),
  ("ac.title='Sin cuenta: tus listas se guardan solo en este navegador'",
   "ac.title='Entra o crea tu cuenta para guardar tus listas'"),
]:
    assert s.count(a) == 1, a; s = s.replace(a, b)

# ---- perfil propio de cada usuario (playlist): solo en la web, el panel de David no cambia ----
import re
s, n = re.subn(r"const DIG_DATE='([0-9-]+)';", r"const GU=window.GR_USER_DATA||null;const BPT=t=>t.bpm||!GU?' · '+(t.bpm??'—')+' BPM':(t.g?' · '+esc(t.g):'');const DIG_DATE=GU?GU.date:'\1';", s); assert n == 1
U = [
  ("const LIBRAW=", "const LIBRAW=GU?GU.lib:"),
  ("const DISCRAW=", "const DISCRAW=GU?GU.disc:"),
  ("const o={id,t,a,mix,lab,date,g,bpm,k,bp:'x/'+id,img,s,why,cat,pc,disc:1};",
   "const o={id,t,a,mix,lab,date,g,bpm,k,bp:id.startsWith('dz')?null:'x/'+id,dz:id.startsWith('dz')?id.slice(2):null,img,s,why,cat,pc,disc:1};"),
  ("const cover=t=>t.img?(",
   "const cover=t=>t.img&&/^https:\\/\\//.test(t.img)?`<span class=\"spr\" style=\"background-image:url(${esc(t.img)});background-size:cover;background-position:center\"></span>`:t.img?("),
  ("const PLATS=t=>{", "const PLATS0=t=>{"),
  ("/* ---------- similitud (parecidos) ---------- */",
   "const PLATS=t=>{const a=PLATS0(t);if(t.dz){a[0][0]='';a.unshift(['main','Deezer','tema exacto · preescucha 30 s','https://www.deezer.com/track/'+t.dz])}return a};\n/* ---------- similitud (parecidos) ---------- */"),
  ("t.sp?'abre tu Me gusta':'buscar'", "t.sp?(GU?'tema exacto':'abre tu Me gusta'):'buscar'"),
  ("const GENS=[", "const GENS=GU?[...new Set(GU.disc.map(r=>r[6]).filter(Boolean))].sort():["),
  ("sacados de Beatport y de ${'41'} sesiones recientes de 1001Tracklists",
   "${GU?'sacados de las novedades de los artistas de tu playlist «'+esc(GU.name)+'» y de otros parecidos':'sacados de Beatport y de 41 sesiones recientes de 1001Tracklists'}"),
  ("<h2>Sonando en sesiones de DJs</h2><p>1001Tracklists, esta semana</p>",
   "<h2>${GU?'Lo más escuchado ahora':'Sonando en sesiones de DJs'}</h2><p>${GU?'según Deezer':'1001Tracklists, esta semana'}</p>"),
  ('<p class="note">Cada semana se revisan',
   '<p class="note">${GU?\'Tus recomendaciones salen de tu playlist «\'+esc(GU.name)+\'»: sus artistas, otros artistas parecidos y lo que han sacado en los últimos 4 meses. Se descarta lo que ya está en tu playlist y se actualiza cada semana cuando entras. El % mide cuánto encaja: artista, género, lo reciente que es y lo que se escucha ahora. Pulsa ♥ o ✕ para ir guardando. La preescucha de 30 s está en Deezer (botón verde de cada ficha).\':\'\'}<span ${GU?\'hidden\':\'\'}>Cada semana se revisan'),
  ('(botón verde de cada ficha).</p>', '(botón verde de cada ficha).</span></p>'),
  ("'Lo que está en el Top 100 o Hype 100 de Beatport y lo que más se pincha en las sesiones recientes de 1001Tracklists, filtrado por tu estilo.'",
   "GU?'Lo que más se está escuchando ahora de los artistas de tu playlist y de otros parecidos.':'Lo que está en el Top 100 o Hype 100 de Beatport y lo que más se pincha en las sesiones recientes de 1001Tracklists, filtrado por tu estilo.'"),
  ("'Temas que encajan con tu biblioteca pero no están en los charts ni en sesiones famosas, la mayoría de sellos pequeños.'",
   "GU?'Artistas parecidos a los tuyos que todavía tienen poco público.':'Temas que encajan con tu biblioteca pero no están en los charts ni en sesiones famosas, la mayoría de sellos pequeños.'"),
  ("'Tus Me gusta de Spotify y las novedades de Wh0, Defected y Toolroom. Pulsa ◎ en un tema para buscar parecidos.'",
   "GU?'Los temas de tu playlist «'+esc(GU.name)+'». Pulsa ◎ en un tema para buscar parecidos.':'Tus Me gusta de Spotify y las novedades de Wh0, Defected y Toolroom. Pulsa ◎ en un tema para buscar parecidos.'"),
  ("${esc(first(t.a))} · ${t.bpm??'—'} BPM${t.k?' · '+t.k:''}", "${esc(first(t.a))}${BPT(t)}${t.k?' · '+t.k:''}"),
  ("${esc(first(t.a))} · ${t.bpm??'—'} BPM${t.lib?' · tuyo':''}", "${esc(first(t.a))}${BPT(t)}${t.lib?' · tuyo':''}"),
  ("${esc(first(x.a))} · ${x.bpm??'—'} BPM · ${x.k||''}", "${esc(first(x.a))}${GU?BPT(x)+(x.k?' · '+x.k:''):' · '+(x.bpm??'—')+' BPM · '+(x.k||'')}"),
  ("<span>${t.bpm??'—'} BPM</span>", "${t.bpm||!GU?`<span>${t.bpm??'—'} BPM</span>`:''}"),
  ("<h2>Novedades de tus artistas y sellos</h2><p>últimas 6 semanas</p>", "<h2>${GU?'Novedades de tus artistas y parecidos':'Novedades de tus artistas y sellos'}</h2><p>${GU?'últimos 4 meses':'últimas 6 semanas'}</p>"),
]
for a, b in U:
    assert s.count(a) == 1, a; s = s.replace(a, b)
(out/'index.html').write_text(s)
for f in ['logo.png', 'icon.png', 'wm.svg']:
    shutil.copy(src/f, out/f)
shutil.copytree(src/'sp', out/'sp', dirs_exist_ok=True)
here = pathlib.Path(__file__).parent
for f in ['supabase.js', 'gr-auth.js']:
    if (here/f).exists() and (here/f).resolve() != (out/f).resolve(): shutil.copy(here/f, out/f)

print('ok', out)
