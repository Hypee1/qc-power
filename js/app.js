import { antiFrame, consoleWarning, loginLocked, loginFailed, loginOk, sessioneScaduta } from "./security.js";
antiFrame();
consoleWarning();
import { signInWithEmailAndPassword, signOut, onAuthStateChanged } from "../vendor/firebase.js";
import { auth, EMU } from "./fb.js";
import { ACCOUNTS, APP, COLLAUDO } from "./config.js";
import { html, render, useState, useEffect, useRef, Icon, Toasts, ConfirmHost, toast, pad } from "./ui.js";
import { session, isAdmin, isCollab, logAccess, startSession, endSession, heartbeat, watchSegnalazioni, watchProposte, watchRientriCollaudo, flagRientriCollaudo, invalidate, list, audit } from "./store.js";
import { CollaudoHome, CollaudoAdmin } from "./views/collaudo.js";
import { daSogliaCollaudo } from "./views/common.js";
import { Dashboard } from "./views/dashboard.js";
import { ControlloForm } from "./views/controllo.js";
import { RegistroControlli } from "./views/registro-controlli.js";
import { NCForm } from "./views/nc.js";
import { RegistroNC } from "./views/registro-nc.js";
import { Scadenziario } from "./views/scadenziario.js";
import { Ricerca } from "./views/ricerca.js";
import { AuditClienteForm, RegistroAudit } from "./views/audit-clienti.js";
import { ReportNC } from "./views/report-nc.js";
import { Anagrafica } from "./views/anagrafica.js";
import { NearMissForm, RegistroNearMiss } from "./views/near-miss.js";
import { RichiestaForm, RegistroRichieste } from "./views/richieste.js";
import { AuditLog } from "./views/audit.js";
import { Console } from "./views/console.js";
import { Segnalazioni } from "./views/segnalazioni.js";
import { Impostazioni } from "./views/impostazioni.js";
import { Strumenti } from "./views/strumenti.js";
import { RientroForm } from "./views/rientro.js";
import { RegistroRientri } from "./views/registro-rientri.js";
import { ResistenzaForm } from "./views/resistenze.js";
import { RegistroResistenze } from "./views/registro-resistenze.js";

// ---------- Tema: bianco, nero, grigio scuro, grigio chiaro ----------
export const TEMI = [
  { v: "light", l: "Bianco", sw: ["#ffffff", "#e4e4e7"] },
  { v: "graylight", l: "Grigio chiaro", sw: ["#e6e7ea", "#c9cbd0"] },
  { v: "graydark", l: "Grigio scuro", sw: ["#2b2d31", "#45474e"] },
  { v: "dark", l: "Nero", sw: ["#09090b", "#26262b"] },
];
const getTheme = () => { try { const t = localStorage.getItem("qc-theme"); return TEMI.some((x) => x.v === t) ? t : "dark"; } catch (e) { return "dark"; } };
const applyTheme = (t) => { document.documentElement.dataset.theme = t; try { localStorage.setItem("qc-theme", t); } catch (e) { } };
applyTheme(getTheme());

// ---------- Router (hash: funziona su GitHub Pages senza 404) ----------
import { go } from "./ui.js";
export { go };
function useRoute() {
  const [r, setR] = useState(location.hash.slice(1) || "/");
  useEffect(() => {
    const f = () => { setR(location.hash.slice(1) || "/"); window.scrollTo(0, 0); heartbeat(true); };
    addEventListener("hashchange", f); return () => removeEventListener("hashchange", f);
  }, []);
  return r;
}

// Menu raggruppato per argomento: ogni modulo ha accanto il suo registro
const NAV = [
  { p: "/", l: "Dashboard", i: "dashboard" },
  { p: "/scadenziario", l: "Calendario & Scadenze", i: "calendar" },
  { sep: "Accettazione" },
  { p: "/controllo", l: "Nuovo Controllo", i: "clipboard", admin: true },
  { p: "/registro-controlli", l: "Registro Controlli", i: "list" },
  { sep: "Non Conformità" },
  { p: "/nc", l: "Nuova NC", i: "alert", admin: true },
  { p: "/registro-nc", l: "Registro NC", i: "file" },
  { p: "/report-nc", l: "Report annuale", i: "chart" },
  { sep: "Audit clienti" },
  { p: "/audit-cliente", l: "Nuovo Audit", i: "award", admin: true },
  { p: "/registro-audit", l: "Registro Audit", i: "shield" },
  { sep: "Sicurezza" },
  { p: "/near-miss", l: "Nuovo Near Miss", i: "hardhat", admin: true },
  { p: "/registro-near-miss", l: "Registro Near Miss", i: "alert" },
  { sep: "Richieste" },
  { p: "/richiesta", l: "Nuova Richiesta", i: "cart", admin: true },
  { p: "/registro-richieste", l: "Richieste effettuate", i: "inbox" },
  { sep: "Rientri & Produzione" },
  { p: "/rientro", l: "Rientro Trasformatore", i: "undo", admin: true },
  { p: "/registro-rientri", l: "Registro Rientri", i: "zap" },
  { p: "/resistenze", l: "Resistenze Fuori Cassa", i: "activity", match: "/resistenza" },
  { p: "/collaudatore", l: "Collaudatore (Luigi)", i: "hardhat", admin: true, badge: "col" },
  { p: "/strumenti", l: "Assegnazione Strumenti", i: "ruler" },
  { sep: "Anagrafiche" },
  { p: "/anagrafica", l: "Fornitori & Clienti", i: "building" },
  { sep: "Amministrazione", admin: true },
  { p: "/segnalazioni", l: "Segnalazioni", i: "bell", admin: true, badge: "seg" },
  { p: "/console", l: "Console accessi", i: "terminal", admin: true },
  { p: "/audit", l: "Log attività", i: "history", admin: true },
  { p: "/impostazioni", l: "Impostazioni & Import", i: "layers", admin: true },
];

// Menu del collaudatore: vede solo i rientri inviati a lui
const NAV_COLLAB = [
  { sep: "Collaudo rientri" },
  { p: "/", l: "Rientri da collaudare", i: "zap" },
];
function viewCollab(a, b) {
  if (a === "") return html`<${CollaudoHome} />`;
  if (a === "rientro" && b) return html`<${RientroForm} id=${b} key=${b} />`;
  return null;
}

function view(route) {
  const [, a, b] = route.split("/");
  if (isCollab()) return viewCollab(a, b);
  const admin = isAdmin();
  switch (a) {
    case "": return html`<${Dashboard} />`;
    case "controllo": return b ? html`<${ControlloForm} id=${b} key=${b} />` : admin ? html`<${ControlloForm} key="new" />` : null;
    case "nc": return b ? html`<${NCForm} id=${b} key=${b} />` : admin ? html`<${NCForm} key=${"new" + (location.hash.split("?")[1] || "")} />` : null;
    case "rientro": return b ? html`<${RientroForm} id=${b} key=${b} />` : admin ? html`<${RientroForm} key=${"new" + (location.hash.split("?")[1] || "")} />` : null;
    case "registro-rientri": return html`<${RegistroRientri} />`;
    case "strumenti": return html`<${Strumenti} />`;
    case "resistenze": return html`<${RegistroResistenze} />`;
    case "resistenza": return b ? html`<${ResistenzaForm} id=${b} key=${b} />` : admin ? html`<${ResistenzaForm} key=${"new" + (location.hash.split("?")[1] || "")} />` : null;
    case "registro-controlli": return html`<${RegistroControlli} />`;
    case "registro-nc": return html`<${RegistroNC} />`;
    case "scadenziario": return html`<${Scadenziario} />`;
    case "ricerca": return html`<${Ricerca} />`;
    case "registro-audit": return html`<${RegistroAudit} />`;
    case "audit-cliente": return b ? html`<${AuditClienteForm} id=${b} key=${b} />` : admin ? html`<${AuditClienteForm} key=${"new" + (location.hash.split("?")[1] || "")} />` : null;
    case "report-nc": return html`<${ReportNC} />`;
    case "anagrafica": return html`<${Anagrafica} />`;
    case "registro-richieste": return html`<${RegistroRichieste} />`;
    case "richiesta": return b ? html`<${RichiestaForm} id=${b} key=${b} />` : admin ? html`<${RichiestaForm} key=${"new" + (location.hash.split("?")[1] || "")} />` : null;
    case "registro-near-miss": return html`<${RegistroNearMiss} />`;
    case "near-miss": return b ? html`<${NearMissForm} id=${b} key=${b} />` : admin ? html`<${NearMissForm} key=${"new" + (location.hash.split("?")[1] || "")} />` : null;
    case "audit": return admin ? html`<${AuditLog} />` : null;
    case "console": return admin ? html`<${Console} />` : null;
    case "segnalazioni": return admin ? html`<${Segnalazioni} />` : null;
    case "collaudatore": return admin ? html`<${CollaudoAdmin} />` : null;
    case "impostazioni": return admin ? html`<${Impostazioni} />` : null;
  }
  return null;
}

// ---------- Login ----------
function Login() {
  const [who, setWho] = useState(null);
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [lockUntil, setLock] = useState(loginLocked());
  const inp = useRef(null);
  useEffect(() => { who && inp.current && inp.current.focus(); }, [who]);

  const submit = async (e) => {
    e.preventDefault();
    const lk = loginLocked();
    if (lk) { setLock(lk); return setErr(`Troppi tentativi. Riprova tra ${Math.ceil((lk - Date.now()) / 60000)} minuti.`); }
    setBusy(true); setErr("");
    const acc = ACCOUNTS[who];
    try {
      sessionStorage.setItem("qc-fresh-login", "1");
      await signInWithEmailAndPassword(auth, acc.email, pw);
      loginOk();
    } catch (ex) {
      sessionStorage.removeItem("qc-fresh-login");
      logAccess("login_fallito", acc.email, acc.role, { motivo: String(ex.code || "errore").slice(0, 80) });
      const lk = loginFailed(); if (lk) setLock(lk);
      // attesa crescente: rende inutili i tentativi automatici a raffica
      await new Promise((r) => setTimeout(r, 1200));
      setErr(ex.code === "auth/too-many-requests" ? "Troppi tentativi: account temporaneamente bloccato da Firebase. Riprova più tardi."
        : ex.code === "auth/network-request-failed" ? "Connessione assente." : "Password non corretta.");
      setPw("");
    }
    setBusy(false);
  };
  return html`<div class="login-wrap">
    <div class="login-card">
      <div class="brand big"><div class="logo"><${Icon} n="bolt" s=${22} /></div><div><b>${APP.nome}</b><small>${APP.sotto}</small></div></div>
      <h2>Accesso riservato</h2>
      <p class="muted small">Scegli il profilo e inserisci la password.</p>
      <div class="who">
        ${["admin", "collab", "guest"].map((k) => html`<button type="button" class=${"who-btn" + (who === k ? " on" : "")} onClick=${() => { setWho(k); setErr(""); }}>
          <span class="who-ic"><${Icon} n=${k === "admin" ? "shield" : k === "collab" ? "hardhat" : "eye"} s=${20} /></span>
          <span><b>${ACCOUNTS[k].label}${k === "admin" ? " (Admin)" : ""}</b><small>${ACCOUNTS[k].sub}</small></span></button>`)}
      </div>
      ${who && html`<form onSubmit=${submit} class="login-form">
        <label class="lbl" for="pw">Password ${ACCOUNTS[who].label}</label>
        <div class="pw"><${Icon} n="lock" /><input id="pw" ref=${inp} type="password" autocomplete="current-password" class="inp" value=${pw}
          onInput=${(e) => setPw(e.target.value)} required /></div>
        ${err && html`<div class="err">${err}</div>`}
        <button class="btn primary block" disabled=${busy || !pw}>${busy ? html`<span class="spin sm"></span>` : html`<${Icon} n="key" />`} Entra</button>
      </form>`}
      <p class="foot">Accesso monitorato · IP e dispositivo registrati · noindex${EMU ? " · EMULATORE" : ""}</p>
    </div></div>`;
}

// ---------- Layout ----------
function Clock() {
  const [d, setD] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setD(new Date()), 1000); return () => clearInterval(t); }, []);
  return html`<div class="clock"><b>${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}</b><small>${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}</small></div>`;
}
function GlobalSearch() {
  const [q, setQ] = useState("");
  const ref = useRef(null);
  useEffect(() => {
    const k = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); ref.current && ref.current.focus(); } };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  }, []);
  return html`<form class="gsearch" onSubmit=${(e) => { e.preventDefault(); sessionStorage.setItem("qc-q", q); go("/ricerca?" + Date.now()); }}>
    <${Icon} n="search" /><input ref=${ref} placeholder="Ricerca globale…" value=${q} onInput=${(e) => setQ(e.target.value)} /><kbd>⌘K</kbd></form>`;
}

function ThemePicker({ theme, onChange }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const f = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    addEventListener("pointerdown", f); return () => removeEventListener("pointerdown", f);
  }, [open]);
  return html`<div class="theme-pick" ref=${ref}>
    <button class="btn ghost icon" title="Colori del tema" aria-label="Cambia tema" onClick=${() => setOpen(!open)}><${Icon} n="palette" /></button>
    ${open && html`<div class="theme-menu" role="menu"><div class="lbl">Tema</div>
      ${TEMI.map((t) => html`<button key=${t.v} class=${"theme-it" + (theme === t.v ? " on" : "")} onClick=${() => { onChange(t.v); setOpen(false); }}>
        <span class="sw" style=${`background:linear-gradient(135deg, ${t.sw[0]} 50%, ${t.sw[1]} 50%)`}></span>${t.l}${theme === t.v && html`<${Icon} n="check" s=${14} />`}</button>`)}</div>`}
  </div>`;
}

function Shell({ route }) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [theme, setTheme] = useState(getTheme());
  const [nuove, setNuove] = useState(0);
  const [colN, setColN] = useState(0);
  const admin = isAdmin(), collab = isCollab();
  useEffect(() => {
    if (!admin) return;
    let first = true, prev = 0;
    return watchSegnalazioni((rows) => {
      const n = rows.filter((r) => r.stato === "nuova").length;
      if (!first && n > prev) toast.info("Nuova segnalazione dall'ospite");
      first = false; prev = n; setNuove(n);
    });
  }, []);
  // Admin: proposte di modifica e avvisi del collaudatore, in tempo reale
  useEffect(() => {
    if (!admin) return;
    let first = true, visti = new Set();
    return watchProposte((rows) => {
      const aperte = rows.filter((r) => r.stato === "in_attesa" || r.stato === "nuova");
      if (!first) aperte.filter((r) => !visti.has(r.id)).forEach((r) => {
        toast.info(r.tipo === "modifica" ? `Luigi chiede di modificare il rientro ${r.numero}` : r.tipo === "collaudo_completato" ? `Luigi ha completato il collaudo del rientro ${r.numero}` : `Luigi ha modificato il collaudo del rientro ${r.numero}`);
        invalidate("rientri");
      });
      first = false; visti = new Set(rows.map((r) => r.id)); setColN(aperte.length);
    });
  }, []);
  // Collaudatore: avviso quando arriva un nuovo rientro o quando l'admin risponde a una proposta
  useEffect(() => {
    if (!collab) return;
    let first = true, ids = new Set();
    const u1 = watchRientriCollaudo((rows) => {
      if (!first) rows.filter((r) => !ids.has(r.id)).forEach((r) => toast.info(`Nuovo rientro da collaudare: ${r.numero}`));
      first = false; ids = new Set(rows.map((r) => r.id));
    });
    let firstP = true, st = new Map();
    const u2 = watchProposte((rows) => {
      if (!firstP) rows.forEach((r) => { const prima = st.get(r.id); if (prima === "in_attesa" && r.stato !== "in_attesa") toast.info(`La tua modifica al rientro ${r.numero} è stata ${r.stato === "approvata" ? "approvata" : "rifiutata"}`); });
      firstP = false; st = new Map(rows.map((r) => [r.id, r.stato]));
    });
    return () => { u1(); u2(); };
  }, []);
  useEffect(() => setMobile(false), [route]);
  const base0 = "/" + (route.split("/")[1] || "").split("?")[0];
  // le schede aperte evidenziano il loro registro (es. una NC aperta → Registro NC)
  const detail = route.split("?")[0].split("/")[2];
  const base = collab ? (base0 === "/rientro" ? "/" : base0) : detail ? ({ "/nc": "/registro-nc", "/controllo": "/registro-controlli", "/audit-cliente": "/registro-audit", "/near-miss": "/registro-near-miss", "/richiesta": "/registro-richieste", "/rientro": "/registro-rientri" }[base0] || base0) : base0;
  const logout = async () => { await doLogout("logout"); };
  const v = view(route.split("?")[0]);
  return html`<div class=${"shell" + (collapsed ? " collapsed" : "") + (mobile ? " mob-open" : "")}>
    <aside class="side">
      <div class="brand"><div class="logo"><${Icon} n="bolt" s=${18} /></div><div class="brand-t"><b>${APP.nome}</b><small>${APP.sotto}</small></div></div>
      <nav>${(collab ? NAV_COLLAB : NAV).filter((n) => !n.admin || admin).map((n) => n.sep
        ? html`<div class="nav-sep">${n.sep}</div>`
        : html`<a href=${"#" + n.p} class=${"nav" + (base === n.p || base === n.match ? " on" : "")} title=${n.l}><${Icon} n=${n.i} /><span>${n.l}</span>
            ${n.badge === "seg" && nuove > 0 && html`<em class="nav-badge">${nuove}</em>`}${n.badge === "col" && colN > 0 && html`<em class="nav-badge">${colN}</em>`}</a>`)}</nav>
      <button class="collapse" onClick=${() => setCollapsed(!collapsed)}><${Icon} n=${collapsed ? "right" : "left"} /><span>Comprimi</span></button>
    </aside>
    <div class="main-wrap">
      <header class="top">
        <button class="btn ghost icon only-mob" onClick=${() => setMobile(!mobile)} aria-label="Menu"><${Icon} n="menu" /></button>
        ${collab ? html`<div class="grow"></div>` : html`<${GlobalSearch} />`}
        <div class="top-r">
          <${Clock} />
          <${ThemePicker} theme=${theme} onChange=${(t) => { setTheme(t); applyTheme(t); }} />
          ${admin && html`<a class="btn ghost icon bell" href=${nuove === 0 && colN > 0 ? "#/collaudatore" : "#/segnalazioni"} title="Segnalazioni e avvisi del collaudatore"><${Icon} n="bell" />${nuove + colN > 0 && html`<em>${nuove + colN}</em>`}</a>`}
          <span class=${"role " + (admin ? "r-admin" : collab ? "r-collab" : "r-guest")}><${Icon} n=${admin ? "shield" : collab ? "hardhat" : "eye"} s=${12} />${admin ? "ADMIN" : collab ? "COLLAUDATORE" : "OSPITE"}</span>
          <button class="btn ghost icon" title="Esci" onClick=${logout}><${Icon} n="logout" /></button>
        </div>
      </header>
      ${collab && html`<div class="guest-bar collab-bar"><${Icon} n="hardhat" s=${14} /> Area collaudo: vedi i rientri dal n° ${COLLAUDO.daNumero} in poi. Il collaudo (Parte 2) lo salvi tu; le modifiche alla Parte 1 vanno approvate da Biagio.</div>`}
      ${!admin && !collab && html`<div class="guest-bar"><${Icon} n="eye" s=${14} /> Modalità sola consultazione (Ospite). Puoi vedere tutto, sollecitare e lasciare note.</div>`}
      <main class="main">${v || html`<div class="card"><h3>Pagina non disponibile</h3><p class="muted">Non hai i permessi per questa sezione.</p><a class="btn outline" href="#/">Torna alla Dashboard</a></div>`}</main>
    </div>
    <div class="mob-veil" onClick=${() => setMobile(false)}></div>
  </div>`;
}

export async function doLogout(evento = "logout") {
  if (session.user) {
    await Promise.all([logAccess(evento, session.user.email, session.user.role), audit(evento, "", "", "")]);
  }
  await endSession();
  invalidate();
  await signOut(auth);
}

// Disconnessione automatica dopo 30 minuti di inattività
let idleT = null;
function armIdle() {
  clearTimeout(idleT);
  if (session.user) idleT = setTimeout(() => { toast.info("Sessione scaduta per inattività"); doLogout("timeout"); }, 30 * 60 * 1000);
}
["click", "keydown", "touchstart", "scroll"].forEach((e) => addEventListener(e, armIdle, { passive: true }));

function App() {
  const [state, setState] = useState("loading");
  const route = useRoute();
  useEffect(() => onAuthStateChanged(auth, async (u) => {
    if (!u) { session.user = null; setState("out"); return; }
    const role = u.email === ACCOUNTS.admin.email ? "admin" : u.email === ACCOUNTS.guest.email ? "ospite" : u.email === ACCOUNTS.collab.email ? "collaudatore" : null;
    if (!role) { await signOut(auth); toast.err("Account non autorizzato"); return; }
    // sessione più vecchia di 12 ore → si rientra (il database comunque la rifiuterebbe)
    if (await sessioneScaduta(u)) { await signOut(auth); session.user = null; sessionStorage.removeItem("qc-sid"); toast.info("Sessione scaduta (max 12 ore): accedi di nuovo"); setState("out"); return; }
    session.user = { uid: u.uid, email: u.email, role, label: role === "admin" ? ACCOUNTS.admin.label : role === "collaudatore" ? ACCOUNTS.collab.label : ACCOUNTS.guest.label };
    const fresh = sessionStorage.getItem("qc-fresh-login");
    session.sid = sessionStorage.getItem("qc-sid");
    // il collaudatore, appena entra, parte sempre dal suo registro (non da una scheda rimasta aperta nell'indirizzo)
    if (fresh && role === "collaudatore" && location.hash !== "#/") location.hash = "#/";
    if (fresh || !session.sid) {
      sessionStorage.removeItem("qc-fresh-login");
      startSession(session.user);
      logAccess(fresh ? "login" : "ripresa_sessione", u.email, role);
      if (fresh) audit("login", "", "", "");
    } else {
      clearInterval(session.beat); session.beat = setInterval(() => heartbeat(), 60000); heartbeat();
    }
    armIdle();
    clearInterval(session.maxAge);
    session.maxAge = setInterval(async () => { if (auth.currentUser && await sessioneScaduta(auth.currentUser)) { toast.info("Sessione scaduta (max 12 ore): accedi di nuovo"); doLogout("timeout"); } }, 5 * 60000);
    // Admin: i rientri dal n° indicato in poi vengono inviati al collaudatore (solo quelli mai segnati, una volta sola)
    if (role === "admin") list("rientri").then((rows) => flagRientriCollaudo(rows, daSogliaCollaudo))
      .then((n) => n && toast.info(`${n} rientri inviati al collaudatore`)).catch((e) => console.warn("invio collaudatore", e.code));
    setState("in");
  }), []);
  return html`<${Toasts} /><${ConfirmHost} />
    ${state === "loading" ? html`<div class="boot"><span class="spin"></span></div>` : state === "out" ? html`<${Login} />` : html`<${Shell} route=${route} />`}`;
}

render(html`<${App} />`, document.getElementById("app"));
