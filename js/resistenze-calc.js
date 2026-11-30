// ============================================================
//  RESISTENZE AVVOLGIMENTI FUORI CASSA — calcoli
//  (nessuna dipendenza: si può provare anche da Node)
//
//  Fuori cassa gli avvolgimenti non sono ancora collegati: ogni lettura
//  è la resistenza di UNA fase (un singolo avvolgimento). Quindi:
//     R75 = R · (K + 75) / (K + T)        K = 235 rame · 225 alluminio
//  Corrente di fase (S in VA, V tensione concatenata ai morsetti):
//     stella     If = S / (√3 · V)
//     triangolo  If = S / (3 · V)
//  Perdite a 75 °C:  monofase = R75 · If²   ·   trifase = 3 · R75 · If²
//  Pmax % = (perdite misurate totali − specifica) / specifica · 100
// ============================================================
export const K_MAT = { rame: 235, alluminio: 225 };
export const UNITA = { ohm: 1, mohm: 1e-3, uohm: 1e-6 };
export const U_SIMB = { ohm: "Ω", mohm: "mΩ", uohm: "µΩ" };
export const TOLL_DEFAULT = { p_tot: 10, p_avv: 15, r: 5, squilibrio: 2 };
// versione dei calcoli: le misure salvate prima (senza "calc_v") avevano la
// corrente scritta a mano intesa come corrente di LINEA
export const CALC_V = 2;

export const n = (s) => {
  if (s === null || s === undefined || s === "") return NaN;
  if (typeof s === "number") return s;
  let t = String(s).replace(/\s/g, "");
  // "1.234,56" → 1234.56 · "1,2964" → 1.2964 · "1.2964" → 1.2964
  if (t.includes(",") && t.includes(".")) t = t.replace(/\./g, "");
  return parseFloat(t.replace(",", "."));
};
const ok = (v) => typeof v === "number" && isFinite(v);

export function calcAvvolgimento(w, potenzaKva, calcV = CALC_V) {
  const f = UNITA[w.unita] || 1;
  const letture = [w.r1, w.r2, w.r3].map(n).filter((v) => ok(v) && v > 0).map((v) => v * f);
  const T = n(w.temp), k = K_MAT[w.materiale] || K_MAT.rame;
  const tri = w.collegamento === "triangolo";
  const out = { letture: letture.length, rMedia: null, squilibrio: null, r75: null, iLinea: null, iFase: null, pMono: null, pTot: null, iAuto: false };
  if (letture.length) {
    out.rMedia = letture.reduce((a, b) => a + b, 0) / letture.length;
    if (letture.length > 1) out.squilibrio = ((Math.max(...letture) - Math.min(...letture)) / out.rMedia) * 100;
  }
  if (out.rMedia && ok(T) && T > -k) out.r75 = (out.rMedia * (k + 75)) / (k + T);

  // corrente di fase: se l'utente la scrive vale quella, altrimenti da potenza e tensione
  const iMan = n(w.corrente), V = n(w.tensione), S = n(potenzaKva) * 1000;
  if (ok(iMan) && iMan > 0) {
    if (calcV < 2 && tri) { out.iLinea = iMan; out.iFase = iMan / Math.sqrt(3); } // misure vecchie
    else { out.iFase = iMan; out.iLinea = tri ? iMan * Math.sqrt(3) : iMan; }
  } else if (ok(V) && V > 0 && ok(S) && S > 0) {
    out.iLinea = S / (Math.sqrt(3) * V);
    out.iFase = tri ? S / (3 * V) : out.iLinea;
    out.iAuto = true;
  }
  if (out.r75 && out.iFase) { out.pMono = out.r75 * out.iFase ** 2; out.pTot = 3 * out.pMono; }
  return out;
}

const dev = (mis, spec) => (ok(mis) && ok(spec) && spec > 0 ? ((mis - spec) / spec) * 100 : null);

// unità della resistenza di specifica: scelta a parte; per le misure vecchie
// (senza scelta) è la stessa delle letture di quell'avvolgimento
export const specUnita = (r, g) => (r.spec || {})["u_" + g] || (r[g] || {}).unita || "ohm";

// Confronto con i valori di specifica → righe della tabella "Verifica" (prima BT, poi AT)
export function calcVerifica(r) {
  const cv = r.calc_v || 1;
  const P = calcAvvolgimento(r.pri || {}, r.potenza_kva, cv), S = calcAvvolgimento(r.sec || {}, r.potenza_kva, cv);
  const sp = r.spec || {}, t = { ...TOLL_DEFAULT, ...Object.fromEntries(Object.entries(r.toll || {}).filter(([, v]) => ok(n(v))).map(([k, v]) => [k, n(v)])) };
  const sR1 = n(sp.r_pri) * UNITA[specUnita(r, "pri")], sR2 = n(sp.r_sec) * UNITA[specUnita(r, "sec")], sP1 = n(sp.p_pri), sP2 = n(sp.p_sec);
  const sTot = ok(sP1) && ok(sP2) ? sP1 + sP2 : ok(sP1) ? sP1 : ok(sP2) ? sP2 : null;
  const mTot = P.pTot !== null && S.pTot !== null ? P.pTot + S.pTot : null;
  const mMono = P.pMono !== null && S.pMono !== null ? P.pMono + S.pMono : null;
  const row = (key, label, spec, mis, toll, mode) => {
    const d = dev(mis, spec);
    const esito = d === null ? null : mode === "abs" ? (Math.abs(d) <= toll + 1e-9 ? "ok" : "ko") : (d <= toll + 1e-9 ? "ok" : "ko");
    return { key, label, spec: ok(spec) ? spec : null, mis, dev: d, toll, mode, esito };
  };
  const righe = [
    row("r_sec", "Resistenza secondario (BT) a 75 °C", sR2, S.r75, t.r, "abs"),
    row("r_pri", "Resistenza primario (AT) a 75 °C", sR1, P.r75, t.r, "abs"),
    row("p_sec", "Perdite secondario (BT) a 75 °C", sP2, S.pTot, t.p_avv, "max"),
    row("p_pri", "Perdite primario (AT) a 75 °C", sP1, P.pTot, t.p_avv, "max"),
    // il totale si confronta solo se ci sono entrambe le specifiche
    row("p_tot", "Perdite totali a 75 °C", ok(sP1) && ok(sP2) ? sTot : null, mTot, t.p_tot, "max"),
  ];
  const fatte = righe.filter((x) => x.esito);
  const esito = !fatte.length ? "nd" : fatte.some((x) => x.esito === "ko") ? "non_conforme" : "conforme";
  const sq = [P.squilibrio, S.squilibrio].filter((v) => v !== null);
  const sTotOk = ok(sP1) && ok(sP2) ? sTot : null;
  return { P, S, righe, toll: t, sTot: sTotOk, mTot, mMono, pmax: dev(mTot, sTotOk), esito, squilibrioMax: sq.length ? Math.max(...sq) : null, squilibrioAlto: sq.some((v) => v > t.squilibrio) };
}

// ---------- Formattazione ----------
const it = (v, d) => v.toLocaleString("it-IT", { minimumFractionDigits: d, maximumFractionDigits: d });
export function fmtOhm(v) {
  if (!ok(v)) return "—";
  if (v >= 1) return it(v, 6) + " Ω";
  if (v >= 1e-3) return it(v * 1e3, 4) + " mΩ";
  return it(v * 1e6, 2) + " µΩ";
}
export const fmtW = (v) => (ok(v) ? it(v, 2) + " W" : "—");
export const fmtA = (v) => (ok(v) ? it(v, 2) + " A" : "—");
export const fmtPct = (v, sign = true) => (ok(v) ? (sign && v > 0 ? "+" : "") + it(v, 2) + " %" : "—");
