"""Misst Laufzeit, CPU und Arbeitsspeicher eines Analyse-Laufs.

Gemessen wird über die cgroup des Containers (cgroup v2), damit auch Threads und Unterprozesse von LiteParse
erfasst sind. Fehlt die cgroup (z. B. lokal ohne Docker), wird auf psutil für den eigenen Prozess zurückgegriffen.
Die Werte gelten für den ganzen Container: Laufen zwei Anfragen gleichzeitig, vermischen sie sich.
"""

from __future__ import annotations

import os
import shutil
import threading
import time
from pathlib import Path
from typing import Any

import psutil

CGROUP = Path("/sys/fs/cgroup")
INTERVALL_S = 0.05


def _cpu_usec() -> int:
    try:
        for zeile in (CGROUP / "cpu.stat").read_text().splitlines():
            if zeile.startswith("usage_usec "):
                return int(zeile.split()[1])
    except OSError:
        pass
    t = psutil.Process().cpu_times()
    return int((t.user + t.system + t.children_user + t.children_system) * 1_000_000)


def _ram_bytes() -> int:
    try:
        return int((CGROUP / "memory.current").read_text())
    except (OSError, ValueError):
        return psutil.Process().memory_info().rss


def verfuegbare_kerne() -> float:
    try:
        quota, periode = (CGROUP / "cpu.max").read_text().split()
        if quota != "max":
            return round(int(quota) / int(periode), 2)
    except (OSError, ValueError):
        pass
    return float(os.cpu_count() or 1)


def ram_grenze_mb() -> float | None:
    try:
        wert = (CGROUP / "memory.max").read_text().strip()
        return None if wert == "max" else round(int(wert) / 1024 / 1024)
    except OSError:
        return None


def gpu_info() -> dict[str, Any]:
    geraete = [p for p in ("/dev/nvidia0", "/dev/dxg", "/dev/dri") if Path(p).exists()]
    return {
        "im_container": bool(geraete) or shutil.which("nvidia-smi") is not None,
        "geraete": geraete,
        "genutzt": False,
        "hinweis": "OCRia-nano-1 und Tesseract rechnen über ONNX Runtime bzw. nativ auf der CPU; eine GPU wird nicht verwendet.",
    }


class Messung:
    """Kontextmanager: tastet während des Laufs alle 50 ms CPU-Zeit und Arbeitsspeicher ab."""

    def __init__(self) -> None:
        self._stop = threading.Event()
        self._proben: list[tuple[float, float, float]] = []  # (ms seit Start, belegte Kerne, RAM in MB)
        self.ergebnis: dict[str, Any] = {}

    def _abtasten(self) -> None:
        letzte_t, letzte_cpu = self._t0, self._cpu0
        while not self._stop.wait(INTERVALL_S):
            t, cpu = time.perf_counter(), _cpu_usec()
            kerne = (cpu - letzte_cpu) / 1_000_000 / max(t - letzte_t, 1e-6)
            self._proben.append(((t - self._t0) * 1000, kerne, _ram_bytes() / 1024 / 1024))
            letzte_t, letzte_cpu = t, cpu

    def __enter__(self) -> "Messung":
        self._ram0 = _ram_bytes()
        self._cpu0 = _cpu_usec()
        self._t0 = time.perf_counter()
        self._faden = threading.Thread(target=self._abtasten, daemon=True)
        self._faden.start()
        return self

    def __exit__(self, *_: Any) -> None:
        t1, cpu1, ram1 = time.perf_counter(), _cpu_usec(), _ram_bytes()
        self._stop.set()
        self._faden.join()
        wand_s = max(t1 - self._t0, 1e-6)
        cpu_s = (cpu1 - self._cpu0) / 1_000_000
        kerne = verfuegbare_kerne()
        spitze_kerne = max((p[1] for p in self._proben), default=cpu_s / wand_s)
        ram_spitze = max([p[2] for p in self._proben] + [ram1 / 1024 / 1024])
        # Höchstens ~120 Punkte für den Verlauf in der Oberfläche
        schritt = max(1, len(self._proben) // 120)
        self.ergebnis = {
            "wand_ms": round(wand_s * 1000),
            "cpu_ms": round(cpu_s * 1000),
            "kerne_mittel": round(cpu_s / wand_s, 2),
            "kerne_spitze": round(spitze_kerne, 2),
            "kerne_verfuegbar": kerne,
            "auslastung_mittel_prozent": round(cpu_s / wand_s / kerne * 100, 1),
            "ram_start_mb": round(self._ram0 / 1024 / 1024),
            "ram_spitze_mb": round(ram_spitze),
            "ram_zuwachs_mb": round(ram_spitze - self._ram0 / 1024 / 1024),
            "ram_grenze_mb": ram_grenze_mb(),
            "verlauf": [[round(t), round(k, 2), round(r)] for t, k, r in self._proben[::schritt]],
        }
