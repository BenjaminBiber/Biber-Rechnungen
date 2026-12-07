"use strict";

const $ = (id) => document.getElementById(id);
const zustand = { datei: null, antwort: null, lauf: 0, seite: 0, ebene: "woerter", ansicht: "md", zoom: 1 };
const zahl = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 3 });
const BACKEND_NAME = { "ocria-nano": "OCRia-nano-1", tesseract: "Tesseract" };

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function konfKlasse(c) {
  if (c === null || c === undefined) return "keine";
  if (c >= 0.95) return "hoch";
  if (c >= 0.85) return "mittel";
  return "niedrig";
}

function konfText(c) {
  return c === null || c === undefined ? "Textebene (kein OCR)" : zahl.format(c);
}

/* ---------- Start: Status und Beispiele ---------- */

async function laden() {
  try {
    const h = await (await fetch("/api/health")).json();
    $("status").textContent = h.ocria_nano_installiert ? "OCRia-nano-1 bereit" : "Modell fehlt – nur Tesseract";
    $("status").className = "chip " + (h.ocria_nano_installiert ? "ok" : "warn");
    const gpu = h.gpu.im_container ? `GPU sichtbar (${h.gpu.geraete.join(", ")}), aber nicht genutzt` : "keine GPU im Container";
    $("umgebung").textContent =
      `Container: ${zahl.format(h.kerne_verfuegbar)} CPU-Kerne · RAM-Grenze ${h.ram_grenze_mb ? zahl.format(h.ram_grenze_mb) + " MB" : "keine"} · ${gpu}. ` +
      "OCRia-nano-1 rechnet nur auf der CPU.";
  } catch {
    $("status").textContent = "Server nicht erreichbar";
    $("status").className = "chip warn";
  }
  try {
    const liste = await (await fetch("/api/beispiele")).json();
    for (const name of liste) {
      const o = document.createElement("option");
      o.value = name;
      o.textContent = name;
      $("beispiel").append(o);
    }
  } catch { /* Beispiele sind optional */ }
  verlaufLaden();
}

function bereitPruefen() {
  $("los").disabled = !(zustand.datei || $("beispiel").value);
}

function dateiSetzen(f) {
  zustand.datei = f;
  $("beispiel").value = "";
  $("dropText").innerHTML = f
    ? `<strong>${esc(f.name)}</strong> · ${zahl.format(f.size / 1024)} KB · klicken zum Wechseln`
    : "<strong>Beleg hierher ziehen</strong> oder klicken · PDF oder Bild, max. 25 MB";
  bereitPruefen();
}

$("datei").addEventListener("change", (e) => dateiSetzen(e.target.files[0] || null));
$("beispiel").addEventListener("change", () => {
  if ($("beispiel").value) {
    zustand.datei = null;
    $("datei").value = "";
    $("dropText").innerHTML = "<strong>Beleg hierher ziehen</strong> oder klicken · PDF oder Bild, max. 25 MB";
  }
  bereitPruefen();
});
const drop = $("drop");
drop.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("datei").click(); } });
["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("ueber"); }));
["dragleave", "drop"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove("ueber"); }));
drop.addEventListener("drop", (e) => { const f = e.dataTransfer.files[0]; if (f) dateiSetzen(f); });
$("erzwingen").addEventListener("change", () => { $("dpi").disabled = !$("erzwingen").checked; });

/* ---------- Analyse ---------- */

function fehler(text) {
  $("fehler").textContent = text;
  $("fehler").hidden = !text;
}

$("los").addEventListener("click", async () => {
  const dpi = Number($("dpi").value);
  if (!Number.isFinite(dpi) || dpi < 72 || dpi > 400) {
    fehler("DPI muss zwischen 72 und 400 liegen.");
    return;
  }
  fehler("");
  const fd = new FormData();
  if (zustand.datei) fd.append("datei", zustand.datei);
  else fd.append("beispiel", $("beispiel").value);
  fd.append("backend", $("backend").value);
  fd.append("ocr_erzwingen", $("erzwingen").checked ? "true" : "false");
  fd.append("dpi", String(dpi));

  const knopf = $("los");
  knopf.disabled = true;
  knopf.classList.add("laeuft");
  knopf.lastChild.textContent = "Analysiere …";
  knopf.firstElementChild.textContent = "progress_activity";
  try {
    const t0 = performance.now();
    const r = await fetch("/api/analysieren", { method: "POST", body: fd });
    const daten = await r.json().catch(() => ({}));
    const browserMs = performance.now() - t0;
    if (!r.ok) throw new Error(daten.detail || `HTTP ${r.status}`);
    daten.browser_ms = browserMs;
    zustand.antwort = daten;
    zustand.lauf = 0;
    zustand.seite = 0;
    zeigen();
    const nachtrag = new FormData();
    nachtrag.append("ms", String(Math.round(browserMs)));
    fetch(`/api/messung/${encodeURIComponent(daten.anfrage_id)}/browser`, { method: "POST", body: nachtrag })
      .catch(() => {})
      .finally(() => verlaufLaden(daten.anfrage_id));
  } catch (e) {
    fehler("Analyse fehlgeschlagen: " + e.message);
  } finally {
    knopf.classList.remove("laeuft");
    knopf.lastChild.textContent = "Analysieren";
    knopf.firstElementChild.textContent = "play_arrow";
    bereitPruefen();
  }
});

/* ---------- Darstellung ---------- */

const lauf = () => zustand.antwort.laeufe[zustand.lauf];
const seite = () => lauf().seiten[zustand.seite];

function zeigen() {
  $("leer").hidden = true;
  $("ergebnis").hidden = false;
  tabsZeigen();
  seitenZeigen();
  kennzahlenZeigen();
  ressourcenZeigen();
  seiteZeigen();
}

function sekunden(ms) {
  return ms >= 1000 ? `${zahl.format(Math.round(ms / 10) / 100)} s` : `${Math.round(ms)} ms`;
}

function kurveSvg(verlauf, spitze) {
  if (!verlauf.length) return "";
  const tMax = Math.max(verlauf[verlauf.length - 1][0], 1);
  const yMax = Math.max(spitze, 1);
  const pkt = verlauf.map(([t, k]) => `${(t / tMax) * 100},${40 - (k / yMax) * 38}`);
  const flaeche = `0,40 ${pkt.join(" ")} 100,40`;
  return `<svg viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label="CPU-Kerne über die Laufzeit, Spitze ${zahl.format(spitze)}">
    <line x1="0" y1="40" x2="100" y2="40"/><polygon points="${flaeche}"/><polyline points="${pkt.join(" ")}"/></svg>`;
}

function ressourcenZeigen() {
  const a = zustand.antwort;
  const r = lauf().ressourcen;
  if (!r) { $("ressourcen").innerHTML = ""; return; }
  const gpu = a.gpu && a.gpu.genutzt ? "genutzt" : "nicht genutzt";
  const ramText = r.ram_grenze_mb ? `von ${zahl.format(r.ram_grenze_mb)} MB Grenze` : "";
  $("ressourcen").innerHTML =
    kz("Anfrage im Browser", sekunden(a.browser_ms), `Server ${sekunden(a.server_ms)} · inkl. Upload`) +
    kz("Dieser Lauf", sekunden(r.wand_ms), `CPU-Zeit ${sekunden(r.cpu_ms)}`) +
    kz("Ø CPU", `${zahl.format(r.kerne_mittel)} Kerne`, `${zahl.format(r.auslastung_mittel_prozent)} % von ${zahl.format(r.kerne_verfuegbar)} Kernen`) +
    kz("Spitze CPU", `${zahl.format(r.kerne_spitze)} Kerne`, `${zahl.format(Math.round((r.kerne_spitze / r.kerne_verfuegbar) * 1000) / 10)} % Auslastung`) +
    kz("RAM-Spitze", `${zahl.format(r.ram_spitze_mb)} MB`, `+${zahl.format(r.ram_zuwachs_mb)} MB im Lauf ${ramText}`) +
    kz("GPU", gpu, "Modell rechnet auf CPU") +
    `<div class="kz kurve"><p>CPU-Kerne über die Laufzeit (alle 50 ms)</p>${kurveSvg(r.verlauf, r.kerne_spitze)}</div>`;
}

async function verlaufLaden(neueId) {
  let liste;
  try {
    liste = await (await fetch("/api/verlauf?limit=50")).json();
  } catch {
    $("verlauf").innerHTML = `<p class="hinweis">Protokoll nicht erreichbar.</p>`;
    return;
  }
  if (!liste.length) {
    $("verlauf").innerHTML = `<p class="hinweis">Noch keine Messungen. Jede Analyse wird hier und in messungen/messungen.jsonl festgehalten.</p>`;
    return;
  }
  const n = (v, suf = "") => (v === null || v === undefined ? "–" : zahl.format(v) + suf);
  const zeilen = liste.map((e) => `<tr class="${e.anfrage_id === neueId ? "neu" : ""}">
      <td>${esc(new Date(e.zeitpunkt).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "medium" }))}</td>
      <td class="datei" title="${esc(e.datei)}">${esc(e.datei)}</td>
      <td>${esc(BACKEND_NAME[e.backend] || e.backend)}</td>
      <td>${e.ocr_erzwungen ? `Bild ${e.dpi} dpi` : "auto"}</td>
      <td class="r">${e.seiten}</td>
      <td class="r">${e.browser_ms == null ? "–" : sekunden(e.browser_ms)}</td>
      <td class="r">${sekunden(e.lauf_ms)}</td>
      <td class="r">${sekunden(e.ms_pro_seite)}</td>
      <td class="r">${sekunden(e.cpu_ms)}</td>
      <td class="r">${n(e.kerne_mittel)} / ${n(e.kerne_spitze)}</td>
      <td class="r">${n(e.ram_spitze_mb, " MB")}</td>
      <td>${e.gpu_genutzt ? "ja" : "nein"}</td>
      <td class="r">${n(e.konfidenz_mittel)}</td>
      <td class="r">${n(e.unter_090)}</td>
    </tr>`).join("");
  $("verlauf").innerHTML = `<table>
    <thead><tr><th>Zeit</th><th>Datei</th><th>Backend</th><th>Modus</th><th class="r">Seiten</th><th class="r">Browser</th>
    <th class="r">Lauf</th><th class="r">pro Seite</th><th class="r">CPU-Zeit</th><th class="r">Kerne Ø / Spitze</th>
    <th class="r">RAM-Spitze</th><th>GPU</th><th class="r">Ø Konf.</th><th class="r">&lt; 0,90</th></tr></thead>
    <tbody>${zeilen}</tbody></table>`;
}
$("verlaufNeu").addEventListener("click", () => verlaufLaden());

function tabsZeigen() {
  const laeufe = zustand.antwort.laeufe;
  $("laufTabs").innerHTML = laeufe
    .map((l, i) => `<button type="button" role="tab" data-lauf="${i}" class="${i === zustand.lauf ? "aktiv" : ""}">${esc(BACKEND_NAME[l.backend] || l.backend)}${l.ocr_erzwungen ? ` · Bild ${l.dpi} dpi` : " · Textebene/auto"}</button>`)
    .join("");
}
$("laufTabs").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-lauf]");
  if (!b) return;
  zustand.lauf = Number(b.dataset.lauf);
  zustand.seite = Math.min(zustand.seite, lauf().seiten.length - 1);
  zeigen();
});

function seitenZeigen() {
  const n = lauf().seiten.length;
  $("seiten").innerHTML = n > 1
    ? lauf().seiten.map((s, i) => `<button type="button" data-seite="${i}" class="${i === zustand.seite ? "aktiv" : ""}">${s.page}</button>`).join("")
    : "";
}
$("seiten").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-seite]");
  if (!b) return;
  zustand.seite = Number(b.dataset.seite);
  seitenZeigen();
  seiteZeigen();
});

function kz(label, wert, sub = "") {
  return `<div class="kz"><p>${esc(label)}</p><strong>${wert}</strong>${sub ? `<small>${sub}</small>` : ""}</div>`;
}

function kennzahlenZeigen() {
  const s = lauf().statistik;
  const konf = s.konfidenz_anzahl
    ? kz("Ø Konfidenz", zahl.format(s.konfidenz_mittel), `min. ${zahl.format(s.konfidenz_min)}`) +
      kz("Zeilen < 0,90", String(s.unter_090), `von ${s.konfidenz_anzahl}`)
    : kz("Konfidenz", "–", "Textebene, kein OCR");
  let html =
    kz("Zeit pro Seite", `${zahl.format(s.ms_pro_seite)} ms`, `${s.seiten} Seite${s.seiten === 1 ? "" : "n"}`) +
    kz("Gesamt inkl. Rendern", `${zahl.format(s.inkl_rendern_ms / 1000)} s`) +
    konf +
    kz("Wörter", String(s.woerter), `${s.zeilen} Zeilen`) +
    kz("Tabellen erkannt", String(s.tabellen));
  const alle = zustand.antwort.laeufe;
  if (alle.length > 1) {
    const teile = alle.map((l) => {
      const st = l.statistik;
      const k = st.konfidenz_anzahl ? `Ø ${zahl.format(st.konfidenz_mittel)}, ${st.unter_090} Zeilen < 0,90` : "ohne Konfidenz";
      return `<div><strong>${esc(BACKEND_NAME[l.backend])}</strong>${zahl.format(st.ms_pro_seite)} ms/Seite · ${st.woerter} Wörter · ${k} · ${st.tabellen} Tabellen</div>`;
    });
    html += `<div class="kz vergleich"><p>Vergleich</p>${teile.join("")}</div>`;
  }
  $("kennzahlen").innerHTML = html;
}

function seiteZeigen() {
  const s = seite();
  const img = $("seitenbild");
  img.src = s.image ? "data:image/png;base64," + s.image : "";
  $("blatt").style.width = `${zustand.zoom * 100}%`;
  overlayZeichnen();
  ausgabeZeigen();
}

function overlayZeichnen() {
  const s = seite();
  const svg = $("overlay");
  svg.setAttribute("viewBox", `0 0 ${s.width} ${s.height}`);
  const teile = [];
  if (zustand.ebene === "woerter" || zustand.ebene === "zeilen") {
    s.items.forEach((it, i) => {
      const kl = konfKlasse(it.confidence);
      const boxen = zustand.ebene === "woerter" && it.words.length ? it.words : [it];
      for (const b of boxen) {
        teile.push(`<rect class="${kl}" data-i="${i}" data-t="${esc(b.text)}" x="${b.x}" y="${b.y}" width="${Math.max(b.w, 0.5)}" height="${Math.max(b.h, 0.5)}" rx="0.6"/>`);
      }
    });
  } else if (zustand.ebene === "bloecke") {
    s.blocks.forEach((b, i) => {
      if (!b.bbox) return;
      teile.push(`<rect class="block" data-b="${i}" x="${b.bbox.x}" y="${b.bbox.y}" width="${b.bbox.w}" height="${b.bbox.h}" rx="1"/>`);
      teile.push(`<text x="${b.bbox.x + 1}" y="${Math.max(b.bbox.y - 1.5, 6)}">${esc(b.kind)}</text>`);
    });
  }
  svg.innerHTML = teile.join("");
}

const tooltip = $("tooltip");
$("overlay").addEventListener("mousemove", (e) => {
  const r = e.target.closest("rect");
  if (!r) { tooltip.hidden = true; return; }
  const s = seite();
  let html;
  if (r.dataset.b !== undefined) {
    const b = s.blocks[Number(r.dataset.b)];
    html = `<b>${esc(b.kind)}</b>${b.text ? "\n" + esc(b.text.slice(0, 200)) : ""}${b.rows ? `\n${b.rows.length} Zeilen` : ""}`;
  } else {
    const it = s.items[Number(r.dataset.i)];
    const wort = r.dataset.t && r.dataset.t !== it.text ? `Wort: <b>${esc(r.dataset.t)}</b>\n` : "";
    html = `${wort}Zeile: <b>${esc(it.text)}</b>\nKonfidenz: ${konfText(it.confidence)}`;
  }
  tooltip.innerHTML = html;
  tooltip.hidden = false;
  const rahmen = $("betrachter").getBoundingClientRect();
  tooltip.style.left = `${e.clientX - rahmen.left + $("betrachter").scrollLeft + 14}px`;
  tooltip.style.top = `${e.clientY - rahmen.top + $("betrachter").scrollTop + 14}px`;
});
$("overlay").addEventListener("mouseleave", () => { tooltip.hidden = true; });

function gruppeAktiv(container, button) {
  container.querySelectorAll("button").forEach((b) => b.classList.toggle("aktiv", b === button));
}

document.querySelector("[aria-label=Ebene]").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-ebene]");
  if (!b) return;
  zustand.ebene = b.dataset.ebene;
  gruppeAktiv(e.currentTarget, b);
  overlayZeichnen();
});
document.querySelector("[aria-label=Zoom]").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-zoom]");
  if (!b) return;
  zustand.zoom = Number(b.dataset.zoom);
  gruppeAktiv(e.currentTarget, b);
  $("blatt").style.width = `${zustand.zoom * 100}%`;
});
document.querySelector("[aria-label=Ausgabe]").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-ansicht]");
  if (!b) return;
  zustand.ansicht = b.dataset.ansicht;
  gruppeAktiv(e.currentTarget, b);
  ausgabeZeigen();
});

function markdownHtml(md) {
  if (window.marked && window.DOMPurify) {
    return `<div class="md">${DOMPurify.sanitize(marked.parse(md))}</div>`;
  }
  return `<p class="hinweis">Markdown-Renderer nicht geladen (offline?) – Quelltext:</p><pre>${esc(md)}</pre>`;
}

function tabellenHtml(s) {
  const tabellen = s.blocks.filter((b) => b.rows);
  if (!tabellen.length) return `<p class="hinweis">Auf dieser Seite wurde keine Tabelle erkannt.</p>`;
  return tabellen
    .map((t, i) => {
      const kopf = t.header && t.header.length ? `<tr>${t.header.map((c) => `<th>${esc(c)}</th>`).join("")}</tr>` : "";
      const zeilen = t.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("");
      return `<div class="tabelle"><h3>Tabelle ${i + 1} · ${esc(t.kind)} · ${t.rows.length} Zeilen</h3><table>${kopf}${zeilen}</table></div>`;
    })
    .join("");
}

function zeilenHtml(s) {
  const sortiert = s.items.map((it, i) => ({ it, i })).sort((a, b) => (a.it.confidence ?? 2) - (b.it.confidence ?? 2));
  const farbe = { hoch: "var(--k-hoch)", mittel: "var(--k-mittel)", niedrig: "var(--k-niedrig)", keine: "var(--k-keine)" };
  const zeilen = sortiert
    .map(({ it, i }) => `<tr data-i="${i}"><td class="zahl"><span class="punkt" style="background:${farbe[konfKlasse(it.confidence)]}"></span>${it.confidence == null ? "–" : zahl.format(it.confidence)}</td><td>${esc(it.text)}</td><td class="zahl">${it.words.length}</td></tr>`)
    .join("");
  return `<p class="hinweis">Sortiert nach Konfidenz, unsicherste zuerst. Klick markiert die Zeile im Beleg.</p>
    <table class="zeilen-liste"><thead><tr><th>Konfidenz</th><th>Text</th><th>Wörter</th></tr></thead><tbody>${zeilen}</tbody></table>`;
}

function ausgabeZeigen() {
  const s = seite();
  const el = $("ausgabe");
  switch (zustand.ansicht) {
    case "md": el.innerHTML = markdownHtml(s.markdown); break;
    case "mdq": el.innerHTML = `<pre>${esc(s.markdown)}</pre>`; break;
    case "text": el.innerHTML = `<pre>${esc(s.text)}</pre>`; break;
    case "tabellen": el.innerHTML = tabellenHtml(s); break;
    case "zeilen": el.innerHTML = zeilenHtml(s); break;
    case "json": {
      const { image, ...ohneBild } = s;
      el.innerHTML = `<p class="hinweis">Seite ${s.page} ohne Bilddaten.</p><pre>${esc(JSON.stringify(ohneBild, null, 2))}</pre>`;
      break;
    }
  }
}

$("ausgabe").addEventListener("click", (e) => {
  const tr = e.target.closest("tr[data-i]");
  if (!tr) return;
  if (zustand.ebene !== "zeilen" && zustand.ebene !== "woerter") {
    zustand.ebene = "zeilen";
    gruppeAktiv(document.querySelector("[aria-label=Ebene]"), document.querySelector("[data-ebene=zeilen]"));
    overlayZeichnen();
  }
  const rects = [...$("overlay").querySelectorAll(`rect[data-i="${tr.dataset.i}"]`)];
  $("overlay").querySelectorAll("rect.markiert").forEach((r) => r.classList.remove("markiert"));
  rects.forEach((r) => r.classList.add("markiert"));
  if (rects[0]) rects[0].scrollIntoView({ block: "center", inline: "center", behavior: "smooth" });
});

laden();
