// ============================================================
// PokeTaka Utilities - Service worker (background)
// Recibe los avisos del content script y muestra:
//   - Cambio de tipo favorecido: notificación + badge con color.
//   - Clima excepcional (se viene / está ocurriendo / terminado):
//     notificación + "!" sobre el icono mientras dure.
//   - Cambio del momento del día: notificación.
// Antes de mostrar nada se comprueba el interruptor correspondiente del
// menú (ver settings.js). Las notificaciones se cierran solas y, al hacer
// clic en ellas, abren la página de PokeTaka.
// v2.0.0 - Annabelesca
// ============================================================

// Ajustes compartidos con el menú (SETTINGS_KEY, loadSettings...)
importScripts("settings.js");

// --- Configuración ---

// Ponlo en true para ver mensajes en la consola del service worker
// (chrome://extensions → Service worker). Déjalo en false cuando todo
// funcione.
const DEBUG = false;

// Segundos tras los que se cierra sola cada notificación (en ms)
const NOTIFICATION_TIMEOUT_MS = 10000;

// Página que se abre al hacer clic en cada tipo de notificación.
// La clave es el inicio del id de la notificación (ver showNotification).
const HOME_URL = "https://poketaka.fr/home";
const EXPEDITIONS_URL = "https://poketaka.fr/expeditions";
const PAGE_BY_PREFIX = {
  typeChanged: HOME_URL,
  weatherAlert: EXPEDITIONS_URL,
  weatherEnded: EXPEDITIONS_URL,
  dayPhaseChanged: HOME_URL
};

// Qué interruptor del menú controla cada tipo de aviso
const SETTING_BY_ACTION = {
  typeChanged: "typeChange",
  weatherAlert: "weatherAlert",
  weatherEnded: "weatherAlert",
  dayPhaseChanged: "dayPhase"
};

// Título de las notificaciones
const NOTIFICATION_TITLE = "PokeTaka Utilities";

// Texto del badge mientras haya un aviso de clima activo
const WEATHER_BADGE_TEXT = "!";

// --- Configuración del badge del tipo ---

// Máximo de caracteres que cabe en un badge
const BADGE_MAX_CHARS = 4;

// Color de respaldo si aparece un tipo que no está en el mapa
const DEFAULT_COLOR = "#E53935";

// Colores por tipo (clave en minúsculas, tal como llega en el alt).
// Para cambiar un color, solo hay que editar su línea.
const TYPE_COLORS = {
  normal:   "#A8A878",
  fire:     "#F08030",
  water:    "#6890F0",
  electric: "#F8D030",
  grass:    "#78C850",
  ice:      "#98D8D8",
  fighting: "#C03028",
  poison:   "#A040A0",
  ground:   "#E0C068",
  flying:   "#A890F0",
  psychic:  "#F85888",
  bug:      "#A8B820",
  rock:     "#B8A038",
  ghost:    "#705898",
  dragon:   "#7038F8",
  dark:     "#705848",
  steel:    "#B8B8D0",
  fairy:    "#EE99AC"
};

// Tipos con fondo claro: el texto del badge se pone negro para que se lea
const LIGHT_TYPES = new Set(["electric", "ice", "ground", "steel", "fairy", "normal"]);

// --- Utilidades ---

function log(...args) {
  if (DEBUG) console.log("[PokeTaka bg]", ...args);
}

// Devuelve el color de fondo para un tipo (o el de respaldo)
function getColor(type) {
  return TYPE_COLORS[type.toLowerCase()] ?? DEFAULT_COLOR;
}

// Devuelve el color del texto según el brillo del fondo
function getTextColor(type) {
  return LIGHT_TYPES.has(type.toLowerCase()) ? "#000000" : "#FFFFFF";
}

// --- Notificaciones ---

// Muestra una notificación que se cierra sola.
// El id es "<prefijo>-<hora>": único en cada aviso (si se reutilizara,
// Chrome actualizaría en silencio la anterior y no volvería a saltar) y,
// con el prefijo, sabemos qué página abrir al hacer clic.
function showNotification(prefix, message) {
  const id = `${prefix}-${Date.now()}`;

  chrome.notifications.create(id, {
    type: "basic",
    iconUrl: "icon128.png",
    title: NOTIFICATION_TITLE,
    message,
    priority: 2
  }, (createdId) => {
    if (chrome.runtime.lastError) {
      log("error al crear la notificación:", chrome.runtime.lastError.message);
      return;
    }
    log("notificación creada:", createdId);

    // Cierre automático (así no se acumulan en el centro de Windows)
    setTimeout(() => chrome.notifications.clear(createdId), NOTIFICATION_TIMEOUT_MS);
  });
}

// Abre la página indicada. Si ya hay una pestaña con ella, se pasa a esa
// pestaña en vez de abrir otra.
async function openPage(url) {
  const tabs = await chrome.tabs.query({ url: url + "*" });

  if (tabs.length > 0) {
    await chrome.tabs.update(tabs[0].id, { active: true });
    await chrome.windows.update(tabs[0].windowId, { focused: true });
  } else {
    await chrome.tabs.create({ url });
  }
}

// Clic en una notificación: abre la página correspondiente y la cierra
chrome.notifications.onClicked.addListener((id) => {
  const prefix = id.split("-")[0];
  openPage(PAGE_BY_PREFIX[prefix] ?? HOME_URL).catch(err => log("error al abrir la página:", err));
  chrome.notifications.clear(id);
});

// --- Badge del clima ---

// Pone el "!" sobre el icono con los colores del aviso
function showWeatherBadge(msg) {
  chrome.action.setBadgeText({ text: WEATHER_BADGE_TEXT });
  chrome.action.setBadgeBackgroundColor({ color: msg.badgeColor ?? DEFAULT_COLOR });
  chrome.action.setBadgeTextColor({ color: msg.badgeTextColor ?? "#FFFFFF" });
}

// Quita el "!", pero solo si es lo que se está mostrando: así no se
// borra el badge de un cambio de tipo posterior.
async function clearWeatherBadge() {
  const text = await chrome.action.getBadgeText({});
  if (text === WEATHER_BADGE_TEXT) {
    await chrome.action.setBadgeText({ text: "" });
  }
}

// --- Escucha de los avisos del content script ---

chrome.runtime.onMessage.addListener((msg) => {
  log("mensaje recibido:", msg);
  handleMessage(msg).catch(err => log("error al procesar el mensaje:", err));
});

async function handleMessage(msg) {
  // ¿Está activado este aviso en el menú? Si no, se ignora. El content
  // script sigue guardando su estado, así que al reactivarlo no llegan
  // avisos viejos.
  const settingId = SETTING_BY_ACTION[msg.action];
  const settings = await loadSettings();
  const enabled = settingId ? settings[settingId] : true;

  // Termina un aviso de clima: aunque el aviso esté apagado, el "!" se
  // quita igualmente para que no se quede pegado si se desactiva a mitad.
  if (msg.action === "weatherEnded") {
    if (enabled && msg.message) showNotification("weatherEnded", msg.message);
    // Si ya no queda ningún aviso activo, se quita el "!"
    if (!msg.anyActive) await clearWeatherBadge();
    return;
  }

  if (!enabled) {
    log("aviso desactivado en el menú:", msg.action);
    return;
  }

  // Aparece un aviso de clima (se viene / está ocurriendo)
  if (msg.action === "weatherAlert") {
    showNotification("weatherAlert", msg.message);
    showWeatherBadge(msg);
    return;
  }

  // Cambio del momento del día
  if (msg.action === "dayPhaseChanged") {
    showNotification("dayPhaseChanged", `It is now ${msg.name}.`);
    return;
  }

  // Cambio de tipo favorecido
  if (msg.action === "typeChanged") {
    showNotification("typeChanged", `Type changed: ${msg.previousType} → ${msg.newType}`);

    // Badge sobre el icono, con el color del nuevo tipo
    chrome.action.setBadgeText({ text: msg.newType.slice(0, BADGE_MAX_CHARS) });
    chrome.action.setBadgeBackgroundColor({ color: getColor(msg.newType) });
    chrome.action.setBadgeTextColor({ color: getTextColor(msg.newType) });
  }
}

// Nota: el badge ya no se borra al hacer clic en el icono, porque ahora el
// clic abre el menú. Se borra al abrir el menú (ver popup.js).
