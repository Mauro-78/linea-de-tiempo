// Piezas que comparten todas las apps del portal: encabezado, día/noche, ayuda y funcionamiento sin internet.
(() => {
  const RAIZ = new URL('../', document.currentScript.src).href;
  const LUNA = '<svg viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>';
  const SOL = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/></svg>';
  const VOLVER = '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>';

  function crear(etiqueta, props = {}, ...hijos) {
    const e = Object.assign(document.createElement(etiqueta), props);
    e.append(...hijos);
    return e;
  }

  // titulo: el nombre que va en el encabezado. inicio: true solo en la página principal del portal.
  // La ayuda se escribe en cada página, dentro de <template id="ayuda">.
  function encabezado({ titulo, inicio = false }) {
    const primero = inicio
      ? crear('img', { className: 'p-logo', src: RAIZ + 'iconos/portal-192.png', alt: '' })
      : crear('a', { className: 'p-volver', href: RAIZ, innerHTML: VOLVER + 'Portal' });
    if (!inicio) primero.setAttribute('aria-label', 'Volver al portal');

    const sin = crear('span', { className: 'p-sin', textContent: 'Sin conexión' });
    sin.setAttribute('role', 'status');
    const conexion = () => { sin.hidden = navigator.onLine; };
    addEventListener('online', conexion);
    addEventListener('offline', conexion);
    conexion();

    const tema = crear('button', { className: 'p-ico', type: 'button' });
    const pintarTema = () => {
      const noche = document.documentElement.dataset.theme === 'dark';
      tema.innerHTML = noche ? SOL : LUNA;
      tema.setAttribute('aria-label', noche ? 'Pasar a modo día' : 'Pasar a modo noche');
      tema.title = tema.getAttribute('aria-label');
      document.querySelector('meta[name=theme-color]').content = noche ? '#19272a' : '#ffffff';
    };
    tema.onclick = () => {
      const nuevo = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = nuevo;
      try { localStorage.setItem('portal_tema', nuevo); } catch (e) {}
      pintarTema();
    };
    pintarTema();

    const cerrar = crear('button', { className: 'p-ico', type: 'button', textContent: '×' });
    cerrar.setAttribute('aria-label', 'Cerrar la ayuda');
    const cuerpo = crear('div');
    cuerpo.append(document.getElementById('ayuda').content.cloneNode(true));
    const ayuda = crear('dialog', { className: 'p-ayuda' },
      crear('header', {}, crear('h2', { textContent: 'Ayuda' }), cerrar), cuerpo);
    ayuda.setAttribute('aria-label', 'Ayuda de ' + titulo);
    cerrar.onclick = () => ayuda.close();
    ayuda.onclick = e => { if (e.target === ayuda) ayuda.close(); };

    const boton = crear('button', { className: 'p-ico', type: 'button', textContent: '?', title: 'Ayuda' });
    boton.setAttribute('aria-label', 'Ayuda');
    boton.onclick = () => { ayuda.showModal(); ayuda.scrollTop = 0; };

    document.body.prepend(crear('header', { className: 'p-cab' },
      primero, crear('b', { textContent: titulo }), sin, tema, boton));
    document.body.append(ayuda);
  }

  // alHaberNueva recibe una función que pasa a la versión nueva cuando la persona lo pide.
  async function sinInternet(alHaberNueva) {
    if (!('serviceWorker' in navigator)) return;
    navigator.storage?.persist?.().catch(() => {});
    try {
      const reg = await navigator.serviceWorker.register(RAIZ + 'sw.js', { updateViaCache: 'none' });
      navigator.serviceWorker.ready.then(r => r.active.postMessage('completar'));
      if (!alHaberNueva) return;
      const avisar = () => {
        if (!reg.waiting || !reg.active) return;
        alHaberNueva(() => {
          navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
          reg.waiting?.postMessage('actualizar');
        });
      };
      avisar();
      reg.addEventListener('updatefound', () => {
        reg.installing?.addEventListener('statechange', avisar);
      });
    } catch (e) { console.warn('No se pudo preparar el uso sin internet', e); }
  }

  // El Explorador es un programa de la PC. INSTALAR.bat le enseña a Windows a abrirlo con este enlace,
  // que solo lleva el modo día o noche. La página no puede saber si se abrió ni ver los archivos.
  const EN_WINDOWS = /Windows/.test(navigator.userAgent);
  // En Android es otra app, que también se instala aparte. Si no está, el navegador vuelve a su página con #instalar.
  const EN_ANDROID = /Android/.test(navigator.userAgent);
  function abrirExplorador() {
    if (EN_ANDROID) location.href = 'intent:abrir#Intent;scheme=explorador-tobares;package=portal.explorador;S.browser_fallback_url=' + encodeURIComponent(RAIZ + 'apps/explorador/#instalar') + ';end';
    else location.href = 'explorador-tobares:' + (document.documentElement.dataset.theme === 'dark' ? 'noche' : 'dia');
  }

  // Lo último que se mandó al portal con «Compartir» (lo guarda sw.js). Con borrar = true, lo saca del equipo.
  const COMPARTIDO = 'portal_compartido'; // lo pone compartir/ al elegir la herramienta
  async function compartidos(borrar = false) {
    const pedir = p => new Promise((si, no) => { p.onsuccess = () => si(p.result); p.onerror = () => no(p.error); });
    const abre = indexedDB.open('portal-compartido', 1);
    abre.onupgradeneeded = () => abre.result.createObjectStore('archivos');
    const db = await pedir(abre);
    try {
      const a = db.transaction('archivos', 'readwrite').objectStore('archivos');
      return await pedir(borrar ? a.clear() : a.get('lista')) || [];
    } finally { db.close(); }
  }

  // El Explorador deja copiados los archivos elegidos y abre la app: acá se piden con Ctrl+V, que es la única
  // forma de que la página reciba solo eso, sin poder ver nada más de la PC.
  // que: el título. n: cuántos son, o 0. uno: la app abre de a uno. sirve: qué nombres acepta.
  // elegir: abre el selector común. alTraer recibe los archivos y, si se piden con manijas: true, su acceso para cambiarlos.
  async function pedirPegado({ que, n = 0, nota = '', uno = false, sirve = /./, manijas = false, elegir, alTraer }) {
    // Si vienen de «Compartir» (Android), ya están en el equipo: no hay nada que pegar.
    if (sessionStorage.getItem(COMPARTIDO)) {
      sessionStorage.removeItem(COMPARTIDO);
      const van = (await compartidos().catch(() => [])).filter(f => sirve.test(f.name)).slice(0, uno ? 1 : undefined);
      if (van.length) {
        history.replaceState(null, '', location.pathname + location.search);
        await alTraer(van, []);
        return compartidos(true).catch(() => {});
      }
    }
    const aviso = crear('p', { className: 'p-traer-aviso' });
    aviso.setAttribute('role', 'status');
    const mano = crear('button', { type: 'button', textContent: 'Elegir a mano' }), cerrar = crear('button', { type: 'button', textContent: 'Cancelar' });
    const d = crear('dialog', { className: 'p-traer' }, crear('h2', { textContent: que }),
      crear('p', {}, 'Tocá ', crear('kbd', { textContent: 'Ctrl' }), ' + ', crear('kbd', { textContent: 'V' }), ` para traer ${n > 1 ? `los ${n} archivos` : n || uno ? 'el archivo' : 'los archivos'}. ${nota}`), aviso, mano, cerrar);
    d.setAttribute('aria-label', que);
    const pegar = async e => {
      e.preventDefault(); e.stopImmediatePropagation(); // que no lo tome además la app
      const items = [...e.clipboardData.items].filter(i => i.kind === 'file');
      const pedidas = manijas ? items.map(i => i.getAsFileSystemHandle?.().catch(() => null)) : []; // solo se pueden pedir acá, antes de esperar nada
      const van = [...e.clipboardData.files].map((archivo, i) => ({ archivo, manija: pedidas[i] })).filter(v => sirve.test(v.archivo.name)).slice(0, uno ? 1 : undefined);
      if (!van.length) { aviso.textContent = 'Lo último que copiaste no sirve para esto. Volvé al Explorador y mandalo de nuevo.'; return; }
      limpiar(); d.close();
      alTraer(van.map(v => v.archivo), (await Promise.all(van.map(v => v.manija))).filter(Boolean));
    };
    addEventListener('paste', pegar, true);
    d.onclose = () => { removeEventListener('paste', pegar, true); d.remove(); };
    const limpiar = () => history.replaceState(null, '', location.pathname + location.search); // si la página se recarga antes, se pide otra vez; después, no
    d.oncancel = limpiar;
    cerrar.onclick = () => { limpiar(); d.close(); };
    mano.onclick = () => { limpiar(); d.close(); elegir(); };
    document.body.append(d);
    d.showModal();
  }
  // Para las apps que se abren desde el Explorador con «#traer=3» o «#traer=3&en=convertir». como: las opciones de
  // pedirPegado, o una función que las devuelve según «en». Se llama cuando la app ya está lista.
  function recibir(como) {
    const m = /^#traer=(\d{1,5})(?:&en=(\w+))?$/.exec(location.hash), raiz = document.documentElement;
    if (!m) return;
    const pedir = () => pedirPegado({ n: +m[1], ...(typeof como === 'function' ? como(m[2]) : como) });
    if ('entro' in raiz.dataset) return pedir();
    const ojo = new MutationObserver(() => { if ('entro' in raiz.dataset) { ojo.disconnect(); pedir(); } });
    ojo.observe(raiz, { attributes: true, attributeFilter: ['data-entro'] });
  }

  window.Portal = { RAIZ, EN_WINDOWS, EN_ANDROID, abrirExplorador, crear, encabezado, sinInternet, pedirPegado, recibir, compartidos, COMPARTIDO };
})();
