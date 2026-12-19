/* Groove Radar · cuentas con Supabase (email + contraseña) y perfil propio a partir de una playlist.
   Imita claude.use('db') y claude.use('user') para que la app funcione igual fuera de Claude.
   Quien no tiene playlist (por ejemplo, el dueño) ve el panel house tal cual. */
(function(){
  const C = window.GR_CONFIG || {};
  const ok = C.supabaseUrl && C.supabaseAnonKey && !/PEGA_AQUI/.test(C.supabaseUrl + C.supabaseAnonKey) && window.supabase;
  const sb = ok ? window.supabase.createClient(C.supabaseUrl, C.supabaseAnonKey) : null;
  const REF = ((C.supabaseUrl || '').match(/^https:\/\/([^.]+)/) || [])[1] || '';
  const PKEY = 'gr-prof-';
  let session = null;

  /* ---------- arranque: si este usuario tiene perfil guardado, la app lo usa ---------- */
  try {
    const tok = JSON.parse(localStorage.getItem('sb-' + REF + '-auth-token') || 'null');
    const id = tok && tok.user && tok.user.id;
    const c = id && localStorage.getItem(PKEY + id);
    if (c) window.GR_USER_DATA = JSON.parse(c);
  } catch (e) {}

  const ready = sb ? sb.auth.getSession().then(r => { session = r.data.session; }) : Promise.resolve();

  /* ---------- db: rutas "…/sessions/<id>" y "…/reactions/<id>" ---------- */
  const TBL = { sessions: 'sessions', reactions: 'reactions' };
  const parse = p => { const s = p.split('/'); return s.length % 2 ? { t: TBL[s[s.length-1]] } : { t: TBL[s[s.length-2]], id: s[s.length-1] }; };
  const uid = () => session && session.user.id;
  const row = (t, id, d) => t === 'sessions'
    ? { user_id: uid(), id, name: d.name || '', ids: d.ids || [], upd: d.upd || Date.now() }
    : { user_id: uid(), track_id: id, v: d.v, at: d.at || Date.now() };
  const db = {
    doc(path){
      const { t, id } = parse(path);
      const key = t === 'sessions' ? 'id' : 'track_id';
      return {
        async set(d){ const { error } = await sb.from(t).upsert(row(t, id, d), { onConflict: 'user_id,' + key }); if (error) throw error; },
        async delete(){ const { error } = await sb.from(t).delete().eq('user_id', uid()).eq(key, id); if (error) throw error; }
      };
    },
    collection(path){
      const { t } = parse(path);
      return {
        onSnapshot(cb, onErr){
          sb.from(t).select('*').eq('user_id', uid()).then(({ data, error }) => {
            if (error) { onErr && onErr(error); return; }
            const docs = (data || []).map(r => t === 'sessions'
              ? { id: r.id, data: () => ({ name: r.name, ids: r.ids, upd: Number(r.upd) }) }
              : { id: r.track_id, data: () => ({ v: r.v, at: Number(r.at) }) });
            cb({ docs, metadata: { fromCache: false } });
          });
          return () => {};
        }
      };
    }
  };
  const me = () => { const u = session.user; return { id: u.id, name: (u.user_metadata && u.user_metadata.name) || u.email.split('@')[0] }; };
  const user = { async me(){ return me(); }, async id(){ return uid(); }, async isOwner(){ return false; } };

  window.claude = { use: async name => {
    await ready;
    if (!sb || !session) return null;
    if (name === 'db') return db;
    if (name === 'user') return user;
    return null;
  }};

  /* ---------- perfil a partir de una playlist ---------- */
  const saveCache = p => { try { localStorage.setItem(PKEY + uid(), JSON.stringify({ name: p.name, date: p.date, lib: p.lib, disc: p.disc, summary: p.summary, url: p.source_url, upd: p.updated_at })); } catch (e) {} };
  async function callPerfil(url){
    const { data } = await sb.auth.getSession();
    const tk = data.session && data.session.access_token;
    const r = await fetch(C.supabaseUrl + '/functions/v1/perfil', { method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: C.supabaseAnonKey, Authorization: 'Bearer ' + tk },
      body: JSON.stringify({ url }) });
    const j = await r.json().catch(() => ({ error: 'El servidor no respondió bien. Prueba otra vez.' }));
    if (!r.ok || j.error) throw new Error(j.error || ('Error ' + r.status));
    return j.profile;
  }
  async function analyze(url){
    open('run');
    try { const p = await callPerfil(url); saveCache(p); location.reload(); }
    catch (err) { setMode('pl'); $('grPl').value = url; say(String(err.message || err), 'err'); }
  }
  ready.then(async () => {
    if (!sb || !session) return;
    const { data: meta } = await sb.from('user_profile').select('updated_at,source_url').eq('user_id', uid()).maybeSingle();
    const cur = window.GR_USER_DATA;
    if (meta) {
      if (!cur || cur.upd !== meta.updated_at) {
        const { data: full } = await sb.from('user_profile').select('*').eq('user_id', uid()).maybeSingle();
        if (full) { saveCache(full); location.reload(); }
        return;
      }
      if (Date.now() - new Date(meta.updated_at).getTime() > 7 * 864e5) callPerfil(meta.source_url).then(saveCache).catch(() => {});
    } else {
      if (cur) { localStorage.removeItem(PKEY + uid()); location.reload(); return; }
      const pend = session.user.user_metadata && session.user.user_metadata.playlist;
      if (pend && !localStorage.getItem('gr-pl-tried-' + uid())) { localStorage.setItem('gr-pl-tried-' + uid(), '1'); analyze(pend); }
    }
  });

  /* ---------- ventana de cuenta ---------- */
  const css = `
  .gra{position:fixed;inset:0;z-index:60;display:grid;place-items:center;background:rgba(5,4,8,.75);padding:16px}
  .gra[hidden]{display:none}
  .grb{width:min(420px,100%);max-height:calc(100vh - 32px);overflow:auto;background:#1e1b25;border:1px solid #2e2a37;border-radius:16px;padding:26px;color:#f3f1f6;font-family:Inter,system-ui,sans-serif;position:relative;box-sizing:border-box}
  .grb h2{font:800 22px Archivo,sans-serif;margin:0 0 6px;padding-right:40px}
  .grb p{color:#a7a2b3;font-size:14px;margin:0 0 18px;line-height:1.45}
  .grb label{display:block;font-size:13px;color:#a7a2b3;margin:12px 0 6px}
  .grb label small{color:#7d778a}
  .grb input{width:100%;box-sizing:border-box;height:44px;border-radius:10px;border:1px solid #2e2a37;background:#16141c;color:#f3f1f6;padding:0 12px;font-size:15px}
  .grb input:focus{outline:2px solid #e8256f;outline-offset:1px}
  .grb .go{width:100%;height:46px;margin-top:20px;border:0;border-radius:10px;background:#e8256f;color:#fff;font:700 13px Archivo,sans-serif;letter-spacing:.08em;text-transform:uppercase;cursor:pointer}
  .grb .go:disabled{opacity:.6;cursor:default}
  .grb .lk{background:none;border:0;color:#ff4f93;font-size:13px;cursor:pointer;padding:0;margin-top:14px;text-align:left}
  .grb .row2{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap}
  .grb .msg{font-size:13px;margin-top:12px;min-height:18px}
  .grb .msg.err{color:#ff7a9c}.grb .msg.okm{color:#7be0a8}
  .grb .x{position:absolute;top:12px;right:12px;width:36px;height:36px;border-radius:10px;border:1px solid #2e2a37;background:none;color:#f3f1f6;font-size:18px;cursor:pointer}
  .grb .cur{font-size:13px;color:#a7a2b3;background:#16141c;border-radius:10px;padding:10px 12px;margin:0 0 6px;word-break:break-all}
  .grb .spin{width:54px;height:54px;margin:8px auto 18px;border-radius:50%;background:conic-gradient(from 0deg,rgba(34,229,132,0),rgba(34,229,132,.75));-webkit-mask:radial-gradient(circle,transparent 0 55%,#000 56%);mask:radial-gradient(circle,transparent 0 55%,#000 56%);animation:grspin 1.1s linear infinite}
  @keyframes grspin{to{transform:rotate(360deg)}}
  @media(prefers-reduced-motion:reduce){.grb .spin{animation:none}}
  .acct{cursor:pointer;position:relative}
  .grmenu{position:fixed;z-index:55;min-width:220px;background:#1e1b25;border:1px solid #2e2a37;border-radius:12px;padding:6px;box-shadow:0 12px 30px rgba(0,0,0,.45)}
  .grmenu[hidden]{display:none}
  .grmenu button{display:block;width:100%;text-align:left;background:none;border:0;color:#f3f1f6;font:500 14px Inter,system-ui,sans-serif;padding:10px 12px;border-radius:8px;cursor:pointer}
  .grmenu button:hover,.grmenu button:focus-visible{background:#2a2633;outline:none}
  .grmenu small{display:block;color:#a7a2b3;font-size:12px;margin-top:2px}`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  let mode = 'in';
  const wrap = document.createElement('div'); wrap.className = 'gra'; wrap.hidden = true;
  wrap.innerHTML = `<form class="grb" novalidate>
    <button type="button" class="x" aria-label="Cerrar">×</button>
    <div class="spin" id="grSp" aria-hidden="true"></div>
    <h2 id="grT"></h2><p id="grP"></p>
    <p class="cur" id="grCur" hidden></p>
    <div id="grN"><label for="grName">Tu nombre o nombre de DJ</label><input id="grName" autocomplete="nickname" maxlength="40"></div>
    <div id="grE"><label for="grEmail">Email</label><input id="grEmail" type="email" autocomplete="email" required></div>
    <div id="grW"><label for="grPass">Contraseña</label><input id="grPass" type="password" minlength="8" autocomplete="current-password" required></div>
    <div id="grL"><label for="grPl">Tu playlist de gustos <small id="grLo">(opcional)</small></label><input id="grPl" type="url" inputmode="url" placeholder="Enlace de Spotify o YouTube" autocomplete="off"></div>
    <button class="go" id="grGo"></button>
    <div class="msg" id="grM" role="status"></div>
    <div class="row2"><button type="button" class="lk" id="grSw"></button><button type="button" class="lk" id="grFg">He olvidado mi contraseña</button><button type="button" class="lk" id="grRm">Quitar mi playlist y ver el panel house</button></div>
  </form>`;
  const $ = id => wrap.querySelector('#' + id);
  const say = (t, cls) => { const m = $('grM'); m.textContent = t || ''; m.className = 'msg ' + (cls || ''); };
  function setMode(m){
    mode = m; say('');
    const G = window.GR_USER_DATA;
    const T = {
      in:  ['Entra en Groove Radar', 'Tus listas, sesiones y temas guardados te esperan en tu cuenta.', 'Entrar', '¿No tienes cuenta? Regístrate'],
      up:  ['Crea tu cuenta', 'Gratis. Pega una playlist tuya de Spotify o YouTube y Groove Radar te buscará música nueva a tu gusto. Sin playlist verás el panel house.', 'Crear cuenta', '¿Ya tienes cuenta? Entra'],
      fg:  ['Recupera tu contraseña', 'Te mandamos un enlace a tu email para poner una nueva.', 'Enviar enlace', 'Volver a entrar'],
      nw:  ['Pon tu nueva contraseña', 'Mínimo 8 caracteres.', 'Guardar contraseña', ''],
      pl:  ['Tu playlist de gustos', 'Pega el enlace de una playlist pública de Spotify o YouTube. Groove Radar lee sus artistas y te busca novedades parecidas. Tarda unos 30 segundos.', 'Analizar mi playlist', ''],
      run: ['Analizando tu playlist…', 'Leyendo tus artistas y buscando lo que han sacado ellos y otros parecidos. Tarda unos 30 segundos, no cierres la página.', '', '']
    }[m];
    $('grT').textContent = T[0]; $('grP').textContent = T[1]; $('grGo').textContent = T[2]; $('grSw').textContent = T[3];
    $('grN').hidden = m !== 'up'; $('grE').hidden = !['in', 'up', 'fg'].includes(m); $('grW').hidden = !['in', 'up', 'nw'].includes(m);
    $('grL').hidden = !['up', 'pl'].includes(m); $('grLo').hidden = m !== 'up';
    $('grPass').autocomplete = m === 'in' ? 'current-password' : 'new-password';
    $('grFg').hidden = m !== 'in'; $('grSw').hidden = !T[3]; $('grGo').hidden = m === 'run';
    $('grSp').hidden = m !== 'run'; wrap.querySelector('.x').hidden = m === 'run';
    $('grRm').hidden = !(m === 'pl' && G);
    const cur = $('grCur'); cur.hidden = !(m === 'pl' && G);
    if (m === 'pl' && G) cur.textContent = 'Ahora usas «' + (G.name || 'tu playlist') + '»' + (G.summary && G.summary.artists ? ': ' + G.summary.artists.slice(0, 4).join(', ') + '…' : '');
  }
  function open(m){ setMode(m); wrap.hidden = false; setTimeout(() => { const f = { nw: 'grPass', up: 'grName', pl: 'grPl', run: null }[m]; const el = f === undefined ? $('grEmail') : f && $(f); if (el) el.focus(); }, 30); }
  const close = () => { if (mode !== 'run') wrap.hidden = true; };
  window.grOpenAuth = open;

  wrap.addEventListener('click', e => { if (e.target === wrap || e.target.classList.contains('x')) close(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (!wrap.hidden) close(); menu.hidden = true; } });
  $('grSw').onclick = () => setMode(mode === 'in' ? 'up' : 'in');
  $('grFg').onclick = () => setMode('fg');
  $('grRm').onclick = async () => {
    $('grRm').disabled = true;
    const { error } = await sb.from('user_profile').delete().eq('user_id', uid());
    $('grRm').disabled = false;
    if (error) { say('No se pudo quitar: ' + error.message, 'err'); return; }
    localStorage.removeItem(PKEY + uid()); location.reload();
  };
  const validPl = u => /open\.spotify\.com\/(intl-[a-z]+\/)?(playlist|album)\/|spotify:(playlist|album):|youtu.*[?&]list=/.test(u);
  wrap.querySelector('form').addEventListener('submit', async e => {
    e.preventDefault();
    if (!sb) { say('Falta configurar la conexión con la base de datos (config.js).', 'err'); return; }
    const email = $('grEmail').value.trim(), pass = $('grPass').value, name = $('grName').value.trim(), pl = $('grPl').value.trim();
    if (['in', 'up', 'fg'].includes(mode) && !/^\S+@\S+\.\S+$/.test(email)) { say('Escribe un email válido.', 'err'); return; }
    if (['in', 'up', 'nw'].includes(mode) && pass.length < 8) { say('La contraseña necesita al menos 8 caracteres.', 'err'); return; }
    if ((mode === 'pl' || (mode === 'up' && pl)) && !validPl(pl)) { say('Ese enlace no parece una playlist de Spotify o de YouTube.', 'err'); return; }
    const go = $('grGo'); go.disabled = true; say('Un momento…');
    try {
      if (mode === 'in') {
        const { error } = await sb.auth.signInWithPassword({ email, password: pass });
        if (error) throw error; location.reload();
      } else if (mode === 'up') {
        const meta = { name: name || email.split('@')[0] }; if (pl) meta.playlist = pl;
        const { data, error } = await sb.auth.signUp({ email, password: pass, options: { data: meta, emailRedirectTo: location.origin + location.pathname } });
        if (error) throw error;
        if (data.session) { session = data.session; if (pl) { localStorage.setItem('gr-pl-tried-' + uid(), '1'); await analyze(pl); } else location.reload(); }
        else say('Te hemos enviado un email. Pulsa el enlace para activar tu cuenta' + (pl ? ' y analizaremos tu playlist al entrar.' : '.'), 'okm');
      } else if (mode === 'fg') {
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
        if (error) throw error; say('Listo. Revisa tu email.', 'okm');
      } else if (mode === 'nw') {
        const { error } = await sb.auth.updateUser({ password: pass });
        if (error) throw error; location.reload();
      } else if (mode === 'pl') {
        await analyze(pl);
      }
    } catch (err) {
      const m = String(err && err.message || err);
      say(/Invalid login/i.test(m) ? 'Email o contraseña incorrectos.'
        : /already registered/i.test(m) ? 'Ese email ya tiene cuenta. Entra o recupera la contraseña.'
        : /Email not confirmed/i.test(m) ? 'Confirma tu email con el enlace que te enviamos.'
        : /rate limit/i.test(m) ? 'Demasiados intentos. Prueba en unos minutos.'
        : 'No se pudo: ' + m, 'err');
    } finally { go.disabled = false; }
  });

  if (sb) sb.auth.onAuthStateChange(ev => { if (ev === 'PASSWORD_RECOVERY') open('nw'); });

  /* ---------- menú de la cuenta ---------- */
  const menu = document.createElement('div'); menu.className = 'grmenu'; menu.hidden = true; menu.setAttribute('role', 'menu');
  menu.innerHTML = `<button type="button" role="menuitem" data-m="pl">Mi playlist de gustos<small id="grMs"></small></button><button type="button" role="menuitem" data-m="out">Cerrar sesión</button>`;
  menu.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return; menu.hidden = true;
    if (b.dataset.m === 'pl') open('pl');
    if (b.dataset.m === 'out') { await sb.auth.signOut(); location.reload(); }
  });
  document.addEventListener('click', async e => {
    const a = e.target.closest && e.target.closest('#acct');
    if (!a) { if (!menu.contains(e.target)) menu.hidden = true; return; }
    await ready;
    if (!session) { open('in'); return; }
    const r = a.getBoundingClientRect();
    menu.style.top = (r.bottom + 8) + 'px'; menu.style.right = Math.max(8, innerWidth - r.right) + 'px';
    const G = window.GR_USER_DATA; menu.querySelector('#grMs').textContent = G ? 'Usando «' + (G.name || 'tu playlist') + '»' : 'Personaliza Groove Radar con tu música';
    menu.hidden = !menu.hidden; if (!menu.hidden) menu.querySelector('button').focus();
  });

  function mount(){
    document.body.appendChild(wrap); document.body.appendChild(menu);
    const a = document.getElementById('acct');
    if (a) { a.setAttribute('role', 'button'); a.tabIndex = 0; a.setAttribute('aria-haspopup', 'menu'); a.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); a.click(); } }); }
  }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', mount) : mount();
})();
