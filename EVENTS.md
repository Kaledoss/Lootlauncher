# OPSUCHT-Events im Lootlauncher

Die Datei `events.json` füllt die Event-Kachel auf der Startseite des Lootlaunchers. Loothub-Termine (neue Quests,
Wochenquests, Glücksrad, Feiertags-Quests) rechnet der Launcher selbst aus – hier stehen nur OPSUCHT-Events.

```json
[
  { "title": "Bau-Wettbewerb", "icon": "🏗", "start": "2026-12-20T18:00:00+01:00", "end": "2026-12-20T21:00:00+01:00",
    "desc": "Am Spawn – Thema Winter" }
]
```

`end` und `desc` sind freiwillig. Vergangene Events blendet der Launcher von selbst aus.
