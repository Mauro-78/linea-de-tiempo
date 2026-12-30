// Ingreso al portal, con la misma cuenta que la Línea de Tiempo.
// Qué protege: los datos guardados en Supabase, que solo se entregan a una cuenta autorizada.
// Qué no protege: el código de estas páginas es público. Nunca hay que escribir datos personales en él.
(() => {
  const REF = 'pzntuakiojjivcwcypvv';
  const CLAVE = 'sb_publishable_nJaZ8NDiBwMcj2KNC6UwcQ_5i40ncxa'; // clave pública
  const SESION = 'sb-' + REF + '-auth-token'; // donde supabase-js guarda la sesión en este equipo
  const PERMISO = 'portal_permiso';           // la cuenta que ya entró en este equipo, para abrir sin internet
  const ROL = 'dueño';
  const { crear } = Portal;
  const raiz = document.documentElement;
  const sb = supabase.createClient(`https://${REF}.supabase.co`, CLAVE, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
  });

  const leer = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const usuario = () => leer(SESION)?.user || null;
  const yaEntro = () => { const u = usuario(); return !!u && leer(PERMISO) === u.id; };

  function abrir() {
    raiz.dataset.entro = '';
    document.querySelector('.p-ingreso')?.remove();
    document.querySelectorAll('[data-cuenta]').forEach(e => { e.textContent = usuario()?.email || ''; });
  }

  function cerrar(mensaje = '') {
    localStorage.removeItem(PERMISO);
    delete raiz.dataset.entro;
    document.querySelector('.p-ingreso') || formulario();
    document.querySelector('.p-ingreso [role=alert]').textContent = mensaje;
  }

  // Devuelve true o false si Supabase contestó; si no hay conexión, da error.
  async function tienePermiso() {
    const { data, error } = await sb.rpc('mi_rol');
    if (error) throw error;
    return data === ROL;
  }

  const SIN_PERMISO = 'Esa cuenta no tiene acceso al portal.';

  async function entrar(email, clave) {
    if (!navigator.onLine) return 'Sin conexión. La primera vez en cada equipo hace falta internet.';
    const { data, error } = await sb.auth.signInWithPassword({ email, password: clave });
    if (error) {
      if (/invalid login/i.test(error.message)) return 'El email o la contraseña no coinciden.';
      if (/not confirmed/i.test(error.message)) return 'Falta confirmar el email: buscá el correo que te llegó.';
      if (error.status === 429) return 'Demasiados intentos. Esperá unos minutos.';
      return 'No se pudo conectar. Revisá internet y probá de nuevo.';
    }
    try {
      if (!(await tienePermiso())) return SIN_PERMISO;
    } catch (e) { return 'Tu cuenta está bien, pero no se pudo revisar el permiso. Probá de nuevo en un momento.'; }
    localStorage.setItem(PERMISO, JSON.stringify(data.user.id));
    abrir();
    return '';
  }

  function formulario() {
    const email = crear('input', { type: 'email', autocomplete: 'username', required: true, id: 'p-email' });
    const clave = crear('input', { type: 'password', autocomplete: 'current-password', required: true, id: 'p-clave' });
    const boton = crear('button', { className: 'p-btn', type: 'submit', textContent: 'Entrar' });
    const aviso = crear('p', { className: 'p-error' });
    aviso.setAttribute('role', 'alert');
    const form = crear('form', {},
      crear('h2', { textContent: 'Entrar al portal' }),
      crear('p', { textContent: 'Usá el mismo email y la misma contraseña que en la Línea de Tiempo.' }),
      crear('label', { htmlFor: 'p-email', textContent: 'Email' }), email,
      crear('label', { htmlFor: 'p-clave', textContent: 'Contraseña' }), clave,
      aviso, boton,
      crear('a', { href: new URL('../', Portal.RAIZ).href, textContent: '¿Olvidaste la contraseña? Cambiala desde la Línea de Tiempo' }));
    form.onsubmit = async e => {
      e.preventDefault();
      boton.disabled = true; aviso.textContent = '';
      try { aviso.textContent = await entrar(email.value.trim().toLowerCase(), clave.value); }
      catch (err) { aviso.textContent = 'No se pudo conectar. Revisá internet y probá de nuevo.'; }
      boton.disabled = false; clave.value = '';
    };
    document.body.append(crear('section', { className: 'p-ingreso' }, form));
  }

  async function salir() {
    try { await sb.auth.signOut({ scope: 'local' }); } catch (e) {}
    localStorage.removeItem(SESION);
    localStorage.removeItem('lt_cache_v5'); // la copia sin internet de la Línea de Tiempo, igual que al salir desde ella
    localStorage.removeItem('portal_cuba'); // la copia sin internet del Mapa de Cuba
    window.indexedDB?.deleteDatabase('portal-pdf'); // el trabajo sin guardar y las firmas de Editar PDF
    Portal.compartidos(true).catch(() => {}); // lo que se mandó con «Compartir» y no se llegó a abrir
    localStorage.removeItem('portal_hospedajes_numeros'); // la copia sin internet de los números de Hospedajes
    window.indexedDB?.deleteDatabase('portal-hospedajes'); // la presentación que se estaba armando en Hospedajes
    window.caches?.delete('cuba-presentaciones'); // las presentaciones de hospedajes vistas en el Mapa de Cuba
    window.caches?.delete('condicion-sin-subir'); // las diapositivas de Condición de AH que esperaban internet
    window.indexedDB?.deleteDatabase('portal-condicion'); // el ppt sin guardar de Condición de AH
    if (!localStorage.getItem('portal_notas_sin_subir')) window.indexedDB?.deleteDatabase('portal-notas'); // las notas de este equipo, salvo que quede algo sin subir
    cerrar();
  }

  // Si ya entró en este equipo abre enseguida, con o sin internet, y el permiso se revisa después.
  async function revisar() {
    if (!usuario()) return;
    try {
      const { data: { session } } = await sb.auth.getSession();
      if (!session) return; // sin internet, o sesión vencida: de eso avisa SIGNED_OUT
      if (await tienePermiso()) { localStorage.setItem(PERMISO, JSON.stringify(session.user.id)); abrir(); }
      else cerrar(SIN_PERMISO);
    } catch (e) { /* sin conexión: sigue como estaba */ }
  }

  if (yaEntro()) abrir(); else cerrar();
  sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT' && 'entro' in raiz.dataset) cerrar('La sesión se cerró. Volvé a entrar.'); });
  addEventListener('storage', e => { if ((e.key === SESION || e.key === PERMISO) && !yaEntro()) cerrar(); });
  addEventListener('online', revisar);
  revisar();

  Object.assign(Portal, { sb, salir });
})();
