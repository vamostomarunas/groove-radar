# Groove Radar

Panel personal de descubrimiento de música house: temas nuevos según tus gustos, tendencias y underground, parecidos, listas y sesiones. Con cuentas por email (Supabase).

- `public/` es la web que se publica (Vercel sirve esta carpeta).
- `public/config.js` lleva la URL del proyecto de Supabase y la clave pública (anon).
- `db/schema.sql` crea las tablas `sessions` y `reactions` con seguridad por usuario (RLS).
- `tools/build-web.py` regenera `public/` a partir del panel: `python3 tools/build-web.py <carpeta del panel> public`.
