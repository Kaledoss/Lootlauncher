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

## Was Loothub+ daraus macht (umgesetzt in `de.loothub.client.Lootlauncher`)

1. **Fenstertitel:** `… · Lootlauncher` (Mixin `WindowTitleMixin`).
2. **Hotkeys:** Belegung aus der Datei wird nach dem Start übernommen. Neue Tasten in Loothub+:
   `key.loothub.friends`, `key.loothub.shader_toggle`, `key.loothub.focus_launcher` (nur mit Lootlauncher).
3. **Updates:** Mit Lootlauncher zeigt Loothub+ keinen eigenen Update-Hinweis; der Launcher verwaltet die Version.

## Freundesliste

Es gibt nur eine Liste: die von Loothub+ auf `loothub.kaledoss564.workers.dev` (`POST /lh`).
Der Launcher unterschreibt seine Anfragen genauso wie die Mod (Mojang-Spielerschlüssel aus
`api.minecraftservices.com/player/certificates`) und nutzt `friends_view` (nur anzeigen),
`friend_add`, `friend_accept`, `friend_decline`, `friend_remove`.

## Versionen von Loothub+

Der Build-Ablauf von Loothub+ veröffentlicht jede Version zusätzlich als Release `v<Version>`:
die letzten 3 stabilen und die letzten 2 Testversionen (`v1.0.85-test.2`). Daraus baut der Launcher
seine Versionsauswahl.

## Schnittstelle im Launcher (nur 127.0.0.1)

Header bei jedem Aufruf: `X-Lootlauncher-Token: <token>`

| Aufruf | Antwort |
|---|---|
| `GET /v1/info` | Launcher-Version, Konto, Server, Hotkeys |
| `GET /v1/hotkeys` | aktuelle Hotkey-Belegung |
| `POST /v1/focus` | Launcher-Fenster nach vorn holen |
