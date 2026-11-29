# Lootlauncher (Prototyp)

Minecraft-Launcher für **Loothub+** auf **OPSUCHT**.

## Was er kann

- Microsoft-Anmeldung, mehrere Konten (Auswahl per Dropdown)
- Lädt Java 21 automatisch (Eclipse Temurin), falls nicht vorhanden
- Installiert Minecraft 1.21.11 mit dem neuesten stabilen Fabric Loader, Fabric API, Sodium und Iris Shaders
  (Shaderpacks in den Ordner `shaderpacks` im Spielordner legen)
- Holt bei jedem Start die neueste Loothub+-Version aus den GitHub-Releases (`Kaledoss/Loothub-`) und ersetzt die alte .jar
- Wahlweise stabile Versionen oder auch Testversionen (Pre-Releases)
- Loothub+ lässt sich ausschalten (die Mod-Datei wird dann nur deaktiviert, die Daten bleiben erhalten)
- Verbindet nach dem Start direkt mit `opsucht.net` (Quick Play), abschaltbar
- Eigener Spielordner, der nicht mit `.minecraft` oder LabyMod kollidiert
- Button „Nach Updates suchen“ für Fabric, Fabric API und Loothub+
- Aktualisiert sich selbst über die GitHub-Releases von `Kaledoss/Lootlauncher`

## Starten

Voraussetzung: [Node.js](https://nodejs.org) 20 oder neuer.

```
npm install
npm start
```

Windows-Version bauen: `npm run dist` (Ergebnis in `dist/`).

## Neue Launcher-Version veröffentlichen

1. Einmalig: öffentliches GitHub-Repo `Kaledoss/Lootlauncher` anlegen und dieses Projekt hochladen.
2. In `package.json` die `version` erhöhen (z. B. `0.3.1`) und committen.
3. Tag pushen: `git tag v0.3.1` und `git push --tags`.
4. GitHub Actions baut die `Lootlauncher.exe` und legt das Release an.
5. Installierte Launcher finden das Update beim nächsten Start, laden es im Hintergrund
   und zeigen oben rechts „Jetzt neu starten“.

Das Release-Tag muss die Version enthalten (`v0.3.1`) und eine `.exe` angehängt haben.
Selbstupdate funktioniert nur mit der fertigen `.exe`, nicht mit `npm start`.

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
