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
(out/'index.html').write_text(s)
for f in ['logo.png', 'icon.png', 'wm.svg']:
    shutil.copy(src/f, out/f)
shutil.copytree(src/'sp', out/'sp', dirs_exist_ok=True)
here = pathlib.Path(__file__).parent
for f in ['supabase.js', 'gr-auth.js']:
    if (here/f).exists() and (here/f).resolve() != (out/f).resolve(): shutil.copy(here/f, out/f)

print('ok', out)
