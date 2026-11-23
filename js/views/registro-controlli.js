import { html, useState, Icon, Badge, PageHeader, Card, Spinner, Empty, toast, confirmDialog, fmtDate, norm, calcEsito, download, csv, go } from "../ui.js";
import { isAdmin, remove } from "../store.js";
import { useCollections, byDateDesc } from "./common.js";
import { GuestRowActions } from "../guest.js";
import { pdfControllo } from "../pdf.js";
import { ddtKey, riassunto, gruppoLabel, assegnaGruppo, GruppoModal, GruppoEditModal } from "../gruppi.js";

const RAGGR = [["", "Elenco semplice"], ["gruppo", "Raggruppa per progetto (gruppi)"], ["ddt", "Raggruppa per DDT + fornitore"]];
const getR = () => { try { return localStorage.getItem("qc-raggr") || ""; } catch (e) { return ""; } };

export function RegistroControlli() {
  const [d, reload] = useCollections(["controlli", "gruppi_controlli", "nc"]);
  const [q, setQ] = useState("");
  const [perc, setPerc] = useState("");
  const [conf, setConf] = useState("");
  const [stato, setStato] = useState("");
  const [anno, setAnno] = useState("");
  const [raggr, setRaggrS] = useState(getR());
  const [n, setN] = useState(50);
  const [sel, setSel] = useState([]);
  const [aperti, setAperti] = useState({});
  const [modal, setModal] = useState(null);   // { ids } per raggruppare
  const [edit, setEdit] = useState(null);     // gruppo da modificare
  const admin = isAdmin();
  if (!d) return html`<${Spinner} />`;
  const setRaggr = (v) => { try { localStorage.setItem("qc-raggr", v); } catch (e) { } setRaggrS(v); setN(50); };
  const C = d.controlli, G = d.gruppi_controlli;
  const gById = Object.fromEntries(G.map((g) => [g.id, g]));
  const ncById = Object.fromEntries(d.nc.map((x) => [x.id, x]));
  const anni = [...new Set(C.map((c) => (c.data || "").slice(0, 4)).filter(Boolean))].sort().reverse();
  const nq = norm(q);
  const rows = C.filter((c) => (!perc || c.percorso === perc) && (!conf || c.conformita_generale === conf) && (!stato || c.stato === stato)
    && (!anno || (c.data || "").startsWith(anno))
    && (!nq || norm([c.fornitore, c.codice_commessa, c.codice_progetto, c.ddt, c.tipo, c.sottotipo, c.note, c.descrizione_materiale, c.dati_legacy && c.dati_legacy.dettaglio_materiale, c.compilatore,
      gById[c.gruppo_id] && gById[c.gruppo_id].nome, ...(c.nc_collegate || []).map((id) => ncById[id] && ncById[id].numero_report)].join(" ")).includes(nq)))
    .sort(byDateDesc);

  // ---- raggruppamento ----
  let blocchi = null;
  if (raggr) {
    const m = new Map();
    rows.forEach((c) => {
      const k = raggr === "gruppo" ? (gById[c.gruppo_id] ? c.gruppo_id : "_") : (ddtKey(c) || "_");
      if (!m.has(k)) m.set(k, []); m.get(k).push(c);
    });
    blocchi = [...m.entries()].map(([k, list]) => ({ k, list, g: raggr === "gruppo" ? gById[k] : null, last: list[0].data || "" }))
      .sort((a, b) => (a.k === "_") - (b.k === "_") || b.last.localeCompare(a.last));
  }

  const del = async (c) => {
    if (!(await confirmDialog("Eliminare il controllo?", `${c.tipo} · ${c.fornitore} · ${fmtDate(c.data)}`))) return;
    try { await remove("controlli", c.id, `${c.tipo} ${c.fornitore}`); toast.ok("Controllo eliminato"); } catch (e) { toast.err("Eliminazione non riuscita"); }
  };
  const togliDalGruppo = async (ids) => {
    if (!(await confirmDialog("Togliere dal gruppo?", `${ids.length} controlli torneranno "senza gruppo".`, "Togli"))) return;
    await assegnaGruppo(ids, "", "tolto dal gruppo"); setSel([]); toast.ok("Fatto"); reload();
  };
  const esporta = () => download(`registro_controlli_${new Date().toISOString().slice(0, 10)}.csv`, csv([
    ["Data", "Percorso", "Tipo", "Sottotipo/Materiale", "Fornitore", "DDT", "Commessa", "Progetto", "Gruppo", "Descrizione", "Quote PASS", "Quote FAIL", "Conformità", "Stato", "NC collegate", "Compilatore", "Note"],
    ...rows.map((c) => { const qq = c.controlli_dimensionali || []; return [c.data, c.percorso, c.tipo, c.sottotipo, c.fornitore, c.ddt, c.codice_commessa, c.codice_progetto,
      gById[c.gruppo_id] ? gById[c.gruppo_id].nome : "",
      c.descrizione_materiale || (c.dati_legacy && c.dati_legacy.dettaglio_materiale) || "", qq.filter((x) => calcEsito(x) === "PASS").length, qq.filter((x) => calcEsito(x) === "FAIL").length,
      c.conformita_generale, c.stato, (c.nc_collegate || []).map((id) => ncById[id] ? ncById[id].numero_report : "").filter(Boolean).join(", "), c.compilatore, c.note]; })]), "text/csv");

  const tog = (id) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const cols = admin ? 9 : 8;
  const riga = (c, inBlocco) => { const qq = c.controlli_dimensionali || []; const f = qq.filter((x) => calcEsito(x) === "FAIL").length; const p = qq.filter((x) => calcEsito(x) === "PASS").length;
    const g = gById[c.gruppo_id]; const ncs = (c.nc_collegate || []).map((id) => ncById[id]).filter(Boolean);
    return html`<tr key=${c.id} class=${(inBlocco ? "in-grp" : "") + (sel.includes(c.id) ? " row-sel" : "")} onClick=${() => go("/controllo/" + c.id)}>
      ${admin && html`<td class="cb" onClick=${(e) => { e.stopPropagation(); tog(c.id); }}><input type="checkbox" checked=${sel.includes(c.id)} /></td>`}
      <td class="mono">${fmtDate(c.data)}</td>
      <td><b>${c.percorso === "carpenteria" ? "Carpenteria" : "Produzione"}</b> · ${c.tipo || "—"}
        ${(c.descrizione_materiale || (c.dati_legacy && c.dati_legacy.dettaglio_materiale)) && html`<small class="muted block">${c.descrizione_materiale || c.dati_legacy.dettaglio_materiale}</small>`}
        ${g && raggr !== "gruppo" && html`<span class="tag grp-tag" title="Gruppo / progetto"><${Icon} n="layers" s=${11} /> ${g.nome}</span>`}</td>
      <td>${c.fornitore || "—"}</td><td class="mono small">${c.ddt || "—"}</td><td class="mono small">${c.codice_commessa || c.codice_progetto || "—"}</td>
      <td class="small">${qq.length ? html`<span class="t-green">${p}✓</span>${f ? html` <span class="t-red">${f}✗</span>` : ""}` : html`<span class="muted">—</span>`}</td>
      <td><${Badge} v=${c.conformita_generale} />${c.stato === "bozza" && html` <${Badge} v="bozza" />`}
        ${ncs.map((x) => html` <a class="tag nc-tag" href=${"#/nc/" + x.id} onClick=${(e) => e.stopPropagation()} title=${"NC collegata: " + (x.materiale_descrizione || "")}>NC ${x.numero_report}</a>`)}</td>
      <td class="r nowrap" onClick=${(e) => e.stopPropagation()}>
        <a class="btn ghost icon" title="Apri" href=${"#/controllo/" + c.id}><${Icon} n="eye" /></a>
        <button class="btn ghost icon" title="PDF" onClick=${() => pdfControllo(c)}><${Icon} n="download" /></button>
        ${admin ? html`<button class="btn ghost icon danger-t" title="Elimina" onClick=${() => del(c)}><${Icon} n="trash" /></button>`
          : html`<${GuestRowActions} entity="controlli" id=${c.id} label=${`Controllo ${c.tipo} · ${c.fornitore} · ${c.data}`} />`}
      </td></tr>`; };

  const testata = (b) => { const r = riassunto(b.list); const open = !!aperti[b.k]; const ids = b.list.map((c) => c.id);
    const titolo = b.k === "_" ? (raggr === "gruppo" ? "Senza gruppo" : "Senza DDT o fornitore")
      : raggr === "gruppo" ? gruppoLabel(b.g) : `DDT ${b.list[0].ddt} · ${b.list[0].fornitore}`;
    const tuttiSel = ids.every((id) => sel.includes(id));
    return html`<tr class=${"grp-h" + (b.k === "_" ? " none" : "")} key=${"h" + b.k} onClick=${() => setAperti((a) => ({ ...a, [b.k]: !a[b.k] }))}>
      ${admin && html`<td class="cb" onClick=${(e) => { e.stopPropagation(); setSel((s) => (ids.every((id) => s.includes(id)) ? s.filter((x) => !ids.includes(x)) : [...new Set([...s, ...ids])])); }}><input type="checkbox" checked=${tuttiSel} /></td>`}
      <td colspan=${cols - (admin ? 2 : 1)}>
        <span class="grp-t"><${Icon} n=${open ? "down" : "right"} s=${14} /><${Icon} n=${raggr === "gruppo" ? "layers" : "truck"} s=${15} /> <b>${titolo}</b>
          <span class="muted">· ${b.list.length} ${b.list.length === 1 ? "controllo" : "controlli"}</span></span>
        <span class="grp-s">
          ${r.tipi.length > 0 && html`<span class="muted small">${r.tipi.slice(0, 5).join(", ")}${r.tipi.length > 5 ? "…" : ""}</span>`}
          ${raggr === "gruppo" && r.forn.length > 0 && html`<span class="muted small">· ${r.forn.join(", ")}</span>`}
          <span class="muted small mono">· ${fmtDate(r.dal)}${r.al !== r.dal ? " → " + fmtDate(r.al) : ""}</span>
          ${r.conformi > 0 && html`<span class="t-green small">${r.conformi} conformi</span>`}
          ${r.nonConf > 0 && html`<span class="t-red small"><b>${r.nonConf} non conformi</b></span>`}
          ${r.riserva > 0 && html`<span class="t-amber small">${r.riserva} con riserva</span>`}
          ${r.nc.length > 0 && html`<span class="tag nc-tag">${r.nc.length} NC collegate</span>`}
        </span></td>
      <td class="r nowrap" onClick=${(e) => e.stopPropagation()}>
        ${admin && raggr === "gruppo" && b.g && html`<button class="btn ghost icon sm" title="Rinomina / sciogli gruppo" onClick=${() => setEdit({ g: b.g, membri: b.list })}><${Icon} n="pencil" s=${14} /></button>`}
        ${admin && raggr === "ddt" && b.k !== "_" && html`<button class="btn ghost sm" title="Crea un gruppo progetto con questi controlli" onClick=${() => setModal({ ids })}><${Icon} n="layers" s=${14} /> Gruppo</button>`}
      </td></tr>`; };

  const visibili = blocchi ? blocchi.slice(0, n) : null;
  return html`<div>
    <${PageHeader} title="Registro Controlli" subtitle=${`Storico controlli di accettazione · ${rows.length} di ${C.length}${blocchi ? ` · ${blocchi.filter((b) => b.k !== "_").length} gruppi` : ""}`}>
      ${admin && html`<button class="btn outline" onClick=${esporta}><${Icon} n="download" /> Excel/CSV</button>
        <a class="btn primary" href="#/controllo"><${Icon} n="plus" /> Nuovo Controllo</a>`}
    </${PageHeader}>
    <${Card}>
      <div class="filters">
        <div class="search"><${Icon} n="search" /><input class="inp" placeholder="Cerca fornitore, commessa, DDT, gruppo, NC…" value=${q} onInput=${(e) => setQ(e.target.value)} /></div>
        <select class="inp" value=${perc} onChange=${(e) => setPerc(e.target.value)}><option value="">Tutti i percorsi</option><option value="carpenteria">Carpenteria</option><option value="produzione">Produzione</option></select>
        <select class="inp" value=${conf} onChange=${(e) => setConf(e.target.value)}><option value="">Tutte le conformità</option><option value="conforme">Conforme</option><option value="non_conforme">Non conforme</option><option value="con_riserva">Con riserva</option></select>
        <select class="inp" value=${stato} onChange=${(e) => setStato(e.target.value)}><option value="">Tutti gli stati</option><option value="bozza">Bozza</option><option value="completato">Completato</option></select>
        <select class="inp" value=${anno} onChange=${(e) => setAnno(e.target.value)}><option value="">Tutti gli anni</option>${anni.map((a) => html`<option>${a}</option>`)}</select>
        <select class=${"inp" + (raggr ? " inp-on" : "")} value=${raggr} onChange=${(e) => setRaggr(e.target.value)}>${RAGGR.map(([v, l]) => html`<option value=${v}>${l}</option>`)}</select>
      </div>
      ${admin && html`<div class=${"sel-bar" + (sel.length ? " on" : "")}>
        ${sel.length ? html`<b>${sel.length} selezionati</b>
          <button class="btn primary sm" onClick=${() => setModal({ ids: sel })}><${Icon} n="layers" s=${14} /> Raggruppa</button>
          ${sel.some((id) => (C.find((c) => c.id === id) || {}).gruppo_id) && html`<button class="btn outline sm" onClick=${() => togliDalGruppo(sel)}>Togli dal gruppo</button>`}
          <button class="link-btn" onClick=${() => setSel([])}>annulla selezione</button>`
        : html`<span class="muted small"><${Icon} n="layers" s=${13} /> Spunta i controlli dello stesso progetto (cassa, coperchio, conservatore…) e premi <b>Raggruppa</b>.</span>`}
        ${blocchi && html`<span class="grow"></span><button class="link-btn" onClick=${() => setAperti(Object.fromEntries(blocchi.map((b) => [b.k, true])))}>espandi tutti</button>
          · <button class="link-btn" onClick=${() => setAperti({})}>chiudi tutti</button>`}
      </div>`}
      ${rows.length === 0 ? html`<${Empty} text="Nessun controllo trovato." />` : html`<div class="tbl-wrap"><table class="tbl hover">
        <thead><tr>${admin && html`<th class="cb"></th>`}<th>Data</th><th>Percorso / Tipo</th><th>Fornitore</th><th>DDT</th><th>Commessa</th><th>Quote</th><th>Conformità</th><th class="r">Azioni</th></tr></thead>
        <tbody>${blocchi
          ? visibili.map((b) => [testata(b), ...(aperti[b.k] ? b.list.map((c) => riga(c, true)) : [])])
          : rows.slice(0, n).map((c) => riga(c, false))}</tbody></table></div>
        ${(blocchi ? blocchi.length : rows.length) > n && html`<div class="center"><button class="btn outline" onClick=${() => setN(n + 100)}>Mostra altri (${(blocchi ? blocchi.length : rows.length) - n})</button></div>`}`}
    </${Card}>
    ${modal && html`<${GruppoModal} ids=${modal.ids} controlli=${C} gruppi=${G} onClose=${() => setModal(null)} onDone=${() => { setSel([]); reload(); if (!raggr) setRaggr("gruppo"); }} />`}
    ${edit && html`<${GruppoEditModal} g=${edit.g} membri=${edit.membri} onClose=${() => { setEdit(null); reload(); }} />`}
  </div>`;
}
