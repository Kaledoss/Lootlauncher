# Lootlauncher ↔ Loothub+

Was der Lootlauncher beim Spielstart an Loothub+ übergibt und was Loothub+ im Spiel daraus macht.

## Erkennen, dass der Lootlauncher gestartet hat

Java-Eigenschaften beim Start:

| Eigenschaft | Beispiel |
|---|---|
| `lootlauncher` | `true` |
| `lootlauncher.version` | `0.5.0` |
| `lootlauncher.bridge` | `http://127.0.0.1:51234` |
| `lootlauncher.token` | 48 Zeichen Hex |

In Loothub+: `Boolean.getBoolean("lootlauncher")`.

Dieselben Daten plus Konto und Hotkeys stehen in `config/loothub/lootlauncher.json`:

```json
{
  "launcher": "Lootlauncher",
  "version": "0.5.0",
  "bridge": { "url": "http://127.0.0.1:51234", "token": "…" },
  "account": { "name": "Kaledoss", "uuid": "…" },
  "hotkeys": {
    "open_loothub": "key.keyboard.l",
    "open_friends": "key.keyboard.o",
    "toggle_shader": null,
    "focus_launcher": null
  }
}
```

Der Versionstyp ist `Lootlauncher`; Minecraft zeigt ihn im Hauptmenü unten links und im F3-Menü.

## Was Loothub+ umsetzen soll

1. **Fenstertitel:** wenn `lootlauncher=true`, Titel auf `Minecraft 1.21.11 · Lootlauncher` setzen
   (Mixin auf `MinecraftClient#getWindowTitle`).
2. **Hotkeys:** Belegung aus der Datei lesen und als KeyBindings registrieren
   (`InputUtil.fromTranslationKey(...)`, `null` = nicht belegt). Aktionen:
   - `open_loothub`: Loothub-Menü öffnen (ersetzt die feste Taste L, wenn vom Launcher gestartet)
   - `open_friends`: Loothub-Menü direkt auf dem Freunde-Reiter öffnen
   - `toggle_shader`: Iris-Shader an/aus (`IrisApi.getInstance().getConfig().setShadersEnabledAndApply(...)`)
   - `focus_launcher`: `POST {bridge}/v1/focus` → holt das Launcher-Fenster nach vorn
3. **Freundesliste:** die bestehende Loothub-Freundesliste bleibt die einzige Liste;
   der Launcher zeigt dieselben Freunde an (Anbindung folgt, sobald der Worker-Code verfügbar ist).

## Schnittstelle im Launcher (nur 127.0.0.1)

Header bei jedem Aufruf: `X-Lootlauncher-Token: <token>`

| Aufruf | Antwort |
|---|---|
| `GET /v1/info` | Launcher-Version, Konto, Server, Hotkeys |
| `GET /v1/hotkeys` | aktuelle Hotkey-Belegung |
| `POST /v1/focus` | Launcher-Fenster nach vorn holen |
