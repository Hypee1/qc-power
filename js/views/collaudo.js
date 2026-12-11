import { html, useState, useEffect, Icon, Badge, PageHeader, Card, Spinner, Empty, toast, confirmDialog, fmtDate, fmtDT, ago, norm, go } from "../ui.js";
import { watchRientriCollaudo, watchProposte, setProposta, delProposta, patch, audit } from "../store.js";
import { CAMPI_P1, ACCESSORI_RIENTRO, GARANZIA, COLLAUDO } from "../config.js";
import { statoCollaudo, faseRientro, koRientro } from "./common.js";
import { AziendaTag, aziendaOf } from "../azienda.js";

// ============================================================
//  COLLAUDATORE (Luigi)
//  · CollaudoHome  → la sua pagina: rientri inviati a lui, in tempo reale
//  · CollaudoAdmin → pagina di Biagio: modifiche alla Parte 1 da approvare + avvisi di collaudo completato
//  · DiffTable     → confronto prima / dopo di una proposta
// ============================================================

const LABEL = Object.fromEntries(CAMPI_P1);
const ACC = Object.fromEntries(ACCESSORI_RIENTRO);
const fmtVal = (k, v) => {
  if (v === "" || v == null) return "";
  if (k === "garanzia") return (GARANZIA.find((g) => g.v === v) || {}).l || v;
  if (k === "data" || k === "data_accettazione") return fmtDate(v);
  return String(v);
};
const voceAcc = (x) => (x ? [x.v ? x.v.toUpperCase() : "", x.note ? `(${x.note})` : ""].filter(Boolean).join(" ") : "");
const uguali = (a, b) => JSON.stringify(a ?? "") === JSON.stringify(b ?? "");

// Righe del confronto: per gli accessori una riga per ogni accessorio cambiato
function righe(modifiche, attuale) {
  const out = [];
  Object.entries(modifiche || {}).forEach(([k, { prima, dopo }]) => {
    if (k === "accessori") {
      const keys = [...new Set([...Object.keys(prima || {}), ...Object.keys(dopo || {})])];
      keys.forEach((a) => {
        const p = (prima || {})[a], d = (dopo || {})[a];
        if (voceAcc(p) !== voceAcc(d)) out.push({ l: "Accessorio · " + (ACC[a] || a), prima: voceAcc(p), dopo: voceAcc(d), conflitto: attuale && voceAcc((attuale.accessori || {})[a]) !== voceAcc(p) });
      });
    } else out.push({ l: LABEL[k] || k, prima: fmtVal(k, prima), dopo: fmtVal(k, dopo), conflitto: attuale && !uguali(attuale[k] ?? "", prima ?? "") });
  });
  return out;
}

export function DiffTable({ modifiche, attuale }) {
  const rr = righe(modifiche, attuale);
  if (!rr.length) return html`<p class="muted small">Nessuna differenza.</p>`;
  return html`<div class="tbl-wrap"><table class="tbl diff-tbl">
    <thead><tr><th>Campo</th><th>Prima</th><th>Dopo (proposto)</th></tr></thead>
    <tbody>${rr.map((x) => html`<tr key=${x.l}>
      <td><b>${x.l}</b>${x.conflitto && html`<small class="block t-amber">⚠ nel frattempo il valore attuale è cambiato</small>`}</td>
      <td class="diff-old">${x.prima || html`<span class="muted">(vuoto)</span>`}</td>
      <td class="diff-new">${x.dopo || html`<span class="muted">(vuoto)</span>`}</td></tr>`)}</tbody></table></div>`;
}

const ordine = { col_nuovo: 0, col_preso: 1, col_completato: 2 };

// ---------------- Pagina del collaudatore ----------------
export function CollaudoHome() {
  const [rows, setRows] = useState(null);
  const [prop, setProp] = useState([]);
  const [tab, setTab] = useState("da_fare");
  const [q, setQ] = useState("");
  useEffect(() => watchRientriCollaudo(setRows), []);
  useEffect(() => watchProposte(setProp), []);
  if (!rows) return html`<${Spinner} />`;
  const nuovi = rows.filter((x) => statoCollaudo(x) === "col_nuovo");
  const presi = rows.filter((x) => statoCollaudo(x) === "col_preso");
  const fatti = rows.filter((x) => statoCollaudo(x) === "col_completato");
  const nq = norm(q);
  const list = (tab === "da_fare" ? [...nuovi, ...presi] : tab === "completati" ? fatti : rows)
    .filter((x) => !nq || norm([x.numero, x.numero_ddt, x.mittente, x.matricola, x.costruttore, x.causale].join(" ")).includes(nq))
    .sort((a, b) => ordine[statoCollaudo(a)] - ordine[statoCollaudo(b)] || (b.data || "").localeCompare(a.data || "") || (b.created_at || "").localeCompare(a.created_at || ""));
  const mie = prop.filter((p) => p.tipo === "modifica");
  const kpi = (label, val, sub, cls, k) => html`<button class=${"kpi kpi-btn " + cls + (tab === k ? " sel" : "")} onClick=${() => setTab(k)}><div><span class="lbl">${label}</span><b>${val}</b><small>${sub}</small></div></button>`;

  return html`<div>
    <${PageHeader} title="Rientri da collaudare" subtitle=${`Rientri trasformatori dal n° ${COLLAUDO.daNumero} in poi · si aggiornano da soli quando Biagio registra un'accettazione`} />
    <div class="kpis three">
      ${kpi("Da fare", nuovi.length + presi.length, `${nuovi.length} nuovi · ${presi.length} in corso`, "k-amber", "da_fare")}
      ${kpi("Completati", fatti.length, "collaudo al 100%", "k-green", "completati")}
      ${kpi("Tutti", rows.length, "rientri inviati a te", "k-blue", "tutti")}
    </div>
    <${Card}>
      <div class="filters"><div class="search"><${Icon} n="search" /><input class="inp" placeholder="Cerca numero, matricola, mittente, DDT…" value=${q} onInput=${(e) => setQ(e.target.value)} /></div></div>
      ${list.length === 0 ? html`<${Empty} text=${tab === "da_fare" ? "Niente da collaudare. Tutto in ordine." : "Nessun rientro."} icon="checkCircle" />` : html`<div class="tbl-wrap"><table class="tbl hover">
        <thead><tr><th>Numero</th><th>Data</th><th>Mittente / causa</th><th>Trasformatore</th><th>Collaudo</th><th>Stato</th><th class="r"></th></tr></thead>
        <tbody>${list.map((x) => { const sc = statoCollaudo(x), ko = koRientro(x);
          return html`<tr key=${x.id} class=${sc === "col_nuovo" ? "row-new" : ""} onClick=${() => go("/rientro/" + x.id)}>
            <td class="mono"><b>${x.numero}</b><div><${AziendaTag} v=${aziendaOf(x)} sm /></div></td>
            <td class="mono">${fmtDate(x.data)}</td>
            <td><b>${x.mittente || "—"}</b><small class="muted block ell">${x.causale || ""}</small></td>
            <td>${x.matricola ? html`<span class="mono">Matr. ${x.matricola}</span>` : html`<span class="muted">—</span>`}
              <small class="muted block">${[x.potenza && x.potenza + " kVA", x.gruppo, x.costruttore].filter(Boolean).join(" · ")}</small></td>
            <td><${Badge} v=${faseRientro(x)} />${ko > 0 && html` <span class="badge b-red">${ko} KO</span>`}</td>
            <td><${Badge} v=${sc} />${x.collaudo_completato_at && html`<small class="muted block">${fmtDate(x.collaudo_completato_at)}</small>`}</td>
            <td class="r"><a class=${"btn sm " + (sc === "col_completato" ? "outline" : "primary")} href=${"#/rientro/" + x.id + "?p2"} onClick=${(e) => e.stopPropagation()}>
              <${Icon} n=${sc === "col_completato" ? "eye" : "zap"} s=${14} /> ${sc === "col_nuovo" ? "Apri" : sc === "col_preso" ? "Continua" : "Vedi"}</a></td></tr>`; })}</tbody></table></div>`}
    </${Card}>
    <${Card} title="Le mie modifiche alla Parte 1" right=${html`<span class="muted small">${mie.filter((p) => p.stato === "in_attesa").length} in attesa di Biagio</span>`}>
      ${mie.length === 0 ? html`<p class="muted small">Non hai ancora proposto modifiche. Se in un rientro trovi un dato sbagliato nella Parte 1, correggilo: la modifica arriva a Biagio con il motivo.</p>`
        : html`<div class="segn-list">${mie.slice(0, 30).map((p) => html`<div key=${p.id} class="segn">
          <div class="segn-h"><a href=${"#/rientro/" + p.rientro_id}><b>Rientro ${p.numero}</b></a><${AziendaTag} v=${p.azienda} sm /><span class="grow"></span>
            <span class="muted small" title=${fmtDT(p.ts)}>${ago(p.ts)}</span><${Badge} v=${p.stato} /></div>
          <${DiffTable} modifiche=${p.modifiche} />
          <p class="segn-t"><b>Motivo:</b> ${p.motivo}</p>
          ${p.nota_admin && html`<div class="segn-r"><${Icon} n="back" s=${12} /> Biagio: ${p.nota_admin}</div>`}</div>`)}</div>`}
    </${Card}>
  </div>`;
}

// ---------------- Pagina dell'admin ----------------
export function CollaudoAdmin() {
  const [prop, setProp] = useState(null);
  const [rientri, setRientri] = useState({});
  const [filtro, setFiltro] = useState("aperte");
  const [note, setNote] = useState({});
  const [busy, setBusy] = useState("");
  useEffect(() => watchProposte(setProp), []);
  useEffect(() => watchRientriCollaudo((rows) => setRientri(Object.fromEntries(rows.map((r) => [r.id, r])))), []);
  if (!prop) return html`<${Spinner} />`;

  const aperta = (p) => p.stato === "in_attesa" || p.stato === "nuova";
  const f = prop.filter((p) => (filtro === "aperte" ? aperta(p) : filtro === "modifiche" ? p.tipo === "modifica" : filtro === "avvisi" ? p.tipo !== "modifica" : true));
  const R = Object.values(rientri);
  const nota = (p) => (note[p.id] || "").trim();

  const approva = async (p) => {
    const att = rientri[p.rientro_id];
    if (!att) return toast.err("Il rientro non esiste più o non è più inviato al collaudatore");
    const conflitti = righe(p.modifiche, att).filter((x) => x.conflitto).length;
    if (!(await confirmDialog("Approvare le modifiche?", `Rientro ${p.numero}: ${Object.keys(p.modifiche || {}).length} campi della Parte 1 vengono aggiornati con i valori di Luigi.${conflitti ? ` ATTENZIONE: ${conflitti} campi sono cambiati nel frattempo e verranno sovrascritti.` : ""}`, "Approva"))) return;
    setBusy(p.id);
    try {
      const dopo = Object.fromEntries(Object.entries(p.modifiche).map(([k, v]) => [k, v.dopo]));
      const storico = [...(att.storico || []), { data: new Date().toISOString().slice(0, 10), note: `Approvate modifiche Parte 1 proposte da ${p.autore}: ${Object.keys(dopo).map((k) => LABEL[k] || k).join(", ")}. Motivo: ${p.motivo}`, stato: att.stato || "aperto", autore: "Biagio", created_at: new Date().toISOString() }];
      await patch("rientri", p.rientro_id, { ...dopo, storico }, `Rientro ${p.numero} (modifica collaudatore approvata)`);
      await setProposta(p.id, { stato: "approvata", gestita_at: new Date().toISOString(), ...(nota(p) ? { nota_admin: nota(p) } : {}) });
      toast.ok("Modifiche applicate al rientro");
    } catch (e) { toast.err("Non riuscito: " + (e.code || e.message)); }
    setBusy("");
  };
  const rifiuta = async (p) => {
    if (!nota(p) && !(await confirmDialog("Rifiutare senza spiegazione?", "Luigi vedrà solo «Rifiutata». Puoi scrivergli il motivo nel campo nota.", "Rifiuta"))) return;
    setBusy(p.id);
    try { await setProposta(p.id, { stato: "rifiutata", gestita_at: new Date().toISOString(), ...(nota(p) ? { nota_admin: nota(p) } : {}) }); audit("update", "rientri", p.rientro_id, `Rientro ${p.numero} (modifica collaudatore rifiutata)`, nota(p)); toast.ok("Proposta rifiutata"); }
    catch (e) { toast.err("Non riuscito: " + (e.code || e.message)); }
    setBusy("");
  };
  const letto = (p) => setProposta(p.id, { stato: "letta" }).catch((e) => toast.err("Errore: " + e.code));

  return html`<div>
    <${PageHeader} title="Collaudatore · modifiche e avvisi" subtitle=${`Luigi vede i rientri dal n° ${COLLAUDO.daNumero} in poi (Power e Service). Qui approvi le sue correzioni alla Parte 1 e vedi i collaudi completati.`}>
      ${prop.some((p) => p.tipo !== "modifica" && p.stato === "nuova") && html`<button class="btn outline" onClick=${() => Promise.all(prop.filter((p) => p.tipo !== "modifica" && p.stato === "nuova").map((p) => setProposta(p.id, { stato: "letta" }))).then(() => toast.ok("Avvisi segnati come letti"))}><${Icon} n="check" /> Segna avvisi come letti</button>`}
    </${PageHeader}>
    <div class="kpis">
      <div class="kpi k-amber"><div><span class="lbl">Modifiche da approvare</span><b>${prop.filter((p) => p.stato === "in_attesa").length}</b><small>Parte 1</small></div><span class="kpi-ic"><${Icon} n="pencil" s=${18} /></span></div>
      <div class="kpi k-green"><div><span class="lbl">Avvisi nuovi</span><b>${prop.filter((p) => p.tipo !== "modifica" && p.stato === "nuova").length}</b><small>collaudi completati / modificati</small></div><span class="kpi-ic"><${Icon} n="bell" s=${18} /></span></div>
      <div class="kpi k-red"><div><span class="lbl">Non ancora presi</span><b>${R.filter((r) => statoCollaudo(r) === "col_nuovo").length}</b><small>da Luigi</small></div><span class="kpi-ic"><${Icon} n="hardhat" s=${18} /></span></div>
      <div class="kpi k-blue"><div><span class="lbl">In corso / completati</span><b>${R.filter((r) => statoCollaudo(r) === "col_preso").length} / ${R.filter((r) => statoCollaudo(r) === "col_completato").length}</b><small>su ${R.length} inviati</small></div><span class="kpi-ic"><${Icon} n="zap" s=${18} /></span></div>
    </div>
    <${Card}>
      <div class="filters">
        <select class="inp" value=${filtro} onChange=${(e) => setFiltro(e.target.value)}><option value="aperte">Da gestire</option><option value="modifiche">Tutte le modifiche Parte 1</option><option value="avvisi">Tutti gli avvisi di collaudo</option><option value="">Tutto</option></select>
        <span class="muted small">${f.length} elementi</span>
      </div>
      ${f.length === 0 ? html`<${Empty} text="Niente da gestire." icon="checkCircle" />` : html`<div class="segn-list">${f.map((p) => { const att = rientri[p.rientro_id];
        return html`<div key=${p.id} class=${"segn" + (aperta(p) ? " new" : "")}>
          <div class="segn-h"><${Badge} v=${p.tipo} /><a href=${"#/rientro/" + p.rientro_id + (p.tipo === "modifica" ? "" : "?p2")} onClick=${() => p.tipo !== "modifica" && p.stato === "nuova" && letto(p)}><b>Rientro ${p.numero}</b></a>
            <${AziendaTag} v=${p.azienda} sm />${att && att.matricola && html`<span class="muted small mono">Matr. ${att.matricola}</span>`}<span class="grow"></span>
            <span class="muted small" title=${fmtDT(p.ts)}>${p.autore} · ${ago(p.ts)}</span><${Badge} v=${p.stato} /></div>
          ${p.tipo === "modifica" ? html`
            <${DiffTable} modifiche=${p.modifiche} attuale=${p.stato === "in_attesa" ? att : null} />
            <p class="segn-t"><b>Motivo di Luigi:</b> ${p.motivo}</p>
            ${p.nota_admin && html`<div class="segn-r"><${Icon} n="back" s=${12} /> Tua risposta: ${p.nota_admin}</div>`}
            ${p.stato === "in_attesa" && html`<div class="segn-a">
              <input class="inp grow" placeholder="Nota per Luigi (facoltativa)…" value=${note[p.id] || ""} onInput=${(e) => setNote({ ...note, [p.id]: e.target.value })} />
              <button class="btn primary sm" disabled=${busy === p.id} onClick=${() => approva(p)}><${Icon} n="check" s=${14} /> Approva e applica</button>
              <button class="btn outline sm danger-t" disabled=${busy === p.id} onClick=${() => rifiuta(p)}><${Icon} n="x" s=${14} /> Rifiuta</button></div>`}`
          : html`<p class="segn-t">${p.tipo === "collaudo_completato" ? "Luigi ha compilato e salvato tutta la Parte 2: il collaudo di questo rientro è completo al 100%." : `Luigi ha modificato il collaudo dopo averlo completato. ${p.motivo || ""}`}</p>
            <div class="segn-a"><a class="btn outline sm" href=${"#/rientro/" + p.rientro_id + "?p2"} onClick=${() => p.stato === "nuova" && letto(p)}><${Icon} n="eye" s=${14} /> Apri il collaudo</a>
              ${p.stato === "nuova" && html`<button class="btn ghost sm" onClick=${() => letto(p)}>Segna letto</button>`}
              <button class="btn ghost icon sm danger-t" title="Elimina avviso" onClick=${async () => (await confirmDialog("Eliminare l'avviso?", "Il collaudo resta salvato, sparisce solo l'avviso.")) && delProposta(p.id)}><${Icon} n="trash" s=${14} /></button></div>`}
        </div>`; })}</div>`}
    </${Card}>
  </div>`;
}
