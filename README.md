# Lootlauncher (Prototyp)

Minecraft-Launcher für **Loothub+** auf **OPSUCHT**.

## Was er kann

- Microsoft-Anmeldung, mehrere Konten (Auswahl oben rechts)
- Zwei Start-Buttons: **Aktualisieren & spielen** (prüft Fabric, Sodium, Sodium Extra, Iris und Loothub+) oder **Ohne Update spielen**
- Einstellungsmenü (Zahnrad) mit Konten, Loothub+, Arbeitsspeicher (bis 16 GB), Direktverbindung zu OPSUCHT, Spielordner
- Loothub+-Version wählbar: immer neueste stabile, immer neueste Testversion, eine der letzten 3 stabilen oder der letzten 2 Testversionen
- Loothub+ lässt sich ausschalten (die Mod-Datei wird dann nur deaktiviert, die Daten bleiben erhalten)
- Lädt Java 21, Minecraft 1.21.11, Fabric Loader, Fabric API, Sodium, Sodium Extra und Iris Shaders automatisch
  (Shaderpacks in den Ordner `shaderpacks` im Spielordner legen)
- Shader-Verwaltung: aktiven Shader wählen oder ausschalten, Shader auf Modrinth suchen und mit einem Klick
  installieren, eigene Shaderpacks (.zip) hinzufügen und entfernen
- Freundesliste (dieselbe wie in Loothub+): Freunde mit Online-Status, Anfragen annehmen, Freunde hinzufügen
- Frei belegbare Hotkeys für das Spiel (Loothub-Menü, Freundesliste, Shader an/aus, Launcher nach vorn)
- Verbindung zu Loothub+: Minecraft startet als „Lootlauncher“-Version, Loothub+ bekommt Hotkeys und eine
  lokale Schnittstelle (siehe `docs/LOOTHUB-SCHNITTSTELLE.md`)
- Eigener Spielordner, der nicht mit `.minecraft` oder LabyMod kollidiert
- Aktualisiert sich beim Start selbst; auch die Launcher-Version ist wählbar (stabil, Test oder eine feste Version)

## Starten

Voraussetzung: [Node.js](https://nodejs.org) 20 oder neuer.

```
npm install
npm start
```

Windows-Version bauen: `npm run dist` (Ergebnis in `dist/`).

## Neue Launcher-Version veröffentlichen

Läuft automatisch: In `package.json` die `version` erhöhen (z. B. `0.4.1`), committen und auf `main` pushen.
Testversionen bekommen einen Zusatz, z. B. `0.5.1-test.1`, und erscheinen auf GitHub als Pre-Release.
GitHub Actions merkt die neue Version, baut die `Lootlauncher.exe` und legt das Release `v0.4.1` an.
Installierte Launcher finden das Update beim nächsten Start, laden es und starten automatisch neu.

Pushes ohne Versionsänderung lösen keinen Bau aus. Manuell starten geht unter Actions → Release → Run workflow.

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
