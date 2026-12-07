# OCRia-nano-1 Testumgebung

Kleine lokale Weboberfläche, um zu sehen, was [OCRia-nano-1](https://huggingface.co/llamaindex/OCRia-nano-1)
(über [LiteParse](https://github.com/run-llama/liteparse)) aus einem Beleg macht: Markdown, Text, Tabellen,
Wort- und Zeilenboxen mit OCR-Konfidenz und Laufzeit pro Seite. Zum Vergleich läuft Tesseract im selben Container.

Nicht Teil der Anwendung, nur zur Evaluierung.

## Lizenz

LiteParse steht unter Apache-2.0, das Modell OCRia-nano-1 unter der **OCRia-nano-1 Model License**
(Open RAIL-M-Basis). Forschung und interne Evaluierung sind frei. Kommerzieller Einsatz braucht eine Lizenz von
LlamaIndex, sobald die Organisation 2 Mio. $ Umsatz oder Finanzierung überschreitet. Diese Testumgebung ist
nur für die Evaluierung gedacht.

Der Docker-Build lädt das Modell herunter und bricht ab, solange die Lizenz nicht ausdrücklich angenommen ist.

## Starten

```powershell
cd tools/ocria-nano-testbench
$env:OCRIA_NANO_ACCEPT_LICENSE = "yes"
docker compose up --build -d
```

Danach <http://127.0.0.1:8077> öffnen. Der Port ist nur lokal gebunden.
Die Beispiel-Rechnungen aus `Beispiel-Rechnungen/` sind im Auswahlfeld eingebunden.

Stoppen: `docker compose down`

## Bedienung

- **OCR-Backend:** OCRia-nano-1, Tesseract oder beide nacheinander (Vergleich in den Kennzahlen).
- **OCR erzwingen:** Jede Seite wird mit der eingestellten DPI als Bild gerendert und dann gelesen.
  Ohne diese Option lesen digitale PDFs ihre eingebettete Textebene; das OCR-Modell arbeitet dann gar nicht
  und es gibt keine Konfidenzwerte. Für einen fairen Test von OCRia-nano-1 die Option eingeschaltet lassen.
- **Ebenen im Betrachter:** Wörter, Zeilen (Textelemente) oder Layout-Blöcke (Überschriften, Absätze, Tabellen).
  Farbe = Konfidenz der Zeile; gestrichelt grau = aus der Textebene, ohne OCR.
- **Zeilen-Ansicht:** alle Zeilen nach Konfidenz sortiert, unsicherste zuerst; Klick markiert die Stelle im Beleg.

## Dauer und Ressourcen

Jede Analyse wird gemessen und protokolliert:

- **Dauer:** Gesamtzeit im Browser (inkl. Upload und Antwort), Server-Zeit der Anfrage, Laufzeit je Backend
  und Zeit pro Seite.
- **CPU:** verbrauchte CPU-Zeit, im Mittel und in der Spitze belegte Kerne (alle 50 ms abgetastet, als Kurve
  in der Oberfläche), Auslastung bezogen auf die im Container verfügbaren Kerne.
- **RAM:** Spitze und Zuwachs während des Laufs.
- **GPU:** ob im Container eine GPU sichtbar ist. OCRia-nano-1 und Tesseract rechnen nur auf der CPU.

Gemessen wird über die cgroup des Containers (`/sys/fs/cgroup/cpu.stat`, `memory.current`), also inklusive
aller Threads von LiteParse. Analysen laufen deshalb nacheinander, damit sich zwei Anfragen nicht vermischen.
Die Werte schließen den kleinen Grundverbrauch des Webservers mit ein.

Das Protokoll liegt in `messungen/messungen.jsonl` (eine Zeile je Lauf, von Git ignoriert) und ist unten auf der
Seite als Tabelle sowie als CSV-Download (`/api/verlauf.csv`, Semikolon-getrennt für Excel) abrufbar.

## API

`POST /api/analysieren` (multipart): `datei` *oder* `beispiel`, `backend` (`ocria-nano` | `tesseract` | `beide`),
`ocr_erzwingen` (`true`/`false`), `dpi` (72–400). Antwort: JSON mit einem Lauf pro Backend, je Seite Bild (PNG,
Base64), Markdown, Text, Textelemente mit Wortboxen und Konfidenz, Layout-Blöcke und Kennzahlen.
Koordinaten sind in PDF-Punkten (72 DPI, Ursprung oben links) relativ zu `width`/`height` der Seite.
