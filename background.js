// ============================================================
// PokeTaka Alert - Service worker (background)
// Recibe los avisos del content script y muestra:
//   - Cambio de tipo favorecido: notificación + badge con color.
//   - Clima excepcional (se viene / está ocurriendo): notificación.
// v1.1.0 - Annabelesca
// ============================================================

// --- Configuración del badge ---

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

// Devuelve el color de fondo para un tipo (o el de respaldo)
function getColor(type) {
  return TYPE_COLORS[type.toLowerCase()] ?? DEFAULT_COLOR;
}

// Devuelve el color del texto según el brillo del fondo
function getTextColor(type) {
  return LIGHT_TYPES.has(type.toLowerCase()) ? "#000000" : "#FFFFFF";
}

// --- Escucha de los avisos del content script ---

chrome.runtime.onMessage.addListener((msg) => {

  // Aviso de clima excepcional (se viene / está ocurriendo).
  // El texto de la notificación lo manda el content script (msg.message).
  if (msg.action === "weatherAlert") {
    // Id único en cada aviso. Si se reutilizara el mismo id, Chrome
    // actualizaría en silencio la notificación anterior (que sigue en el
    // centro de notificaciones) y no volvería a saltar el aviso.
    // Los avisos duplicados entre pestañas ya los evita el content script.
    console.log("[PokeTaka bg] weatherAlert recibido:", msg);
    chrome.notifications.create(`weatherAlert-${msg.key}-${Date.now()}`, {
      type: "basic",
      iconUrl: "icon128.png",
      title: "PokeTaka Alert",
      message: msg.message,
      priority: 2
    }, (id) => {
      // Si algo falla al crear la notificación, aparece aquí
      console.log("[PokeTaka bg] notificación creada:", id, chrome.runtime.lastError ?? "sin errores");
    });
    return;
  }

  // Cambio de tipo favorecido
  if (msg.action !== "typeChanged") return;

  // 1. Notificación de escritorio
  chrome.notifications.create({
    type: "basic",
    iconUrl: "icon128.png",
    title: "PokeTaka Alert",
    message: `Type changed: ${msg.previousType} → ${msg.newType}`,
    priority: 2
  });

  // 2. Badge sobre el icono, con el color del nuevo tipo
  chrome.action.setBadgeText({ text: msg.newType.slice(0, BADGE_MAX_CHARS) });
  chrome.action.setBadgeBackgroundColor({ color: getColor(msg.newType) });
  chrome.action.setBadgeTextColor({ color: getTextColor(msg.newType) });
});

// Al hacer clic en el icono, se borra el badge (alerta vista)
chrome.action.onClicked.addListener(() => {
  chrome.action.setBadgeText({ text: "" });
});
