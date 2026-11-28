// ============================================================
// PokeTaka Alert - Content script
// Vigila varias cosas en la página y avisa al background:
//   1. El icono del "tipo favorecido": avisa cuando CAMBIA.
//   2. Los mensajes de clima excepcional: avisa cuando APARECEN
//      (se aproxima / está ocurriendo) y cuando TERMINAN.
// v1.1.0 - Annabelesca
// ============================================================

// --- Configuración (lo único que habrá que tocar si la web cambia) ---

// Icono del tipo favorecido: solo el que está dentro del botón
// "Favoured type" (.league-boost-badge). Así se ignoran los iconos
// de tipo de otras zonas de la página.
const SELECTOR = '.league-boost-badge img[src*="/img/types/"]';

// Avisos de clima excepcional. Cada uno tiene:
//   key            -> nombre con el que se recuerda su estado
//   regex          -> texto que se busca en la página (sin importar mayúsculas)
//   message        -> texto de la notificación cuando aparece
//   endMessage     -> (opcional) texto de la notificación cuando termina.
//                     Si no se pone, no se avisa de que ha terminado.
//   badgeColor     -> color de fondo del "!" sobre el icono
//   badgeTextColor -> color del "!"
// Para añadir otro aviso, basta con añadir otro bloque a la lista.
const WEATHER_ALERTS = [
  {
    // "Se viene". Admite "Approaching" y "Approching".
    // Sin endMessage: cuando pasa a "está ocurriendo", avisar de que
    // "se viene" ha terminado sería ruido.
    key: "weatherApproaching",
    regex: /exceptional\s+weather\s+approa?ching/i,
    message: "Exceptional Weather Approaching!",
    badgeColor: "#F9A825",
    badgeTextColor: "#000000"
  },
  {
    // "Está ocurriendo": "Exceptional Weather" SIN "Approaching" detrás,
    // para que no se confunda con el aviso de arriba.
    // AJUSTAR si el texto real de la web es distinto.
    key: "weatherActive",
    regex: /exceptional\s+weather(?!\s+approa?ching)/i,
    message: "Exceptional Weather is happening now!",
    endMessage: "Exceptional Weather has ended.",
    badgeColor: "#D32F2F",
    badgeTextColor: "#FFFFFF"
  }
];

// Los avisos de clima solo se buscan en las páginas cuya ruta empiece por
// esto. Es importante: si se buscaran también en otras páginas, al no
// verlos allí la extensión pensaría que han desaparecido. Si salen en
// más sitios, añade rutas.
const WEATHER_PATHS = ["/expeditions"];

// Cuánto espera (ms) a que un mensaje de clima siga sin verse antes de
// darlo por terminado. Evita falsos "ha terminado" si la web vuelve a
// pintar la página y el mensaje desaparece un instante.
const WEATHER_END_GRACE_MS = 3000;

// Espera (ms) tras el último cambio del DOM antes de comprobar
const DEBOUNCE_MS = 150;

// Clave con la que se guarda el último tipo en chrome.storage.local
const STORAGE_KEY = "lastType";

// Ponlo en true para ver mensajes en la consola de la página (F12).
// Déjalo en false cuando todo funcione.
const DEBUG = true;

let timer = null;

// Temporizadores de "¿ha terminado?" pendientes, por aviso
const endTimers = {};

// Avisos que se han llegado a ver en ESTA carga de página. Sirve para no
// anunciar "ha terminado" de algo que ya no estaba cuando abriste la web.
const seenOnThisPage = {};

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

// ¿Queda algún aviso de clima activo? Se lee del almacenamiento, que
// comparten todas las pestañas.
async function anyWeatherActive() {
  const stored = await chrome.storage.local.get(WEATHER_ALERTS.map(a => a.key));
  return WEATHER_ALERTS.some(a => stored[a.key] === true);
}

// Se ejecuta cuando un mensaje lleva WEATHER_END_GRACE_MS sin verse:
// ahora sí se da por terminado.
async function finishWeatherAlert(alert) {
  delete endTimers[alert.key];

  // Si hemos salido de la página de expediciones, no se puede saber
  if (!isWeatherPage()) return;

  // Última comprobación: si ha vuelto a aparecer, no ha terminado
  if (alert.regex.test(document.body.innerText)) return;

  await chrome.storage.local.set({ [alert.key]: false });
  log("aviso de clima terminado:", alert.key);

  notifyBackground({
    action: "weatherEnded",
    key: alert.key,
    // Solo se anuncia "ha terminado" si lo hemos visto en esta página
    message: seenOnThisPage[alert.key] ? alert.endMessage : undefined,
    // El background usa esto para saber si ya puede quitar el "!"
    anyActive: await anyWeatherActive()
  });
}

// Para cada aviso:
//  - APARECE (pasa de no estar a estar): avisa una sola vez. El estado se
//    guarda para no repetir el aviso mientras siga visible, ni al recargar.
//  - DESAPARECE: espera WEATHER_END_GRACE_MS y, si sigue sin verse, lo da
//    por terminado. La próxima vez que aparezca vuelve a avisar.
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

    if (visible) {
      seenOnThisPage[alert.key] = true;

      // Estaba esperando para darse por terminado: falsa alarma
      if (endTimers[alert.key]) {
        clearTimeout(endTimers[alert.key]);
        delete endTimers[alert.key];
        log("el aviso sigue visible:", alert.key);
      }

      if (!wasActive) {
        await chrome.storage.local.set({ [alert.key]: true });
        log("aviso de clima detectado:", alert.key);
        notifyBackground({
          action: "weatherAlert",
          key: alert.key,
          message: alert.message,
          badgeColor: alert.badgeColor,
          badgeTextColor: alert.badgeTextColor
        });
      }
    } else if (wasActive && !endTimers[alert.key]) {
      log("aviso de clima no visible, esperando para confirmarlo:", alert.key);
      endTimers[alert.key] = setTimeout(() => {
        finishWeatherAlert(alert).catch(err => log("error (fin de clima):", err));
      }, WEATHER_END_GRACE_MS);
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
