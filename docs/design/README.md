# UI-Design (Quelltext)

Kopie des Design-Canvas „Biber-Rechnungen – UI-Design“
(<https://claude.ai/artifact/MshU1GCVcMfsi5g5NN45dY>), Stand 2026-11-25.
Das Design ist maßgeblich für alle Views. Die Dateien sind **Vorlage, kein Produktivcode**:
Sie werden gelesen, nicht eingebunden.

## Dateien lesen

Jede `*.dc.html` ist ein Artboard. Der Aufbau steht im `<x-dc>`-Block als HTML mit Inline-Styles
(Abstände, Farben, Schriftgrößen stehen dort exakt). `{{ name }}` sind Platzhalter, `<sc-for>` ist
eine Schleife, `<sc-if>` eine Bedingung, `<dc-import name="X">` bindet `X.dc.html` ein.
Die Werte der Platzhalter und die **Beispieldaten** stehen unten in `renderVals()`.
`canvas.json` enthält Titel, Größe und Seite je Artboard.

| Datei | Inhalt |
|---|---|
| `Login.dc.html` | Anmeldung in fünf Schritten: anmelden, totp, registrieren, freigabe, ersteinrichtung |
| `Main.dc.html` | Dashboard |
| `Belege.dc.html` | Belegliste in drei Darstellungen (Tabelle, kleine Karten, große Karten) |
| `BelegeKleineKarten.dc.html`, `BelegeGrosseKarten.dc.html` | dieselbe Seite mit anderer Startdarstellung |
| `BelegDetail.dc.html` | Beleg-Detail mit Viewer und sechs Tabs |
| `Upload.dc.html` | Hochladen und Import-Vorgänge |
| `Korrespondenten.dc.html`, `KorrespondentDetail.dc.html` | Korrespondenten |
| `Artikel.dc.html`, `ArtikelDetail.dc.html` | Artikel und Stammartikel |
| `TagsKategorien.dc.html` | Tags und Kategorien mit Bearbeiten-Dialog |
| `Export.dc.html` | Export |
| `Einstellungen.dc.html` | Einstellungen mit zwölf Bereichen |
| `Menues.dc.html` | alle Menüs und Popover (Befehlspalette, Benutzermenü, Glocke, Zeilenmenü, Auswahl-Popover, Filter) |
| `Dialoge.dc.html` | alle Dialoge und Toasts |
| `MobilDashboard.dc.html`, `MobilBelege.dc.html`, `MobilBelegDetail.dc.html`, `MobilUpload.dc.html` | Mobil (PWA), 390 px |
| `Sidebar.dc.html`, `SidebarEingeklappt.dc.html`, `Topbar.dc.html`, `MobilNav.dc.html` | Bausteine: Seitenleiste (ausgeklappt 240 px / eingeklappt 72 px), Kopfleiste, Bottom-Navigation |
| `biber-rechnungen-logo.svg` | Biber-Logo (Quelle für `frontend/src/components/Logo.tsx`) |

## Look „Paperless-Indigo“

- Akzent: Indigo `#2F2D86` (Hover `#24226B`), Arbeitsfläche `#F4F5F7`, Karten weiß mit Rand `#E3E6EB`, Radius 12 px.
- Seitenleiste und Marke: Schiefer-Indigo `#34334F` (Hover `#45445F`, aktiver Eintrag `#4A4968`, Gruppentitel `#ABAAC2`, Linie/Badge `#5C5B78`); einklappbar auf 72 px nur mit Icons.
- Logo: Biber-Umriss in Weiß auf der Seitenleiste bzw. in `#34334F` im mobilen Kopf. Anmeldung: Bürofoto (`frontend/src/assets/anmeldung-buero.webp`, im Design ein Upload `/_blob/…`) mit Logo-Fahne links, Formular rechts in 560 px.
- Text `#151922`, gedämpft `#5E6676` / `#4A5262`, Linien `#EEF0F3`, Eingabefeld-Rand `#D5D9E0`.
- Statusfarben, immer mit Text, nie nur Farbe:
  - Orange = zu prüfen: Fläche `#FDF0E3`, Text `#A44A06`
  - Grün = ok/bezahlt: `#E5F4EC` / `#17703F`
  - Rot = überfällig/Fehler: `#FDECEA` / `#B42318`
  - Blau = Inbox/Info: `#E7E7F4` / `#2F2D86`
  - Grau `#EEF0F3` / `#4A5262`, Petrol `#E1F3F4` / `#0E6168`, Lila `#F0EAFB` / `#5B2EA6`
- Schrift: IBM Plex Sans (400/500/600/700), Beträge mit Tabellenziffern; IBM Plex Mono für Rechnungsnummern, Pfade, Hashes.
- Icons: Google Material Symbols Outlined (Ligaturnamen wie im Design, z. B. `receipt_long`).
- Chips: Höhe 22 px, Radius 11 px, 12 px/500. Buttons: Höhe 36 px (klein 30 px), Radius 8 px.
- Toasts unten rechts, verschwinden nach 6 s; Fehler bleiben stehen.

## Dashboard-Baukasten

`Main.dc.html` und `MobilDashboard.dc.html` zeigen das Dashboard im Auslieferungszustand: das Desktop- und das
Handy-Dashboard (es gibt genau diese zwei). Seit dem Baukasten ist die Anordnung nicht mehr fest – Admins stellen Kacheln, Werte und
Anzeigeart auf der Seite selbst ein. Für den Bearbeitungsmodus gibt es kein Artboard; maßgeblich sind die Spec
`docs/superpowers/specs/2026-12-01-dashboard-baukasten-design.md` und die Regeln hier. Der Code liegt unter
`frontend/src/features/dashboard/`.

- **Kachel:** Karte wie überall (Fläche `karte`, Rand, Radius 12 px) mit Titel, optionalem Link „Belege ansehen“ und
  eigenem Lade-, Fehler- und Leerzustand. Zwei Arten: Auswertung (Kennzahl × Gruppierung × Zeitraum × Filter ×
  Anzeigeart) und Fertigkachel (die Spezialkarten aus dem Design, unverändert).
- **Raster:** 12 Spalten, Zeilenhöhe 56 px, Abstand 16 px. Eine Kachel ist genau so hoch wie gespeichert
  (h × 56 px + (h − 1) × 16 px) – in der Anzeige wie im Editor. Passt der Inhalt nicht, bleibt die Überschrift stehen
  und der Inhalt scrollt in der Kachel (schmale Bildlaufleiste, per Tastatur erreichbar).
- **Schmale Fenster:** Ist der Raster-Container schmaler als 900 px, fließen die Kacheln in einem 6er-Raster in
  Lesereihenfolge (Breite bis 3 → ein Drittel, 4–6 → die Hälfte, ab 7 → voll); die gespeicherte Höhe ist dort nur
  die Mindesthöhe, die Kachel wächst mit dem Inhalt. Unter 1024 px Fensterbreite erscheint nur das als mobil
  markierte Dashboard, einspaltig und ebenfalls ohne Scrollen in der Kachel.
- **Anzeigearten:** Zahl, Balken, Linie, Ring, Rangliste, Tabelle. Diagrammfarben kommen aus
  `--color-diagramm-1` bis `-8` (`frontend/src/styles/tokens.css`, hell und dunkel), in dieser Reihenfolge; Kategorien
  mit eigener Farbe behalten sie. Jedes Diagramm hat eine `sr-only`-Tabelle; die Änderung zum Vorjahr steht als Pfeil
  mit Text da, nie nur als Farbe. Die große Zahl skaliert mit der Kachelbreite (`cqi`), damit Beträge nicht
  abgeschnitten werden.
- **Seitenkopf:** Es gibt genau ein Desktop- und ein Handy-Dashboard, deshalb keine Auswahl. Rechts stehen
  „Bearbeiten“, der Umschalter Monat/Quartal/Jahr und die Jahreswahl. Im Bearbeiten-Modus steht dort nur ein
  Segment-Umschalter „Desktop | Handy“ (Icons `desktop_windows`, `smartphone`), gesperrt, solange es ungespeicherte
  Änderungen gibt.
- **Bearbeiten:** Leiste über dem Raster bzw. Handy (Kachel hinzufügen, Verwerfen, Speichern). Jede Kachel hat
  eine Lasche mittig auf der Oberkante zum Ziehen und unten rechts einen Griff für die Größe; der Platzhalter beim
  Ziehen ist die Akzentfarbe mit 15 % Deckkraft. Die gewählte Kachel bekommt einen Umriss in der Akzentfarbe. Das Panel rechts ist
  das schmale Seitenpanel (400 px) ohne eigene Vorschau – jede Änderung erscheint sofort an der Kachel im Raster.
  Die Felder stehen in Abschnitten (Allgemein, Daten, Gruppen, Darstellung, Filter, Position und Größe), kurze
  Auswahlen paarweise nebeneinander; die Anzeigeart wählt man über Icon-Kacheln, die Richtung über einen
  Segment-Umschalter. „Kachel löschen“ steht unten fest in voller Breite.
- **Handy-Dashboard bearbeiten:** Statt des Rasters steht ein Handy-Mockup (Bildschirm 390 px wie
  `MobilDashboard.dc.html`, Rahmen mit abgerundeten Ecken, Statusleiste mit Dynamic Island, mobile Kopfzeile,
  Bottom-Navigation, Home-Indikator), darüber „Auf dem Handy“. Die Kacheln stehen darin einspaltig wie auf dem
  Handy, mit Zeitraum „Jahr“; der Bereich scrollt im Gerät. Jede Kachel hat oben mittig die Lasche zum Ziehen, die
  Einfügestelle ist ein 3 px Strich in der Akzentfarbe. Wird es neben dem Panel eng, schrumpft das Gerät als Ganzes
  (bis 55 %). Im Panel ersetzt „Reihenfolge auf dem Handy“ (Platz n von m, Knöpfe nach oben/unten) den Abschnitt
  Position und Größe.
- **Verschieben:** Eine Zeile sind die Kacheln mit derselben Oberkante. Verlässt eine Kachel ihre Zeile, rücken die
  übrigen nach links auf und wachsen von links reihum in den frei gewordenen Platz; am Ziel weichen überlappende
  Kacheln nach unten aus. Danach rücken alle Kacheln nach oben und links auf. Waagerecht in der eigenen Zeile
  verschieben heißt umsortieren. Größe ändern füllt nichts auf: Überlappendes rutscht nach unten, frei gewordener
  Platz bleibt frei.
- **Ohne Maus:** Lage und Größe lassen sich im Panel über Icon-Knöpfe (Gruppen „Verschieben“ und „Größe“, Name als
  `aria-label` und Tooltip) und Zahlenfelder ändern; jede Änderung wird angesagt (`aria-live`).
- **Neue Anzeigeart oder Fertigkachel:** in `anzeigen/registry.ts` bzw. `kachel/FertigKachel.tsx` eintragen, die
  Regeln in `regeln.ts` gegen `docs/api/kachel-regeln.json` halten und eine Vorlage in `editor/katalog.ts` ergänzen.
