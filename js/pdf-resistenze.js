// ============================================================
//  PDF RESISTENZE AVVOLGIMENTI FUORI CASSA
//  (modulo a parte: i helper sono gli stessi di pdf.js)
// ============================================================
import { fmtDate, fmtDT } from "./ui.js";
import { listAllegati, audit } from "./store.js";
import { trimSignature } from "./widgets.js";
import { calcVerifica, fmtOhm, fmtW, fmtA, fmtPct } from "./resistenze-calc.js";

let lib = null;
const load = async () => (lib = lib || (await import("../vendor/jspdf.js")));
const RED = [220, 38, 38], DARK = [39, 39, 42], GREEN = [22, 163, 74];

function header(doc, titolo, sotto, logo) {
  const w = doc.internal.pageSize.getWidth();
  if (logo) {
    try { doc.addImage(logo, "PNG", 14, 8.5, 21, 21); } catch (e) { }
    doc.setFont("helvetica", "bold"); doc.setFontSize(15); doc.text("MACE SERVICE", 38, 18);
    doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(110);
    doc.text("Sistema Gestione Qualità — Casandrino (NA)", 38, 23);
  } else {
    doc.setFillColor(...RED); doc.rect(14, 12, 3, 16, "F");
    doc.setFont("helvetica", "bold"); doc.setFontSize(15); doc.text("MACE POWER S.r.l.", 20, 18);
    doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(110);
    doc.text("Sistema Gestione Qualità — Casandrino (NA)", 20, 23);
  }
  doc.setTextColor(0); doc.setFont("helvetica", "bold"); doc.setFontSize(12);
  doc.text(titolo, w - 14, 18, { align: "right" });
  doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.text(sotto || "", w - 14, 24, { align: "right" });
  doc.setDrawColor(200); doc.line(14, 31, w - 14, 31);
  return 37;
}
function footer(doc, ref) {
  const n = doc.getNumberOfPages(), w = doc.internal.pageSize.getWidth(), h = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i); doc.setFontSize(7); doc.setTextColor(130);
    doc.text(`${ref} · generato il ${fmtDT(new Date())}`, 14, h - 8);
    doc.text(`Pag. ${i}/${n}`, w - 14, h - 8, { align: "right" });
  }
}
function kv(doc, y, pairs, { autoTable }, pad = 2) {
  autoTable(doc, {
    startY: y, theme: "grid", styles: { fontSize: pad < 2 ? 8 : 8.5, cellPadding: pad, valign: "top" },
    columnStyles: { 0: { fontStyle: "bold", fillColor: [244, 244, 245], cellWidth: 38 }, 2: { fontStyle: "bold", fillColor: [244, 244, 245], cellWidth: 38 } },
    body: pairs.reduce((rows, p, i) => { if (i % 2 === 0) rows.push([p[0], p[1] || "—"]); else rows[rows.length - 1].push(p[0], p[1] || "—"); return rows; }, [])
      .map((r) => (r.length === 2 ? [r[0], { content: r[1], colSpan: 3 }] : r)),
  });
  return doc.lastAutoTable.finalY + 5;
}
function ensure(doc, y, need) {
  if (y + need > doc.internal.pageSize.getHeight() - 16) { doc.addPage(); return 18; }
  return y;
}
// Riquadro firma 58×24 mm: la firma viene ritagliata e inserita SENZA deformarla (proporzioni originali, centrata)
async function firma(doc, y, label, f, x = 14) {
  const BW = 58, BH = 24;
  doc.setFontSize(8); doc.setFont("helvetica", "bold"); doc.text(label, x, y);
  doc.setFont("helvetica", "normal");
  doc.setDrawColor(200); doc.rect(x, y + 2, BW, BH);
  if (f && f.signature_data) {
    try {
      const t = (await trimSignature(f.signature_data)) || { data: f.signature_data, ...doc.getImageProperties(f.signature_data) };
      const iw = t.w || t.width, ih = t.h || t.height;
      const k = Math.min((BW - 3) / iw, (BH - 3) / ih);
      const w = iw * k, h = ih * k;
      doc.addImage(t.data, "PNG", x + (BW - w) / 2, y + 2 + (BH - h) / 2, w, h, undefined, "FAST");
    } catch (e) { }
  }
  doc.setFontSize(7); doc.setTextColor(100);
  doc.text(f ? `${f.firmatario || ""} ${f.data ? "· " + fmtDT(f.data) : ""}` : "Non firmato", x, y + 30);
  doc.setTextColor(0);
}
async function photos(doc, y, parentId) {
  let att = [];
  try { att = (await listAllegati(parentId)).filter((a) => (a.type || "").startsWith("image/")); } catch (e) { }
  if (!att.length) return y;
  y = ensure(doc, y, 20); doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.text("Allegati fotografici", 14, y); y += 4;
  let x = 14;
  for (const a of att) {
    const img = await new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = a.data; });
    if (!img) continue;
    const wMax = 58, h = Math.min(60, (img.height / img.width) * wMax), w = (img.width / img.height) * h;
    if (x + w > doc.internal.pageSize.getWidth() - 14) { x = 14; y += 64; }
    y = ensure(doc, y, h + 4);
    doc.addImage(a.data, "JPEG", x, y, w, h); x += w + 4;
  }
  return y + 66;
}
function save(doc, name) {
  const url = doc.output("bloburl");
  const w = window.open(url, "_blank");
  if (!w) doc.save(name);
}

function bar(doc, y, text, right) {
  const w = doc.internal.pageSize.getWidth();
  y = ensure(doc, y, 14);
  doc.setFillColor(...DARK); doc.rect(14, y, w - 28, 8, "F");
  doc.setTextColor(255); doc.setFont("helvetica", "bold"); doc.setFontSize(9.5); doc.text(text, 17, y + 5.5);
  if (right) { doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.text(right, w - 17, y + 5.5, { align: "right" }); }
  doc.setTextColor(0);
  return y + 11;
}

// ================= RESISTENZE AVVOLGIMENTI FUORI CASSA =================
// Helvetica dei PDF non ha Ω e ≤: li scrivo per esteso
const pdfTxt = (s) => String(s ?? "").replace(/Ω/g, "Ohm").replace(/≤/g, "<=").replace(/µ/g, "u").replace(/²/g, "^2").replace(/√/g, "rad");
export async function pdfResistenze(r) {
  const L = await load(); const doc = new L.jsPDF({ unit: "mm", format: "a4" });
  const V = calcVerifica(r), P = V.P, S = V.S;
  const esitoTxt = { conforme: "CONFORME", non_conforme: "NON CONFORME", nd: "SENZA SPECIFICA" }[V.esito];
  let y = header(doc, "CONTROLLO RESISTENZE AVVOLGIMENTI", `Fuori cassa · ${r.codice_progetto || ""}`);
  L.autoTable(doc, { startY: y, theme: "grid", styles: { fontSize: 9.5, cellPadding: 2.4, halign: "center", fontStyle: "bold" },
    head: [["Esito", "Perdite misurate a 75 °C", "Perdite di specifica", "Scostamento (Pmax)"]], headStyles: { fillColor: [244, 244, 245], textColor: 60, fontSize: 7.5, halign: "center" },
    body: [[esitoTxt, fmtW(V.mTot), fmtW(V.sTot), fmtPct(V.pmax)]],
    didParseCell: (d) => { if (d.section !== "body") return;
      if (d.column.index === 0) d.cell.styles.textColor = V.esito === "conforme" ? GREEN : V.esito === "non_conforme" ? RED : [90, 90, 90];
      if (d.column.index === 3 && V.pmax !== null) d.cell.styles.textColor = V.pmax <= V.toll.p_tot ? GREEN : RED; } });
  y = doc.lastAutoTable.finalY + 5;
  y = kv(doc, y, [["Codice progetto", r.codice_progetto], ["Matricola", r.matricola], ["Potenza nominale", r.potenza_kva ? r.potenza_kva + " kVA" : ""], ["Data misura", fmtDate(r.data)],
    ["Commessa", r.commessa], ["Eseguito da", r.eseguito_da], ["Strumento", r.strumento], ["Note", r.note]], L);
  const w = (x) => x || {};
  const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : "—");
  const unit = { ohm: "Ohm", mohm: "mOhm", uohm: "uOhm" };
  const lett = (x) => { const l = [x.r1, x.r2, x.r3].filter((v) => v !== "" && v !== undefined && v !== null); return l.length ? l.join(" / ") + " " + unit[x.unita || "ohm"] : ""; };
  L.autoTable(doc, { startY: y, theme: "grid", styles: { fontSize: 8.5, cellPadding: 1.8 }, headStyles: { fillColor: DARK, fontSize: 8.5 },
    columnStyles: { 0: { fontStyle: "bold", fillColor: [244, 244, 245], cellWidth: 62 }, 1: { halign: "right" }, 2: { halign: "right" } },
    head: [["Avvolgimento", "Secondario (BT)", "Primario (AT)"]],
    body: [
      ["Collegamento", cap(w(r.sec).collegamento), cap(w(r.pri).collegamento)],
      ["Conduttore (K)", cap(w(r.sec).materiale), cap(w(r.pri).materiale)],
      ["Letture per fase", lett(w(r.sec)) || "—", lett(w(r.pri)) || "—"],
      ["Temperatura avvolgimento", w(r.sec).temp ? w(r.sec).temp + " °C" : "—", w(r.pri).temp ? w(r.pri).temp + " °C" : "—"],
      ["R media misurata", fmtOhm(S.rMedia), fmtOhm(P.rMedia)],
      ["Squilibrio letture", fmtPct(S.squilibrio, false), fmtPct(P.squilibrio, false)],
      ["Resistenza a 75 °C", fmtOhm(S.r75), fmtOhm(P.r75)],
      ["Tensione nominale ai morsetti", w(r.sec).tensione ? w(r.sec).tensione + " V" : "—", w(r.pri).tensione ? w(r.pri).tensione + " V" : "—"],
      ["Corrente di fase", fmtA(S.iFase), fmtA(P.iFase)],
      ["Perdite monofase a 75 °C", fmtW(S.pMono), fmtW(P.pMono)],
      ["Perdite trifase a 75 °C", fmtW(S.pTot), fmtW(P.pTot)],
    ].map((row) => row.map(pdfTxt)),
    didParseCell: (d) => { if (d.section === "body" && (d.row.index === 6 || d.row.index === 10) && d.column.index > 0) d.cell.styles.fontStyle = "bold"; } });
  y = doc.lastAutoTable.finalY + 5;
  y = bar(doc, y, "VERIFICA RISPETTO ALLA SPECIFICA");
  L.autoTable(doc, { startY: y, theme: "grid", styles: { fontSize: 8.5, cellPadding: 1.8 }, headStyles: { fillColor: DARK, fontSize: 8.5 },
    columnStyles: { 1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right", fontStyle: "bold" }, 4: { halign: "center" }, 5: { halign: "center", fontStyle: "bold" } },
    head: [["Grandezza", "Specifica", "Misurato a 75 °C", "Scostamento", "Tolleranza", "Esito"]],
    body: V.righe.map((x) => [x.label, x.key.startsWith("r") ? fmtOhm(x.spec) : fmtW(x.spec), x.key.startsWith("r") ? fmtOhm(x.mis) : fmtW(x.mis), fmtPct(x.dev),
      (x.mode === "abs" ? "±" : "max +") + x.toll + " %", x.esito ? x.esito.toUpperCase() : "—"].map(pdfTxt)),
    didParseCell: (d) => { if (d.section !== "body") return; const e = V.righe[d.row.index].esito;
      if ((d.column.index === 5 || d.column.index === 3) && e) d.cell.styles.textColor = e === "ok" ? GREEN : RED;
      if (V.righe[d.row.index].key === "p_tot") d.cell.styles.fillColor = [244, 244, 245]; } });
  y = doc.lastAutoTable.finalY + 4;
  doc.setFontSize(7); doc.setTextColor(110);
  doc.text(pdfTxt("R75 = R · (K + 75) / (K + T), K = 235 rame / 225 alluminio · If = S/(√3·V) stella, S/(3·V) triangolo · perdite trifase = 3 · R75 · If²"), 14, y); doc.setTextColor(0); y += 6;
  const dm = r.dim || {}, has = Object.values(dm).some(Boolean), mm = (v) => (v ? v + " mm" : "");
  if (has) {
    y = bar(doc, ensure(doc, y, 30), "DATI AVVOLGIMENTO BT / AT");
    y = kv(doc, y, [["BT dim. interne X × Y", dm.bt_int_x || dm.bt_int_y ? `${dm.bt_int_x || "—"} × ${dm.bt_int_y || "—"} mm` : ""], ["BT dim. esterne X × Y", dm.bt_est_x || dm.bt_est_y ? `${dm.bt_est_x || "—"} × ${dm.bt_est_y || "—"} mm` : ""],
      ["Radiale BT", mm(dm.bt_radiale)], ["Radiale AT esterno", mm(dm.at_radiale)], ["Diametro esterno AT", mm(dm.at_diam_est)],
      ["Conduttore larg. × spess.", dm.cond_larghezza || dm.cond_spessore ? `${dm.cond_larghezza || "—"} × ${dm.cond_spessore || "—"} mm` : ""]], L);
  }
  y = ensure(doc, y, 31); await firma(doc, y, "Firma operatore", r.firma); y += 36;
  await photos(doc, y, r.id);
  footer(doc, `Resistenze fuori cassa · ${r.codice_progetto || ""}${r.matricola ? " · matr. " + r.matricola : ""}`);
  audit("pdf_download", "resistenze", r.id, r.codice_progetto);
  save(doc, `Resistenze_${(r.codice_progetto || "").replace(/\W+/g, "-")}_${r.data || ""}.pdf`);
}
export async function pdfRegistroResistenze(rows, filtri) {
  const L = await load(); const doc = new L.jsPDF({ unit: "mm", format: "a4", orientation: "landscape" });
  let y = header(doc, "REGISTRO RESISTENZE FUORI CASSA", `${rows.length} misure · ${filtri || ""}`);
  const V = rows.map((x) => calcVerifica(x));
  L.autoTable(doc, { startY: y, theme: "striped", styles: { fontSize: 8, cellPadding: 1.7 }, headStyles: { fillColor: RED, fontSize: 8 },
    head: [["Data", "Codice progetto", "Matricola", "kVA", "Eseguito da", "R BT 75 °C", "R AT 75 °C", "Perdite BT", "Perdite AT", "Perdite tot.", "Perdite spec.", "Pmax", "Esito"]],
    body: rows.map((x, i) => { const v = V[i]; return [fmtDate(x.data), x.codice_progetto || "", x.matricola || "", x.potenza_kva || "", x.eseguito_da || "", fmtOhm(v.S.r75), fmtOhm(v.P.r75),
      fmtW(v.S.pTot), fmtW(v.P.pTot), fmtW(v.mTot), fmtW(v.sTot), fmtPct(v.pmax), { conforme: "Conforme", non_conforme: "NON CONFORME", nd: "n.d." }[v.esito]].map(pdfTxt); }),
    columnStyles: { 1: { fontStyle: "bold" }, 11: { fontStyle: "bold", halign: "right" }, 5: { halign: "right" }, 6: { halign: "right" }, 9: { halign: "right" }, 10: { halign: "right" } },
    didParseCell: (d) => { if (d.section !== "body") return; const v = V[d.row.index];
      if (d.column.index === 12) d.cell.styles.textColor = v.esito === "conforme" ? GREEN : v.esito === "non_conforme" ? RED : [110, 110, 110];
      if (d.column.index === 11 && v.pmax !== null) d.cell.styles.textColor = v.pmax <= v.toll.p_tot ? GREEN : RED; } });
  footer(doc, "Registro resistenze avvolgimenti fuori cassa");
  audit("pdf_download", "resistenze", "", "registro resistenze PDF");
  save(doc, `Registro_Resistenze_${new Date().toISOString().slice(0, 10)}.pdf`);
}
