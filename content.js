// ============================================================
// PokeTaka Utilities - Content script
// Vigila tres cosas en la página y avisa al background:
//   1. El icono del "tipo favorecido": avisa cuando CAMBIA.
//   2. La ventanita "Weather alert" del clima excepcional: avisa
//      cuando APARECE (se viene), cuando pasa a OCURRIR (con el
//      nombre del clima) y cuando TERMINA (desaparece).
//   3. El reloj del juego: avisa cuando cambia el momento del día
//      (Dawn, Day, Dusk, Night).
// Este script solo DETECTA. Si el aviso se muestra o no depende de los
// interruptores del menú, que se comprueban en background.js.
// v2.0.0 - Annabelesca
// ============================================================

// --- Configuración (lo único que habrá que tocar si la web cambia) ---

// Icono del tipo favorecido: solo el que está dentro del botón
// "Favoured type" (.league-boost-badge). Así se ignoran los iconos
// de tipo de otras zonas de la página.
const SELECTOR = '.league-boost-badge img[src*="/img/types/"]';

// Ventanita del clima excepcional. Así es en la web:
//   <div class="weather-alert" data-weather-alert="approaching">
//     <span class="weather-alert__label">Weather alert</span>
//     <span class="weather-alert__value">Exceptional weather approaching</span>
//   </div>
// - Mientras "se viene", el atributo vale "approaching".
// - Cuando el clima empieza, el texto pasa a ser el nombre del clima.
//   Cualquier otro valor del atributo se trata como "está ocurriendo".
// - Cuando termina, la ventanita desaparece.
const WEATHER_SELECTOR = ".weather-alert";
const WEATHER_VALUE_SELECTOR = ".weather-alert__value";
const WEATHER_STATE_ATTR = "data-weather-alert";
const WEATHER_APPROACHING_VALUE = "approaching";

// Cuando el clima está en curso, la web escribe
// "Exceptional weather in progress: Gust Pass". Este prefijo se quita
// para quedarnos solo con el nombre ("Gust Pass").
const WEATHER_PREFIX_REGEX = /^exceptional weather in progress\s*:\s*/i;

// Reloj del juego. Así es en la web (solo lo importante):
//   <div data-day-night-clock data-day-night-phase="day">
//     <time data-day-night-time>12:25</time>
//     <span data-day-night-phase-name>Day</span>
//   </div>
// La hora corre muy rápido (10 s reales = 1 min de juego), así que NO se
// vigila la hora: solo el momento del día (dawn / day / dusk / night).
const CLOCK_SELECTOR = "[data-day-night-clock]";
const CLOCK_PHASE_ATTR = "data-day-night-phase";
const CLOCK_PHASE_NAME_SELECTOR = "[data-day-night-phase-name]";

// Textos de las notificaciones y colores del "!" sobre el icono
const WEATHER_STATES = {
  approaching: {
    message: () => "Exceptional weather approaching!",
    badgeColor: "#F9A825",
    badgeTextColor: "#000000"
  },
  active: {
    // detail = nombre del clima que muestra la ventanita
    message: detail => detail
      ? `Exceptional weather is happening: ${detail}`
      : "Exceptional weather is happening now!",
    badgeColor: "#D32F2F",
    badgeTextColor: "#FFFFFF"
  }
};
const WEATHER_ENDED_MESSAGE = "Exceptional weather has ended.";

// Los avisos de clima solo se buscan en las páginas cuya ruta empiece por
// esto. Es importante: si se buscaran también en páginas donde la
// ventanita no se muestra, la extensión pensaría que ha terminado.
// Si sale en más sitios, añade rutas.
const WEATHER_PATHS = ["/expeditions"];

// Cuánto espera (ms) a que la ventanita siga sin verse antes de darla
// por terminada. Evita falsos "ha terminado" si la web vuelve a pintar la
// página y la ventanita desaparece un instante.
const WEATHER_END_GRACE_MS = 3000;

// Espera (ms) tras el último cambio del DOM antes de comprobar
const DEBOUNCE_MS = 150;

// Claves con las que se guarda el estado en chrome.storage.local
const STORAGE_KEY = "lastType";
const WEATHER_KEY = "weatherState"; // "approaching" | "active" | sin valor
const DAY_PHASE_KEY = "dayPhase";   // "dawn" | "day" | "dusk" | "night"

// Claves de versiones anteriores: se borran para no arrastrar estados viejos
const LEGACY_KEYS = ["weatherAlertActive", "weatherApproaching", "weatherActive"];

// Ponlo en true para ver mensajes en la consola de la página (F12).
// Déjalo en false cuando todo funcione.
const DEBUG = false;

let timer = null;

// Temporizador de "¿ha terminado?" pendiente
let endTimer = null;

// ¿Se ha llegado a ver la ventanita en ESTA carga de página? Sirve para no
// anunciar "ha terminado" de algo que ya no estaba cuando abriste la web.
let seenOnThisPage = false;

// Momento del día visto en ESTA carga de página. Sirve para que, al abrir la
// web, solo se guarde el momento actual sin avisar (el cambio ya pasó hace
// rato); a partir de ahí, cada cambio que veamos en directo sí se avisa.
let dayPhaseSeenOnThisPage = null;

// Cola para que las comprobaciones del clima no se solapen
let weatherQueue = Promise.resolve();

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

// --- 2. Clima excepcional ---

// ¿Estamos en una página donde puede salir la ventanita del clima?
function isWeatherPage() {
  return WEATHER_PATHS.some(path => location.pathname.startsWith(path));
}

// Lee la ventanita del clima. Devuelve null si no se ve, o
// { state: "approaching" | "active", detail: texto que muestra }.
function readWeatherAlert() {
  // Se coge la primera que se vea (ignora copias ocultas en la página)
  const el = [...document.querySelectorAll(WEATHER_SELECTOR)]
    .find(e => e.checkVisibility?.() !== false);
  if (!el) return null;

  const text = (el.querySelector(WEATHER_VALUE_SELECTOR)?.textContent ?? "")
    .replace(/\s+/g, " ")
    .trim();

  // El estado lo dice el atributo; si faltara, se deduce del texto
  const attr = el.getAttribute(WEATHER_STATE_ATTR);
  const isApproaching = attr
    ? attr === WEATHER_APPROACHING_VALUE
    : /approa?ching/i.test(text);

  // Nos quedamos solo con el nombre del clima, quitando el prefijo de la web
  // ("Exceptional weather in progress: Gust Pass" -> "Gust Pass")
  const detail = text.replace(WEATHER_PREFIX_REGEX, "");

  return { state: isApproaching ? "approaching" : "active", detail };
}

// Se ejecuta cuando la ventanita lleva WEATHER_END_GRACE_MS sin verse:
// ahora sí se da por terminada.
async function finishWeatherAlert() {
  endTimer = null;

  // Si hemos salido de la página de expediciones, no se puede saber
  if (!isWeatherPage()) return;

  // Última comprobación: si ha vuelto a aparecer, no ha terminado
  if (readWeatherAlert()) return;

  const stored = await chrome.storage.local.get(WEATHER_KEY);
  const previous = stored[WEATHER_KEY];
  if (!previous) return;

  await chrome.storage.local.remove(WEATHER_KEY);
  log("clima excepcional terminado (antes:", previous + ")");

  notifyBackground({
    action: "weatherEnded",
    // Solo se anuncia "ha terminado" si el clima había llegado a ocurrir y
    // lo hemos visto en esta página. Si "se viene" desaparece sin más, o si
    // abres la web cuando ya terminó, solo se limpia el estado.
    message: (previous === "active" && seenOnThisPage) ? WEATHER_ENDED_MESSAGE : undefined,
    // El background usa esto para saber si ya puede quitar el "!"
    anyActive: false
  });
}

// Compara lo que se ve ahora con el último estado guardado:
//  - Cambia de estado (nada → se viene, se viene → ocurre...): avisa UNA vez.
//    El estado se guarda, así que no repite mientras siga igual ni al recargar.
//  - Desaparece: espera WEATHER_END_GRACE_MS y, si sigue sin verse, la da por
//    terminada. La próxima vez que aparezca volverá a avisar.
async function runWeatherCheck() {
  if (!isWeatherPage()) return;

  const current = readWeatherAlert();
  const stored = await chrome.storage.local.get(WEATHER_KEY);
  const previous = stored[WEATHER_KEY] ?? null;

  if (current) {
    seenOnThisPage = true;

    // Estaba esperando para darse por terminada: falsa alarma
    if (endTimer) {
      clearTimeout(endTimer);
      endTimer = null;
      log("la ventanita del clima sigue visible");
    }

    if (current.state !== previous) {
      await chrome.storage.local.set({ [WEATHER_KEY]: current.state });
      log("clima excepcional:", previous, "->", current.state, "|", current.detail);

      const config = WEATHER_STATES[current.state];
      notifyBackground({
        action: "weatherAlert",
        key: current.state,
        message: config.message(current.detail),
        badgeColor: config.badgeColor,
        badgeTextColor: config.badgeTextColor
      });
    }
  } else if (previous && !endTimer) {
    log("ventanita del clima no visible, esperando para confirmarlo");
    endTimer = setTimeout(() => {
      weatherQueue = weatherQueue
        .then(finishWeatherAlert)
        .catch(err => log("error (fin de clima):", err));
    }, WEATHER_END_GRACE_MS);
  }
}

// Encola la comprobación del clima (así nunca se solapan dos a la vez)
function detectWeatherAlert() {
  weatherQueue = weatherQueue
    .then(runWeatherCheck)
    .catch(err => log("error (clima):", err));
  return weatherQueue;
}

// --- 3. Momento del día ---

// Lee el reloj del juego. Devuelve null si no se ve, o
// { phase: "night", name: "Night" }.
function readDayPhase() {
  // Se coge el primero que se vea (ignora copias ocultas en la página)
  const el = [...document.querySelectorAll(CLOCK_SELECTOR)]
    .find(e => e.checkVisibility?.() !== false);
  if (!el) return null;

  const name = el.querySelector(CLOCK_PHASE_NAME_SELECTOR)?.textContent?.trim() ?? "";
  // El código sale del atributo; si faltara, se deduce del nombre visible
  const phase = (el.getAttribute(CLOCK_PHASE_ATTR) || name).toLowerCase();
  if (!phase) return null;

  return { phase, name: name || phase };
}

async function detectDayPhase() {
  const current = readDayPhase();
  if (!current) return;

  const firstReadOnPage = dayPhaseSeenOnThisPage === null;
  dayPhaseSeenOnThisPage = current.phase;

  const stored = await chrome.storage.local.get(DAY_PHASE_KEY);
  const previous = stored[DAY_PHASE_KEY];

  // Mismo momento que el guardado: nada que hacer (esto también evita que
  // dos pestañas abiertas avisen las dos del mismo cambio)
  if (previous === current.phase) return;

  await chrome.storage.local.set({ [DAY_PHASE_KEY]: current.phase });
  log("momento del día:", previous, "->", current.phase);

  // Al abrir la página (o la primera vez) solo se guarda, sin avisar
  if (firstReadOnPage || previous === undefined) return;

  notifyBackground({
    action: "dayPhaseChanged",
    phase: current.phase,
    name: current.name
  });
}

// --- Observación del DOM ---

// Ejecuta las comprobaciones y muestra en consola cualquier error
function safeDetect() {
  detectType().catch(err => log("error (tipo):", err));
  detectWeatherAlert();
  detectDayPhase().catch(err => log("error (momento del día):", err));
}

// Agrupa ráfagas de cambios en una sola comprobación
function scheduleDetect() {
  clearTimeout(timer);
  timer = setTimeout(safeDetect, DEBOUNCE_MS);
}

// Comprobación cada vez que cambian nodos, texto o los atributos que importan.
// characterData cubre el caso de que el texto cambie dentro de un elemento
// que ya existía (por ejemplo, de "approaching" al nombre del clima, o la
// hora del reloj). El reloj cambia a menudo, pero el debounce lo agrupa y
// solo se actúa si cambia el momento del día.
const observer = new MutationObserver(scheduleDetect);
observer.observe(document.body, {
  childList: true,
  subtree: true,
  characterData: true,
  attributes: true,
  attributeFilter: ["src", "alt", WEATHER_STATE_ATTR, CLOCK_PHASE_ATTR]
});

// Limpieza única de claves de versiones anteriores y comprobación inicial
chrome.storage.local.remove(LEGACY_KEYS).finally(safeDetect);
