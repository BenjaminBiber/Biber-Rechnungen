"""Lokale Testumgebung für OCRia-nano-1 (LiteParse): Beleg hochladen, Rohausgabe ansehen."""

from __future__ import annotations

import base64
import csv
import io
import json
import os
import statistics
import tempfile
import threading
import time
from datetime import datetime
from pathlib import Path
from typing import Any

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from liteparse import LiteParse

from app.messung import Messung, gpu_info, ram_grenze_mb, verfuegbare_kerne

STATIC = Path(__file__).parent / "static"
SAMPLES = Path(os.environ.get("SAMPLES_DIR", "/samples"))
PROTOKOLL = Path(os.environ.get("MESSUNGEN_DATEI", "/data/messungen.jsonl"))
_protokoll_sperre = threading.Lock()
# Analysen nacheinander ausführen, damit sich die Ressourcen-Messungen zweier Anfragen nicht vermischen.
_analyse_sperre = threading.Lock()
MAX_BYTES = 25 * 1024 * 1024
BACKENDS = ("ocria-nano", "tesseract")
ERLAUBTE_ENDUNGEN = {".pdf", ".png", ".jpg", ".jpeg", ".tif", ".tiff", ".webp", ".bmp"}

app = FastAPI(title="OCRia-nano-1 Testumgebung")


def _parser(backend: str, dpi: float | None) -> LiteParse:
    return LiteParse(
        ocr_backend=backend,
        output_format="markdown",
        emit_word_boxes=True,
        extract_blocks=True,
        include_complexity=True,
        dpi=dpi,
        quiet=True,
    )


def _rect(obj: Any) -> dict[str, float] | None:
    if obj is None:
        return None
    return {"x": obj.x, "y": obj.y, "w": obj.width, "h": obj.height}


def _seite(page: Any, seiten_nr: int, bild_png: bytes, ms: float) -> dict[str, Any]:
    items = []
    for it in page.text_items:
        items.append(
            {
                "text": it.text,
                "x": it.x,
                "y": it.y,
                "w": it.width,
                "h": it.height,
                "confidence": it.confidence,
                "words": [{"text": w.text, "x": w.x, "y": w.y, "w": w.width, "h": w.height} for w in it.words],
            }
        )
    blocks = []
    for b in page.blocks or []:
        eintrag: dict[str, Any] = {"kind": b.kind, "bbox": _rect(b.bbox), "text": b.text}
        if b.rows is not None:
            eintrag["header"] = [c.text for c in (b.header or [])]
            eintrag["rows"] = [[c.text for c in row] for row in b.rows]
        blocks.append(eintrag)
    cx = page.complexity
    return {
        "page": seiten_nr,
        "width": page.width,
        "height": page.height,
        "ms": round(ms),
        "image": base64.b64encode(bild_png).decode("ascii"),
        "markdown": page.markdown,
        "text": page.text,
        "items": items,
        "blocks": blocks,
        "complexity": {"needs_ocr": cx.needs_ocr, "reasons": list(cx.reasons)} if cx else None,
    }


def _statistik(seiten: list[dict[str, Any]], gesamt_ms: float) -> dict[str, Any]:
    confs = [i["confidence"] for s in seiten for i in s["items"] if i["confidence"] is not None]
    woerter = sum(len(i["words"]) or 1 for s in seiten for i in s["items"])
    return {
        "seiten": len(seiten),
        "gesamt_ms": round(gesamt_ms),
        "ms_pro_seite": round(gesamt_ms / max(len(seiten), 1)),
        "zeilen": sum(len(s["items"]) for s in seiten),
        "woerter": woerter,
        "konfidenz_anzahl": len(confs),
        "konfidenz_mittel": round(statistics.fmean(confs), 4) if confs else None,
        "konfidenz_min": round(min(confs), 4) if confs else None,
        "unter_090": sum(1 for c in confs if c < 0.90),
        "tabellen": sum(1 for s in seiten for b in s["blocks"] if "rows" in b),
    }


def _analysieren(pfad: Path, backend: str, ocr_erzwingen: bool, dpi: float) -> dict[str, Any]:
    start = time.perf_counter()
    seiten: list[dict[str, Any]] = []
    if ocr_erzwingen:
        # Jede Seite als Bild rendern und dieses Bild auslesen: so arbeitet das OCR-Modell auch bei
        # digitalen PDFs, die sonst über ihre Textebene gelesen werden.
        shots = LiteParse(quiet=True, dpi=dpi).screenshot(str(pfad))
        parser = _parser(backend, None)
        with tempfile.TemporaryDirectory() as tmp:
            for shot in shots:
                png = Path(tmp) / f"seite-{shot.page_num}.png"
                png.write_bytes(shot.image_bytes)
                t = time.perf_counter()
                res = parser.parse(str(png))
                ms = (time.perf_counter() - t) * 1000
                seiten.append(_seite(res.pages[0], shot.page_num, shot.image_bytes, ms))
    else:
        t = time.perf_counter()
        res = _parser(backend, None).parse(str(pfad))
        parse_ms = (time.perf_counter() - t) * 1000
        shots = {s.page_num: s.image_bytes for s in LiteParse(quiet=True, dpi=110).screenshot(str(pfad))}
        anteil = parse_ms / max(len(res.pages), 1)
        for page in res.pages:
            seiten.append(_seite(page, page.page_num, shots.get(page.page_num, b""), anteil))
    gesamt_ms = (time.perf_counter() - start) * 1000
    ocr_ms = sum(s["ms"] for s in seiten)
    return {
        "backend": backend,
        "ocr_erzwungen": ocr_erzwingen,
        "dpi": dpi,
        "statistik": _statistik(seiten, ocr_ms) | {"inkl_rendern_ms": round(gesamt_ms)},
        "seiten": seiten,
    }


@app.get("/")
def index() -> FileResponse:
    return FileResponse(STATIC / "index.html")


@app.get("/api/health")
def health() -> dict[str, Any]:
    modell = Path.home() / ".cache/liteparse/models/ocria-nano"
    return {
        "ok": True,
        "ocria_nano_installiert": modell.exists(),
        "kerne_verfuegbar": verfuegbare_kerne(),
        "ram_grenze_mb": ram_grenze_mb(),
        "gpu": gpu_info(),
    }


def _protokollieren(eintrag: dict[str, Any]) -> None:
    try:
        PROTOKOLL.parent.mkdir(parents=True, exist_ok=True)
        with _protokoll_sperre, PROTOKOLL.open("a", encoding="utf-8") as f:
            f.write(json.dumps(eintrag, ensure_ascii=False) + "\n")
    except OSError:
        pass  # Das Protokoll ist nur eine Zugabe; die Analyse soll daran nicht scheitern.


def _protokoll_lesen(limit: int | None = None) -> list[dict[str, Any]]:
    if not PROTOKOLL.is_file():
        return []
    eintraege = []
    for zeile in PROTOKOLL.read_text(encoding="utf-8").splitlines():
        try:
            eintraege.append(json.loads(zeile))
        except json.JSONDecodeError:
            continue
    eintraege.reverse()
    return eintraege[:limit] if limit else eintraege


@app.get("/api/verlauf")
def verlauf(limit: int = 100) -> list[dict[str, Any]]:
    return _protokoll_lesen(max(1, min(limit, 1000)))


CSV_SPALTEN = [
    "zeitpunkt", "datei", "kb", "seiten", "backend", "ocr_erzwungen", "dpi", "browser_ms", "server_ms",
    "lauf_ms", "ms_pro_seite", "cpu_ms", "kerne_mittel", "kerne_spitze", "kerne_verfuegbar",
    "auslastung_mittel_prozent", "ram_spitze_mb", "ram_zuwachs_mb", "gpu_genutzt",
    "woerter", "konfidenz_mittel", "konfidenz_min", "unter_090", "tabellen",
]


@app.get("/api/verlauf.csv")
def verlauf_csv() -> Response:
    puffer = io.StringIO()
    w = csv.DictWriter(puffer, fieldnames=CSV_SPALTEN, delimiter=";", extrasaction="ignore")
    w.writeheader()
    def zelle(v: Any) -> Any:
        # Deutsches Excel: Dezimalkomma, ja/nein statt True/False
        if isinstance(v, bool):
            return "ja" if v else "nein"
        if isinstance(v, float):
            return f"{v:g}".replace(".", ",")
        return v

    for e in reversed(_protokoll_lesen()):
        w.writerow({k: zelle(v) for k, v in e.items()})
    return Response(
        "﻿" + puffer.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="ocria-messungen.csv"'},
    )


@app.post("/api/messung/{anfrage_id}/browser")
def browser_zeit(anfrage_id: str, ms: float = Form(...)) -> dict[str, bool]:
    """Trägt die im Browser gemessene Gesamtdauer (inkl. Upload und Antwort) im Protokoll nach."""
    if not PROTOKOLL.is_file():
        return {"ok": False}
    with _protokoll_sperre:
        zeilen = PROTOKOLL.read_text(encoding="utf-8").splitlines()
        geaendert = False
        for i in range(len(zeilen) - 1, max(len(zeilen) - 50, -1), -1):
            try:
                e = json.loads(zeilen[i])
            except json.JSONDecodeError:
                continue
            if e.get("anfrage_id") == anfrage_id:
                e["browser_ms"] = round(ms)
                zeilen[i] = json.dumps(e, ensure_ascii=False)
                geaendert = True
        if geaendert:
            PROTOKOLL.write_text("\n".join(zeilen) + "\n", encoding="utf-8")
    return {"ok": geaendert}


@app.get("/api/beispiele")
def beispiele() -> list[str]:
    if not SAMPLES.is_dir():
        return []
    return sorted(p.name for p in SAMPLES.iterdir() if p.suffix.lower() in ERLAUBTE_ENDUNGEN)


@app.post("/api/analysieren")
def analysieren(
    datei: UploadFile | None = File(None),
    beispiel: str | None = Form(None),
    backend: str = Form("ocria-nano"),
    ocr_erzwingen: bool = Form(False),
    dpi: float = Form(250),
) -> dict[str, Any]:
    anfrage_start = time.perf_counter()
    backends = list(BACKENDS) if backend == "beide" else [backend]
    if any(b not in BACKENDS for b in backends):
        raise HTTPException(400, f"Unbekanntes Backend: {backend}")
    if not 72 <= dpi <= 400:
        raise HTTPException(400, "DPI muss zwischen 72 und 400 liegen.")

    with tempfile.TemporaryDirectory() as tmp:
        if beispiel:
            quelle = (SAMPLES / beispiel).resolve()
            if quelle.parent != SAMPLES.resolve() or not quelle.is_file():
                raise HTTPException(404, "Beispiel nicht gefunden.")
            name, daten = quelle.name, quelle.read_bytes()
        elif datei is not None:
            name, daten = datei.filename or "upload", datei.file.read(MAX_BYTES + 1)
        else:
            raise HTTPException(400, "Bitte eine Datei hochladen oder ein Beispiel wählen.")
        if len(daten) > MAX_BYTES:
            raise HTTPException(413, "Datei größer als 25 MB.")
        endung = Path(name).suffix.lower()
        if endung not in ERLAUBTE_ENDUNGEN:
            raise HTTPException(415, f"Dateityp {endung or '(ohne Endung)'} wird nicht unterstützt.")

        pfad = Path(tmp) / f"beleg{endung}"
        pfad.write_bytes(daten)
        laeufe = []
        try:
            with _analyse_sperre:
                for b in backends:
                    with Messung() as m:
                        lauf = _analysieren(pfad, b, ocr_erzwingen, dpi)
                    lauf["ressourcen"] = m.ergebnis
                    laeufe.append(lauf)
        except Exception as exc:  # LiteParse meldet Parse-Fehler als eigene Ausnahmen
            raise HTTPException(422, f"{type(exc).__name__}: {exc}") from exc

    server_ms = round((time.perf_counter() - anfrage_start) * 1000)
    anfrage_id = f"{time.time_ns():x}"
    gpu = gpu_info()
    for lauf in laeufe:
        st, rs = lauf["statistik"], lauf["ressourcen"]
        _protokollieren(
            {
                "anfrage_id": anfrage_id,
                "zeitpunkt": datetime.now().astimezone().isoformat(timespec="seconds"),
                "datei": name,
                "kb": round(len(daten) / 1024, 1),
                "seiten": st["seiten"],
                "backend": lauf["backend"],
                "ocr_erzwungen": ocr_erzwingen,
                "dpi": dpi if ocr_erzwingen else None,
                "browser_ms": None,
                "server_ms": server_ms,
                "lauf_ms": rs["wand_ms"],
                "ms_pro_seite": st["ms_pro_seite"],
                "cpu_ms": rs["cpu_ms"],
                "kerne_mittel": rs["kerne_mittel"],
                "kerne_spitze": rs["kerne_spitze"],
                "kerne_verfuegbar": rs["kerne_verfuegbar"],
                "auslastung_mittel_prozent": rs["auslastung_mittel_prozent"],
                "ram_spitze_mb": rs["ram_spitze_mb"],
                "ram_zuwachs_mb": rs["ram_zuwachs_mb"],
                "gpu_genutzt": gpu["genutzt"],
                "woerter": st["woerter"],
                "konfidenz_mittel": st["konfidenz_mittel"],
                "konfidenz_min": st["konfidenz_min"],
                "unter_090": st["unter_090"],
                "tabellen": st["tabellen"],
            }
        )
    return {
        "anfrage_id": anfrage_id,
        "datei": name,
        "bytes": len(daten),
        "server_ms": server_ms,
        "gpu": gpu,
        "laeufe": laeufe,
    }


app.mount("/static", StaticFiles(directory=STATIC), name="static")
