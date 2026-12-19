# Groove Radar

Panel personal de descubrimiento de música house: temas nuevos según tus gustos, tendencias y underground, parecidos, listas y sesiones. Con cuentas por email (Supabase).

- `public/` es la web que se publica (Vercel sirve esta carpeta).
- `public/config.js` lleva la URL del proyecto de Supabase y la clave pública (anon).
- `db/schema.sql` crea las tablas `sessions` y `reactions` con seguridad por usuario (RLS).
- `tools/build-web.py` regenera `public/` a partir del panel: `python3 tools/build-web.py <carpeta del panel> public`.

## Perfil por playlist (usuarios nuevos)

- Al registrarse (o desde el menú de la cuenta → «Mi playlist de gustos») cada persona puede pegar una playlist **pública** de Spotify o YouTube.
- La función de Supabase `perfil` (`supabase/functions/perfil/index.ts`) lee la playlist, busca sus artistas en Deezer (API pública, sin clave), añade artistas parecidos y saca novedades de los últimos 120 días con puntuación (artista 38, género 24, novedad 20, popularidad 17).
- El resultado se guarda en la tabla `user_profile` (`db/perfil.sql`, RLS: cada uno solo ve el suyo) y la web lo usa en lugar del catálogo house. Se refresca solo cada 7 días al entrar.
- Quien no pega playlist (por ejemplo David) ve el panel house de siempre.
