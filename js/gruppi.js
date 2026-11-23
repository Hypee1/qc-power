import { html, useState, Icon, Badge, Modal, Field, Card, toast, confirmDialog, fmtDate, norm, fornKey, go } from "./ui.js";
import { create, update, remove, isAdmin } from "./store.js";
import { useCollections } from "./views/common.js";

// ============================================================
//  GRUPPI DI CONTROLLI (carpenteria) + COLLEGAMENTO CONTROLLI ↔ NC
//  Un gruppo = un progetto/fornitura: cassa, coperchio, conservatore… dello
//  stesso trasformatore restano insieme invece di essere righe sparse.
//  Il gruppo è un documento in "gruppi_controlli"; ogni controllo ha gruppo_id.
//  Le NC collegate stanno nel controllo come elenco di id (nc_collegate).
// ============================================================

export const ddtKey = (c) => (c.ddt && c.fornitore ? norm(c.ddt).replace(/[^a-z0-9]/g, "") + "|" + fornKey(c.fornitore) : "");
export const gruppoLabel = (g) => g ? [g.nome, g.codice_progetto && g.codice_progetto !== g.nome ? g.codice_progetto : ""].filter(Boolean).join(" · ") : "";

// Riassunto di un insieme di controlli (per le righe di intestazione dei gruppi)
export function riassunto(rows) {
  const n = (v) => rows.filter((c) => c.conformita_generale === v).length;
  const tipi = [...new Set(rows.map((c) => c.tipo).filter(Boolean))];
  const fm = new Map(); rows.forEach((c) => { const k = fornKey(c.fornitore); if (k && !fm.has(k)) fm.set(k, c.fornitore); });
  const forn = [...fm.values()];
  const date = rows.map((c) => c.data).filter(Boolean).sort();
  return { conformi: n("conforme"), nonConf: n("non_conforme"), riserva: n("con_riserva"), bozze: rows.filter((c) => c.stato === "bozza").length,
    tipi, forn, dal: date[0], al: date[date.length - 1], nc: [...new Set(rows.flatMap((c) => c.nc_collegate || []))] };
}

// Assegna (o toglie, gid = "") il gruppo a più controlli
export async function assegnaGruppo(ids, gid, label) {
  for (const id of ids) await update("controlli", id, { gruppo_id: gid || "" }, label || (gid ? "aggiunto al gruppo" : "tolto dal gruppo"));
}

// Finestra "Raggruppa": crea un gruppo nuovo con i controlli scelti o li aggiunge a un gruppo esistente
export function GruppoModal({ ids, controlli, gruppi, onClose, onDone }) {
  const scelti = controlli.filter((c) => ids.includes(c.id));
  const prog = [...new Set(scelti.map((c) => c.codice_progetto).filter(Boolean))];
  const forn = [...new Set(scelti.map((c) => c.fornitore).filter(Boolean))];
  const [modo, setModo] = useState(gruppi.length ? "nuovo" : "nuovo");
  const [g, setG] = useState({ nome: prog[0] || "", codice_progetto: prog[0] || "", fornitore: forn.length === 1 ? forn[0] : "", note: "" });
  const [dest, setDest] = useState("");
  const [busy, setBusy] = useState(false);
  const giaInGruppo = scelti.filter((c) => c.gruppo_id).length;
  const salva = async () => {
    setBusy(true);
    try {
      let gid = dest;
      if (modo === "nuovo") {
        if (!g.nome.trim()) { setBusy(false); return toast.err("Dai un nome al gruppo (es. il codice progetto)"); }
        const r = await create("gruppi_controlli", { ...g, nome: g.nome.trim() }, "Gruppo " + g.nome);
        gid = r.id;
      } else if (!gid) { setBusy(false); return toast.err("Scegli il gruppo"); }
      await assegnaGruppo(ids, gid, "raggruppato");
      toast.ok(`${ids.length} controlli raggruppati`); onDone && onDone(); onClose();
    } catch (e) { toast.err("Errore: " + (e.code || e.message)); }
    setBusy(false);
  };
  return html`<${Modal} open title=${`Raggruppa ${ids.length} controlli`} onClose=${onClose}
    footer=${html`<span class="grow"></span><button class="btn outline" onClick=${onClose}>Annulla</button>
      <button class="btn primary" disabled=${busy} onClick=${salva}><${Icon} n="layers" /> Raggruppa</button>`}>
    <div class="mini-list compact-list">${scelti.map((c) => html`<div class="mini"><div class="grow"><b>${c.tipo || "Controllo"}</b><small>${[c.fornitore, c.codice_progetto, c.ddt && "DDT " + c.ddt].filter(Boolean).join(" · ")}</small></div>
      <span class="muted small">${fmtDate(c.data)}</span><${Badge} v=${c.conformita_generale} /></div>`)}</div>
    ${giaInGruppo > 0 && html`<p class="hint warn">${giaInGruppo} di questi sono già in un gruppo: verranno spostati.</p>`}
    ${gruppi.length > 0 && html`<div class="tabs sm">
      <button class=${"tab" + (modo === "nuovo" ? " on" : "")} onClick=${() => setModo("nuovo")}>Nuovo gruppo</button>
      <button class=${"tab" + (modo === "esistente" ? " on" : "")} onClick=${() => setModo("esistente")}>Aggiungi a un gruppo esistente</button></div>`}
    ${modo === "nuovo" ? html`<div class="form-grid">
      <${Field} label="Nome del gruppo *"><input class="inp" placeholder="es. TA10338 — Trasf. 1600 kVA" value=${g.nome} onInput=${(e) => setG({ ...g, nome: e.target.value })} /></${Field}>
      <${Field} label="Codice progetto"><input class="inp" value=${g.codice_progetto} onInput=${(e) => setG({ ...g, codice_progetto: e.target.value })} /></${Field}>
      <${Field} label="Fornitore"><input class="inp" value=${g.fornitore} onInput=${(e) => setG({ ...g, fornitore: e.target.value })} /></${Field}>
      <${Field} label="Note"><input class="inp" value=${g.note} onInput=${(e) => setG({ ...g, note: e.target.value })} /></${Field}>
    </div>` : html`<select class="inp" value=${dest} onChange=${(e) => setDest(e.target.value)}><option value="">Scegli il gruppo…</option>
      ${[...gruppi].sort((a, b) => (a.nome || "").localeCompare(b.nome || "")).map((x) => html`<option value=${x.id}>${gruppoLabel(x)}${x.fornitore ? " — " + x.fornitore : ""}</option>`)}</select>`}
  </${Modal}>`;
}

// Modifica / elimina un gruppo (eliminare il gruppo NON elimina i controlli: tornano "senza gruppo")
export function GruppoEditModal({ g, membri, onClose }) {
  const [x, setX] = useState({ nome: g.nome || "", codice_progetto: g.codice_progetto || "", fornitore: g.fornitore || "", note: g.note || "" });
  const salva = async () => {
    if (!x.nome.trim()) return toast.err("Il nome non può essere vuoto");
    await update("gruppi_controlli", g.id, x, "Gruppo " + x.nome); toast.ok("Gruppo aggiornato"); onClose();
  };
  const sciogli = async () => {
    if (!(await confirmDialog("Sciogliere il gruppo?", `«${g.nome}»: i ${membri.length} controlli restano, solo non saranno più raggruppati.`, "Sciogli"))) return;
    await assegnaGruppo(membri.map((c) => c.id), "", "gruppo sciolto");
    await remove("gruppi_controlli", g.id, g.nome); toast.ok("Gruppo sciolto"); onClose();
  };
  return html`<${Modal} open title=${"Gruppo " + g.nome} onClose=${onClose}
    footer=${html`<button class="btn ghost danger-t" onClick=${sciogli}><${Icon} n="trash" /> Sciogli gruppo</button><span class="grow"></span>
      <button class="btn outline" onClick=${onClose}>Annulla</button><button class="btn primary" onClick=${salva}><${Icon} n="save" /> Salva</button>`}>
    <div class="form-grid">
      <${Field} label="Nome *"><input class="inp" value=${x.nome} onInput=${(e) => setX({ ...x, nome: e.target.value })} /></${Field}>
      <${Field} label="Codice progetto"><input class="inp" value=${x.codice_progetto} onInput=${(e) => setX({ ...x, codice_progetto: e.target.value })} /></${Field}>
      <${Field} label="Fornitore"><input class="inp" value=${x.fornitore} onInput=${(e) => setX({ ...x, fornitore: e.target.value })} /></${Field}>
      <${Field} label="Note"><input class="inp" value=${x.note} onInput=${(e) => setX({ ...x, note: e.target.value })} /></${Field}>
    </div></${Modal}>`;
}

// Riquadro nella scheda controllo (solo carpenteria): a quale gruppo/progetto appartiene
export function GruppoBox({ c, id, set, ro }) {
  const [d, reload] = useCollections(["gruppi_controlli", "controlli"]);
  const [crea, setCrea] = useState(false);
  if (!d) return null;
  const G = d.gruppi_controlli;
  const g = G.find((x) => x.id === c.gruppo_id);
  const altri = c.gruppo_id ? d.controlli.filter((x) => x.gruppo_id === c.gruppo_id && x.id !== id) : [];
  // Suggerimento: altri controlli con lo stesso codice progetto già in un gruppo
  const sugg = !c.gruppo_id && c.codice_progetto
    ? G.find((x) => norm(x.codice_progetto) === norm(c.codice_progetto) || d.controlli.some((y) => y.gruppo_id === x.id && norm(y.codice_progetto) === norm(c.codice_progetto)))
    : null;
  const nuovoGruppo = async () => {
    const nome = (c.codice_progetto || "").trim() || prompt("Nome del gruppo (es. codice progetto):", "");
    if (!nome) return;
    const r = await create("gruppi_controlli", { nome, codice_progetto: c.codice_progetto || "", fornitore: c.fornitore || "", note: "" }, "Gruppo " + nome);
    set("gruppo_id", r.id); reload(); toast.ok(`Gruppo «${nome}» creato: salva il controllo per confermare`);
  };
  return html`<div class="field full grp-box">
    <label>Gruppo / progetto di riferimento</label>
    <div class="inp-btn">
      <select class="inp" value=${c.gruppo_id || ""} disabled=${ro} onChange=${(e) => set("gruppo_id", e.target.value)}>
        <option value="">— Nessun gruppo —</option>
        ${[...G].sort((a, b) => (a.nome || "").localeCompare(b.nome || "")).map((x) => html`<option value=${x.id}>${gruppoLabel(x)}${x.fornitore ? " — " + x.fornitore : ""}</option>`)}
      </select>
      ${!ro && html`<button type="button" class="btn outline" onClick=${nuovoGruppo} title="Crea un gruppo con il codice progetto"><${Icon} n="plus" /> Nuovo gruppo</button>`}
    </div>
    ${sugg && !ro && html`<button class="link-btn" onClick=${() => set("gruppo_id", sugg.id)}><${Icon} n="wand" s=${12} /> Lo stesso progetto è già nel gruppo «${sugg.nome}»: aggiungilo</button>`}
    ${g && html`<small class="hint">${altri.length ? `Nello stesso gruppo: ${altri.length} controlli` : "Primo controllo di questo gruppo"}${g.note ? " · " + g.note : ""}</small>
      ${altri.length > 0 && html`<div class="chips">${altri.map((x) => html`<a class="chip" href=${"#/controllo/" + x.id}>${x.tipo || "Controllo"} <${Badge} v=${x.conformita_generale} /></a>`)}</div>`}`}
  </div>`;
}

// NC collegate al controllo: elenco + finestra per sceglierle
export function NCCollegate({ value = [], onChange, fornitore, ro }) {
  const [d] = useCollections(["nc"]);
  const [open, setOpen] = useState(false);
  if (!d) return null;
  const sel = value.map((id) => d.nc.find((n) => n.id === id)).filter(Boolean);
  return html`<div class="field full">
    <label>NC collegate</label>
    ${sel.length === 0 ? html`<p class="muted small">Nessuna NC collegata.${!ro ? " Se questo controllo riguarda una NC in corso, collegala qui." : ""}</p>`
      : html`<div class="mini-list">${sel.map((n) => html`<div class="mini">
        <a class="grow nc-link" href=${"#/nc/" + n.id}><b>NC ${n.numero_report}</b><small>${[n.controparte, n.materiale_descrizione].filter(Boolean).join(" · ")}</small></a>
        ${n.criticita && html`<${Badge} v=${"c" + n.criticita} />`}<${Badge} v=${n.stato} />
        ${!ro && html`<button class="btn ghost icon sm" title="Scollega" onClick=${() => onChange(value.filter((x) => x !== n.id))}><${Icon} n="x" s=${14} /></button>`}</div>`)}</div>`}
    ${!ro && html`<button type="button" class="btn outline sm" onClick=${() => setOpen(true)}><${Icon} n="alert" s=${14} /> Collega NC</button>`}
    ${open && html`<${NCPicker} nc=${d.nc} value=${value} fornitore=${fornitore} onClose=${() => setOpen(false)} onSave=${(v) => { onChange(v); setOpen(false); }} />`}
  </div>`;
}

function NCPicker({ nc, value, fornitore, onClose, onSave }) {
  const [sel, setSel] = useState(value);
  const [q, setQ] = useState("");
  const [tutte, setTutte] = useState(false);
  const fk = fornKey(fornitore);
  const nq = norm(q);
  const rows = nc.filter((n) => (tutte || n.stato === "aperta" || sel.includes(n.id))
    && (!nq || norm([n.numero_report, n.controparte, n.materiale_descrizione, n.descrizione_nc].join(" ")).includes(nq)))
    .sort((a, b) => (fk && fornKey(b.controparte) === fk ? 1 : 0) - (fk && fornKey(a.controparte) === fk ? 1 : 0) || (b.data || "").localeCompare(a.data || ""));
  const tog = (id) => setSel(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]);
  return html`<${Modal} open title="Collega NC al controllo" onClose=${onClose}
    footer=${html`<span class="muted small">${sel.length} selezionate</span><span class="grow"></span>
      <button class="btn outline" onClick=${onClose}>Annulla</button><button class="btn primary" onClick=${() => onSave(sel)}><${Icon} n="check" /> Collega</button>`}>
    <div class="filters"><div class="search"><${Icon} n="search" /><input class="inp" placeholder="Cerca numero, controparte, materiale…" value=${q} onInput=${(e) => setQ(e.target.value)} /></div>
      <label class="chk"><input type="checkbox" checked=${tutte} onChange=${(e) => setTutte(e.target.checked)} /> mostra anche le chiuse</label></div>
    ${fk && html`<p class="muted small">In alto le NC dello stesso fornitore (${fornitore}).</p>`}
    <div class="mini-list pick-list">${rows.length === 0 ? html`<p class="muted small">Nessuna NC ${tutte ? "" : "aperta "}trovata.</p>` : rows.slice(0, 80).map((n) => html`
      <label class=${"mini pick" + (sel.includes(n.id) ? " on" : "")}>
        <input type="checkbox" checked=${sel.includes(n.id)} onChange=${() => tog(n.id)} />
        <div class="grow"><b>NC ${n.numero_report}</b>${fk && fornKey(n.controparte) === fk ? html` <span class="tag">stesso fornitore</span>` : ""}
          <small>${[n.controparte, n.materiale_descrizione].filter(Boolean).join(" · ")}</small></div>
        <span class="muted small">${fmtDate(n.data)}</span>${n.criticita && html`<${Badge} v=${"c" + n.criticita} />`}<${Badge} v=${n.stato} /></label>`)}</div>
  </${Modal}>`;
}

// Nella scheda NC: quali controlli puntano a questa NC
export function ControlliCollegati({ ncId }) {
  const [d] = useCollections(["controlli"]);
  if (!d || !ncId) return null;
  const C = d.controlli.filter((c) => (c.nc_collegate || []).includes(ncId));
  if (!C.length) return null;
  return html`<${Card} title="Controlli di accettazione collegati" right=${html`<span class="muted small">${C.length}</span>`}>
    <div class="mini-list">${C.map((c) => html`<a class="mini" href=${"#/controllo/" + c.id}>
      <div class="grow"><b>${c.tipo || "Controllo"}</b><small>${[c.fornitore, c.codice_progetto, c.ddt && "DDT " + c.ddt].filter(Boolean).join(" · ")}</small></div>
      <span class="muted small">${fmtDate(c.data)}</span><${Badge} v=${c.conformita_generale} /><${Icon} n="next" s=${14} /></a>`)}</div></${Card}>`;
}
