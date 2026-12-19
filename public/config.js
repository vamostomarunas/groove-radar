/* Conexión con Supabase. La clave "publishable" es pública por diseño: puede ir en la web
   porque las tablas tienen seguridad por usuario (RLS). La clave secreta NUNCA va aquí. */
window.GR_CONFIG = {
  supabaseUrl: "https://ivtshphozwegldhynrie.supabase.co",
  supabaseAnonKey: "sb_publishable_EE3jvaewBd4vD2plFTIfmg_6aiXPePr"
};
