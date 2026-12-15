'use strict';
/* ========== Configuración ========== */
const CONFIG = {
  FUNCTIONS_URL: "https://nuxcmmguzcoawevoevdv.supabase.co/functions/v1",
  CHECKOUT_LIBRARY: "",          // enlace Hotmart de la biblioteca completa (S/ 229), lo rellena el dueño
  WHATSAPP: "51922768805",
  MARGEN_RENOVACION_MS: 60000
};

const VIDEOS_VIMEO = {
  "bandera-roja-blanca": "https://vimeo.com/1250999536?share=copy&fl=sv&fe=ci",
  "fruta-dulce-tablero": "https://vimeo.com/1250999640?share=copy&fl=sv&fe=ci",
  "marraqueta-tibia": "https://vimeo.com/1250999379?share=copy&fl=sv&fe=ci",
  "papita-pachamama": "https://vimeo.com/1250999767?share=copy&fl=sv&fe=ci",
  "piedras-del-sol": "https://vimeo.com/1250999523?share=copy&fl=sv&fe=ci",
  "queso-fresco": "https://vimeo.com/1250999070?share=copy&fl=sv&fe=ci",
  "ritmo-desfile": "https://vimeo.com/1250999068?share=copy&fl=sv&fe=ci",
  "secreto-totora": "https://vimeo.com/1250999378?share=copy&fl=sv&fe=ci",
  "tarkeada-tarata": "https://vimeo.com/1250999764?share=copy&fl=sv&fe=ci",
  "tejido-abuela": "https://vimeo.com/1250999069?share=copy&fl=sv&fe=ci",
  "vendimia-pocollay": "https://vimeo.com/1250999643?share=copy&fl=sv&fe=ci",
  "vicuna-killa": "https://vimeo.com/1250999067?share=copy&fl=sv&fe=ci"
};

const RUTA_EPUB = 'cuento.epub';
const RUTA_MUSICA = 'audio/banda-sonora.mp3';
const RUTA_PODCAST = 'podcast/podcast.mp3';
const TIPOS_RECURSO_PRIVADO = ['epub', 'videoCuento', 'bandaSonora', 'podcast'];
const MENSAJE_EXPIRADA = 'Tu sesión expiró. Vuelve a ingresar.';

/* ========== Utilidades ========== */
const $ = (s, r = document) => r.querySelector(s);
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

function safeAssetUrl(path) {
  if (!path) return '';
  const url = new URL(path, document.baseURI);
  if (!['http:', 'https:'].includes(url.protocol) || url.origin !== location.origin) {
    throw new Error('Los EPUB y portadas deben estar alojados en este mismo sitio.');
  }
  return url.href;
}

function httpsUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.href : '';
  } catch { return ''; }
}

function urlVimeo(value) {
  const href = httpsUrl(value);
  if (!href) return '';
  const url = new URL(href);
  return ['vimeo.com', 'www.vimeo.com', 'player.vimeo.com'].includes(url.hostname.toLowerCase())
    ? url.href
    : '';
}

function playerUrlVimeo(value) {
  const href = urlVimeo(value);
  if (!href) return '';
  const url = new URL(href);
  if (url.hostname.toLowerCase() === 'player.vimeo.com') {
    return /^\/video\/\d+/.test(url.pathname) ? url.href : '';
  }
  const partes = url.pathname.split('/').filter(Boolean);
  const indiceId = partes.findIndex(parte => /^\d+$/.test(parte));
  if (indiceId < 0) return '';

  const player = new URL(`https://player.vimeo.com/video/${partes[indiceId]}`);
  const hash = url.searchParams.get('h') || partes[indiceId + 1];
  if (hash && /^[a-zA-Z0-9_-]+$/.test(hash)) player.searchParams.set('h', hash);
  return player.href;
}

/* sessionStorage puede fallar (modo privado estricto): la web debe seguir funcionando. */
const Almacen = {
  get(key) { try { return sessionStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { sessionStorage.setItem(key, value); } catch {} },
  remove(key) { try { sessionStorage.removeItem(key); } catch {} },
  clear() { try { sessionStorage.clear(); } catch {} },
};
let sesionEnMemoria = null;
let mostrarCatalogoCompleto = false;

/* ========== Sesión ========== */
const Sesion = {
  clave: 'lf_sesion',
  get() {
    try {
      const data = JSON.parse(Almacen.get(this.clave)) || sesionEnMemoria;
      return data && Array.isArray(data.cuentos) ? data : null;
    } catch { return sesionEnMemoria; }
  },
  set(data) { sesionEnMemoria = data; Almacen.set(this.clave, JSON.stringify(data)); },
  clear() { sesionEnMemoria = null; Almacen.remove(this.clave); },
};

function cuentoSesionExclusivo() {
  if (mostrarCatalogoCompleto) return null;
  const cuentos = cuentosSesionPermitidos();
  return cuentos?.length === 1 ? cuentos[0] : null;
}

function cuentosSesionPermitidos() {
  const sesion = Sesion.get();
  if (!sesion) return null;
  const cuentos = [...new Set(sesion.cuentos
    .filter(cuento => typeof cuento === 'string' && cuento.trim())
    .map(cuento => cuento.trim()))];
  if (!cuentos.length && typeof sesion.cuento_id === 'string' && sesion.cuento_id.trim()) {
    cuentos.push(sesion.cuento_id.trim());
  }
  return cuentos;
}

let rutasPrivadasPromise;
async function rutasPrivadasCatalogo() {
  rutasPrivadasPromise ||= (async () => {
    const response = await fetch(new URL('catalog.json', document.baseURI));
    if (!response.ok) throw new Error(`No se pudo cargar el catálogo (${response.status}).`);
    const catalogo = await response.json();
    if (!Array.isArray(catalogo.books)) throw new Error('El catálogo debe incluir una lista "books".');
    return catalogo.books.flatMap(book => {
      if (typeof book.id !== 'string' || !book.id.trim()) return [];
      const recurso = { cuentoId: book.id.trim() };
      for (const tipo of TIPOS_RECURSO_PRIVADO) {
        const ruta = book.privados?.[tipo];
        if (typeof ruta === 'string' && ruta.trim()) recurso[tipo] = ruta.trim();
      }
      return Object.keys(recurso).length > 1 ? [recurso] : [];
    });
  })().catch(error => {
    rutasPrivadasPromise = null;
    throw error;
  });
  return rutasPrivadasPromise;
}

async function pedirAcceso(email, codigo) {
  const pedido = Date.now();
  let res;
  const recursos = await rutasPrivadasCatalogo();
  try {
    res = await fetch(`${CONFIG.FUNCTIONS_URL}/validar-acceso`, {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, codigo_acceso: codigo, recursos }),
    });
  } catch {
    throw new Error('No se pudo conectar con el servidor. Revisa tu conexión a internet.');
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) {
    const error = new Error(data?.error || `No se pudo validar el acceso (${res.status}).`);
    error.status = res.status;
    throw error;
  }
  const cuentos = Array.isArray(data.cuentos)
    ? [...new Set(data.cuentos.filter(cuento => typeof cuento === 'string' && cuento.trim()).map(cuento => cuento.trim()))]
    : [];
  const cuentoId = typeof data.cuento_id === 'string' && data.cuento_id.trim()
    ? data.cuento_id.trim()
    : cuentos.length === 1 ? cuentos[0] : null;
  return {
    email, codigo,
    cuento_id: cuentoId,
    cuentos: cuentos.length ? cuentos : cuentoId ? [cuentoId] : [],
    urls: data.urls || {},
    urlsFirmadas: data.urlsFirmadas || {},
    videos: data.videos || {},
    expira: pedido + (Number(data.expira_en) || 900) * 1000,
  };
}

let renovacion = null;
/* Cambia al ingresar o salir: una renovación que termina tarde no debe revivir una sesión cerrada. */
let generacionSesion = 0;

async function sesionVigente({ forzar = false } = {}) {
  const actual = Sesion.get();
  if (!actual) return null;
  if (!forzar && actual.expira - Date.now() >= CONFIG.MARGEN_RENOVACION_MS) return actual;
  renovacion ||= (async () => {
    const generacion = generacionSesion;
    try {
      const nueva = await pedirAcceso(actual.email, actual.codigo);
      if (generacion !== generacionSesion) return Sesion.get();
      Sesion.set(nueva);
      const firma = s => JSON.stringify([[...s.cuentos].sort(), s.videos, s.cuento_id]);
      const urlsExclusivasCambiaron = Boolean(cuentoSesionExclusivo())
        && JSON.stringify(nueva.urls) !== JSON.stringify(actual.urls);
      if (firma(nueva) !== firma(actual) || urlsExclusivasCambiaron) refrescarVista();
      return nueva;
    } catch (error) {
      if (generacion !== generacionSesion) return Sesion.get();
      console.warn('No se pudo renovar la sesión:', error.message);
      cerrarSesion();
      openAccessDialog('login', MENSAJE_EXPIRADA);
      return null;
    }
  })().finally(() => { renovacion = null; });
  return renovacion;
}

function cerrarSesion() {
  generacionSesion++;
  mostrarCatalogoCompleto = false;
  limpiarReproductoresCuento();
  Pista.detener();
  Reader.close();
  Sesion.clear();
  Almacen.clear();
  refrescarVista();
}

function estaDesbloqueado(book) {
  return book.free || Boolean(Sesion.get()?.cuentos.includes(book.id));
}

/* ========== Recursos ========== */
function tipoRecursoPrivado(ruta) {
  if (ruta === RUTA_EPUB) return 'epub';
  if (ruta === RUTA_MUSICA) return 'bandaSonora';
  if (ruta === RUTA_PODCAST) return 'podcast';
  return '';
}

function urlRecurso(book, ruta) {
  if (book.free) {
    const publica = ruta === RUTA_EPUB ? book.src : ruta === RUTA_MUSICA ? book.music?.src : '';
    if (!publica) throw new Error('Recurso no disponible');
    return publica;
  }
  const tipo = tipoRecursoPrivado(ruta);
  const path = tipo ? book.privados?.[tipo] : null;
  if (typeof path !== 'string' || !path.trim()) throw new Error('Recurso no disponible');
  const url = Sesion.get()?.urls?.[path];
  if (!url) throw new Error('Recurso no disponible');
  return url;
}

function recursoFirmadoDisponible(book, tipo) {
  return Boolean(urlFirmadaRecurso(book, tipo));
}

function urlFirmadaRecurso(book, tipo) {
  const sesion = Sesion.get();
  const urlPorTipo = sesion?.urlsFirmadas?.[tipo]?.[book.id];
  if (typeof urlPorTipo === 'string' && urlPorTipo) return urlPorTipo;
  const path = book.privados?.[tipo];
  return typeof path === 'string' && path.trim() ? sesion?.urls?.[path] || '' : '';
}

function limpiarReproductoresCuento() {
  const panel = $('#exclusive-story');
  if (!panel) return;
  const fullscreenElement = document.fullscreenElement || document.webkitFullscreenElement;
  if (fullscreenElement && panel.contains(fullscreenElement)) {
    const exitFullscreen = document.exitFullscreen || document.webkitExitFullscreen;
    if (typeof exitFullscreen === 'function') {
      try {
        const exitRequest = exitFullscreen.call(document);
        if (exitRequest && typeof exitRequest.catch === 'function') {
          exitRequest.catch(error => console.warn('No se pudo salir de pantalla completa al cerrar el cuento:', error));
        }
      } catch (error) {
        console.warn('No se pudo salir de pantalla completa al cerrar el cuento:', error);
      }
    } else {
      console.warn('El navegador no permite salir de pantalla completa al cerrar el cuento.');
    }
  }
  panel.querySelectorAll('audio, video').forEach(player => {
    player.pause();
    player.removeAttribute('src');
    player.querySelectorAll('source').forEach(source => source.removeAttribute('src'));
    player.load();
  });
  panel.querySelectorAll('iframe').forEach(player => {
    player.src = 'about:blank';
    player.removeAttribute('src');
  });
}

function actualizarBotonesPantallaCompleta() {
  const fullscreenElement = document.fullscreenElement || document.webkitFullscreenElement;
  document.querySelectorAll('.exclusive-fullscreen-toggle, .media-fullscreen-toggle').forEach(button => {
    const resource = button.closest('.exclusive-audio-resource, .card-media');
    const isFullscreen = Boolean(resource && fullscreenElement && resource.contains(fullscreenElement));
    button.textContent = isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa';
    button.setAttribute('aria-pressed', String(isFullscreen));
  });
}

document.addEventListener('fullscreenchange', actualizarBotonesPantallaCompleta);
document.addEventListener('webkitfullscreenchange', actualizarBotonesPantallaCompleta);

async function cambiarPantallaCompleta(resource, status) {
  status.textContent = '';
  const fullscreenElement = document.fullscreenElement || document.webkitFullscreenElement;
  const isFullscreen = Boolean(fullscreenElement && resource.contains(fullscreenElement));
  const action = isFullscreen
    ? document.exitFullscreen || document.webkitExitFullscreen
    : resource.requestFullscreen || resource.webkitRequestFullscreen;

  if (typeof action !== 'function') {
    status.textContent = isFullscreen
      ? 'No se pudo salir de pantalla completa en este navegador.'
      : 'La pantalla completa no está disponible en este navegador.';
    return;
  }

  try {
    await action.call(isFullscreen ? document : resource);
    actualizarBotonesPantallaCompleta();
  } catch (error) {
    const message = isFullscreen
      ? 'No se pudo salir de pantalla completa.'
      : 'No se pudo activar pantalla completa.';
    console.warn(message, error);
    status.textContent = message;
  }
}

function errorExpirada() {
  const error = new Error(MENSAJE_EXPIRADA);
  error.expirada = true;
  return error;
}

/** Descarga un recurso como Blob. Si la URL firmada venció, renueva la sesión una vez y reintenta. */
async function descargarRecurso(book, ruta) {
  if (!book.free) {
    if (!(await sesionVigente())) throw errorExpirada();
    const tipo = tipoRecursoPrivado(ruta);
    if (tipo && !recursoFirmadoDisponible(book, tipo) && !(await sesionVigente({ forzar: true }))) {
      throw errorExpirada();
    }
  }
  const vencida = res => !book.free && (res.status === 400 || res.status === 403);
  let res = await fetch(urlRecurso(book, ruta), { cache: book.free ? 'default' : 'no-store' });
  if (vencida(res)) {
    if (!(await sesionVigente({ forzar: true }))) throw errorExpirada();
    res = await fetch(urlRecurso(book, ruta), { cache: 'no-store' });
    if (vencida(res)) throw errorExpirada();
  }
  if (!res.ok) throw new Error(`No se pudo descargar el archivo (${res.status}).`);
  return res.blob();
}

/* ========== Audio de las bibliotecas (una pista a la vez) ========== */
const Pista = (() => {
  let actual = null, turno = 0;
  function detener() {
    turno++;
    if (!actual) return;
    const { audio, url, boton } = actual;
    actual = null;
    if (audio) { audio.pause(); audio.removeAttribute('src'); audio.load(); audio.remove(); }
    if (url) URL.revokeObjectURL(url);
    boton.hidden = false;
    boton.disabled = false;
    boton.textContent = '▶ Escuchar';
  }
  async function reproducir(book, ruta, titulo, boton, tarjeta) {
    detener();
    const mio = turno;
    actual = { boton };
    boton.disabled = true;
    boton.textContent = 'Cargando…';
    tarjeta.querySelector('.media-error')?.remove();
    try {
      const blob = await descargarRecurso(book, ruta);
      if (mio !== turno) return;
      const url = URL.createObjectURL(blob.type.startsWith('audio/') ? blob : new Blob([blob], { type: 'audio/mpeg' }));
      const audio = document.createElement('audio');
      audio.controls = true;
      audio.src = url;
      audio.setAttribute('aria-label', `Reproducir ${titulo}`);
      actual = { audio, url, boton };
      boton.hidden = true;
      const fullscreenControls = tarjeta.querySelector('.media-card-controls');
      if (fullscreenControls) tarjeta.insertBefore(audio, fullscreenControls);
      else tarjeta.append(audio);
      audio.play().catch(() => {});   // si el navegador bloquea el inicio automático, quedan los controles
    } catch (error) {
      if (mio !== turno) return;
      detener();
      if (error.expirada) return openAccessDialog('login', MENSAJE_EXPIRADA);
      console.warn(`No se pudo reproducir «${titulo}»:`, error);
      const aviso = document.createElement('p');
      aviso.className = 'media-error';
      aviso.setAttribute('role', 'alert');
      aviso.textContent = 'No se pudo cargar el audio. Inténtalo de nuevo.';
      tarjeta.append(aviso);
    }
  }
  return { reproducir, detener };
})();

/* ========== Compra ========== */
function abrirEnlace(url) { window.open(url, '_blank', 'noopener,noreferrer'); }
function enlaceWhatsapp(mensaje) { return `https://wa.me/${CONFIG.WHATSAPP}?text=${encodeURIComponent(mensaje)}`; }
function enlaceBiblioteca() {
  return httpsUrl(CONFIG.CHECKOUT_LIBRARY) || enlaceWhatsapp('Hola, quiero comprar la biblioteca completa (12 cuentos).');
}
function comprar(book) {
  abrirEnlace(httpsUrl(book.checkout) || enlaceWhatsapp(`Hola, quiero desbloquear el cuento «${book.title}».`));
}

async function parseEpub(file, metadata) {
  const blob = file instanceof Blob ? file : new Blob([file], { type: 'application/epub+zip' });
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const readXml = async path => {
    const entry = zip.file(path);
    if (!entry) throw new Error(`Falta ${path} dentro del EPUB.`);
    return new DOMParser().parseFromString(await entry.async('text'), 'application/xml');
  };
  const container = await readXml('META-INF/container.xml');
  const opfPath = container.querySelector('rootfile')?.getAttribute('full-path');
  if (!opfPath) throw new Error('No se encontró el paquete OPF del EPUB.');
  const opf = await readXml(opfPath);
  const metadataElements = [...opf.getElementsByTagName('meta')];
  const title = opf.getElementsByTagNameNS('http://purl.org/dc/elements/1.1/', 'title')[0]?.textContent.trim();
  const author = opf.getElementsByTagNameNS('http://purl.org/dc/elements/1.1/', 'creator')[0]?.textContent.trim();
  const description = metadataElements.find(meta => meta.getAttribute('property') === 'schema:accessibilitySummary')?.textContent.trim()
    || opf.getElementsByTagNameNS('http://purl.org/dc/elements/1.1/', 'description')[0]?.textContent.trim();
  const items = [...opf.querySelectorAll('manifest > item')];
  let cover = items.find(item => (item.getAttribute('properties') || '').split(/\s+/).includes('cover-image'));
  if (!cover) {
    const legacyId = metadataElements.find(meta => meta.getAttribute('name') === 'cover')?.getAttribute('content');
    cover = items.find(item => item.getAttribute('id') === legacyId);
  }
  let coverBlob = null;
  if (cover?.getAttribute('href')) {
    const coverPath = decodeURIComponent(new URL(cover.getAttribute('href'), `http://epub/${opfPath}`).pathname.slice(1));
    const coverFile = zip.file(coverPath);
    if (coverFile) {
      coverBlob = new Blob([await coverFile.async('arraybuffer')], {
        type: cover.getAttribute('media-type') || 'image/jpeg',
      });
    }
  }
  return {
    ...metadata,
    title: metadata.title || title || metadata.id,
    author: metadata.author || author || '',
    description: metadata.description || description || '',
    file: blob,
    coverBlob,
  };
}

/* ========== Módulo Galería ========== */
const Gallery = (() => {
  const grid = $('#catalogo'), empty = $('#empty'), count = $('#count');
  const status = $('#catalog-status'), fstatus = $('#filter-status'), filters = $('.filters');
  const search = $('#search'), categorySel = $('#filter-category'), gradeSel = $('#filter-grade');
  const filterAll = $('#filter-all'), filterNew = $('#filter-new');
  const books = new Map();
  const coverUrls = new Map();
  const coverLoads = new Map();
  let newFilter = 'all';
  const categories = new Set(['tacna', 'puno', 'cusco', 'arequipa', 'moquegua', 'selva', 'cristianos', 'variados']);
  // Normaliza para buscar sin distinguir mayúsculas ni tildes ("Cosecha" = "cosechá").
  const fold = s => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

  async function loadCatalog() {
    const response = await fetch(new URL('catalog.json', document.baseURI));
    if (!response.ok) throw new Error(`No se pudo cargar el catálogo (${response.status}).`);
    const data = await response.json();
    if (!Array.isArray(data.books)) throw new Error('El catálogo debe incluir una lista "books".');
    books.clear();
    for (const item of data.books) {
      const book = { ...item };
      book.free = book.free === true;
      if (!book.id || !book.title) throw new Error('Cada cuento necesita id y title en catalog.json.');
      if (typeof book.price !== 'number' || !Number.isFinite(book.price)) {
        throw new Error(`Falta el precio numérico de «${book.title}» en catalog.json.`);
      }
      if (book.free && !book.src) throw new Error(`El cuento gratuito «${book.title}» necesita src.`);
      book.src = book.free ? safeAssetUrl(book.src) : '';
      book.cover = book.portada ? safeAssetUrl(book.portada) : book.cover ? safeAssetUrl(book.cover) : '';
      if (book.free && book.music?.src) book.music.src = safeAssetUrl(book.music.src);
      book.description ||= '';
      book.author ||= '';
      book.tag ||= 'Cuento';
      book.category = String(book.category || 'variados').trim().toLowerCase();
      if (!categories.has(book.category)) {
        throw new Error(`Categoría no válida en «${book.title}»: ${book.category}`);
      }
      book.grade ||= 'sin-especificar';
      book.gradeLabel ||= 'Sin grado especificado';
      book.isNew = book.isNew === true;
      if (books.has(book.id)) throw new Error(`Identificador de libro duplicado: ${book.id}`);
      books.set(book.id, book);
    }
    render();
  }

  async function extractEmbeddedCover(book) {
    if (book.coverBlob) return book.coverBlob;
    if (coverLoads.has(book.id)) return coverLoads.get(book.id);
    const loading = (async () => {
      let epubBlob = book.file;
      if (!(epubBlob instanceof Blob)) {
        const response = await fetch(book.src);
        if (!response.ok) throw new Error(`No se pudo cargar el EPUB (${response.status}).`);
        epubBlob = await response.blob();
      }
      const parsed = await parseEpub(epubBlob, book);
      if (!parsed.coverBlob) throw new Error('El EPUB no declara una portada utilizable.');
      book.coverBlob = parsed.coverBlob;
      return parsed.coverBlob;
    })();
    coverLoads.set(book.id, loading);
    try {
      return await loading;
    } finally {
      coverLoads.delete(book.id);
    }
  }

  function card(b) {
    const li = document.createElement('li');
    li.dataset.id = b.id;
    li.dataset.tag = b.tag || '';
    li.dataset.search = fold(`${b.title || ''} ${b.author || ''} ${b.description || ''} ${b.tag || ''} ${b.gradeLabel || ''} ${b.category || ''}`); // índice de búsqueda

    const unlocked = estaDesbloqueado(b);
    const coverSrc = b.cover;
    const cover = `<span class="cover-fallback"${coverSrc ? ' hidden' : ''} aria-hidden="true">${escapeHtml(b.title)}</span>
      <img class="cover-image"${coverSrc ? ` src="${escapeHtml(coverSrc)}"` : ' hidden'} alt="Portada de ${escapeHtml(b.title)}" loading="lazy">
      ${b.isNew ? '<span class="badge-new" aria-label="Libro nuevo">✨ Nuevo</span>' : ''}
      ${unlocked ? '' : '<span class="lock-badge" role="img" aria-label="Bloqueado">🔒</span>'}`;

    const price = b.free
      ? '<p class="price price-free">Gratis</p>'
      : `<p class="price">S/ ${escapeHtml(b.price.toFixed(2))}</p>`;
    const actions = unlocked
      ? `<button class="btn btn-main" type="button" data-read>📖 Leer<span class="sr">: ${escapeHtml(b.title)}</span></button>`
      : `<button class="btn btn-main" type="button" data-unlock>Desbloquear<span class="sr">: ${escapeHtml(b.title)}</span></button>
         <button class="btn-link" type="button" data-login>Ya compré: ingresar</button>`;

    li.innerHTML = `
      <article class="card${unlocked ? '' : ' is-locked'}">
        <div class="cover">${cover}</div>
        <div class="card-body">
          <h3>${escapeHtml(b.title)}</h3>
          ${b.tag ? `<span class="tag">${escapeHtml(b.tag)}</span>` : ''}
          ${b.description ? `<p class="sum">${escapeHtml(b.description)}</p>` : ''}
          ${price}
          <div class="card-actions">
            ${actions}
          </div>
        </div>
      </article>`;

    const coverImage = li.querySelector('.cover-image');
    const coverFallback = li.querySelector('.cover-fallback');
    const showFallback = () => { coverImage.hidden = true; coverFallback.hidden = false; };
    // Solo el cuento gratuito puede extraer la portada de su EPUB; los de pago usan el marcador CSS.
    const useEmbeddedCover = async () => {
      if (!b.free) return showFallback();
      try {
        const blob = await extractEmbeddedCover(b);
        if (!grid.contains(li)) return;
        const oldUrl = coverUrls.get(b.id);
        if (oldUrl) URL.revokeObjectURL(oldUrl);
        const objectUrl = URL.createObjectURL(blob);
        coverUrls.set(b.id, objectUrl);
        coverImage.src = objectUrl;
        coverImage.hidden = false;
        coverFallback.hidden = true;
      } catch (error) {
        console.warn(`No se pudo mostrar la portada de «${b.title}»:`, error);
        showFallback();
      }
    };
    coverImage.addEventListener('error', () => { showFallback(); useEmbeddedCover(); }, { once: true });
    if (!coverSrc) useEmbeddedCover();

    li.querySelector('[data-read]')?.addEventListener('click', e => Reader.open(b, e.currentTarget));
    li.querySelector('[data-unlock]')?.addEventListener('click', () => comprar(b));
    li.querySelector('[data-login]')?.addEventListener('click', () => openAccessDialog('login'));

    return li;
  }

  function render() {
    coverUrls.forEach(url => URL.revokeObjectURL(url));
    coverUrls.clear();
    const permitidos = cuentosSesionPermitidos();
    const librosVisibles = [...books.values()].filter(book => !permitidos || permitidos.includes(book.id));
    if (permitidos) grid.dataset.accessCount = String(librosVisibles.length);
    else delete grid.dataset.accessCount;
    grid.replaceChildren(...librosVisibles.map(card));
    buildGradeOptions(librosVisibles); applyFilter();
    renderBibliotecasMultimedia(librosVisibles);
    renderCuentoExclusivo();
  }

  function buildGradeOptions(librosVisibles) {
    const selected = gradeSel.value;
    const known = new Set([...gradeSel.options].map(option => option.value));
    const grades = new Map(librosVisibles
      .filter(book => !known.has(book.grade))
      .map(book => [book.grade, book.gradeLabel]));
    const extra = [...grades].map(([value, label]) => new Option(label, value));
    if (extra.length) gradeSel.append(...extra);
    gradeSel.value = [...gradeSel.options].some(option => option.value === selected) ? selected : '';
  }

  /** Filtra en tiempo real mostrando u ocultando las tarjetas ya cargadas. */
  function applyFilter() {
    const terms = fold(search.value).split(/\s+/).filter(Boolean);
    const category = categorySel.value, grade = gradeSel.value;
    let shown = 0;
    for (const li of grid.children) {
      const book = books.get(li.dataset.id);
      const matches = book
        && (!category || book.category === category)
        && (!grade || book.grade === grade)
        && (newFilter !== 'new' || book.isNew)
        && terms.every(term => li.dataset.search.includes(term));
      const ok = Boolean(matches);
      li.hidden = !ok; if (ok) shown++;
    }
    const total = grid.children.length;
    count.textContent = !total ? '' : shown === total ? `${total} ${total === 1 ? 'cuento' : 'cuentos'}` : `${shown} de ${total} cuentos`;
    filters.hidden = !total || Boolean(cuentosSesionPermitidos());
    empty.textContent = total
      ? 'No hay cuentos que coincidan con los filtros seleccionados.'
      : 'No hay cuentos disponibles todavía.';
    empty.hidden = shown > 0;
    return shown;
  }
  let announceTimer;
  function onFilter() {
    const shown = applyFilter();
    clearTimeout(announceTimer);   // anuncia el resultado a lectores de pantalla sin saturar mientras se escribe
    announceTimer = setTimeout(() => {
      fstatus.textContent = `${shown} ${shown === 1 ? 'libro encontrado' : 'libros encontrados'}.`;
    }, 500);
  }


  function init() {
    search.addEventListener('input', onFilter);
    categorySel.addEventListener('change', onFilter);
    gradeSel.addEventListener('change', onFilter);
    [filterAll, filterNew].forEach(button => button.addEventListener('click', () => {
      newFilter = button.dataset.filter;
      filterAll.classList.toggle('active', newFilter === 'all');
      filterNew.classList.toggle('active', newFilter === 'new');
      filterAll.setAttribute('aria-pressed', String(newFilter === 'all'));
      filterNew.setAttribute('aria-pressed', String(newFilter === 'new'));
      onFilter();
    }));
    return loadCatalog().catch(error => {
      console.error('[Catálogo]', error);
      status.textContent = `No se pudo cargar el catálogo. ${error.message}`;
      status.classList.add('err');
      empty.hidden = true;
    });
  }
  return { init, render, get: id => books.get(id) };
})();

/* ========== Bibliotecas de podcast, video y música ========== */
function renderBibliotecasMultimedia(libros) {
  Pista.detener();
  const musicGrid = $('#grid-musica'), videoGrid = $('#grid-videos'), podcastsGrid = $('#grid-podcasts');
  const videos = Sesion.get()?.videos || {};

  const createCard = (libro, title, duration, portada = null, fallbackPortada = false, showBookTitle = true) => {
    const unlocked = estaDesbloqueado(libro);
    const card = document.createElement('article');
    card.className = unlocked ? 'card-media' : 'card-media is-locked';
    card.dataset.id = libro.id;

    if ((typeof portada === 'string' && portada.trim()) || fallbackPortada) {
      const cover = document.createElement('div');
      cover.className = 'media-cover';
      if (fallbackPortada) {
        const fallback = document.createElement('span');
        fallback.className = 'media-cover-fallback';
        fallback.textContent = 'Carátula no disponible';
        cover.append(fallback);
      }
      if (typeof portada === 'string' && portada.trim()) {
        const image = document.createElement('img');
        image.alt = `Carátula de ${title}`;
        image.loading = fallbackPortada ? 'eager' : 'lazy';
        image.addEventListener('load', () => cover.classList.add('has-image'));
        image.addEventListener('error', () => {
          image.remove();
          cover.classList.remove('has-image');
        }, { once: true });
        try {
          image.src = safeAssetUrl(portada);
          cover.append(image);
        } catch {
          if (!fallbackPortada) throw new Error(`Portada inválida para «${title}».`);
        }
      }
      card.append(cover);
    }

    const heading = document.createElement('h2');
    if (!unlocked) {
      const lock = document.createElement('span');
      lock.className = 'media-lock-badge';
      lock.setAttribute('role', 'img');
      lock.setAttribute('aria-label', 'Bloqueado');
      lock.textContent = '🔒 ';
      heading.append(lock);
    }
    heading.append(document.createTextNode(title));
    card.append(heading);
    if (showBookTitle) {
      const book = document.createElement('p');
      book.textContent = libro.title;
      card.append(book);
    }
    if (duration) {
      const length = document.createElement('p');
      length.textContent = `Duración: ${duration}`;
      card.append(length);
    }
    if (!unlocked) {
      const unlock = document.createElement('button');
      unlock.type = 'button';
      unlock.className = 'btn btn-main';
      unlock.textContent = 'Desbloquear';
      unlock.setAttribute('aria-label', `Desbloquear: ${libro.title}`);
      unlock.addEventListener('click', () => comprar(libro));
      card.append(unlock);
    }
    return { card, unlocked };
  };

  const addPlayer = (card, libro, ruta, titulo) => {
    const boton = document.createElement('button');
    boton.type = 'button';
    boton.className = 'btn btn-ghost';
    boton.textContent = '▶ Escuchar';
    boton.setAttribute('aria-label', `Escuchar ${titulo}`);
    boton.addEventListener('click', () => Pista.reproducir(libro, ruta, titulo, boton, card));
    card.append(boton);
  };

  const addFullscreenToggle = card => {
    const controls = document.createElement('div');
    controls.className = 'media-card-controls';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-ghost media-fullscreen-toggle';
    button.textContent = 'Pantalla completa';
    button.setAttribute('aria-pressed', 'false');
    const status = document.createElement('p');
    status.className = 'media-fullscreen-status';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    button.addEventListener('click', () => cambiarPantallaCompleta(card, status));
    controls.append(button, status);
    card.append(controls);
  };

  musicGrid.replaceChildren();
  videoGrid.replaceChildren();
  podcastsGrid.replaceChildren();
  for (const libro of libros) {
    if (libro.music) {
      const { card, unlocked } = createCard(libro, libro.music.title, null, libro.music.portada, false, false);
      const tieneBandaSonora = libro.free
        ? Boolean(libro.music.src)
        : typeof libro.privados?.bandaSonora === 'string' && Boolean(libro.privados.bandaSonora.trim());
      if (unlocked && tieneBandaSonora) {
        addPlayer(card, libro, RUTA_MUSICA, libro.music.title);
      }
      addFullscreenToggle(card);
      musicGrid.append(card);
    }
    if (libro.podcast) {
      const { card, unlocked } = createCard(
        libro, libro.podcast.title, libro.podcast.duration, libro.podcast.portada, true, false
      );
      if (unlocked && recursoFirmadoDisponible(libro, 'podcast')) {
        addPlayer(card, libro, RUTA_PODCAST, libro.podcast.title);
      }
      addFullscreenToggle(card);
      podcastsGrid.append(card);
    }
    if (libro.free) continue;   // la muestra no tiene video
    const { card, unlocked } = createCard(libro, `Video: ${libro.title}`, null, libro.video?.portada ?? null, false, false);
    const src = [videos[libro.id], libro.video?.src, VIDEOS_VIMEO[libro.id]]
      .map(urlVimeo)
      .find(value => value && playerUrlVimeo(value));
    if (unlocked) {
      if (src) {
        const wrapper = document.createElement('div');
        wrapper.className = 'video-wrapper';
        const frame = document.createElement('iframe');
        frame.title = `Video: ${libro.title}`;
        frame.loading = 'lazy';
        frame.allow = 'fullscreen; picture-in-picture';
        // La página usa "no-referrer"; el reproductor necesita conocer el dominio para autorizar el video.
        frame.referrerPolicy = 'strict-origin-when-cross-origin';
        frame.src = playerUrlVimeo(src);
        wrapper.append(frame);
        card.append(wrapper);
      } else {
        const pending = document.createElement('p');
        pending.className = 'media-pending';
        pending.textContent = 'Video disponible próximamente';
        card.append(pending);
      }
    }
    videoGrid.append(card);
  }
}

function initMediaTabs() {
  const tabs = [...document.querySelectorAll('.media-tabs [role="tab"]')];
  const selectTab = selected => {
    for (const tab of tabs) {
      const active = tab === selected;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
      $(`#${tab.getAttribute('aria-controls')}`).hidden = !active;
    }
  };
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => selectTab(tab));
    tab.addEventListener('keydown', event => {
      const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length
        : event.key === 'ArrowLeft' ? (index - 1 + tabs.length) % tabs.length
          : event.key === 'Home' ? 0
            : event.key === 'End' ? tabs.length - 1 : -1;
      if (next < 0) return;
      event.preventDefault();
      tabs[next].focus();
      selectTab(tabs[next]);
    });
  });
}

function initCarousel() {
  const carousel = $('.carousel-container');
  const slides = [...carousel.querySelectorAll('.carousel-slide')];
  const dots = [...carousel.querySelectorAll('.dot')];
  const previous = $('#carousel-prev'), next = $('#carousel-next');
  const toggle = $('#carousel-toggle'), status = $('#carousel-status');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let current = 0, timer = null, manuallyPaused = reduceMotion.matches;
  let hovered = false, focused = false;

  function stopTimer() {
    clearInterval(timer);
    timer = null;
  }
  function startTimer() {
    stopTimer();
    if (!$('#library').hidden && !manuallyPaused && !hovered && !focused && !document.hidden) {
      timer = setInterval(() => showSlide(current + 1), 4000);
    }
  }
  function showSlide(index) {
    current = (index + slides.length) % slides.length;
    slides.forEach((slide, i) => { slide.hidden = i !== current; });
    dots.forEach((dot, i) => {
      const active = i === current;
      dot.classList.toggle('is-active', active);
      dot.setAttribute('aria-current', String(active));
    });
    status.textContent = `Anuncio ${current + 1} de ${slides.length}: ${slides[current].querySelector('h2').textContent}`;
    startTimer();
  }
  function updateToggle() {
    const paused = manuallyPaused;
    toggle.textContent = paused ? 'Reanudar' : 'Pausar';
    toggle.setAttribute('aria-label', paused ? 'Reanudar rotación automática' : 'Pausar rotación automática');
    toggle.setAttribute('aria-pressed', String(paused));
  }

  previous.addEventListener('click', () => showSlide(current - 1));
  next.addEventListener('click', () => showSlide(current + 1));
  dots.forEach((dot, index) => dot.addEventListener('click', () => showSlide(index)));
  toggle.addEventListener('click', () => {
    manuallyPaused = !manuallyPaused;
    updateToggle();
    startTimer();
  });
  carousel.addEventListener('mouseenter', () => { hovered = true; stopTimer(); });
  carousel.addEventListener('mouseleave', () => { hovered = false; startTimer(); });
  carousel.addEventListener('focusin', () => { focused = true; stopTimer(); });
  carousel.addEventListener('focusout', event => {
    if (!carousel.contains(event.relatedTarget)) {
      focused = false;
      startTimer();
    }
  });
  document.addEventListener('visibilitychange', startTimer);
  document.addEventListener('library:unlocked', startTimer);
  reduceMotion.addEventListener?.('change', event => {
    if (event.matches) {
      manuallyPaused = true;
      updateToggle();
      stopTimer();
    }
  });
  carousel.querySelectorAll('[data-open-tab]').forEach(button => {
    button.addEventListener('click', () => {
      const tab = $(`#tab-btn-${button.dataset.openTab.replace('tab-', '')}`);
      tab?.click();
      tab?.focus();
    });
  });
  updateToggle();
  startTimer();
}

/* ========== Modal de acceso ========== */
function openAccessDialog(mode = 'login', aviso = '') {
  const dialog = $('#modal-auth');
  const status = $('#access-status');
  status.textContent = aviso;
  status.classList.toggle('err', Boolean(aviso));
  $('#activation-code').removeAttribute('aria-invalid');
  $('#access-message').textContent = mode === 'plans'
    ? 'Elige tu compra. Si ya compraste, ingresa abajo con tu email y tu código.'
    : 'Ingresa con el email y el código de tu compra.';
  if (!dialog.open) dialog.showModal();
  if (mode === 'plans') {
    $('#access-plan').focus({ preventScroll: true });
    dialog.scrollTop = 0;   // título, botón de cierre y precios a la vista
  } else {
    $('#access-email').focus();
  }
}

/* Sin sesión se ven la portada de inicio y el catálogo bloqueado; con sesión, solo la biblioteca. */
function updateUserStatus() {
  const sesion = Sesion.get();
  const conSesion = Boolean(sesion);
  const vistaExclusiva = Boolean(conSesion && cuentoSesionExclusivo());
  $('#landing').hidden = conSesion;
  $('#main').classList.toggle('con-sesion', conSesion);
  $('#library').hidden = false;
  $('#library').classList.toggle('con-portada', !conSesion);
  $('#library').classList.toggle('con-sesion', conSesion);
  $('#btn-logout').hidden = !conSesion;
  $('#catalog-view').hidden = vistaExclusiva;
  $('#exclusive-story').hidden = !vistaExclusiva;
  $('.skip').href = vistaExclusiva ? '#exclusive-title' : conSesion ? '#t-cat' : '#landing-title';
  if (!conSesion) $('#session-status').textContent = '';
  document.dispatchEvent(new Event('library:unlocked'));
}

function renderPortadaExclusiva(selector, ruta, titulo, portadaLibro = false) {
  if (typeof ruta !== 'string' || !ruta.trim()) return;
  const slot = $(selector);
  const cover = document.createElement('div');
  cover.className = `media-cover exclusive-cover${portadaLibro ? ' is-book-cover' : ''}`;
  const fallback = document.createElement('span');
  fallback.className = 'media-cover-fallback';
  fallback.textContent = 'Portada no disponible';
  const image = document.createElement('img');
  image.alt = titulo;
  image.loading = 'lazy';
  image.addEventListener('load', () => {
    cover.classList.add('has-image');
    fallback.hidden = true;
  }, { once: true });
  image.addEventListener('error', () => {
    image.remove();
    cover.classList.remove('has-image');
    fallback.hidden = false;
  }, { once: true });
  cover.append(fallback, image);
  slot.replaceChildren(cover);
  image.src = safeAssetUrl(ruta);
}

function renderCuentoExclusivo() {
  limpiarReproductoresCuento();
  const panel = $('#exclusive-story');
  const resourceGrid = $('#exclusive-resources');
  const cuentoId = cuentoSesionExclusivo();
  panel.hidden = !cuentoId;
  $('#catalog-view').hidden = Boolean(cuentoId);
  resourceGrid.dataset.resourceCount = '0';
  if (!cuentoId) return;

  const book = Gallery.get(cuentoId);
  const status = $('#exclusive-status');
  const resetSection = selector => {
    const section = $(selector);
    const heading = section.querySelector('h2');
    const containers = [...section.querySelectorAll('.exclusive-cover-slot, .exclusive-player')]
      .filter(container => container.parentElement === section);
    containers.forEach(container => container.replaceChildren());
    section.replaceChildren(heading, ...containers);
    section.hidden = true;
    return section;
  };
  const epub = resetSection('#exclusive-epub');
  const video = resetSection('#exclusive-video');
  const music = resetSection('#exclusive-music');
  const podcast = resetSection('#exclusive-podcast');
  status.textContent = '';
  if (!book) {
    $('#exclusive-title').textContent = 'Cuento no disponible';
    $('#exclusive-summary').textContent = '';
    status.textContent = 'No se encontró el cuento asociado a este acceso.';
    status.classList.add('err');
    return;
  }

  status.classList.remove('err');
  $('#exclusive-title').textContent = book.title;
  $('#exclusive-summary').textContent = book.description || '';

  if (recursoFirmadoDisponible(book, 'epub')) {
    epub.hidden = false;
    renderPortadaExclusiva('#exclusive-epub-cover', book.cover, `Portada de ${book.title}`, true);
    const button = document.createElement('button');
    button.className = 'btn btn-main';
    button.type = 'button';
    button.textContent = '📖 Leer cuento';
    button.addEventListener('click', event => Reader.open(book, event.currentTarget));
    epub.append(button);
  }

  const videoPath = book.privados?.videoCuento;
  const videoUrl = typeof videoPath === 'string' && videoPath.trim()
    ? urlFirmadaRecurso(book, 'videoCuento')
    : '';
  if (videoUrl) {
    video.hidden = false;
    const wrapper = document.createElement('div');
    wrapper.className = 'video-wrapper';
    const player = document.createElement('video');
    player.controls = true;
    player.playsInline = true;
    player.preload = 'metadata';
    player.src = videoUrl;
    player.setAttribute('aria-label', `Video cuento: ${book.title}`);
    wrapper.append(player);
    $('#exclusive-video-player').append(wrapper);
  } else if (!(typeof videoPath === 'string' && videoPath.trim())) {
    const videoSource = [
      Sesion.get()?.videos?.[book.id],
      book.video?.src,
      VIDEOS_VIMEO[book.id],
    ].map(urlVimeo).find(Boolean);
    const playerUrl = videoSource ? playerUrlVimeo(videoSource) : '';
    if (playerUrl) {
      video.hidden = false;
      const wrapper = document.createElement('div');
      wrapper.className = 'video-wrapper';
      const player = document.createElement('iframe');
      player.src = playerUrl;
      player.title = `Video cuento: ${book.title}`;
      player.loading = 'lazy';
      player.allow = 'autoplay; fullscreen; picture-in-picture';
      player.referrerPolicy = 'no-referrer';
      wrapper.append(player);
      $('#exclusive-video-player').append(wrapper);
    }
  }

  const addAudioPlayer = (section, coverSelector, playerSelector, type, title, coverPath) => {
    if (type === 'podcast' && (!book.podcast || book.privados?.podcast === null)) return;
    const src = urlFirmadaRecurso(book, type);
    if (!src) return;
    section.hidden = false;
    renderPortadaExclusiva(coverSelector, coverPath, `Carátula de ${title}`);
    const playerContainer = $(playerSelector);
    const audio = document.createElement('audio');
    audio.className = 'exclusive-audio';
    audio.controls = true;
    audio.preload = 'none';
    audio.setAttribute('controlsList', 'nodownload');
    audio.src = src;
    audio.setAttribute('aria-label', `Reproducir ${title}: ${book.title}`);
    const preventContextMenu = event => event.preventDefault();
    audio.addEventListener('contextmenu', preventContextMenu);
    playerContainer.addEventListener('contextmenu', preventContextMenu);

    const controls = document.createElement('div');
    controls.className = 'exclusive-audio-controls';
    const fullscreenButton = document.createElement('button');
    fullscreenButton.className = 'btn btn-ghost exclusive-fullscreen-toggle';
    fullscreenButton.type = 'button';
    fullscreenButton.textContent = 'Pantalla completa';
    fullscreenButton.setAttribute('aria-pressed', 'false');
    const fullscreenTarget = playerContainer.closest('.exclusive-audio-resource') || section;
    fullscreenButton.addEventListener('click', () => cambiarPantallaCompleta(fullscreenTarget, status));
    controls.append(fullscreenButton);

    const status = document.createElement('p');
    status.className = 'exclusive-audio-status';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    playerContainer.append(audio, controls, status);
  };
  addAudioPlayer(
    music, '#exclusive-music-cover', '#exclusive-music-player',
    'bandaSonora', book.music?.title || 'Banda sonora', book.music?.portada
  );
  addAudioPlayer(
    podcast, '#exclusive-podcast-cover', '#exclusive-podcast-player',
    'podcast', book.podcast?.title || 'Podcast', book.podcast?.portada
  );

  const visibleResources = [epub, video, music, podcast].filter(section => !section.hidden);
  resourceGrid.dataset.resourceCount = String(visibleResources.length);
  [epub, video, music, podcast].forEach(section => section.classList.remove('is-last-visible'));
  if (visibleResources.length) {
    visibleResources[visibleResources.length - 1].classList.add('is-last-visible');
  }

  if (epub.hidden && video.hidden && music.hidden && podcast.hidden) {
    status.textContent = 'Los recursos de este cuento todavía no están disponibles.';
  }
}

function refrescarVista() {
  updateUserStatus();
  Gallery.render();
}

function initAcceso() {
  const form = $('#activation-form'), email = $('#access-email'), code = $('#activation-code');
  const submit = $('#access-submit'), status = $('#access-status');
  const showError = message => {
    status.textContent = message;
    status.classList.add('err');
  };

  $('#btn-login').addEventListener('click', () => openAccessDialog('login'));
  $('#btn-plans').addEventListener('click', () => openAccessDialog('plans'));
  $('#carousel-plans').addEventListener('click', () => openAccessDialog('plans'));
  $('#btn-library').addEventListener('click', () => abrirEnlace(enlaceBiblioteca()));
  $('#btn-buy-library').href = enlaceBiblioteca();
  $('#btn-logout').addEventListener('click', () => { cerrarSesion(); window.scrollTo(0, 0); });
  $('#btn-back-catalog').addEventListener('click', () => {
    limpiarReproductoresCuento();
    mostrarCatalogoCompleto = true;
    refrescarVista();
    $('#tab-btn-libros').click();
    $('#t-cat').scrollIntoView({ block: 'start' });
  });

  code.addEventListener('input', () => {
    const { selectionStart, selectionEnd } = code;
    code.value = code.value.toUpperCase();
    code.setSelectionRange(selectionStart, selectionEnd);
  });
  form.addEventListener('input', () => {
    code.removeAttribute('aria-invalid');
    status.textContent = '';
    status.classList.remove('err');
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const correo = email.value.trim(), codigo = code.value.trim().toUpperCase();
    if (!correo || !email.checkValidity()) { showError('Escribe un email válido.'); email.focus(); return; }
    if (!codigo) { showError('Escribe tu código de acceso.'); code.focus(); return; }
    submit.disabled = true;
    submit.textContent = 'Verificando…';
    status.textContent = '';
    try {
      const sesion = await pedirAcceso(correo, codigo);
      generacionSesion++;
      mostrarCatalogoCompleto = false;
      Sesion.set(sesion);
      form.reset();
      $('#modal-auth').close();
      refrescarVista();
      const total = sesion.cuentos.length;
      $('#session-status').textContent = `Acceso activado: ${total} ${total === 1 ? 'cuento' : 'cuentos'}`;
      window.scrollTo(0, 0);
    } catch (error) {
      code.setAttribute('aria-invalid', 'true');
      showError(error.message);
    } finally {
      submit.disabled = false;
      submit.textContent = 'Activar acceso';
    }
  });

  setInterval(() => { if (Sesion.get()) sesionVigente(); }, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Sesion.get()) sesionVigente(); });
}

/* ========== Carga de respaldo de epub.js ========== */
function ensureEpubJs() {
  if (window.ePub) return Promise.resolve();
  return new Promise((res, rej) => {
    const sc = document.createElement('script');
    sc.src = 'https://cdn.jsdelivr.net/npm/epubjs@0.3.93/dist/epub.min.js';
    sc.onload = () => window.ePub ? res() : rej(new Error('epub.js no se inicializó'));
    sc.onerror = () => rej(new Error('No se pudo descargar epub.js desde el CDN.'));
    document.head.append(sc);
  });
}

/* ========== Narración sincronizada (SMIL / Media Overlays) ========== */
const clock = v => { v = (v || '0').trim(); return v.includes(':') ? v.split(':').reduce((a, x) => a * 60 + parseFloat(x), 0) : parseFloat(v); };

async function loadOverlays(buf) {
  const zip = await JSZip.loadAsync(buf);
  const parse = async p => {
    const file = zip.file(p);
    if (!file) throw new Error(`No se encontró el archivo EPUB: ${p}`);
    const doc = new DOMParser().parseFromString(await file.async('text'), 'application/xml');
    if (doc.querySelector('parsererror')) throw new Error(`XML inválido en el EPUB: ${p}`);
    return doc;
  };
  const resolve = (href, base) => decodeURIComponent(new URL(href, 'http://x/' + base).pathname.slice(1));
  const opfPath = (await parse('META-INF/container.xml')).querySelector('rootfile').getAttribute('full-path');
  const dir = opfPath.replace(/[^/]*$/, '');
  const items = [...(await parse(opfPath)).querySelectorAll('manifest > item')];
  const byId = Object.fromEntries(items.map(i => [i.getAttribute('id'), i]));
  const mime = { wav: 'audio/wav', mp3: 'audio/mpeg', m4a: 'audio/mp4', ogg: 'audio/ogg', opus: 'audio/ogg' };
  const map = new Map();
  for (const it of items) {
    const mo = byId[it.getAttribute('media-overlay')]; if (!mo) continue;
    const smilPath = dir + mo.getAttribute('href'), smil = await parse(smilPath);
    const pars = [], audioPaths = new Set();
    smil.querySelectorAll('par').forEach(par => {
      const t = par.querySelector('text'), a = par.querySelector('audio'); if (!t || !a) return;
      const textSrc = t.getAttribute('src') || '';
      const fragmentIndex = textSrc.lastIndexOf('#');
      if (fragmentIndex < 0) throw new Error(`El SMIL ${smilPath} no identifica un fragmento de texto.`);
      const audioPath = resolve(a.getAttribute('src'), smilPath);
      audioPaths.add(audioPath);
      pars.push({
        href: resolve(textSrc.slice(0, fragmentIndex), smilPath),
        id: textSrc.slice(fragmentIndex + 1),
        start: clock(a.getAttribute('clipBegin')),
        end: clock(a.getAttribute('clipEnd')),
      });
    });
    if (!pars.length) continue;
    if (audioPaths.size !== 1) throw new Error(`El SMIL ${smilPath} debe usar un solo archivo de audio.`);
    const audioPath = [...audioPaths][0], audioFile = zip.file(audioPath);
    if (!audioFile) throw new Error(`No se encontró el audio del SMIL: ${audioPath}`);
    const ext = audioPath.split('.').pop().toLowerCase();
    map.set(it.getAttribute('href'), { pars, url: null, blob: async () => new Blob([await audioFile.async('arraybuffer')], { type: mime[ext] || 'audio/mpeg' }) });
  }
  return map;
}

const Voice = (() => {
  const btn = $('#btn-voice'), rate = $('#voice-rate'), auto = $('#voice-auto'), info = $('#voice-info');
  const audio = new Audio(), reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let ctx = null, overlays = new Map(), cur = null, raf = 0, activeId = null, playing = false, advancingTo = null, playRun = 0, utter = null, speechRun = 0;

  const path = h => decodeURIComponent((h || '').split('#')[0]).replace(/^\/+/, '');
  const key = h => {
    const href = path(h);
    for (const k of overlays.keys()) {
      const overlayHref = path(k);
      if (href && (href === overlayHref || href.endsWith('/' + overlayHref) || overlayHref.endsWith('/' + href))) return k;
    }
  };
  const norm = h => key(h) || path(h);
  // epub.js crea su gestor de vistas de forma asíncrona: antes de la primera página estas llamadas pueden fallar.
  const here = () => { try { return ctx?.rendition.currentLocation()?.start?.href; } catch { return undefined; } };
  const hereKey = () => key(here());
  const contents = () => { try { return ctx?.rendition.getContents()[0]; } catch { return undefined; } };

  function pickBestGoogleVoice(lang) {
    if (!('speechSynthesis' in window)) return null;
    const voices = speechSynthesis.getVoices();
    if (!voices.length) return null;

    const targetLang = (lang || 'es').toLowerCase().slice(0, 2);
    const esVoices = voices.filter(voice => voice.lang.toLowerCase().startsWith(targetLang));
    const googleVoice = esVoices.find(voice =>
      /google/i.test(voice.name) && /(pe|419|us|es|mx)/i.test(`${voice.lang} ${voice.name}`))
      || esVoices.find(voice => /google/i.test(voice.name))
      || esVoices.find(voice => /natural|neural|online/i.test(voice.name));

    if (googleVoice) return googleVoice;

    const targetRegion = (lang || '').toLowerCase().replace('_', '-').split('-')[1];
    return (targetRegion && esVoices.find(voice =>
      voice.lang.toLowerCase().replace('_', '-').split('-')[1] === targetRegion))
      || esVoices.find(voice => /^es[-_](PE|419|MX|US|ES)/i.test(voice.lang))
      || esVoices[0]
      || null;
  }

  function refresh() {
    if (!ctx) { info.textContent = ''; return; }
    info.textContent = key(here()) ? 'Esta escena tiene narración del libro.'
      : ('speechSynthesis' in window ? 'Esta página se leerá con la voz del dispositivo.' : 'Sin narración disponible.');
  }
  function setPlaying(v) { playing = v; btn.textContent = v ? '⏸ Pausar' : '▶ Escuchar'; }
  function cleanRepeatedHeadings(text) {
    return text.replace(/\b(Estación\s+\d+)\s+\1\b/gi, '$1')
      .replace(/\b(Nuestra ruta de hoy)\s+\1\b/gi, '$1');
  }
  function splitSentences(text) {
    return text.match(/[^.!?…]+(?:[.!?…]+|$)/g)?.map(sentence => sentence.trim()).filter(Boolean) || [];
  }
  function speechSegments(body) {
    const vocabLists = [...body.querySelectorAll('.vocab')].map((list, index) => {
      const cards = [...list.children].filter(card => card.matches('div')).map(card => ({
        term: card.querySelector('dt')?.innerText.trim(),
        definitions: [...card.querySelectorAll('dd:not(.vimg)')].map(definition => definition.innerText.trim()).filter(Boolean),
      })).filter(card => card.term || card.definitions.length);
      const marker = `__TTS_VOCAB_${index}__`;
      list.replaceWith(body.ownerDocument.createTextNode(marker));
      return { marker, cards };
    });
    body.querySelectorAll('address, article, aside, blockquote, br, dd, div, dl, dt, figure, footer, h1, h2, h3, h4, header, li, main, nav, ol, p, section, table, ul')
      .forEach(element => {
        element.before(body.ownerDocument.createTextNode(' '));
        element.after(body.ownerDocument.createTextNode(' '));
      });
    const text = cleanRepeatedHeadings(body.textContent.replace(/\s+/g, ' ').trim());
    const segments = [];
    let cursor = 0;

    for (const { marker, cards } of vocabLists) {
      const markerIndex = text.indexOf(marker, cursor);
      if (markerIndex < 0) continue;
      segments.push(...splitSentences(text.slice(cursor, markerIndex)).map(sentence => ({ text: sentence, delay: 300 })));
      for (const card of cards) {
        const sentence = [card.term && `${card.term}.`, ...card.definitions].filter(Boolean).join(' ');
        if (sentence) segments.push({ text: sentence, delay: 500, vocabulary: true });
      }
      cursor = markerIndex + marker.length;
    }

    segments.push(...splitSentences(text.slice(cursor)).map(sentence => ({ text: sentence, delay: 300 })));
    return segments;
  }

  function follow(el, c) {
    if (ctx.flow() === 'paginated') {
      try { const cfi = c.cfiFromNode(el).toString();
        if (new ePub.CFI().compare(cfi, ctx.rendition.currentLocation().end.cfi) > 0) ctx.rendition.display(cfi); } catch {}
    } else el.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
  }
  function mark(id) {
    const c = contents(); if (!c) return;
    c.document.querySelectorAll('.mo-active').forEach(e => e.classList.remove('mo-active', '-epub-media-overlay-active'));
    activeId = id; if (!id) return;
    const el = c.document.getElementById(id); if (!el) return;
    el.classList.add('mo-active', '-epub-media-overlay-active'); follow(el, c);
  }
  function tick() {
    if (!playing || !cur?.ov) return;
    const t = audio.currentTime, p = cur.ov.pars.find(p => t >= p.start && t < p.end);
    if (p && p.id !== activeId && norm(p.href) === norm(here())) mark(p.id);
    raf = requestAnimationFrame(tick);
  }
  async function playSection(k, run = ++playRun) {
    const ov = overlays.get(k);
    if (!ov) throw new Error(`No se encontró narración para ${k}`);
    if (!cur || cur.href !== k) {
      audio.pause();
      ov.url ||= URL.createObjectURL(await ov.blob());
      if (run !== playRun || hereKey() !== k) return;
      cur = { href: k, ov };
      await new Promise((resolve, reject) => {
        const cleanup = () => {
          audio.removeEventListener('loadedmetadata', loaded);
          audio.removeEventListener('error', failed);
        };
        const loaded = () => { cleanup(); resolve(); };
        const failed = () => { cleanup(); reject(new Error(`No se pudo cargar el audio de ${k}`)); };
        audio.addEventListener('loadedmetadata', loaded, { once: true });
        audio.addEventListener('error', failed, { once: true });
        audio.src = ov.url;
        audio.load();
      });
      if (run !== playRun || hereKey() !== k) return;
      audio.currentTime = ov.pars[0].start;
    }
    if (run !== playRun || hereKey() !== k) return;
    audio.playbackRate = +rate.value;
    await audio.play();
    if (run !== playRun || hereKey() !== k) { audio.pause(); return; }
    setPlaying(true); cancelAnimationFrame(raf); tick();
  }
  function speak() {
    const c = contents(); if (!c || !('speechSynthesis' in window)) return;
    const body = c.document.body.cloneNode(true);
    body.querySelectorAll('[aria-hidden="true"]').forEach(element => element.remove());
    const segments = speechSegments(body);
    if (!segments.length) return;

    speechSynthesis.cancel();
    const lang = ctx.book.packaging?.metadata?.language || 'es-PE';
    const selectedVoice = pickBestGoogleVoice(lang);
    const baseRate = +rate.value || 1;
    const run = ++speechRun;
    let index = 0;

    function speakNextSentence() {
      if (run !== speechRun) return;
      if (index >= segments.length) {
        utter = null;
        setPlaying(false);
        return;
      }

      const segment = segments[index];
      if (!segment.text) { index++; speakNextSentence(); return; }

      const u = utter = new SpeechSynthesisUtterance(segment.text);
      u.lang = lang;
      if (selectedVoice) u.voice = selectedVoice;
      u.rate = segment.vocabulary ? 0.85 : Math.max(0.75, Math.min(1.1, baseRate * 0.9));
      u.pitch = 1.05;
      u.onend = () => {
        if (run !== speechRun) return;
        index++;
        window.setTimeout(speakNextSentence, segment.delay);
      };
      u.onerror = event => {
        if (run !== speechRun) return;
        if (event.error === 'canceled' || event.error === 'interrupted') return;
        console.warn('Error en frase TTS:', event);
        index++;
        window.setTimeout(speakNextSentence, segment.delay);
      };
      speechSynthesis.speak(u);
    }

    playRun++;
    advancingTo = null;
    audio.pause();
    cancelAnimationFrame(raf);
    cur = { href: norm(here()) };
    setPlaying(true);
    speakNextSentence();
  }
  function pause() { playRun++; advancingTo = null; speechRun++; audio.pause(); utter = null; speechSynthesis.cancel(); cancelAnimationFrame(raf); setPlaying(false); }
  function stop() { pause(); mark(null); cur = null; }

  audio.onended = async () => {
    const finished = cur, run = playRun;
    if (!ctx || !finished?.ov) return;
    if (hereKey() !== finished.href) { stop(); return; }
    cancelAnimationFrame(raf); mark(null);
    if (!auto.checked) return setPlaying(false);
    const spineItems = ctx.book.spine.spineItems || [];
    const currentIndex = spineItems.findIndex(item => key(item.href) === finished.href);
    let s = currentIndex >= 0 ? spineItems[currentIndex].next() : ctx.book.spine.get(finished.href)?.next();
    while (s && !key(s.href)) s = s.next();
    if (!s) return setPlaying(false);
    const nextKey = key(s.href);
    advancingTo = nextKey;
    try {
      await ctx.rendition.display(s.href);
      if (run !== playRun || hereKey() !== nextKey) return;
      advancingTo = null;
      cur = null;
      await playSection(nextKey, run);
    } catch (e) { console.error(e); setPlaying(false); }
    finally { if (advancingTo === nextKey) advancingTo = null; }
  };
  btn.onclick = () => {
    if (playing) return pause();
    const k = hereKey();
    if (cur && cur.href !== (k || norm(here()))) stop();
    Promise.resolve().then(() => k ? playSection(k) : speak())
      .catch(e => { console.error(e); info.textContent = 'No se pudo reproducir la narración.'; setPlaying(false); });
  };
  rate.onchange = () => { audio.playbackRate = +rate.value; ctx?.save(rate.value, auto.checked); };
  auto.onchange = () => ctx?.save(rate.value, auto.checked);

  if ('speechSynthesis' in window) speechSynthesis.addEventListener('voiceschanged', refresh);

  return {
    refresh,
    attach(c) { ctx = c; rate.value = String(c.prefs.rate); auto.checked = c.prefs.auto; refresh(); },
    setOverlays(m) { overlays = m; refresh(); },
    /** Se llama en cada 'relocated'. Si la escena visible ya no es la que sonaba (flechas, teclado o índice),
        se detiene lo anterior (audio SMIL o TTS) y se vuelve a detectar qué narración tiene la escena nueva. */
    onRelocated(loc) {
      const locationHref = norm(loc.start.href);
      if (advancingTo && locationHref === advancingTo) advancingTo = null;
      else if (cur && locationHref !== cur.href) stop();
      refresh();                                                            // 2) ¿SMIL, TTS o nada en la escena nueva?
    },
    pause,
    reset() { stop(); overlays.forEach(o => o.url && URL.revokeObjectURL(o.url)); overlays = new Map(); audio.removeAttribute('src'); ctx = null; refresh(); },
  };
})();

/* ========== Módulo Lector (epub.js) ========== */
const Reader = (() => {
  const dlg = $('#reader'), tocEl = $('#toc'), readerBody = $('.r-body', dlg), btnToc = $('#btn-toc'), btnFlow = $('#btn-flow');
  /* Temas NATIVOS de epub.js (themes.register / themes.select), sin filtros de inversión.
     epub.js añade al <body> del iframe la clase del tema activo (p. ej. "dark"); por eso cada regla va
     acotada con body.<tema> y cambiar de tema nunca deja reglas de otro tema activas. */
  const makeTheme = (cls, { bg, fg, card, accent, link, recolor }) => {
    const t = `body.${cls}`, txt = ['h1', 'h2', 'h3', 'p', 'span', 'dt', 'dd', 'li', 'label', 'td', 'th', 'summary'].map(e => `${t} ${e}`).join(',');
    const boxes = ['li', 'dl.vocab > div', '.scene-figure', '.story-map-card', '.map-card-figure', 'dd.vimg', 'details', 'table', 'td', 'th', 'input', 'select', 'textarea', 'button', '.rep-ban'].map(e => `${t} ${e}`).join(',');
    const rules = {
      [t]: { background: `${bg} !important`, color: `${fg} !important` },
      [`${t} main`]: { background: `${bg} !important`, 'box-shadow': 'none !important' },
      [`${t} a`]: { color: `${link} !important` },
    };
    if (recolor) {   // sepia y oscuro: recolorear texto y tarjetas; el claro conserva los colores del libro
      rules[txt] = { color: `${fg} !important` };
      rules[boxes] = { 'background-color': `${card} !important`, color: `${fg} !important` };
      rules[`${t} .keyword`] = { color: `${accent} !important` };
      rules[`${t} h1::after`] = { opacity: '.9' };
    }
    return rules;
  };
  const THEMES = {
    light: makeTheme('light', { bg: '#ffffff', fg: '#1e293b', link: '#1d4ed8', recolor: false }),
    sepia: makeTheme('sepia', { bg: '#f4ecd8', fg: '#3c2f1f', card: '#eadfc0', accent: '#7a3e00', link: '#7a3e00', recolor: true }),
    dark:  makeTheme('dark',  { bg: '#121212', fg: '#f1f5f9', card: '#1f1f23', accent: '#fbbf24', link: '#fbbf24', recolor: true }),
  };
  // Resaltado de la narración: el selector es más específico que los temas para que siempre se vea.
  const HL_CSS = 'html body .mo-active{background:#ffd84d!important;color:#000!important;border-radius:4px;box-shadow:0 0 0 3px #ffd84d}'
    + 'html body .mo-active:not(.keyword){font-weight:inherit!important}';
  // Maquetación "una sola vista": usa --rh (alto real del lector) porque vh no sirve dentro del iframe de epub.js.
  const FIT_CSS = 'figure.logo img,img[src*="logo"]{max-height:min(140px,calc(var(--rh,600px)*.2))!important;max-width:45%!important;width:auto!important;height:auto!important}'
    + 'html.epub-single-view,html.epub-single-view body{box-sizing:border-box;width:100%!important;height:var(--rh,600px)!important;max-width:100%!important;max-height:var(--rh,600px)!important;overflow:hidden!important}'
    + 'html.epub-single-view body{margin:0!important;padding:0!important}'
    + 'html.epub-single-view body>main{box-sizing:border-box;display:flex;flex-direction:column;align-items:stretch;justify-content:center;width:100%!important;height:var(--rh,600px)!important;max-width:100%!important;max-height:var(--rh,600px)!important;min-height:0!important;margin:0!important;padding:clamp(8px,1.5vh,16px) clamp(10px,2vw,24px)!important;overflow:hidden!important}'
    + 'html.epub-single-view body>main>section{box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:clamp(8px,1.5vh,16px);width:100%!important;height:100%!important;max-width:100%!important;max-height:100%!important;min-width:0;min-height:0!important;margin:0!important;padding:clamp(8px,1.5vh,16px) clamp(10px,2vw,24px)!important;overflow:hidden!important;break-inside:avoid!important;page-break-inside:avoid!important}'
    + 'html.epub-single-view:not(.scene) body>main>section{font-size:calc(1em * var(--fit-scale,1))!important}'
    + 'html.epub-single-view body>main img,html.epub-single-view body>main svg{box-sizing:border-box;flex:0 1 auto;width:auto!important;height:auto!important;max-width:100%!important;max-height:calc(var(--rh,600px)*.64)!important;object-fit:contain!important;object-position:center}'
    + 'html.epub-single-view body>main figure{box-sizing:border-box;display:flex;flex:0 1 auto;align-items:center;justify-content:center;width:100%;max-width:100%;min-width:0;min-height:0;margin:0!important;overflow:hidden}'
    + 'html.epub-single-view body>main h1,html.epub-single-view body>main h2,html.epub-single-view body>main p{max-width:100%;overflow-wrap:anywhere}'
    + 'html.epub-single-view{box-sizing:border-box;width:100%;overflow-x:hidden!important}'
    + 'html.epub-single-view .cover-page{font-size:1.1em}'
    + 'html.epub-single-view .cover-page{box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:clamp(6px,1vh,12px);width:100%;height:100%!important;max-height:100%!important;min-height:0!important;padding:clamp(8px,2vh,16px)!important;overflow:hidden!important}'
    + 'html.epub-single-view .cover-page .cover-box{box-sizing:border-box;display:flex;flex:0 1 auto;align-items:center;justify-content:center;width:100%;height:auto!important;max-height:calc(var(--rh,600px)*.44)!important;min-height:0!important;margin:0!important;padding:.2em}'
    + 'html.epub-single-view .cover-page .cover-box img.cover-img{display:block;width:auto!important;height:auto!important;max-width:min(100%,520px)!important;max-height:calc(var(--rh,600px)*.42)!important;object-fit:contain}'
    + 'html.epub-single-view .cover-page .cover-header{box-sizing:border-box;flex:0 0 auto;width:100%;max-width:100%;padding:0!important;overflow-wrap:anywhere}'
    + 'html.epub-single-view .cover-page .cover-header h1{max-width:100%;font-size:clamp(1em,3.2vh,1.3em)!important;line-height:1.15;overflow-wrap:anywhere}'
    + 'html.epub-single-view .station1-page{box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;width:100%!important;max-width:100%;min-width:0;min-height:0!important;padding:clamp(8px,2vh,18px) clamp(10px,3vw,24px)!important;overflow-wrap:anywhere}'
    + 'html.epub-single-view .station1-card{box-sizing:border-box;width:min(100%,42rem)!important;max-width:100%!important;min-width:0;margin:0 auto!important;padding:clamp(.75rem,3vw,1.5rem)!important;overflow-wrap:anywhere}'
    + 'html.epub-single-view .station1-card h2{max-width:100%;font-size:clamp(1em,4vw,1.5em)!important;line-height:1.2;overflow-wrap:anywhere}'
    + 'html.epub-single-view .station1-card p{max-width:100%;overflow-wrap:anywhere}'
    + 'html.epub-single-view .station1-video{display:inline-flex;box-sizing:border-box;max-width:100%;white-space:normal!important;text-align:center;overflow-wrap:anywhere}'
    + 'html.epub-single-view .station1-page,html.epub-single-view .station-page,html.epub-single-view .route-page{font-size:1em!important;min-height:0!important}'
    + 'html.epub-single-view .credit-page{font-size:1.2em}'
    + 'html.epub-single-view .route-page{width:100%!important;gap:clamp(8px,1.5vh,14px);justify-content:center}'
    + 'html.epub-single-view .route-head{gap:clamp(6px,1.2vh,10px)}'
    + 'html.epub-single-view .route-head img{width:min(2.8em,calc(var(--rh,600px)*.08))!important;height:min(2.8em,calc(var(--rh,600px)*.08))!important;max-width:calc(var(--rh,600px)*.08)!important;max-height:calc(var(--rh,600px)*.08)!important;flex:0 0 auto}'
    + 'html.epub-single-view .route-steps{font-size:.88em;gap:.32em}'
    + 'html.epub-single-view .route-steps li{padding:.3em .6em;line-height:1.25}'
    + 'html.epub-single-view .station-page{gap:clamp(8px,1.5vh,14px);justify-content:center;padding:1vh 2vw!important}'
    + 'html.epub-single-view .station-head{gap:clamp(6px,1.2vh,10px);margin:0}'
    + 'html.epub-single-view .station-head img{width:min(2.4em,calc(var(--rh,600px)*.07))!important;height:min(2.4em,calc(var(--rh,600px)*.07))!important;max-width:calc(var(--rh,600px)*.07)!important;max-height:calc(var(--rh,600px)*.07)!important;flex:0 0 auto}'
    + 'html.epub-single-view .station-page .station-hero{box-sizing:border-box;flex:0 1 auto;min-height:0;width:100%;max-height:calc(var(--rh,600px)*.52)!important;margin:0 auto!important}'
    + 'html.epub-single-view .station-page .station-cover{display:block;width:auto!important;height:auto!important;max-width:min(100%,720px)!important;max-height:calc(var(--rh,600px)*.52)!important;object-fit:contain}'
    + 'html.epub-single-view .station-page .station-card{flex:0 0 auto;margin:0 auto!important;padding:.5em .8em}'
    + 'html.epub-single-view .cover-page img.cover-img{max-height:60vh!important}'
    + 'html.epub-single-view figure.logo img{max-height:min(160px,calc(var(--rh,600px)*.25))!important}'
    + '.cover-img{max-height:calc(var(--rh,600px)*.6)!important;width:auto!important}'
    + 'html .vocab-single-page{box-sizing:border-box;width:100%!important;min-height:0!important;height:auto!important;max-height:calc(var(--rh,600px) - 16px)!important;overflow:auto!important;gap:clamp(8px,2vh,16px);padding:12px!important}'
    + 'html .vocab-single-page .epub-vocab-card{position:static!important;display:flex!important;flex-direction:column!important;align-items:center!important;gap:clamp(6px,1.5vh,12px);box-sizing:border-box;width:92%!important;min-height:0!important;margin:0 auto!important;padding:0!important}'
    + 'html .vocab-single-page .epub-vocab-image{position:relative!important;display:grid!important;place-items:center;flex:0 1 auto;box-sizing:border-box;width:100%!important;height:auto!important;min-height:0!important;max-height:calc(var(--rh,600px)*.55)!important;margin:0 auto!important;overflow:hidden}'
    + 'html .vocab-single-page .epub-vocab-image img{position:static!important;display:block;width:auto!important;height:auto!important;max-width:100%!important;max-height:calc(var(--rh,600px)*.55)!important;object-fit:contain}'
    + 'html .vocab-single-page .epub-vocab-term,html .vocab-single-page .epub-vocab-definition{position:static!important;display:block;flex:0 0 auto;margin:0!important}'
    + 'html.scene body{box-sizing:border-box;width:100%;max-width:100%;overflow-x:hidden;padding:8px}'
    + 'html.scene body>main{box-sizing:border-box;width:100%;max-width:100%;height:var(--rh)!important;min-height:0;display:flex;flex-direction:column;justify-content:center;padding:clamp(8px,1.5vh,16px) clamp(10px,2vw,24px)!important}'
    + 'html.scene body>main>section{box-sizing:border-box;display:flex;flex-direction:column;justify-content:center;gap:clamp(8px,1.5vh,16px);width:100%;height:100%;max-width:100%;min-height:0;padding:0!important}'
    + 'html.scene .scene-figure{margin:0 0 .4em}html.scene .read-along-segment{margin:0}'
    + 'html.scene .scene-figure{min-width:0;max-width:100%}html.scene .scene-figure img{max-width:100%!important;height:auto!important;object-fit:contain}'
    + 'html.scene .scene-figure{box-sizing:border-box;display:flex;flex:1 1 auto;align-items:center;justify-content:center;width:100%;max-height:calc(var(--rh,600px)*.68);min-height:0;margin:0;padding:clamp(4px,1vh,10px);border-radius:20px;background:#f4f1e8}'
    + 'html.scene .scene-figure img{margin:0 auto}';
  const prefs = { theme: 'light', size: 120, flow: 'scrolled-doc', rate: 1, auto: true, ...JSON.parse(Almacen.get('prefs') || '{}') };
  let book, rendition, bookId, opener, turno = 0, libroActual = null;

  const savePrefs = () => Almacen.set('prefs', JSON.stringify(prefs));
  const announce = t => { $('#r-live').textContent = t; };

  function styleContents(c) {
    let st = c.document.getElementById('rt-style');
    if (!st) { st = c.document.createElement('style'); st.id = 'rt-style'; c.document.head.append(st); }
    st.textContent = HL_CSS + FIT_CSS;   // los colores los pone el tema nativo, aquí sólo resaltado y maquetación
    c.document.documentElement.classList.add('epub-single-view');
    const viewer = $('#viewer');
    c.document.documentElement.style.setProperty('--rh', `${viewer.clientHeight}px`);
    c.document.documentElement.style.setProperty('--rw', `${viewer.clientWidth}px`);
    const stationHeading = [...c.document.querySelectorAll('h1')].find(heading => /^Estación\s+\d+$/i.test(heading.textContent.trim()));
    if (stationHeading) {
      c.document.querySelectorAll('.station-label').forEach(label => {
        if (label.textContent.trim().toLowerCase() === stationHeading.textContent.trim().toLowerCase()) {
          label.setAttribute('aria-hidden', 'true');
        }
      });
    }
    if (!c.document.documentElement.dataset.readerGuards) {
      c.document.documentElement.dataset.readerGuards = 'true';
      c.document.addEventListener('contextmenu', event => event.preventDefault());
      c.document.addEventListener('keydown', event => {
        if ((event.ctrlKey || event.metaKey) && ['s', 'p'].includes(event.key.toLowerCase())) event.preventDefault();
      }, true);
    }
    c.document.querySelectorAll('a.station1-video[href]').forEach(link => {
      const href = httpsUrl(link.href);
      if (!href) return;
      const destination = new URL(href);
      if (!['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(destination.hostname)) return;
      const isShort = /^\/shorts\/[a-zA-Z0-9_-]{11}\/?$/.test(destination.pathname);
      const isWatch = destination.pathname === '/watch' &&
        /^[a-zA-Z0-9_-]{11}$/.test(destination.searchParams.get('v') || '');
      if (!isShort && !isWatch) return;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    });
    fitPage(c);
    fitScene(c);
    Promise.all([...c.document.images].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; }))).then(() => {
      fitPage(c);
      fitScene(c);
    });
  }
  function fitPage(c) {
    try {
      const d = c.document, de = d.documentElement, viewer = $('#viewer');
      const rh = viewer.clientHeight, rw = viewer.clientWidth;
      if (!rh || !rw) return;
      de.style.setProperty('--rh', `${rh}px`);
      de.style.setProperty('--rw', `${rw}px`);
      const page = d.querySelector('body>main>section');
      const main = d.querySelector('body>main');
      if (!page || !main || page.querySelector('.read-along-segment') && page.querySelector('.scene-figure img')) return;
      const images = [...page.querySelectorAll('img:not(.sr)')]
        .filter(image => !image.closest('figure.logo, .station-head, .route-head'));
      images.forEach(image => image.style.removeProperty('max-height'));
      const fits = () => page.scrollHeight <= page.clientHeight + 1 && page.scrollWidth <= page.clientWidth + 1;
      page.style.setProperty('--fit-scale', '1');
      if (fits()) return;
      for (let scale = .96; scale >= .6; scale -= .04) {
        page.style.setProperty('--fit-scale', String(scale));
        if (fits()) return;
      }
      for (let ratio = .60; ratio >= .3; ratio -= .05) {
        images.forEach(image => image.style.setProperty('max-height', `${rh * ratio}px`, 'important'));
        if (fits()) return;
      }
    } catch (e) { console.warn('fitPage', e); }
  }
  // Ajusta cada escena (imagen + texto) al alto visible: primero reduce el texto, luego la imagen.
  function fitScene(c) {
    try {
      const d = c.document, de = d.documentElement, v = $('#viewer'), rh = v.clientHeight;
      if (!rh) return;
      de.style.setProperty('--rh', rh + 'px');
      const seg = d.querySelector('.read-along-segment'), img = d.querySelector('.scene-figure img');
      de.classList.toggle('scene', !!(seg && img));
      if (!seg || !img) return;
      const target = 32 * prefs.size / 120, min = prefs.size > 120 ? target : Math.min(15, target);
      const rw = v.clientWidth;
      for (let px = target; px >= min; px -= 1) {
        seg.style.fontSize = px + 'px';
        for (let step = 16; step >= 0; step -= 1) {
          img.style.setProperty('max-height', `${rh * step / 25}px`, 'important');
          const page = d.querySelector('body>main>section');
          if (page && page.scrollHeight <= page.clientHeight + 1 && page.scrollWidth <= rw + 1) return;
        }
      }
    } catch (e) { console.warn('fitScene', e); }
  }
  const refit = () => { try { rendition?.getContents().forEach(content => { fitPage(content); fitScene(content); }); } catch {} };
  function navigateTo(href) {
    rendition.display(href).catch(error => console.error('[Navegación EPUB]', error));
  }
  function applyTheme(name) {
    prefs.theme = name; dlg.dataset.theme = name; savePrefs();
    document.querySelectorAll('.sw').forEach(s => s.setAttribute('aria-checked', s.dataset.theme === name));
    if (rendition) selectTheme(name);
  }
  // epub.js crea su gestor de vistas de forma asíncrona: si select() llega antes, se reintenta al arrancar.
  function selectTheme(name) {
    try { rendition.themes.select(name); }
    catch { rendition.started?.then(() => rendition.themes.select(name)).catch(e => console.warn('themes.select', e)); }
  }
  function applySize(delta) {
    prefs.size = Math.min(220, Math.max(80, prefs.size + delta)); savePrefs();
    rendition?.themes.fontSize(prefs.size + '%'); refit(); announce(`Tamaño de letra ${prefs.size} %`);
  }
  const flowLabel = () => {
    const pag = prefs.flow === 'paginated';
    btnFlow.textContent = pag ? 'Vista: páginas' : 'Vista: desplazar';
    btnFlow.setAttribute('aria-label', `Cambiar modo de vista. Actual: ${pag ? 'páginas' : 'desplazamiento vertical'}`);
  };
  async function toggleFlow() {
    if (!rendition) return;
    let cfi; try { cfi = rendition.currentLocation()?.start?.cfi; } catch {}
    prefs.flow = prefs.flow === 'paginated' ? 'scrolled-doc' : 'paginated'; savePrefs(); flowLabel();
    rendition.flow(prefs.flow); await rendition.display(cfi);
    announce(prefs.flow === 'paginated' ? 'Vista por páginas' : 'Vista de desplazamiento vertical');
  }

  function buildToc(items) {
    const list = its => {
      const ol = document.createElement('ol');
      its.forEach(it => {
        const li = document.createElement('li'), b = document.createElement('button');
        b.textContent = it.label.trim(); b.dataset.href = it.href;
        b.onclick = () => {
          navigateTo(it.href);
          if (matchMedia('(max-width:720px)').matches) toggleToc(false);
        };
        li.append(b);
        if (it.subitems?.length) li.append(list(it.subitems));
        ol.append(li);
      });
      return ol;
    };
    tocEl.replaceChildren(list(items));
  }
  function toggleToc(show = tocEl.hidden) {
    tocEl.hidden = !show; btnToc.setAttribute('aria-expanded', String(show));
    readerBody.classList.toggle('toc-open', show);
    if (show) tocEl.querySelector('button')?.focus(); else btnToc.focus();
    rendition?.resize();
  }
  function onKey(e) {
    if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault?.(); rendition.next(); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault?.(); rendition.prev(); }
  }
  function updateProgress(loc) {
    const p = book.locations.length() ? book.locations.percentageFromCfi(loc.start.cfi) : (loc.start.percentage || 0);
    const pct = Math.round((p || 0) * 100);
    $('#bar-fill').style.width = pct + '%';
    $('#progress').setAttribute('aria-valuenow', pct);
    $('#pct').textContent = pct + ' %';
    Almacen.set('pos:' + bookId, loc.start.cfi);
    tocEl.querySelectorAll('button').forEach(b => b.removeAttribute('aria-current'));
    [...tocEl.querySelectorAll('button')].find(b => b.dataset.href?.split('#')[0] === loc.start.href)?.setAttribute('aria-current', 'true');
  }


  async function open(rec, trigger) {
    if (!rec) return;
    if (!estaDesbloqueado(rec)) return openAccessDialog('login');
    const mio = ++turno;
    libroActual = rec;
    opener = trigger; bookId = rec.id;
    $('#r-title').textContent = rec.title;
    dlg.setAttribute('aria-label', 'Lector: ' + rec.title);
    if (!dlg.open) dlg.showModal();
    applyTheme(prefs.theme); flowLabel();
    tocEl.hidden = true; readerBody.classList.remove('toc-open'); btnToc.setAttribute('aria-expanded', 'false');
    tocEl.replaceChildren();
    $('#bar-fill').style.width = '0'; $('#pct').textContent = '0 %';
    announce('Cargando cuento…');
    $('#voice-info').textContent = 'Cargando cuento…';
    try {
      await ensureEpubJs();
      // La URL firmada lleva "?token=", por eso epub.js recibe el contenido y no la dirección.
      const buf = await (await descargarRecurso(rec, RUTA_EPUB)).arrayBuffer();
      if (mio !== turno) return;   // se cerró el lector mientras descargaba
      const actual = book = ePub(buf, { openAs: 'binary' });
      await actual.opened;
      if (mio !== turno) return;
      rendition = book.renderTo('viewer', {
        width: '100%', height: '100%', flow: prefs.flow, spread: 'none',
        // Los EPUB propios necesitan scripts para las preguntas, el audio y las interacciones.
        allowScriptedContent: true,
        allowPopups: true,
      });
      rendition.hooks.content.register(styleContents);
      Object.entries(THEMES).forEach(([name, rules]) => rendition.themes.register(name, rules));
      selectTheme(prefs.theme);
      rendition.themes.fontSize(prefs.size + '%');
      rendition.on('keyup', onKey);
      Voice.attach({
        rendition, book, prefs, flow: () => prefs.flow,
        save: (r, a) => { prefs.rate = +r; prefs.auto = a; savePrefs(); },
      });
      const navigation = await actual.loaded.navigation;
      if (mio !== turno) return;
      buildToc(navigation.toc);
      rendition.on('relocated', loc => {
        Voice.onRelocated(loc);
        updateProgress(loc);
      });
      loadOverlays(buf).then(m => { if (mio === turno) Voice.setOverlays(m); }).catch(e => console.warn('Sin narración SMIL:', e));
      const saved = Almacen.get('pos:' + rec.id);
      try { await rendition.display(saved || undefined); }
      catch (e) { console.warn('Posición guardada inválida', e); await rendition?.display(); }
      if (mio !== turno) return;
      Voice.refresh();
      actual.ready.then(() => actual.locations.generate(1200)).then(() => {
        if (mio !== turno) return;
        const l = rendition.currentLocation(); if (l?.start) updateProgress(l);
      }).catch(e => console.warn('Sin cálculo de progreso:', e));
    } catch (e) {
      if (mio !== turno) return;
      close();
      if (e?.expirada) return openAccessDialog('login', MENSAJE_EXPIRADA);
      console.warn('[Lector EPUB]', e);
      $('#session-status').textContent = `No se pudo abrir «${rec.title}»: ${e?.message || e}`;
    }
  }
  function close() {
    turno++;
    libroActual = null;
    Voice.reset();   // OBLIGATORIO al cerrar: detiene audio/TTS y revoca las URLs de audio
    tocEl.hidden = true; readerBody.classList.remove('toc-open'); btnToc.setAttribute('aria-expanded', 'false');
    if (dlg.open) dlg.close();
    rendition?.destroy(); book?.destroy(); rendition = book = null;
    $('#viewer').replaceChildren();
    opener?.focus();
    opener = null;
  }
  function init() {
    document.addEventListener('contextmenu', event => { if (dlg.open) event.preventDefault(); });
    document.addEventListener('keydown', event => {
      if (dlg.open && (event.ctrlKey || event.metaKey) && ['s', 'p'].includes(event.key.toLowerCase())) event.preventDefault();
    }, true);
    $('#next').onclick = () => rendition?.next();
    $('#prev').onclick = () => rendition?.prev();
    $('#font-inc').onclick = () => applySize(10);
    $('#font-dec').onclick = () => applySize(-10);
    $('#btn-close').onclick = close;
    btnToc.onclick = () => toggleToc();
    btnFlow.onclick = toggleFlow;
    let t; new ResizeObserver(() => { clearTimeout(t); t = setTimeout(refit, 120); }).observe($('#viewer'));
    document.querySelectorAll('.sw').forEach(s => s.onclick = () => applyTheme(s.dataset.theme));
    dlg.addEventListener('cancel', e => { e.preventDefault(); close(); });
    dlg.addEventListener('keydown', e => { if (e.target.closest('.r-bar,.r-audio,.toc')) return; onKey(e); });
  }
  return { init, open, close };
})();

/* ========== Arranque ========== */
document.addEventListener('DOMContentLoaded', () => {
  initCarousel();
  initMediaTabs();
  Reader.init();
  initAcceso();
  updateUserStatus();
  Gallery.init().then(() => { if (Sesion.get()) sesionVigente(); });
});
