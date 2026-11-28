// ============================================================
// PokeTaka Alert - Content script
// Vigila dos cosas en la página y avisa al background:
//   1. El icono del "tipo favorecido": avisa cuando CAMBIA.
//   2. El mensaje "Exceptional Weather Approaching": avisa cuando
//      APARECE (no está siempre, solo de vez en cuando).
// v1.1.0 - Annabelesca
// ============================================================

// --- Configuración (lo único que habrá que tocar si la web cambia) ---

// Icono del tipo favorecido: solo el que está dentro del botón
// "Favoured type" (.league-boost-badge). Así se ignoran los iconos
// de tipo de otras zonas de la página.
const SELECTOR = '.league-boost-badge img[src*="/img/types/"]';

// Texto del aviso de clima excepcional. Admite varios espacios o saltos
// de línea entre palabras y tanto "Approaching" como "Approching".
const WEATHER_REGEX = /exceptional\s+weather\s+approa?ching/i;

// El aviso de clima solo se busca en las páginas cuya ruta empiece por
// esto. Es importante: si se buscara también en otras páginas, al no
// verlo allí la extensión pensaría que ha desaparecido y volvería a
// avisar al regresar. Si el mensaje sale en más sitios, añade rutas.
const WEATHER_PATHS = ["/expeditions"];

// Espera (ms) tras el último cambio del DOM antes de comprobar
const DEBOUNCE_MS = 150;

// Claves con las que se guarda el estado en chrome.storage.local
const STORAGE_KEY = "lastType";
const WEATHER_KEY = "weatherAlertActive";

// Ponlo en true para ver mensajes en la consola de la página (F12).
// Déjalo en false cuando todo funcione.
const DEBUG = true;

let timer = null;

// --- Utilidades ---

function log(...args) {
  if (DEBUG) console.log("[PokeTaka]", ...args);
}

// Se imprime nada más cargar el script: si no aparece en la consola,
// Chrome no está inyectando el script en esta página.
log("content script cargado en", location.href);

// Envía un mensaje al background. Si la extensión se recargó con la
// pestaña abierta, el contexto ya no es válido: dejamos de observar.
function notifyBackground(message) {
  try {
    chrome.runtime.sendMessage(message);
  } catch (e) {
    observer.disconnect();
  }
}

// --- 1. Tipo favorecido ---

// Devuelve el tipo favorecido (texto del alt) o null si no se encuentra.
function readCurrentType() {
  const img = document.querySelector(SELECTOR);
  const type = img?.alt?.trim();
  return type || null;
}

async function detectType() {
  const type = readCurrentType();
  log("leído:", type);
  if (!type) return; // No hay icono válido en este momento

  // Recuperamos el último tipo guardado (persiste entre recargas y pestañas)
  const stored = await chrome.storage.local.get(STORAGE_KEY);
  const lastType = stored[STORAGE_KEY];
  log("guardado:", lastType);

  // Primera vez que se detecta un tipo: lo guardamos sin avisar
  if (lastType === undefined) {
    await chrome.storage.local.set({ [STORAGE_KEY]: type });
    log("tipo inicial:", type);
    return;
  }

  // Mismo tipo que antes: no hay nada que notificar
  if (type === lastType) return;

  // El tipo ha cambiado: guardamos el nuevo y avisamos al background
  await chrome.storage.local.set({ [STORAGE_KEY]: type });
  log("cambio detectado:", lastType, "->", type);

  notifyBackground({
    action: "typeChanged",
    previousType: lastType,
    newType: type
  });
}

// --- 2. Aviso de clima excepcional ---

// ¿Estamos en una página donde puede salir el aviso de clima?
function isWeatherPage() {
  return WEATHER_PATHS.some(path => location.pathname.startsWith(path));
}

// ¿Se ve el mensaje ahora mismo? innerText solo contiene el texto
// visible, así que se ignoran plantillas ocultas y scripts.
function isWeatherAlertVisible() {
  return WEATHER_REGEX.test(document.body.innerText);
}

// Avisa solo en el momento en que el mensaje PASA de no estar a estar.
// El estado se guarda para no repetir el aviso mientras siga visible
// (ni al recargar la página), y se borra cuando desaparece, de modo
// que la próxima vez que aparezca vuelve a avisar.
async function detectWeatherAlert() {
  if (!isWeatherPage()) return;

  const visible = isWeatherAlertVisible();
  const stored = await chrome.storage.local.get(WEATHER_KEY);
  const wasActive = stored[WEATHER_KEY] === true;

  if (visible && !wasActive) {
    await chrome.storage.local.set({ [WEATHER_KEY]: true });
    log("aviso de clima excepcional detectado");
    notifyBackground({ action: "weatherAlert" });
  } else if (!visible && wasActive) {
    await chrome.storage.local.set({ [WEATHER_KEY]: false });
    log("el aviso de clima excepcional ha desaparecido");
  }
}

// --- Observación del DOM ---

// Ejecuta las comprobaciones y muestra en consola cualquier error
function safeDetect() {
  detectType().catch(err => log("error (tipo):", err));
  detectWeatherAlert().catch(err => log("error (clima):", err));
}

// Agrupa ráfagas de cambios en una sola comprobación
function scheduleDetect() {
  clearTimeout(timer);
  timer = setTimeout(safeDetect, DEBOUNCE_MS);
}

// Comprobación cada vez que cambian nodos, texto o los atributos src/alt.
// characterData cubre el caso de que el mensaje aparezca al cambiar el
// texto de un elemento que ya existía.
const observer = new MutationObserver(scheduleDetect);
observer.observe(document.body, {
  childList: true,
  subtree: true,
  characterData: true,
  attributes: true,
  attributeFilter: ["src", "alt"]
});

// Comprobación inicial al cargar la página
safeDetect();
