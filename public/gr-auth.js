/* Groove Radar · cuentas con Supabase (email + contraseña).
   Imita claude.use('db') y claude.use('user') para que la app funcione igual fuera de Claude. */
(function(){
  const C = window.GR_CONFIG || {};
  const ok = C.supabaseUrl && C.supabaseAnonKey && !/PEGA_AQUI/.test(C.supabaseUrl + C.supabaseAnonKey) && window.supabase;
  const sb = ok ? window.supabase.createClient(C.supabaseUrl, C.supabaseAnonKey) : null;
  let session = null;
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

  /* ---------- ventana de cuenta ---------- */
  const css = `
  .gra{position:fixed;inset:0;z-index:50;display:grid;place-items:center;background:rgba(5,4,8,.75);padding:16px}
  .gra[hidden]{display:none}
  .grb{width:min(400px,100%);background:#1e1b25;border:1px solid #2e2a37;border-radius:16px;padding:26px;color:#f3f1f6;font-family:Inter,system-ui,sans-serif;position:relative}
  .grb h2{font:800 22px Archivo,sans-serif;margin:0 0 6px}
  .grb p{color:#a7a2b3;font-size:14px;margin:0 0 18px;line-height:1.45}
  .grb label{display:block;font-size:13px;color:#a7a2b3;margin:12px 0 6px}
  .grb input{width:100%;box-sizing:border-box;height:44px;border-radius:10px;border:1px solid #2e2a37;background:#16141c;color:#f3f1f6;padding:0 12px;font-size:15px}
  .grb input:focus{outline:2px solid #e8256f;outline-offset:1px}
  .grb .go{width:100%;height:46px;margin-top:20px;border:0;border-radius:10px;background:#e8256f;color:#fff;font:700 13px Archivo,sans-serif;letter-spacing:.08em;text-transform:uppercase;cursor:pointer}
  .grb .go:disabled{opacity:.6;cursor:default}
  .grb .lk{background:none;border:0;color:#ff4f93;font-size:13px;cursor:pointer;padding:0;margin-top:14px}
  .grb .row2{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap}
  .grb .msg{font-size:13px;margin-top:12px;min-height:18px}
  .grb .msg.err{color:#ff7a9c}.grb .msg.okm{color:#7be0a8}
  .grb .x{position:absolute;top:12px;right:12px;width:36px;height:36px;border-radius:10px;border:1px solid #2e2a37;background:none;color:#f3f1f6;font-size:18px;cursor:pointer}
  .acct{cursor:pointer}`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  let mode = 'in';
  const wrap = document.createElement('div'); wrap.className = 'gra'; wrap.hidden = true;
  wrap.innerHTML = `<form class="grb" novalidate>
    <button type="button" class="x" aria-label="Cerrar">×</button>
    <h2 id="grT"></h2><p id="grP"></p>
    <div id="grN"><label for="grName">Tu nombre o nombre de DJ</label><input id="grName" autocomplete="nickname" maxlength="40"></div>
    <div id="grE"><label for="grEmail">Email</label><input id="grEmail" type="email" autocomplete="email" required></div>
    <div id="grW"><label for="grPass">Contraseña</label><input id="grPass" type="password" minlength="8" autocomplete="current-password" required></div>
    <button class="go" id="grGo"></button>
    <div class="msg" id="grM" role="status"></div>
    <div class="row2"><button type="button" class="lk" id="grSw"></button><button type="button" class="lk" id="grFg">He olvidado mi contraseña</button></div>
  </form>`;
  const $ = id => wrap.querySelector('#' + id);
  const say = (t, cls) => { const m = $('grM'); m.textContent = t || ''; m.className = 'msg ' + (cls || ''); };
  function setMode(m){
    mode = m; say('');
    const T = {
      in:   ['Entra en Groove Radar', 'Tus listas, sesiones y temas guardados te esperan en tu cuenta.', 'Entrar', '¿No tienes cuenta? Regístrate'],
      up:   ['Crea tu cuenta', 'Gratis. Guarda tus listas y tus ♥ y míralos desde el móvil o el ordenador.', 'Crear cuenta', '¿Ya tienes cuenta? Entra'],
      fg:   ['Recupera tu contraseña', 'Te mandamos un enlace a tu email para poner una nueva.', 'Enviar enlace', 'Volver a entrar'],
      nw:   ['Pon tu nueva contraseña', 'Mínimo 8 caracteres.', 'Guardar contraseña', '']
    }[m];
    $('grT').textContent = T[0]; $('grP').textContent = T[1]; $('grGo').textContent = T[2]; $('grSw').textContent = T[3];
    $('grN').hidden = m !== 'up'; $('grE').hidden = m === 'nw'; $('grW').hidden = m === 'fg';
    $('grPass').autocomplete = m === 'in' ? 'current-password' : 'new-password';
    $('grFg').hidden = m !== 'in'; $('grSw').hidden = m === 'nw';
  }
  const open = m => { setMode(m); wrap.hidden = false; setTimeout(() => (m === 'nw' ? $('grPass') : m === 'up' ? $('grName') : $('grEmail')).focus(), 30); };
  const close = () => { wrap.hidden = true; };
  window.grOpenAuth = open;

  wrap.addEventListener('click', e => { if (e.target === wrap || e.target.classList.contains('x')) close(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !wrap.hidden) close(); });
  $('grSw').onclick = () => setMode(mode === 'in' ? 'up' : 'in');
  $('grFg').onclick = () => setMode('fg');
  wrap.querySelector('form').addEventListener('submit', async e => {
    e.preventDefault();
    if (!sb) { say('Falta configurar la conexión con la base de datos (config.js).', 'err'); return; }
    const email = $('grEmail').value.trim(), pass = $('grPass').value, name = $('grName').value.trim();
    if (mode !== 'nw' && !/^\S+@\S+\.\S+$/.test(email)) { say('Escribe un email válido.', 'err'); return; }
    if (mode !== 'fg' && pass.length < 8) { say('La contraseña necesita al menos 8 caracteres.', 'err'); return; }
    const go = $('grGo'); go.disabled = true; say('Un momento…');
    try {
      if (mode === 'in') {
        const { error } = await sb.auth.signInWithPassword({ email, password: pass });
        if (error) throw error; location.reload();
      } else if (mode === 'up') {
        const { data, error } = await sb.auth.signUp({ email, password: pass, options: { data: { name: name || email.split('@')[0] }, emailRedirectTo: location.origin + location.pathname } });
        if (error) throw error;
        if (data.session) location.reload();
        else say('Te hemos enviado un email. Pulsa el enlace para activar tu cuenta.', 'okm');
      } else if (mode === 'fg') {
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
        if (error) throw error; say('Listo. Revisa tu email.', 'okm');
      } else {
        const { error } = await sb.auth.updateUser({ password: pass });
        if (error) throw error; location.reload();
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

  /* menú de la cuenta: invitado -> entrar; con sesión -> salir */
  document.addEventListener('click', async e => {
    const a = e.target.closest && e.target.closest('#acct'); if (!a) return;
    await ready;
    if (!session) { open('in'); return; }
    if (confirm('¿Cerrar sesión en Groove Radar?')) { await sb.auth.signOut(); location.reload(); }
  });

  function mount(){
    document.body.appendChild(wrap);
    const a = document.getElementById('acct');
    if (a) { a.setAttribute('role', 'button'); a.tabIndex = 0; a.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); a.click(); } }); }
  }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', mount) : mount();
})();
