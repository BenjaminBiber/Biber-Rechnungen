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
| `DashboardBearbeiten.dc.html` | Dashboard im Bearbeitungsmodus |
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

Maßgeblich sind `Main.dc.html` (Desktop, lesend), `DashboardBearbeiten.dc.html` (Bearbeitungsmodus) und
`MobilDashboard.dc.html` (Handy-Dashboard, 390 px) aus dem Mockup „Dashboard – neue Version“; Bilder davon unter
`vorschau/`. Den Stand davor zeigt die Git-Historie.
**Abweichung beim Bearbeitungsmodus:** `DashboardBearbeiten.dc.html` und `vorschau/DashboardBearbeiten.png` zeigen noch
den ersten Entwurf (Spaltenstreifen hinter den Kacheln, Lasche oben mittig, Griffe rundum, schwebendes Panel rechts).
Umgesetzt und maßgeblich ist der Stand, den die Punkte „Bearbeiten, Raster“, „Bearbeiten, Dialog“ und
„Handy-Dashboard bearbeiten“ unten beschreiben; Leiste, Farben und Maße der Kacheln gelten weiter wie im Artboard.
Die Anordnung ist nicht fest – Admins stellen Kacheln, Werte und Anzeigeart auf der Seite selbst ein; es gibt genau
ein Desktop- und ein Handy-Dashboard. Regeln und Verhalten stehen in der Spec
`docs/superpowers/specs/2026-12-01-dashboard-baukasten-design.md`, der Code unter `frontend/src/features/dashboard/`.

- **Kachel:** Karte wie überall (Fläche `karte`, Rand, Radius 12 px) mit eigenem Lade-, Fehler- und Leerzustand.
  Kopf: Titel als Link mit `chevron_right` (führt in die gefilterte Liste), darunter eine graue Unterzeile
  (z. B. „2026 · nach Kategorie“), rechts ein farbiger Status ohne Hintergrund („5 Belege“ orange, „2 überfällig“
  rot, „16,71 € möglich“ grün, „Alles in Ordnung“ mit Punkt). Erklärungen stehen im Tooltip am Titel.
- **Kennzahl-Kacheln:** ruhig, ohne Chip: Titel, große Zahl (Cent kleiner), darunter die Änderung zum Vorjahr als
  Pfeil mit Prozent und „ggü. Vorjahr“ (bei Beständen die Anzahl Belege). Liefert der Server einen Verlauf (Zahl-Kacheln
  mit Zeitbezug, nicht „Gesamt“), liegt er als flache Kurve im Hintergrund am unteren Rand. Die ganze
  Kachel ist ein Link; vorgelesen wird ein Satz mit Wert und Vergleich.
- **Listen-Kacheln:** eine Zeile je Eintrag, links der Name, rechts genau ein Wert (Betrag, Grund oder Datum); eine
  zweite Zeile nur für das Fälligkeitsdatum. Keine Chips, keine Icons pro Zeile.
- **Diagramme:** Achsen mit runden Schritten (höchstens vier Abschnitte), keine Werte an den Balken, gestapelte
  Segmente mit 2 px Fuge, nur das oberste Segment mit runden Ecken; die Legende beginnt bündig mit der Zeichenfläche.
  Die Animation läuft nur beim ersten Erscheinen und nie bei reduzierter Bewegung.
- **Raster:** 12 Spalten, Zeilenhöhe 56 px, Abstand 16 px. Eine Kachel ist genau so hoch wie gespeichert
  (h × 56 px + (h − 1) × 16 px) – in der Anzeige wie im Editor. Passt der Inhalt nicht, bleibt die Überschrift stehen
  und der Inhalt scrollt in der Kachel (schmale Bildlaufleiste, per Tastatur erreichbar).
- **Schmale Fenster:** Ist der Raster-Container schmaler als 900 px, fließen die Kacheln in einem 6er-Raster in
  Lesereihenfolge (Breite bis 3 → ein Drittel, 4–6 → die Hälfte, ab 7 → voll); die gespeicherte Höhe ist dort nur
  die Mindesthöhe, die Kachel wächst mit dem Inhalt. Unter 1024 px Fensterbreite erscheint nur das Handy-Dashboard.
- **Handy:** zwei Spalten; Kacheln bis zur halben Breite (b ≤ 6) stehen paarweise, breitere über die volle Breite.
  Kopf mit „Dashboard“ und dem Zeitraum als 44 px großem Knopf mit runden Vor-/Zurück-Knöpfen. Der Monatsverlauf
  erscheint kompakt: Summe groß, einfarbige Balken, der letzte Monat mit Wert in der Akzentfarbe.
- **Anzeigearten:** Zahl, Balken, Linie, Ring, Rangliste, Tabelle. Diagrammfarben kommen aus
  `--color-diagramm-1` bis `-8` (`frontend/src/styles/tokens.css`, hell und dunkel), in dieser Reihenfolge; Kategorien
  mit eigener Farbe behalten sie. Jedes Diagramm hat eine `sr-only`-Tabelle; die Änderung zum Vorjahr steht als Pfeil
  mit Text da, nie nur als Farbe.
- **Seitenkopf:** „Dashboard“, darunter „November 2026 · aktualisiert vor 3 Minuten“. Rechts die Zeitraumwahl:
  Segment Monat | Quartal | Jahr (nur, wenn eine Kachel den Zeitraum `Dashboard` nutzt), Zurück, ein Knopf mit
  Kalender-Icon und dem Zeitraum (öffnet ein Popover mit Jahreswechsel und Monats-, Quartals- oder Jahresraster),
  Vor (gesperrt in der Zukunft), daneben der Icon-Knopf „Dashboard anpassen“ (`edit`, nur Admins am Desktop). Die
  Wahl steht in der URL (`zeitraum`, `jahr`, `monat`).
- **Bearbeiten, Leiste:** in einer Zeile Titel, Segment „Desktop | Handy“ (gesperrt bei ungespeicherten
  Änderungen), „Kachel hinzufügen“, Rückgängig/Wiederholen (Icon-Knöpfe, auch Strg+Z / Strg+Y außerhalb von
  Eingabefeldern), rechts „n ungespeicherte Änderungen“ mit orangem Punkt, „Verwerfen“ und „Speichern“.
- **Bearbeiten, Raster:** wie der Bearbeitungsmodus von Home Assistant – die Kacheln sehen aus wie im lesenden
  Dashboard, dahinter liegt kein Raster, im Ruhezustand gibt es keine Griffe. Beim Überfahren oder mit Tastaturfokus
  legt sich ein zarter Schleier in der Akzentfarbe (10 %, Rand 1,5 px) über die Kachel, in der Mitte ein runder Stift
  (36 px, weiß mit Schatten `blatt`); oben rechts auf der Ecke erscheint ein rundes Menü (28 px, `more_vert`:
  Bearbeiten, Duplizieren, Löschen), unten rechts ein kleiner Winkel als Griff für die Größe. Ein Klick öffnet die
  Einstellungen; gezogen wird an der ganzen Kachel (sie bekommt dabei den Schatten `popover`, ihr Ziel ist eine Fläche
  in 15 % Akzent). Die Größe ändert man an der rechten und unteren Kante und an der Ecke dazwischen – währenddessen
  steht sie als Etikett „8 × 6“ unten rechts in der Kachel. Solange die Einstellungen einer Kachel offen sind, behält
  sie den Schleier. Am Ende eine gestrichelte Fläche „Kachel hinzufügen“ über die volle Breite (zwei Zeilen hoch).
- **Bearbeiten, Dialog:** Die Einstellungen einer Kachel öffnen als modaler Dialog „Kachel bearbeiten“ mit
  „Auswertung · Balken“ bzw. „Fertigkachel“ (höchstens 1160 px breit; 740 px hoch, bei Fertigkacheln 580 px). Links
  die Einstellungen, rechts auf grauer Fläche die Vorschau der Kachel in ihrer echten Größe (ist sie größer als der
  Platz, schrumpft sie als Ganzes) – der Dialog verdeckt also nie, was man gerade einstellt. Auswertungen haben drei
  Reiter: „Inhalt“ (Titel; Darstellung als sechs Icon-Kacheln in einer Reihe, unpassende ausgegraut; Daten mit
  Kennzahl, Nebenkennzahl, Zeitraum und Schalter „Vergleich mit dem Vorjahr“; Gruppen mit Gruppierung, Unterteilung,
  Limit und Schalter „Leere Gruppe ausblenden“ – je zwei Felder nebeneinander), „Filter“ (der Reiter nennt die Zahl
  der gesetzten Filter) und „Position und Größe“. Fertigkacheln haben keine Reiter: Titel, darunter Position und
  Größe. Unter den Feldern stehen keine Hinweistexte; warum etwas gesperrt ist, steht als Tooltip am Feld und ist
  dessen Beschreibung für Screenreader. Unten „Kachel löschen“ (rot, ohne Fläche), „Duplizieren“ und „Fertig“.
  Auswahlen sind Radix-Selects (`components/ui/select.tsx`), Schalter `components/ui/switch.tsx`, Reiter
  `components/ui/tabs.tsx`.
- **Handy-Dashboard bearbeiten:** Statt des Rasters steht ein Handy-Mockup (Bildschirm 390 px, Rahmen mit
  abgerundeten Ecken, Statusleiste mit Dynamic Island, mobile Kopfzeile, Bottom-Navigation, Home-Indikator),
  darüber „Auf dem Handy“. Die Kacheln stehen darin einspaltig in der Reihenfolge des Handys; der Bereich scrollt im
  Gerät. Beim Überfahren zeigt eine Kachel denselben Schleier mit Stift wie im Raster, oben rechts auf der Ecke ein
  runder Griff (`drag_indicator`). Gezogen wird wie im Raster an der ganzen Kachel: Sie schwebt mit Schatten `popover`
  unter dem Zeiger, die übrigen Kacheln weichen aus, ein Platzhalter in 15 % Akzent zeigt, wo sie landet, und am
  oberen und unteren Rand des Bildschirms scrollt das Handy mit. Mit dem Finger zieht man am Griff (ohne Maus steht
  er immer da); auf der Kachel selbst scrollt eine Wischbewegung das Handy. Wird es eng, schrumpft das Gerät als
  Ganzes (bis 55 %). Im Dialog heißt der dritte Reiter „Reihenfolge“ (Platz n von m, Knöpfe nach oben/unten) statt
  „Position und Größe“; die Vorschau ist 358 px breit wie die Kachel auf dem Handy.
- **Verschieben:** Eine Zeile sind die Kacheln mit derselben Oberkante. Verlässt eine Kachel ihre Zeile, rücken die
  übrigen nach links auf und wachsen von links reihum in den frei gewordenen Platz; am Ziel weichen überlappende
  Kacheln nach unten aus. Danach rücken alle Kacheln nach oben und links auf. Waagerecht in der eigenen Zeile
  verschieben heißt umsortieren. Größe ändern füllt nichts auf: Überlappendes rutscht nach unten, frei gewordener
  Platz bleibt frei.
- **Ohne Maus:** Pfeiltasten auf einer Kachel verschieben sie, mit Umschalt ändern sie die Größe, Eingabe öffnet den
  Dialog. Dort lassen sich Lage und Größe auch über Icon-Knöpfe (Gruppen „Verschieben“ und „Größe“) und Zahlenfelder
  ändern; jede Änderung wird angesagt (`aria-live`, im Dialog von ihm selbst, weil die Seite dahinter solange
  verborgen ist), ebenso Rückgängig und Wiederholen.
- **Neue Anzeigeart oder Fertigkachel:** in `anzeigen/registry.ts` bzw. `kachel/FertigKachel.tsx` eintragen, die
  Regeln in `regeln.ts` gegen `docs/api/kachel-regeln.json` halten und eine Vorlage in `editor/katalog.ts` ergänzen.
