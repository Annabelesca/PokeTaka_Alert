// ============================================================
// PokeTaka Alert - Content script
// Vigila varias cosas en la página y avisa al background:
//   1. El icono del "tipo favorecido": avisa cuando CAMBIA.
//   2. Los mensajes de clima excepcional: avisa cuando APARECEN
//      (se aproxima / está ocurriendo). No están siempre.
// v1.1.0 - Annabelesca
// ============================================================

// --- Configuración (lo único que habrá que tocar si la web cambia) ---

// Icono del tipo favorecido: solo el que está dentro del botón
// "Favoured type" (.league-boost-badge). Así se ignoran los iconos
// de tipo de otras zonas de la página.
const SELECTOR = '.league-boost-badge img[src*="/img/types/"]';

// Avisos de clima excepcional. Cada uno tiene:
//   key     -> nombre con el que se recuerda su estado
//   regex   -> texto que se busca en la página (sin importar mayúsculas)
//   message -> texto de la notificación
// Para añadir otro aviso, basta con añadir otra línea a la lista.
const WEATHER_ALERTS = [
  {
    // "Se viene". Admite "Approaching" y "Approching".
    key: "weatherApproaching",
    regex: /exceptional\s+weather\s+approa?ching/i,
    message: "Exceptional Weather Approaching!"
  },
  {
    // "Está ocurriendo": "Exceptional Weather" SIN "Approaching" detrás,
    // para que no se confunda con el aviso de arriba.
    // AJUSTAR si el texto real de la web es distinto.
    key: "weatherActive",
    regex: /exceptional\s+weather(?!\s+approa?ching)/i,
    message: "Exceptional Weather is happening now!"
  }
];

// Los avisos de clima solo se buscan en las páginas cuya ruta empiece por
// esto. Es importante: si se buscaran también en otras páginas, al no
// verlos allí la extensión pensaría que han desaparecido y volvería a
// avisar al regresar. Si salen en más sitios, añade rutas.
const WEATHER_PATHS = ["/expeditions"];

// Espera (ms) tras el último cambio del DOM antes de comprobar
const DEBOUNCE_MS = 150;

// Clave con la que se guarda el último tipo en chrome.storage.local
const STORAGE_KEY = "lastType";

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

// --- 2. Avisos de clima excepcional ---

// ¿Estamos en una página donde pueden salir los avisos de clima?
function isWeatherPage() {
  return WEATHER_PATHS.some(path => location.pathname.startsWith(path));
}

// Para cada aviso, avisa solo en el momento en que PASA de no estar a
// estar. El estado se guarda para no repetir el aviso mientras siga
// visible (ni al recargar la página), y se borra cuando desaparece, de
// modo que la próxima vez que aparezca vuelve a avisar.
// Cada aviso va por separado: si pasa de "se viene" a "está ocurriendo",
// el primero se da por terminado y se avisa del segundo.
async function detectWeatherAlerts() {
  if (!isWeatherPage()) return;

  // innerText solo contiene el texto visible, así que se ignoran
  // plantillas ocultas y scripts.
  const text = document.body.innerText;
  const stored = await chrome.storage.local.get(WEATHER_ALERTS.map(a => a.key));

  for (const alert of WEATHER_ALERTS) {
    const visible = alert.regex.test(text);
    const wasActive = stored[alert.key] === true;

    if (visible && !wasActive) {
      await chrome.storage.local.set({ [alert.key]: true });
      log("aviso de clima detectado:", alert.key);
      notifyBackground({
        action: "weatherAlert",
        key: alert.key,
        message: alert.message
      });
    } else if (!visible && wasActive) {
      await chrome.storage.local.set({ [alert.key]: false });
      log("aviso de clima desaparecido:", alert.key);
    }
  }
}

// --- Observación del DOM ---

// Ejecuta las comprobaciones y muestra en consola cualquier error
function safeDetect() {
  detectType().catch(err => log("error (tipo):", err));
  detectWeatherAlerts().catch(err => log("error (clima):", err));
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
