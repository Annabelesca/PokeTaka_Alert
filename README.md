# PokeTaka Utilities

![Version](https://img.shields.io/badge/version-2.0.0-7e57c2)

A small Chrome extension with handy notifications for [PokeTaka](https://poketaka.fr/home): it tells you when the **Favoured type** changes, when **Exceptional Weather** is approaching or happening, and (if you want) when the **time of day** changes, so you never have to keep checking the page yourself. You choose which notifications you get from a small menu.

Created by **Annabelesca**.

> This is an unofficial, fan-made project. It is not affiliated with PokeTaka, Nintendo, Game Freak or The Pokémon Company.

---

## What it does

PokeTaka shows a *Favoured type* badge on its home page. When that type changes, PokeTaka Utilities lets you know right away:

- **A desktop notification** tells you what changed, for example *Water → Fire*.
- **A small label on the extension icon** shows the new type, in that type's color (orange for Fire, blue for Water, green for Grass, and so on).
- **It remembers the last type it saw**, even if you close the page or restart your browser. This way you only get alerted when something has really changed.

When you click the extension icon, the menu opens and the label disappears, which means "alert seen".

Notifications **close on their own after a few seconds**, so they do not pile up. **Click a notification** to jump straight to PokeTaka: it opens the right page, or switches to the tab if it is already open.

On the [expeditions page](https://poketaka.fr/expeditions), it also watches for the **Exceptional Weather** messages:

- **A notification when Exceptional Weather is approaching.**
- **A notification when Exceptional Weather is happening**, with the name of the weather.
- **A notification when Exceptional Weather has ended.**
- **A "!" on the extension icon** while it is on (amber when approaching, red when happening). It goes away when the weather ends or when you click the icon.
- You get **one alert each time the message appears**, not one every few seconds while it stays on screen.

PokeTaka also has a game clock. If you turn it on, you get **a notification when the time of day changes** (*It is now Dusk.*). Because the game clock runs fast, this one is **off by default**.

## Choose your notifications

Click the extension icon to open a small menu with a switch for each kind of notification:

- **Favoured type**
- **Exceptional weather**
- **Time of day** (off by default)

![Notification menu](images/menu.png)

Changes apply right away, and your choices are remembered. While a switch is off, nothing is shown, but the extension keeps watching quietly, so you will not get old alerts when you turn it back on.

## Screenshots

> Most images below are illustrations that show how things look, not exact screenshots. The menu is rendered from the extension itself, and the Exceptional Weather alert is a real screenshot of the page.

**Desktop notification when the Favoured type changes**

![Notification example](images/notification.png)

**Colored label on the extension icon**

![Toolbar example](images/toolbar.png)

**Colors used for each type**

![Type colors](images/type-colors.png)

**Exceptional Weather alert on the expeditions page** (this is the message the extension watches for)

![Weather alert example](images/weather-alert.png)

**Notifications for Exceptional Weather**

![Weather approaching](images/notification-weather-approaching.png)

![Weather happening](images/notification-weather-active.png)

![Weather ended](images/notification-weather-ended.png)

**Notification when the time of day changes** (optional)

![Time of day](images/notification-day-phase.png)

**The "!" on the extension icon**

![Amber exclamation mark](images/toolbar-weather-approaching.png)

![Red exclamation mark](images/toolbar-weather-active.png)

## How it works

1. Keep a PokeTaka tab open in Chrome.
2. The extension quietly looks at the Favoured type on the page.
3. The first time, it just remembers the current type and does not alert you.
4. From then on, whenever the type is different from the one it remembers, you get a notification and the colored label.

That's all. There is nothing to configure.

## Installation

PokeTaka Utilities is installed manually from the Releases page of this repository. It takes about a minute.

1. **Download the extension.** Go to the [latest release](../../releases/latest) of this repository and download the file `PokeTaka-Utilities-v2.0.0.zip` from the **Assets** section at the bottom. (You do not need the files called *Source code*.)
2. **Unzip the file** somewhere you will not delete it later (for example, a folder in your Documents). Chrome needs the folder to stay in place.
3. **Open the extensions page.** In Chrome, type `chrome://extensions` in the address bar and press Enter.
4. **Turn on Developer mode.** Use the switch in the top-right corner.
5. **Load the extension.** Click **Load unpacked** and select the unzipped folder (the one that contains the file `manifest.json`).
6. **Pin the icon** (recommended). Click the puzzle-piece icon in the Chrome toolbar and then the pin next to *PokeTaka Utilities*. This way the colored label is always visible.

You are done. Open [poketaka.fr](https://poketaka.fr/home) and leave the tab open.

## Tips

- **Allow notifications.** If you do not see any alerts, check that Chrome is allowed to show notifications in your system settings, and that *Do Not Disturb* or *Focus mode* is not turned on.
- **Keep a PokeTaka tab open.** The extension can only notice changes while the page is open in your browser.
- **Updating.** To install a newer version, download the new ZIP from the [Releases page](../../releases), replace the files in your old folder with the new ones, and press the reload button on the extension's card in `chrome://extensions`.

## Privacy

PokeTaka Utilities only runs on poketaka.fr. It does not collect, send or share any data. The only things it stores, on your own computer, are the last type it saw, whether the weather messages are currently showing, the current time of day and your notification choices.

## Browser support

Made for Google Chrome. Other Chromium-based browsers (such as Edge or Brave) may work too, but they have not been tested.

## Something not working?

If the extension stops detecting changes, the website may have changed its layout. Please open an issue in this repository and describe what you see.
