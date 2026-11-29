# Lootlauncher (Prototyp)

Minecraft-Launcher für **Loothub+** auf **OPSUCHT**.

## Was er kann

- Microsoft-Anmeldung, mehrere Konten (Auswahl per Dropdown)
- Lädt Java 21 automatisch (Eclipse Temurin), falls nicht vorhanden
- Installiert Minecraft 1.21.11 mit dem neuesten stabilen Fabric Loader und der passenden Fabric API
- Holt bei jedem Start die neueste Loothub+-Version aus den GitHub-Releases (`Kaledoss/Loothub-`) und ersetzt die alte .jar
- Wahlweise stabile Versionen oder auch Testversionen (Pre-Releases)
- Verbindet nach dem Start direkt mit `opsucht.net` (Quick Play), abschaltbar
- Eigener Spielordner, der nicht mit `.minecraft` oder LabyMod kollidiert

## Starten

Voraussetzung: [Node.js](https://nodejs.org) 20 oder neuer.

```
npm install
npm start
```

Als Windows-Installer bauen: `npm run dist` (Ergebnis in `dist/`).

## Gut zu wissen

- **Microsoft-Login:** Der Prototyp nutzt den Standard-Login der Bibliothek `msmc`. Für eine
  Veröffentlichung eine eigene Azure-App anlegen, die Minecraft-API-Freigabe unter
  https://aka.ms/mce-reviewappid beantragen und die Daten in `src/config.js` unter `azureApp` eintragen.
- **Loothub+-Releases:** Der Launcher nimmt die erste `.jar`-Datei eines Releases (außer `-sources`/`-dev`).
  Ein Release muss die fertige Mod-Datei also als Anhang enthalten.
- Speicherorte (Windows): `%APPDATA%\lootlauncher\` mit Spielordner `minecraft\`, Java in `runtime\`
  und Konten in `lootlauncher.json` (Anmeldetoken verschlüsselt).

## Aufbau

| Datei | Aufgabe |
|---|---|
| `src/config.js` | Version, Server, Repo, Azure-App, Standard-RAM |
| `src/main.js` | Fenster, Login, Konten, Spielstart |
| `src/setup.js` | Java, Fabric, Fabric API, Loothub+-Update |
| `src/preload.js` | Brücke zwischen Oberfläche und Hauptprozess |
| `src/renderer/` | Oberfläche (HTML, CSS, JS) |
