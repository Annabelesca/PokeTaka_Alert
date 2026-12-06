// ============================================================
// PokeTaka Utilities - Menú (popup)
// Dibuja un interruptor por cada aviso de NOTIFICATION_OPTIONS
// (ver settings.js) y guarda el cambio al momento.
// ============================================================

async function init() {
  // Abrir el menú cuenta como "aviso visto": se quita la etiqueta del icono
  // (antes se hacía al hacer clic en el icono).
  chrome.action.setBadgeText({ text: "" });

  const settings = await loadSettings();
  const list = document.getElementById("options");

  for (const option of NOTIFICATION_OPTIONS) {
    const li = document.createElement("li");
    li.innerHTML = `
      <label>
        <span>
          <span class="name"></span>
          <span class="hint"></span>
        </span>
        <input type="checkbox">
        <span class="switch"></span>
      </label>`;

    li.querySelector(".name").textContent = option.label;
    li.querySelector(".hint").textContent = option.hint;

    const checkbox = li.querySelector("input");
    checkbox.checked = settings[option.id];
    checkbox.addEventListener("change", async () => {
      // Se vuelve a leer antes de guardar para no pisar otros cambios
      const current = await loadSettings();
      current[option.id] = checkbox.checked;
      await chrome.storage.local.set({ [SETTINGS_KEY]: current });
    });

    list.appendChild(li);
  }
}

init();
