// ============================================================
// PokeTaka Utilities - Ajustes compartidos
// Lo cargan el menú (popup.html) y el service worker (background.js),
// así los dos usan siempre la misma lista y los mismos valores por defecto.
// ============================================================

// Clave con la que se guardan los ajustes en chrome.storage.local
const SETTINGS_KEY = "settings";

// Cada aviso que se puede activar o desactivar desde el menú.
//  - id: nombre interno (es lo que se guarda)
//  - label / hint: lo que se ve en el menú
//  - enabled: valor por defecto
const NOTIFICATION_OPTIONS = [
  {
    id: "typeChange",
    label: "Favoured type",
    hint: "When the Favoured type changes",
    enabled: true
  },
  {
    id: "weatherAlert",
    label: "Exceptional weather",
    hint: "When it is approaching, happening or over",
    enabled: true
  },
  {
    id: "dayPhase",
    label: "Time of day",
    hint: "When it turns Dawn, Day, Dusk or Night",
    enabled: false // sale cada ~1 hora, por eso va apagado por defecto
  }
];

// Valores por defecto: { typeChange: true, weatherAlert: true, ... }
const DEFAULT_SETTINGS = Object.fromEntries(
  NOTIFICATION_OPTIONS.map(o => [o.id, o.enabled])
);

// Lee los ajustes guardados y rellena con los de por defecto lo que falte
async function loadSettings() {
  const stored = await chrome.storage.local.get(SETTINGS_KEY);
  return { ...DEFAULT_SETTINGS, ...(stored[SETTINGS_KEY] ?? {}) };
}
