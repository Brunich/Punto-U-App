import React, { useState, useEffect, useRef, useCallback } from "react";
import { useLanguage } from "./i18n/LanguageProvider.jsx";
import { FACULTADES, YEAR_OPTIONS } from "./i18n/translations.js";
import LanguageBar from "./components/LanguageBar.jsx";

// ─────────────────────────────────────────────────────────────────
//  SUPABASE CONFIG
//  Para conectar Supabase:
//  1. Copia .env.example como .env
//  2. Coloca VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY
//  3. Si no hay .env, la app usa datos locales de demo
// ─────────────────────────────────────────────────────────────────
const PROJECT_URL = import.meta.env.VITE_SUPABASE_URL || "";
const ANON_KEY    = import.meta.env.VITE_SUPABASE_ANON_KEY || "";
const canUseSupabase = PROJECT_URL.startsWith("https://") && ANON_KEY.length > 20;
const UPOINT_MXN_RATE = 1;
const UPOINT_MIN_RATE = 10;

const OPTIONAL_COLUMNS = {
  usuarios: ["matricula", "matricula_hash", "matricula_last4", "photo_url", "u_points", "social_status", "last_seen_at"],
  misiones: ["accepted_by", "accepted_by_nombre", "accepted_at", "completed_at", "canceled_at", "image_url", "u_points"],
  comentarios: ["image_url"],
  mensajes: ["image_url", "read_at"],
  resenas: ["tipo"],
};

const DEMO_USERS = [
  { id: "demo-ana", nombre: "Ana Garcia", matricula: "2087654", avatar: "AG", facultad: "FIME", anio: "3° Año", bio: "Estudiante de FIME en CU UANL.", rating: 4.8, total_reviews: 8, quests_posted: 3, quests_done: 4, u_points: 245, social_status: "Disponible para asesorias rapidas", created_at: new Date(Date.now() - 86400000 * 8).toISOString() },
  { id: "demo-luis", nombre: "Luis Martinez", matricula: "2074321", avatar: "LM", facultad: "FCFM", anio: "2° Año", bio: "Me gusta apoyar con calculo y tareas rapidas.", rating: 4.6, total_reviews: 5, quests_posted: 2, quests_done: 7, u_points: 310, social_status: "Ayudo con mate y programacion", created_at: new Date(Date.now() - 86400000 * 5).toISOString() },
];

const DEMO_MISIONES = [
  { id: "demo-m1", titulo: "Ayuda con calculo integral", descripcion: "Necesito repasar ejercicios para una tarea. Puede ser en biblioteca o en linea.", reward: 80, reward_type: "money", edificio: "Bib. Alfonsina", salon: "2do piso", es_linea: false, building_id: "biblioteca", lat: 25.7244, lng: -100.3133, user_id: "demo-luis", user_nombre: "Luis Martinez", user_avatar: "LM", user_rating: 4.6, estado: "abierta", tags: ["Estudio"], created_at: new Date(Date.now() - 1000 * 60 * 35).toISOString() },
  { id: "demo-m2", titulo: "Pasar apuntes de programacion", descripcion: "Busco apuntes claros de estructuras de datos para completar mi libreta.", reward: 1, reward_type: "study", edificio: "FIME", salon: "Lab 4", es_linea: false, building_id: "fime", lat: 25.7281, lng: -100.3108, user_id: "demo-ana", user_nombre: "Ana Garcia", user_avatar: "AG", user_rating: 4.8, estado: "abierta", tags: ["FIME"], created_at: new Date(Date.now() - 1000 * 60 * 90).toISOString() },
  { id: "demo-m3", titulo: "Guardar lugar para tramite", descripcion: "Ocupo apoyo para guardar turno mientras llego a rectoria.", reward: 2, reward_type: "time", edificio: "Rectoria", salon: "", es_linea: false, building_id: "rectoria", lat: 25.7255, lng: -100.3128, user_id: "demo-luis", user_nombre: "Luis Martinez", user_avatar: "LM", user_rating: 4.6, estado: "en_curso", accepted_by: "demo-ana", accepted_by_nombre: "Ana Garcia", tags: ["Rapida"], created_at: new Date(Date.now() - 1000 * 60 * 12).toISOString() },
];

const seedFor = table => ({
  usuarios: DEMO_USERS,
  misiones: DEMO_MISIONES,
  comentarios: [],
  mensajes: [],
  resenas: [],
}[table] || []);

const readLocal = table => {
  try {
    const key = `pu_${table}`;
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw);
    const seed = seedFor(table);
    localStorage.setItem(key, JSON.stringify(seed));
    return seed;
  } catch {
    return seedFor(table);
  }
};

const writeLocal = (table, rows) => {
  localStorage.setItem(`pu_${table}`, JSON.stringify(rows));
  return rows;
};

const newId = table => `${table}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const eqValue = (q, field) => q.match(new RegExp(`${field}=eq\\.([^&,)]+)`))?.[1];

function localGet(table, q = "") {
  let rows = [...readLocal(table)];
  const idIn = q.match(/id=in\.\(([^)]+)\)/)?.[1];
  if (idIn) {
    const ids = idIn.split(",").map(v => v.trim());
    rows = rows.filter(r => ids.includes(String(r.id)));
  }
  ["id", "estado", "mision_id", "para_user_id", "de_user_id", "user_id", "accepted_by", "matricula", "matricula_hash"].forEach(field => {
    const value = eqValue(q, field);
    if (value) rows = rows.filter(r => String(r[field]) === value);
  });
  if (table === "mensajes" && q.includes("or=(")) {
    const ids = [...q.matchAll(/(?:de_user_id|para_user_id)\.eq\.([^,)]+)/g)].map(m => m[1]);
    if (ids.length >= 2) {
      const [a, b] = ids;
      rows = rows.filter(r =>
        (String(r.de_user_id) === a && String(r.para_user_id) === b) ||
        (String(r.de_user_id) === b && String(r.para_user_id) === a)
      );
    }
  }
  rows.sort((a, b) => q.includes("order=created_at.asc")
    ? new Date(a.created_at || 0) - new Date(b.created_at || 0)
    : new Date(b.created_at || 0) - new Date(a.created_at || 0));
  return rows;
}

function localInsert(table, data) {
  const rows = readLocal(table);
  const row = { id: newId(table), created_at: new Date().toISOString(), ...data };
  writeLocal(table, [row, ...rows]);
  return [row];
}

function localPatch(table, id, data) {
  const rows = readLocal(table);
  let patched = null;
  const next = rows.map(row => {
    if (String(row.id) !== String(id)) return row;
    patched = { ...row, ...data, updated_at: new Date().toISOString() };
    return patched;
  });
  writeLocal(table, next);
  return patched ? [patched] : [];
}

async function sbFetch(path, opts = {}) {
  if (!canUseSupabase) throw new Error("SIN_CONFIG");
  const url = `${PROJECT_URL}/rest/v1/${path}`;
  const { prefer = "return=representation", extraHeaders = {}, ...rest } = opts;
  let res;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    res = await fetch(url, {
      ...rest,
      signal: rest.signal || controller.signal,
      headers: {
        apikey: ANON_KEY,
        Authorization: `Bearer ${ANON_KEY}`,
        "Content-Type": "application/json",
        Prefer: prefer,
        ...extraHeaders,
      },
    });
  } catch (e) {
    clearTimeout(timer);
    throw new Error("SIN_CONEXION");
  }
  clearTimeout(timer);
  const text = await res.text();
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try { const j = JSON.parse(text); msg = j.message || j.hint || j.error || text || msg; } catch (_) {}
    throw new Error(msg);
  }
  if (!text) return null;
  try { return JSON.parse(text); } catch (_) { return null; }
}

const stripKeys = (obj, keys) =>
  Object.fromEntries(Object.entries(obj).filter(([k]) => !keys.includes(k)));
const schemaError = e => /column|schema cache|Could not find|does not exist|matricula|accepted_|completed_at|canceled_at|image_url|photo_url|u_points|social_status/i.test(e?.message || "");
const connectionError = e => e?.message === "SIN_CONEXION" || /Failed to fetch|NetworkError|No such host|aborted/i.test(e?.message || "");
const stripOptional = (table, data) => stripKeys(data, OPTIONAL_COLUMNS[table] || []);
const hasOptional = (table, data) => (OPTIONAL_COLUMNS[table] || []).some(k => Object.prototype.hasOwnProperty.call(data, k));

const db = {
  get: async (t, q = "") => {
    try { return await sbFetch(`${t}?${q}&order=created_at.desc`); }
    catch (e) {
      console.warn(`consulta fallida (${t}):`, e.message);
      if (!canUseSupabase || connectionError(e)) return localGet(t, q);
      return [];
    }
  },
  insert: async (t, d) => {
    try { return await sbFetch(t, { method: "POST", body: JSON.stringify(d) }); }
    catch (e) {
      if (schemaError(e) && hasOptional(t, d)) {
        try {
          return await sbFetch(t, { method: "POST", body: JSON.stringify(stripOptional(t, d)) });
        } catch (retryError) {
          console.warn(`guardado local (${t}):`, retryError.message);
          return localInsert(t, d);
        }
      }
      console.warn(`guardado local (${t}):`, e.message);
      return localInsert(t, d);
    }
  },
  patch: async (t, id, d) => {
    try { return await sbFetch(`${t}?id=eq.${id}`, { method: "PATCH", prefer: "return=representation", body: JSON.stringify(d) }); }
    catch (e) {
      if (schemaError(e) && hasOptional(t, d)) {
        try {
          return await sbFetch(`${t}?id=eq.${id}`, {
            method: "PATCH",
            prefer: "return=representation",
            body: JSON.stringify(stripOptional(t, d))
          });
        } catch (retryError) {
          console.warn(`actualizacion local (${t}):`, retryError.message);
          return localPatch(t, id, d);
        }
      }
      console.warn(`actualizacion local (${t}):`, e.message);
      return localPatch(t, id, d);
    }
  },
};

// ── Realtime WebSocket ────────────────────────────────────────────
function subscribe(table, cb) {
  if (!canUseSupabase) return () => {};
  const wsBase = PROJECT_URL.replace("https://", "wss://");
  let ws, ping, stopped = false;
  const connect = () => {
    if (stopped) return;
    try {
      ws = new WebSocket(`${wsBase}/realtime/v1/websocket?apikey=${ANON_KEY}&vsn=1.0.0`);
      ws.onopen = () => {
        ws.send(JSON.stringify({
          topic: `realtime:public:${table}`, event: "phx_join",
          payload: { config: { postgres_changes: [{ event: "*", schema: "public", table }] } },
          ref: "1",
        }));
        ping = setInterval(() => ws.readyState === 1 &&
          ws.send(JSON.stringify({ topic: "phoenix", event: "heartbeat", payload: {}, ref: null })), 25000);
      };
      ws.onmessage = e => {
        try { const m = JSON.parse(e.data); if (m.payload?.data) cb(); } catch {}
      };
      ws.onclose = () => { clearInterval(ping); if (!stopped) setTimeout(connect, 4000); };
    } catch {}
  };
  connect();
  return () => { stopped = true; clearInterval(ping); ws?.close(); };
}

const rwFallback = {
  money: { icon: "💰", color: "#34D399", glow: "rgba(52,211,153,.25)", label: v => `$${v} MXN` },
  time:  { icon: "⏱", color: "#FBBF24", glow: "rgba(251,191,36,.25)",  label: v => `${v} hrs` },
  study: { icon: "📚", color: "#A78BFA", glow: "rgba(167,139,250,.25)", label: v => `${v}h` },
};
const rwGet = (rwMap, t) => rwMap[t] || rwFallback[t] || rwFallback.money;

// ─────────────────────────────────────────────────────────────────
//  UTILS
// ─────────────────────────────────────────────────────────────────
const inits = (n = "") => n.trim().split(/\s+/).map(w => w[0]).join("").toUpperCase().slice(0, 2) || "?";
const pal   = (n = "") => `hsl(${n.split("").reduce((a, c) => a + c.charCodeAt(0), 0) % 360},45%,45%)`;
const cleanMatricula = v => (v || "").replace(/\D/g, "").slice(0, 8);
const validMatricula = v => /^\d{7,8}$/.test(v);
const hashMatricula = async mat => {
  try {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`punto-u:${mat}`));
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return `local-${mat}`;
  }
};
const maskMatricula = (v, noLabel = "Sin matrícula") => {
  const m = cleanMatricula(v);
  return m ? `****${m.slice(-4)}` : noLabel;
};
const cleanText = (v = "", max = 500) =>
  String(v).replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const cleanMultiline = (v = "", max = 900) =>
  String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ").trim().slice(0, max);
const cleanReward = value => {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.min(5000, Math.max(1, Math.round(n * 100) / 100));
};
const safeImageSrc = src => {
  if (!src || typeof src !== "string") return "";
  if (/^data:image\/(png|jpe?g|webp);base64,/i.test(src)) return src;
  if (/^https:\/\/[^\s"'<>]+$/i.test(src)) return src;
  return "";
};
const localUserValue = (id, key) => {
  try { return id ? localStorage.getItem(`pu_${key}_${id}`) : null; } catch { return null; }
};
const setLocalUserValue = (id, key, value) => {
  try { if (id) localStorage.setItem(`pu_${key}_${id}`, String(value)); } catch {}
};
const fileToImageDataUrl = (file, maxSide = 900, quality = 0.78) => new Promise((resolve, reject) => {
  if (!file) return resolve("");
  if (!/^image\/(png|jpe?g|webp)$/i.test(file.type)) return reject(new Error("Solo se permiten imagenes PNG, JPG o WebP."));
  if (file.size > 5 * 1024 * 1024) return reject(new Error("La imagen pesa demasiado. Usa una menor a 5 MB."));
  const reader = new FileReader();
  reader.onerror = () => reject(new Error("No se pudo leer la imagen."));
  reader.onload = () => {
    const img = new Image();
    img.onerror = () => reject(new Error("No se pudo procesar la imagen."));
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/jpeg", quality));
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
});
const normalizeUser = u => u ? ({
  ...u,
  u_points: Number.isFinite(Number(u.u_points)) ? Number(u.u_points) : Number(localUserValue(u.id, "u_points") || 50),
  photo_url: safeImageSrc(u.photo_url),
  social_status: cleanText(u.social_status || "", 90),
}) : u;
const uPointsForMission = m => {
  const reward = cleanReward(m?.reward || 0);
  if (m?.reward_type === "time" || m?.reward_type === "study") return Math.round(reward * 60 / UPOINT_MIN_RATE);
  return Math.round(reward / UPOINT_MXN_RATE);
};
const uPointEquiv = points => {
  const p = Math.max(0, Math.round(Number(points) || 0));
  return { points: p, mxn: p * UPOINT_MXN_RATE, min: p * UPOINT_MIN_RATE };
};

// ─────────────────────────────────────────────────────────────────
//  DESIGN TOKENS  — estética "editorial universitario nocturno"
// ─────────────────────────────────────────────────────────────────
const T = {
  // backgrounds
  bg0:   "#060810",   // deepest
  bg1:   "#0B0F1A",   // page bg
  bg2:   "#101622",   // card bg
  bg3:   "#151C2E",   // raised card
  // borders
  ln:    "#1C2640",
  ln2:   "#243050",
  // text
  tx1:   "#EEF2FF",
  tx2:   "#8899BB",
  tx3:   "#4A5C7A",
  // accent
  a1:    "#4F8EF7",
  a2:    "#2563EB",
  aG:    "rgba(79,142,247,.18)",
  // status
  ok:    "#34D399",
  warn:  "#FBBF24",
  err:   "#F87171",
  // special
  gold:  "#FBBF24",
};


// ─────────────────────────────────────────────────────────────────
//  PRIMITIVES
// ─────────────────────────────────────────────────────────────────
const Av = ({ name = "?", size = 40, color, sx = {}, src = "", onClick }) => (
  <div onClick={onClick} style={{
    width: size, height: size, borderRadius: "50%", flexShrink: 0,
    background: `linear-gradient(135deg, ${color || pal(name)}, ${color || pal(name)}88)`,
    display: "flex", alignItems: "center", justifyContent: "center",
    fontSize: Math.max(9, size * 0.33), fontWeight: 800, color: "#fff",
    letterSpacing: -0.3, border: `1.5px solid rgba(255,255,255,.08)`, ...sx,
    overflow: "hidden", cursor: onClick ? "pointer" : sx.cursor,
  }}>
    {safeImageSrc(src)
      ? <img src={safeImageSrc(src)} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      : inits(name)}
  </div>
);

const StarsRow = ({ v = 0, size = 12, editable = false, onChange }) => (
  <span style={{ display: "inline-flex", gap: 1 }}>
    {[1,2,3,4,5].map(s => (
      <span key={s} onClick={() => editable && onChange?.(s)}
        style={{ fontSize: size, cursor: editable ? "pointer" : "default",
          color: s <= Math.round(v) ? T.gold : T.ln2, transition: "color .12s" }}>★</span>
    ))}
  </span>
);

const Chip = ({ label, icon, color = T.a1 }) => (
  <span style={{ display: "inline-flex", alignItems: "center", gap: 4,
    background: `${color}18`, border: `1px solid ${color}35`,
    borderRadius: 99, padding: "3px 10px", fontSize: 10.5, fontWeight: 600, color }}>
    {icon && <span>{icon}</span>}{label}
  </span>
);

const Toggle = ({ on, onClick, label }) => (
  <div onClick={onClick} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer", padding: "2px 0" }}>
    <span style={{ fontSize: 13, color: T.tx1 }}>{label}</span>
    <div style={{ width: 42, height: 23, borderRadius: 12,
      background: on ? T.a1 : T.ln, position: "relative", transition: "background .2s", flexShrink: 0 }}>
      <div style={{ position: "absolute", top: 3, left: on ? 22 : 3,
        width: 17, height: 17, borderRadius: "50%", background: "#fff", transition: "left .2s" }} />
    </div>
  </div>
);

function FacPill({ id, label, active, cnt, onClick }) {
  return (
    <button onClick={onClick} style={{
      flexShrink: 0, background: active ? `${T.a1}18` : T.bg3,
      border: `1px solid ${active ? T.a1 : T.ln}`,
      borderRadius: 8, padding: "4px 9px", cursor: "pointer",
      fontFamily: "inherit", transition: "all .14s",
      display: "flex", alignItems: "center", gap: 5,
    }}>
      <span style={{ fontSize: 10.5, fontWeight: 700, color: active ? T.a1 : T.tx2 }}>{label}</span>
      {cnt > 0 && <span style={{ fontSize: 9, background: T.a1, color: "#fff",
        borderRadius: 99, padding: "1px 5px", fontWeight: 800 }}>{cnt}</span>}
    </button>
  );
}

const Field = ({ label, req, hint, ...props }) => (
  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
    {label && <label style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: 0.8,
      color: req ? T.a1 : T.tx3, textTransform: "uppercase" }}>{label}{req && " *"}</label>}
    {hint && <div style={{ fontSize: 10, color: T.tx3, marginTop: -2 }}>{hint}</div>}
    <input {...props} style={{
      background: T.bg0, border: `1px solid ${T.ln}`, borderRadius: 10,
      padding: "10px 13px", color: T.tx1, fontSize: 13, width: "100%",
      fontFamily: "inherit", outline: "none", transition: "border-color .15s", ...props.style,
    }} onFocus={e => e.target.style.borderColor = T.a1}
       onBlur={e => e.target.style.borderColor = T.ln} />
  </div>
);

const TArea = ({ label, ...props }) => (
  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
    {label && <label style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: 0.8, color: T.tx3, textTransform: "uppercase" }}>{label}</label>}
    <textarea {...props} style={{
      background: T.bg0, border: `1px solid ${T.ln}`, borderRadius: 10,
      padding: "10px 13px", color: T.tx1, fontSize: 13, width: "100%",
      fontFamily: "inherit", outline: "none", resize: "none", transition: "border-color .15s", ...props.style,
    }} onFocus={e => e.target.style.borderColor = T.a1}
       onBlur={e => e.target.style.borderColor = T.ln} />
  </div>
);

const ImagePick = ({ label, value, onChange, round = false }) => {
  const [err, setErr] = useState("");
  const pick = async e => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setErr("");
    try {
      onChange(await fileToImageDataUrl(file));
    } catch (error) {
      setErr(error.message);
    }
  };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {label && <div style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: .8,
        color: T.tx3, textTransform: "uppercase" }}>{label}</div>}
      <div style={{ display: "flex", gap: 9, alignItems: "center" }}>
        <label className="tap" style={{
          width: round ? 58 : 86, height: round ? 58 : 58, borderRadius: round ? "50%" : 12,
          background: T.bg3, border: `1px solid ${T.ln}`, overflow: "hidden",
          display: "flex", alignItems: "center", justifyContent: "center",
          color: T.tx3, fontSize: 18, cursor: "pointer", flexShrink: 0,
        }}>
          {safeImageSrc(value)
            ? <img src={safeImageSrc(value)} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            : "📷"}
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={pick} style={{ display: "none" }} />
        </label>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 11, color: T.tx2, lineHeight: 1.45 }}>
            Toca para elegir una imagen. Se guarda comprimida para que cargue rapido.
          </div>
          {value && <button onClick={() => onChange("")} style={{
            marginTop: 5, background: "transparent", border: "none", color: T.err,
            fontSize: 10.5, textDecoration: "underline", padding: 0,
          }}>Quitar imagen</button>}
          {err && <div style={{ fontSize: 10, color: T.err, marginTop: 4 }}>{err}</div>}
        </div>
      </div>
    </div>
  );
};

const Btn = ({ children, onClick, disabled, v = "fill", sz = "md", sx = {} }) => {
  const sizes = { sm: "7px 13px", md: "11px 18px", lg: "13px 22px" };
  const vars = {
    fill:    { background: disabled ? T.ln : `linear-gradient(135deg,${T.a1},${T.a2})`, color: disabled ? T.tx3 : "#fff", boxShadow: disabled ? "none" : `0 4px 20px ${T.aG}`, border: "none" },
    ghost:   { background: "transparent", color: T.tx2, border: `1px solid ${T.ln}` },
    success: { background: `${T.ok}18`, color: T.ok, border: `1px solid ${T.ok}35` },
    danger:  { background: `${T.err}18`, color: T.err, border: `1px solid ${T.err}35` },
  };
  return (
    <button disabled={disabled} onClick={onClick} className="tap" style={{
      ...vars[v], borderRadius: 11, padding: sizes[sz], fontSize: sz === "sm" ? 12 : sz === "lg" ? 14 : 13,
      fontWeight: 700, cursor: disabled ? "not-allowed" : "pointer", fontFamily: "inherit",
      display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
      transition: "all .15s", ...sx,
    }}>{children}</button>
  );
};

const BackBtn = ({ onClick }) => (
  <button onClick={onClick} className="tap" style={{
    width: 36, height: 36, borderRadius: 10, background: T.bg2,
    border: `1px solid ${T.ln}`, color: T.tx1, fontSize: 15, cursor: "pointer",
    display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
  }}>←</button>
);

const Spin = ({ n = 22 }) => (
  <div style={{ display: "flex", justifyContent: "center", padding: 28 }}>
    <div style={{ width: n, height: n, border: `2.5px solid ${T.ln}`,
      borderTopColor: T.a1, borderRadius: "50%", animation: "spin .7s linear infinite" }} />
  </div>
);

const Divider = ({ my = 2 }) => <div style={{ height: 1, background: T.ln, margin: `${my}px 0` }} />;

// ── Connection error overlay ──────────────────────────────────────
function ConnError({ onRetry }) {
  const { t } = useLanguage();
  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center",
      justifyContent: "center", padding: "30px 24px", gap: 14, textAlign: "center" }}>
      <div style={{ fontSize: 44 }}>📡</div>
      <div style={{ fontFamily: "'Playfair Display', serif", fontSize: 20, color: T.tx1 }}>{t.noConnection}</div>
      <div style={{ fontSize: 12, color: T.tx2, lineHeight: 1.7, maxWidth: 280 }}>
        {t.noConnectionDb}<br/>{t.noConnectionHint}
      </div>
      <Btn onClick={onRetry} sx={{ marginTop: 6 }}>🔄 {t.retry}</Btn>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
//  MAPA LEAFLET
// ─────────────────────────────────────────────────────────────────
function LeafletMap({ misiones, onBuilding, onQuest }) {
  const { t, facultyLabel, rw, lang, localizeMission } = useLanguage();
  const divRef = useRef(null);
  const mapRef = useRef(null);
  const mksRef = useRef({});
  const [ready, setReady] = useState(!!window.L);

  useEffect(() => {
    if (window.L) { setReady(true); return; }
    if (!document.getElementById("lf-css")) {
      const l = document.createElement("link");
      l.id = "lf-css"; l.rel = "stylesheet";
      l.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
      document.head.appendChild(l);
    }
    const s = document.createElement("script");
    s.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
    s.onload = () => setReady(true);
    document.head.appendChild(s);
  }, []);

  useEffect(() => {
    if (!ready || !divRef.current || mapRef.current) return;
    const L = window.L;
    const map = L.map(divRef.current, { center: [25.7252, -100.3135], zoom: 16, minZoom: 14, maxZoom: 19 });
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19 }).addTo(map);
    divRef.current.style.filter = "invert(1) hue-rotate(180deg) brightness(.78) saturate(.55)";
    mapRef.current = map;
  }, [ready]);

  useEffect(() => {
    if (!mapRef.current || !window.L) return;
    const L = window.L, map = mapRef.current;
    Object.values(mksRef.current).forEach(m => map.removeLayer(m));
    mksRef.current = {};
    const active = misiones.filter(m => m.estado === "abierta");

    FACULTADES.forEach(f => {
      const cnt = active.filter(m => m.building_id === f.id).length;
      const sz = cnt > 0 ? 36 : 24;
      const fLabel = facultyLabel(f.id);
      const missionWord = cnt === 1 ? t.mapPopupMission : t.mapPopupMissions;
      const icon = L.divIcon({
        className: "",
        html: `<div style="width:${sz}px;height:${sz}px;
          background:${cnt > 0 ? "rgba(79,142,247,.2)" : "rgba(11,15,26,.9)"};
          border:${cnt > 0 ? "2px solid #4F8EF7" : "1px solid #1C2640"};
          border-radius:9px;display:flex;align-items:center;justify-content:center;
          font-size:11px;color:${cnt > 0 ? "#7BB3FA" : "#4A5C7A"};font-weight:800;
          box-shadow:${cnt > 0 ? "0 0 14px rgba(79,142,247,.4)" : "none"};
          cursor:pointer">${cnt > 0 ? cnt : "·"}</div>`,
        iconSize: [sz, sz], iconAnchor: [sz/2, sz/2], popupAnchor: [0, -sz/2-4],
      });
      const mk = L.marker([f.lat, f.lng], { icon }).addTo(map)
        .bindPopup(`<div style="font-family:system-ui;padding:2px">
          <b style="font-size:12px;color:#EEF2FF">${fLabel}</b><br>
          <span style="font-size:10px;color:#8899BB">${cnt} ${missionWord}</span><br>
          <button onclick="window.__pu_b('${f.id}')" style="margin-top:6px;background:#4F8EF7;border:none;
          border-radius:7px;padding:4px 10px;color:#fff;font-size:11px;cursor:pointer">${t.mapPopupView}</button>
        </div>`);
      mksRef.current[`f_${f.id}`] = mk;
    });

    active.forEach((m, i) => {
      const f = FACULTADES.find(x => x.id === m.building_id);
      if (!f) return;
      const lm = localizeMission(m);
      const angle = (i * 64) * Math.PI / 180;
      const cfg = rwGet(rw, m.reward_type);
      const icon = L.divIcon({
        className: "",
        html: `<div style="width:30px;height:30px;background:${cfg.color};border-radius:50%;
          border:2.5px solid #060810;display:flex;align-items:center;justify-content:center;
          font-size:14px;box-shadow:0 2px 12px ${cfg.color}99;cursor:pointer">${cfg.icon}</div>`,
        iconSize: [30, 30], iconAnchor: [15, 15], popupAnchor: [0, -18],
      });
      const mk = L.marker([f.lat + Math.sin(angle) * .00009, f.lng + Math.cos(angle) * .00009], { icon })
        .addTo(map)
        .bindPopup(`<div style="font-family:system-ui;padding:2px">
          <b style="font-size:12px;color:#EEF2FF">${lm.titulo}</b><br>
          <span style="color:${cfg.color};font-size:10px;font-weight:700">${cfg.icon} ${cfg.label(m.reward)}</span><br>
          <button onclick="window.__pu_q('${m.id}')" style="margin-top:6px;background:#4F8EF7;border:none;
          border-radius:7px;padding:4px 10px;color:#fff;font-size:11px;cursor:pointer">${t.mapPopupView}</button>
        </div>`);
      mksRef.current[`q_${m.id}`] = mk;
    });
  }, [misiones, ready, lang, t, facultyLabel, rw, localizeMission]);

  useEffect(() => {
    window.__pu_b = onBuilding;
    window.__pu_q = onQuest;
  }, [onBuilding, onQuest]);

  return (
    <div ref={divRef} style={{ width: "100%", height: "100%", background: T.bg0 }}>
      {!ready && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center",
          height: "100%", color: T.tx3, fontSize: 12 }}>{t.loadingMap}</div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
//  ONBOARDING
// ─────────────────────────────────────────────────────────────────
function Onboarding({ onDone }) {
  const { t, facultyLabel, yearLabel } = useLanguage();
  const ob = t.onboarding;
  const [nombre, setNombre] = useState("");
  const [matricula, setMatricula] = useState("");
  const [photoUrl, setPhotoUrl] = useState("");
  const [facId, setFacId]       = useState("fime");
  const [anio, setAnio]         = useState("1° Año");
  const [loading, setLoading] = useState(false);
  const [err, setErr]       = useState("");
  const fac = facultyLabel(facId);

  const handleCreate = async () => {
    const n = cleanText(nombre, 40);
    const mat = cleanMatricula(matricula);
    if (!validMatricula(mat)) { setErr(ob.errMatricula); return; }
    setLoading(true); setErr("");
    try {
      const matHash = await hashMatricula(mat);
      let existing = await db.get("usuarios", `matricula_hash=eq.${matHash}`);
      if (!existing?.length) existing = await db.get("usuarios", `matricula=eq.${mat}`);
      if (existing?.length) {
        const userForApp = normalizeUser({ ...existing[0], matricula: existing[0].matricula || mat, matricula_hash: matHash, matricula_last4: mat.slice(-4) });
        localStorage.setItem("pu_uid", userForApp.id);
        localStorage.setItem(`pu_matricula_${userForApp.id}`, mat);
        setLocalUserValue(userForApp.id, "u_points", userForApp.u_points);
        onDone(userForApp);
        setLoading(false);
        return;
      }
      if (!n) { setErr(ob.errName); setLoading(false); return; }
      const rows = await db.insert("usuarios", {
        nombre: n, matricula_hash: matHash, matricula_last4: mat.slice(-4), avatar: inits(n), facultad: fac, anio,
        photo_url: safeImageSrc(photoUrl), u_points: 50,
        social_status: ob.defaultStatus,
        bio: ob.bioTemplate.replace("{fac}", fac),
      });
      const u = Array.isArray(rows) ? rows[0] : rows;
      if (!u || !u.id) throw new Error("Respuesta inesperada del servidor. Verifica que las tablas estén creadas (corre el SQL en Supabase).");
      const userForApp = normalizeUser({ ...u, matricula: u.matricula || mat, matricula_hash: matHash, matricula_last4: mat.slice(-4), photo_url: u.photo_url || photoUrl });
      localStorage.setItem("pu_uid", u.id);
      localStorage.setItem(`pu_matricula_${u.id}`, mat);
      setLocalUserValue(u.id, "u_points", userForApp.u_points);
      onDone(userForApp);
    } catch (e) {
      if (/duplicate|unique|already exists/i.test(e.message || "")) {
        const rows = await db.get("usuarios", `matricula=eq.${mat}`);
        if (rows?.[0]) {
          const userForApp = normalizeUser({ ...rows[0], matricula: rows[0].matricula || mat });
          localStorage.setItem("pu_uid", userForApp.id);
          localStorage.setItem(`pu_matricula_${userForApp.id}`, mat);
          setLocalUserValue(userForApp.id, "u_points", userForApp.u_points);
          onDone(userForApp);
          setLoading(false);
          return;
        }
      }
      if (e.noConn || e.message === "SIN_CONEXION" || e.message.includes("Failed to fetch") || e.message.includes("NetworkError")) {
        setErr(ob.errNoConn);
      } else if (e.message.includes("relation") || e.message.includes("does not exist")) {
        setErr(ob.errNoTable);
      } else {
        setErr(e.message.slice(0, 220));
      }
    }
    setLoading(false);
  };

  const avatarColor = pal(nombre || "nuevo");

  return (
    <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column",
      justifyContent: "safe center", padding: "24px 22px 0", gap: 20 }}>

      <div style={{ textAlign: "center", paddingBottom: 4 }}>
        <div style={{ fontFamily: "'Playfair Display', Georgia, serif",
          fontSize: 54, color: T.tx1, lineHeight: 1, letterSpacing: -2,
          textShadow: `0 0 80px ${T.aG}` }}>
          punto<span style={{ color: T.a1 }}>U</span>
        </div>
        <div style={{ fontSize: 10, color: T.tx3, letterSpacing: 3, marginTop: 6,
          textTransform: "uppercase" }}>{t.tagline}</div>
        <div style={{ width: 40, height: 2, background: T.a1, margin: "10px auto 0",
          borderRadius: 2, opacity: .6 }} />
      </div>

      <div style={{ background: T.bg2, border: `1px solid ${T.ln}`, borderRadius: 20,
        padding: 20, display: "flex", flexDirection: "column", gap: 16 }}>

        <div style={{ display: "flex", alignItems: "center", gap: 12,
          background: T.bg3, borderRadius: 13, padding: "11px 14px" }}>
          <Av name={nombre || "—"} size={48} color={avatarColor} src={photoUrl} />
          <div>
            <div style={{ fontSize: 15, fontWeight: 700, color: T.tx1, lineHeight: 1.2 }}>
              {nombre || <span style={{ color: T.tx3 }}>{ob.namePlaceholder}</span>}
            </div>
            <div style={{ fontSize: 11, color: T.a1, marginTop: 3 }}>{fac} · {yearLabel(anio)}</div>
            <div style={{ fontSize: 10, color: validMatricula(matricula) ? T.ok : T.tx3, marginTop: 3 }}>
              {validMatricula(matricula) ? `${t.profile.matricula} ${maskMatricula(matricula)}` : ob.matriculaPending}
            </div>
          </div>
        </div>

        <ImagePick label={ob.photo} value={photoUrl} onChange={setPhotoUrl} round />

        <Field label={ob.fullName} req value={nombre}
          onChange={e => setNombre(e.target.value)} placeholder={ob.nameExample} maxLength={40}
          onKeyDown={e => e.key === "Enter" && handleCreate()} />

        <Field label={ob.matricula} req value={matricula}
          onChange={e => setMatricula(cleanMatricula(e.target.value))}
          placeholder={ob.matriculaExample} inputMode="numeric" maxLength={8}
          hint={ob.matriculaHint} />

        <div>
          <div style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: .8,
            color: T.tx3, textTransform: "uppercase", marginBottom: 7 }}>{ob.faculty}</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
            {FACULTADES.map(f => (
              <button key={f.id} onClick={() => setFacId(f.id)} style={{
                background: facId === f.id ? `${T.a1}18` : T.bg3,
                border: `1px solid ${facId === f.id ? T.a1 : T.ln}`,
                borderRadius: 7, padding: "4px 9px", fontSize: 10.5, fontWeight: 600,
                color: facId === f.id ? T.a1 : T.tx3, cursor: "pointer",
                fontFamily: "inherit", transition: "all .12s",
              }}>{facultyLabel(f.id)}</button>
            ))}
          </div>
        </div>

        <div>
          <div style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: .8,
            color: T.tx3, textTransform: "uppercase", marginBottom: 7 }}>{ob.year}</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
            {YEAR_OPTIONS.map(y => (
              <button key={y.es} onClick={() => setAnio(y.es)} style={{
                background: anio === y.es ? `${T.a1}18` : T.bg3,
                border: `1px solid ${anio === y.es ? T.a1 : T.ln}`,
                borderRadius: 7, padding: "4px 9px", fontSize: 10.5, fontWeight: 600,
                color: anio === y.es ? T.a1 : T.tx3, cursor: "pointer",
                fontFamily: "inherit", transition: "all .12s",
              }}>{yearLabel(y.es)}</button>
            ))}
          </div>
        </div>

        {err && (
          <div style={{ background: `${T.err}12`, border: `1px solid ${T.err}35`,
            borderRadius: 10, padding: "10px 13px", fontSize: 12, color: T.err,
            lineHeight: 1.5 }}>⚠️ {err}</div>
        )}

        <Btn onClick={handleCreate} disabled={loading || !validMatricula(matricula)} sz="lg"
          sx={{ width: "100%", marginTop: 2 }}>
          {loading ? ob.creating : ob.enter}
        </Btn>
      </div>

      <div style={{ textAlign: "center", fontSize: 10, color: T.tx3, lineHeight: 1.6 }}>
        {ob.footer1}<br />
        {ob.footer2}
      </div>

      <LanguageBar compact />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
//  QUEST CARD  (reutilizable)
// ─────────────────────────────────────────────────────────────────
function QuestCard({ m, onClick }) {
  const { rw, ago, facultyLabelFromText, t } = useLanguage();
  const cfg = rwGet(rw, m.reward_type);
  const building = m.es_linea ? t.online : (facultyLabelFromText(m.edificio) || m.edificio);
  return (
    <div onClick={onClick} className="tap" style={{
      background: T.bg2, border: `1px solid ${T.ln}`, borderRadius: 16,
      padding: "12px 13px", cursor: "pointer", position: "relative", overflow: "hidden",
      transition: "border-color .14s",
    }}
      onMouseEnter={e => e.currentTarget.style.borderColor = T.ln2}
      onMouseLeave={e => e.currentTarget.style.borderColor = T.ln}>
      {/* left accent */}
      <div style={{ position: "absolute", left: 0, top: 0, width: 3, height: "100%",
        background: `linear-gradient(to bottom, ${cfg.color}, ${cfg.color}44)` }} />

      {safeImageSrc(m.image_url) && (
        <img src={safeImageSrc(m.image_url)} alt="" style={{
          width: "calc(100% - 10px)", height: 118, objectFit: "cover",
          borderRadius: 12, margin: "0 0 10px 10px", display: "block",
          border: `1px solid ${T.ln}`,
        }} />
      )}

      <div style={{ paddingLeft: 10, display: "flex", gap: 10, alignItems: "flex-start" }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13.5, fontWeight: 700, color: T.tx1, marginBottom: 3,
            lineHeight: 1.35, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {m.titulo}
          </div>
          <div style={{ fontSize: 10, color: T.tx3, marginBottom: 8 }}>
            🏛 {building}{m.salon && !m.es_linea ? ` · ${m.salon}` : ""}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
            <Av name={m.user_nombre} size={20} />
            <span style={{ fontSize: 11, fontWeight: 600, color: T.tx2 }}>{m.user_nombre}</span>
            {m.user_rating > 0 && <>
              <StarsRow v={m.user_rating} size={9} />
              <span style={{ fontSize: 9, color: T.tx3 }}>{m.user_rating}</span>
            </>}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end",
          gap: 5, flexShrink: 0 }}>
          <div style={{ background: cfg.glow, border: `1px solid ${cfg.color}40`,
            borderRadius: 11, padding: "6px 10px", textAlign: "center",
            boxShadow: `0 0 16px ${cfg.glow}` }}>
            <div style={{ fontSize: 18 }}>{cfg.icon}</div>
            <div style={{ fontSize: 11, fontWeight: 800, color: cfg.color, marginTop: 2 }}>
              {cfg.label(m.reward)}
            </div>
          </div>
          <Chip icon="U" label={`${uPointsForMission(m)} U Points`} color={T.gold} />
          <div style={{ fontSize: 9.5, color: T.tx3 }}>{ago(m.created_at)}</div>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
//  MAIN APP
// ─────────────────────────────────────────────────────────────────
export default function PuntoU() {
  const { t, ago, rw, statusOf, facultyLabel, facultyLabelFromText, yearLabel, localizeMission, lang } = useLanguage();
  /* ── state ── */
  const [me, setMe]                   = useState(null);
  const [authLoad, setAuthLoad]       = useState(true);
  const [misiones, setMisiones]       = useState([]);
  const [mLoad, setMLoad]             = useState(true);
  const [cmts, setCmts]               = useState([]);
  const [msgs, setMsgs]               = useState([]);
  const [perfilData, setPerfilData]   = useState(null);
  const [chatUsers, setChatUsers]     = useState([]);
  const [chatLoad, setChatLoad]       = useState(false);
  const [usuarios, setUsuarios]       = useState([]);
  const [usersLoad, setUsersLoad]     = useState(false);
  const [socialTab, setSocialTab]     = useState("misiones");

  const [screen, setScreen]           = useState("mapa");
  const [navTab, setNavTab]           = useState("mapa");
  const [history, setHistory]         = useState([]);

  const [selMision, setSelMision]     = useState(null);
  const [chatWith, setChatWith]       = useState(null);
  const [perfilUID, setPerfilUID]     = useState(null);
  const [fbuild, setFbuild]           = useState(null);
  const [ftype, setFtype]             = useState("all");
  const [fstatus, setFstatus]         = useState("activas");

  /* nueva misión */
  const [nTitulo, setNTitulo]         = useState("");
  const [nDesc, setNDesc]             = useState("");
  const [nReward, setNReward]         = useState("");
  const [nType, setNType]             = useState("money");
  const [nImage, setNImage]           = useState("");
  const [nBuild, setNBuild]           = useState("fime");
  const [nSalon, setNSalon]           = useState("");
  const [nLinea, setNLinea]           = useState(false);
  const [publishing, setPublishing]   = useState(false);

  /* calificar */
  const [calStars, setCalStars]       = useState(0);
  const [calText, setCalText]         = useState("");
  const [calTipo, setCalTipo]         = useState("");
  const [calLoad, setCalLoad]         = useState(false);

  /* comentarios */
  const [cmtText, setCmtText]         = useState("");
  const [cmtLoad, setCmtLoad]         = useState(false);

  /* chat */
  const [msgText, setMsgText]         = useState("");
  const chatEnd                       = useRef(null);

  /* bio */
  const [editBio, setEditBio]         = useState(false);
  const [bioText, setBioText]         = useState("");
  const [editStatus, setEditStatus]   = useState(false);
  const [statusText, setStatusText]   = useState("");

  useEffect(() => {
    setCalTipo(t.rate.asRequester);
  }, [lang, t.rate.asRequester]);

  /* toast */
  const [toast, setToast]             = useState(null);
  const toastTimer                    = useRef(null);
  const toast$ = (msg, type = "ok") => {
    setToast({ msg, type }); clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2800);
  };

  /* ── auth ── */
  useEffect(() => {
    const uid = localStorage.getItem("pu_uid");
    if (!uid) { setAuthLoad(false); return; }
    // Timeout ensures we never get stuck on the loading screen
    const timer = setTimeout(() => setAuthLoad(false), 5000);
    db.get("usuarios", `id=eq.${uid}`)
      .then(rows => {
        if (rows?.[0]) {
          const localMatricula = localStorage.getItem(`pu_matricula_${rows[0].id}`);
          setMe(normalizeUser({ ...rows[0], matricula: rows[0].matricula || localMatricula || rows[0].matricula_last4 || "" }));
        } else localStorage.removeItem("pu_uid");
      })
      .catch(e => { console.warn("auth error:", e.message); })
      .finally(() => { clearTimeout(timer); setAuthLoad(false); });
  }, []);

  /* ── misiones ── */
  const loadMisiones = useCallback(async () => {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const data = await db.get("misiones", "");
      clearTimeout(timer);
      setMisiones(data || []);
    } catch (e) {
      console.warn("loadMisiones error:", e.message);
    }
    setMLoad(false);
  }, []);
  useEffect(() => { loadMisiones(); }, []);
  useEffect(() => subscribe("misiones", loadMisiones), [loadMisiones]);

  const loadUsuarios = useCallback(async () => {
    setUsersLoad(true);
    try {
      const data = await db.get("usuarios", "");
      setUsuarios((data || []).map(u => normalizeUser({
        ...u,
        matricula: u.matricula || localStorage.getItem(`pu_matricula_${u.id}`) || u.matricula_last4 || "",
      })));
    } catch (e) {
      console.warn("loadUsuarios error:", e.message);
    } finally {
      setUsersLoad(false);
    }
  }, []);
  useEffect(() => { if (me) loadUsuarios(); }, [me?.id, loadUsuarios]);
  useEffect(() => subscribe("usuarios", loadUsuarios), [loadUsuarios]);

  /* ── comentarios ── */
  useEffect(() => {
    if (!selMision) return;
    const load = () =>
      db.get("comentarios", `mision_id=eq.${selMision.id}&order=created_at.asc`)
        .then(d => setCmts(d || [])).catch(() => {});
    load();
    return subscribe("comentarios", load);
  }, [selMision?.id]);

  /* ── mensajes ── */
  useEffect(() => {
    if (!chatWith || !me) return;
    const load = () =>
      db.get("mensajes",
        `or=(and(de_user_id.eq.${me.id},para_user_id.eq.${chatWith.id}),and(de_user_id.eq.${chatWith.id},para_user_id.eq.${me.id}))&order=created_at.asc`)
        .then(d => {
          setMsgs(d || []);
          setTimeout(() => chatEnd.current?.scrollIntoView({ behavior: "smooth" }), 80);
        }).catch(() => {});
    load();
    return subscribe("mensajes", load);
  }, [chatWith?.id, me?.id]);

  /* ── nav helpers ── */
  const push = s => { setHistory(h => [...h, screen]); setScreen(s); };
  const back = () => {
    if (history.length) { setScreen(history[history.length - 1]); setHistory(h => h.slice(0, -1)); }
    else { setScreen("mapa"); setNavTab("mapa"); }
  };
  const navTo = tab => {
    setHistory([]); setNavTab(tab);
    if (tab === "mapa")     { loadMisiones(); setScreen("mapa"); }
    if (tab === "feed")     { setFbuild(null); setFtype("all"); setFstatus("activas"); loadMisiones(); setScreen("feed"); }
    if (tab === "social")   { setFbuild(null); setFtype("all"); setFstatus("activas"); loadMisiones(); loadUsuarios(); setScreen("social"); }
    if (tab === "nueva")    { setScreen("nueva"); }
    if (tab === "chat")     { loadChatUsers(); setScreen("chatlist"); }
    if (tab === "perfil")   { setPerfilUID(me?.id); loadPerfil(me?.id); setScreen("perfil"); }
    if (tab === "wallet")   { loadMisiones(); setScreen("wallet"); }
  };

  const openMision = m => { setSelMision(m); setCmts([]); setCmtText(""); push("detalle"); };
  const openChat   = u => { setChatWith(u); setMsgs([]); setMsgText(""); push("chat"); };
  const openPerfil = uid => { setPerfilUID(uid); setPerfilData(null); loadPerfil(uid); push("perfil"); };

  /* ── load helpers ── */
  const loadChatUsers = async () => {
    if (!me) return;
    setChatLoad(true);
    try {
      const [sent, recv, mine, accepted] = await Promise.all([
        db.get("mensajes", `de_user_id=eq.${me.id}`),
        db.get("mensajes", `para_user_id=eq.${me.id}`),
        db.get("misiones", `user_id=eq.${me.id}`),
        db.get("misiones", `accepted_by=eq.${me.id}`),
      ]);
      const fromMsgs = [...(sent||[]), ...(recv||[])].map(m =>
        m.de_user_id === me.id ? m.para_user_id : m.de_user_id);
      const fromMine = (mine || []).map(m => m.accepted_by).filter(Boolean);
      const fromAccepted = (accepted || []).map(m => m.user_id).filter(Boolean);
      const uids = [...new Set([...fromMsgs, ...fromMine, ...fromAccepted])]
        .filter(id => id && id !== me.id);
      const users = uids.length ? (await db.get("usuarios", `id=in.(${uids.join(",")})`)) || [] : [];
      setChatUsers(users.map(u => normalizeUser({
        ...u,
        matricula: u.matricula || localStorage.getItem(`pu_matricula_${u.id}`) || u.matricula_last4 || "",
      })));
    } catch (e) {
      console.warn("loadChatUsers error:", e.message);
      setChatUsers([]);
    } finally {
      setChatLoad(false);
    }
  };

  const loadPerfil = async uid => {
    if (!uid) return;
    setPerfilData(null);
    try {
      const [[u], resenas] = await Promise.all([
        db.get("usuarios", `id=eq.${uid}`),
        db.get("resenas", `para_user_id=eq.${uid}`),
      ]);
      if (u) {
        const localMatricula = localStorage.getItem(`pu_matricula_${u.id}`);
        setPerfilData(normalizeUser({ ...u, matricula: u.matricula || localMatricula || u.matricula_last4 || "", resenas: resenas || [] }));
      }
    } catch {}
  };

  /* ── actions ── */
  const publicar = async () => {
    const reward = cleanReward(nReward);
    const titulo = cleanText(nTitulo, 90);
    const descripcion = cleanMultiline(nDesc, 800);
    if (!titulo || !reward || !me) return;
    setPublishing(true);
    try {
      const f = FACULTADES.find(x => x.id === nBuild);
      await db.insert("misiones", {
        titulo, descripcion,
        reward, reward_type: nType, u_points: uPointsForMission({ reward, reward_type: nType }),
        edificio: nLinea ? t.online : (facultyLabel(nBuild) || t.newMissionScreen.campus),
        salon: nLinea ? "" : nSalon,
        es_linea: nLinea, building_id: nBuild,
        lat: f?.lat, lng: f?.lng,
        user_id: me.id, user_nombre: me.nombre,
        user_avatar: inits(me.nombre), user_rating: me.rating || 0,
        image_url: safeImageSrc(nImage),
        estado: "abierta", tags: [t.newMissionScreen.tagNew],
      });
      await db.patch("usuarios", me.id, { quests_posted: (me.quests_posted || 0) + 1 });
      setMe(p => ({ ...p, quests_posted: (p.quests_posted || 0) + 1 }));
      setNTitulo(""); setNDesc(""); setNReward(""); setNLinea(false); setNSalon(""); setNImage("");
      await loadMisiones();
      toast$(t.toast.published);
      navTo("feed");
    } catch (e) {
      toast$((e.noConn || e.message === "SIN_CONEXION") ? t.toast.noConn : "Error: " + e.message.slice(0, 60), "err");
    }
    setPublishing(false);
  };

  const aceptarMision = async () => {
    if (!selMision || !me) return;
    try {
      await db.patch("misiones", selMision.id, {
        estado: "en_curso",
        accepted_by: me.id,
        accepted_by_nombre: me.nombre,
        accepted_at: new Date().toISOString(),
      });
      const newComments = await db.insert("comentarios", {
        mision_id: selMision.id, user_id: me.id,
        user_nombre: me.nombre, user_avatar: inits(me.nombre),
        texto: t.detail.acceptedMsg,
      });
      await db.insert("mensajes", {
        de_user_id: me.id, para_user_id: selMision.user_id,
        texto: t.detail.chatOpen.replace("{title}", selMision.titulo),
      });
      setSelMision(p => ({ ...p, estado: "en_curso", accepted_by: me.id, accepted_by_nombre: me.nombre }));
      setCmts(p => [...p, ...newComments]);
      setMisiones(p => p.map(m => m.id === selMision.id ? { ...m, estado: "en_curso", accepted_by: me.id, accepted_by_nombre: me.nombre } : m));
      await loadMisiones();
      toast$(t.toast.accepted);
      const [owner] = await db.get("usuarios", `id=eq.${selMision.user_id}`);
      if (owner) openChat(owner);
    } catch (e) { toast$("Error: " + e.message.slice(0, 60), "err"); }
  };

  const completarMision = async () => {
    if (!selMision || !me) return;
    const helperId = selMision.accepted_by || (selMision.user_id !== me.id ? me.id : null);
    const earned = uPointsForMission(selMision);
    try {
      await db.patch("misiones", selMision.id, {
        estado: "completada",
        completed_at: new Date().toISOString(),
        u_points: earned,
      });
      await db.insert("comentarios", {
        mision_id: selMision.id, user_id: me.id,
        user_nombre: me.nombre, user_avatar: inits(me.nombre),
        texto: t.detail.completedMsg,
      });
      if (helperId === me.id) {
        const nextPoints = (me.u_points || 0) + earned;
        await db.patch("usuarios", me.id, { quests_done: (me.quests_done || 0) + 1, u_points: nextPoints });
        setLocalUserValue(me.id, "u_points", nextPoints);
        setMe(p => normalizeUser({ ...p, quests_done: (p.quests_done || 0) + 1, u_points: nextPoints }));
      } else if (helperId) {
        const [helper] = await db.get("usuarios", `id=eq.${helperId}`);
        if (helper) {
          const nextPoints = (Number(helper.u_points) || Number(localUserValue(helperId, "u_points") || 50)) + earned;
          await db.patch("usuarios", helperId, {
            quests_done: (helper.quests_done || 0) + 1,
            u_points: nextPoints,
          });
          setLocalUserValue(helperId, "u_points", nextPoints);
        }
      }
      setSelMision(p => ({ ...p, estado: "completada", completed_at: new Date().toISOString(), u_points: earned }));
      setMisiones(p => p.map(m => m.id === selMision.id ? { ...m, estado: "completada", u_points: earned } : m));
      toast$(t.toast.completed);
    } catch (e) { toast$("Error: " + e.message.slice(0, 60), "err"); }
  };

  const cancelarMision = async () => {
    if (!selMision || !me || selMision.user_id !== me.id) return;
    try {
      await db.patch("misiones", selMision.id, {
        estado: "cancelada",
        canceled_at: new Date().toISOString(),
      });
      await db.insert("comentarios", {
        mision_id: selMision.id, user_id: me.id,
        user_nombre: me.nombre, user_avatar: inits(me.nombre),
        texto: t.detail.canceledMsg,
      });
      setSelMision(p => ({ ...p, estado: "cancelada" }));
      setMisiones(p => p.map(m => m.id === selMision.id ? { ...m, estado: "cancelada" } : m));
      toast$(t.toast.canceled, "warn");
    } catch (e) { toast$("Error: " + e.message.slice(0, 60), "err"); }
  };

  const enviarCmt = async () => {
    if (!cmtText.trim() || !selMision || !me) return;
    setCmtLoad(true);
    try {
      const rows = await db.insert("comentarios", {
        mision_id: selMision.id, user_id: me.id,
        user_nombre: me.nombre, user_avatar: inits(me.nombre), texto: cleanText(cmtText, 450),
      });
      setCmts(p => [...p, ...(rows || [])]);
      setCmtText("");
    } catch { toast$(t.toast.commentError, "err"); }
    setCmtLoad(false);
  };

  const enviarMsg = async () => {
    if (!msgText.trim() || !chatWith || !me) return;
    const text = cleanText(msgText, 500); setMsgText("");
    try {
      const rows = await db.insert("mensajes", { de_user_id: me.id, para_user_id: chatWith.id, texto: text });
      setMsgs(p => [...p, ...(rows || [])]);
      loadChatUsers();
      setTimeout(() => chatEnd.current?.scrollIntoView({ behavior: "smooth" }), 80);
    }
    catch { toast$(t.toast.sendError, "err"); }
  };

  const enviarCal = async () => {
    if (!calStars || !calText.trim() || !perfilUID || !me) return;
    setCalLoad(true);
    try {
      await db.insert("resenas", {
        de_user_id: me.id, para_user_id: perfilUID,
        de_nombre: me.nombre, de_avatar: inits(me.nombre),
        estrellas: calStars, texto: cleanText(calText, 500), tipo: calTipo,
      });
      const rs = await db.get("resenas", `para_user_id=eq.${perfilUID}`);
      const avg = +(rs.reduce((s, r) => s + r.estrellas, 0) / rs.length).toFixed(1);
      await db.patch("usuarios", perfilUID, { rating: avg, total_reviews: rs.length });
      setCalStars(0); setCalText("");
      await loadPerfil(perfilUID);
      toast$(t.toast.ratingSent); back();
    } catch (e) { toast$("Error: " + e.message.slice(0, 60), "err"); }
    setCalLoad(false);
  };

  const guardarBio = async () => {
    try {
      const bio = cleanMultiline(bioText, 600);
      await db.patch("usuarios", me.id, { bio });
      setMe(p => ({ ...p, bio }));
      setPerfilData(p => p ? { ...p, bio } : p);
      setEditBio(false); toast$(t.toast.bioSaved);
    } catch { toast$(t.toast.saveError, "err"); }
  };

  const guardarStatus = async () => {
    if (!me) return;
    try {
      const social_status = cleanText(statusText, 90);
      await db.patch("usuarios", me.id, { social_status });
      setMe(p => normalizeUser({ ...p, social_status }));
      setPerfilData(p => p ? normalizeUser({ ...p, social_status }) : p);
      setEditStatus(false); toast$(t.toast.profileSaved);
      loadUsuarios();
    } catch { toast$(t.toast.saveError, "err"); }
  };

  const guardarFotoPerfil = async photo_url => {
    if (!me) return;
    try {
      const safe = safeImageSrc(photo_url);
      await db.patch("usuarios", me.id, { photo_url: safe });
      setMe(p => normalizeUser({ ...p, photo_url: safe }));
      setPerfilData(p => p ? normalizeUser({ ...p, photo_url: safe }) : p);
      toast$(t.toast.profileSaved);
      loadUsuarios();
    } catch { toast$(t.toast.saveError, "err"); }
  };

  const salir = () => {
    localStorage.removeItem("pu_uid");
    setMe(null); setPerfilData(null); setChatWith(null); setHistory([]); setScreen("mapa"); setNavTab("mapa");
  };

  const rateTipoLabel = tipo =>
    (tipo === "como solicitante" || tipo === t.rate.asRequester) ? t.rate.requester :
    (tipo === "como ayudante" || tipo === t.rate.asHelper) ? t.rate.helper : tipo;

  /* ── filtered feed ── */
  const feedItems = misiones.filter(m =>
    (!fbuild || m.building_id === fbuild) &&
    (ftype === "all" || m.reward_type === ftype) &&
    (fstatus === "all" ||
      (fstatus === "activas" && ["abierta", "en_curso"].includes(m.estado)) ||
      (fstatus === "cerradas" && ["completada", "cancelada"].includes(m.estado)) ||
      m.estado === fstatus)
  ).map(localizeMission);
  const publicUsers = usuarios
    .filter(u => u.id !== me?.id)
    .sort((a, b) => (b.rating || 0) - (a.rating || 0) || new Date(b.created_at || 0) - new Date(a.created_at || 0));
  const wallet = uPointEquiv(me?.u_points);
  const myCompleted = misiones.filter(m => m.estado === "completada" && (m.accepted_by === me?.id || m.user_id === me?.id));

  /* ── loading ── */
  if (authLoad) return (
    <div style={{ fontFamily: "'Playfair Display',serif", background: T.bg0,
      minHeight: "100vh", display: "flex", justifyContent: "center", alignItems: "center" }}>
      <div style={{ textAlign: "center" }}>
        <div style={{ fontSize: 46, color: T.tx1, letterSpacing: -2 }}>
          punto<span style={{ color: T.a1 }}>U</span>
        </div>
        <Spin n={18} />
      </div>
    </div>
  );

  const ss = { flex: 1, overflow: "hidden", display: "flex", flexDirection: "column" };
  const toastColor = toast?.type === "err" ? T.err : toast?.type === "warn" ? T.warn : T.ok;

  return (
    <div style={{ fontFamily: "'Sora',system-ui,sans-serif",
      background: T.bg1, minHeight: "100vh", height: "100dvh",
      display: "flex", justifyContent: "center", alignItems: "stretch", padding: 0,
      overflow: "hidden" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400;700&family=Sora:wght@400;500;600;700&display=swap');
        * { box-sizing: border-box; margin: 0; padding: 0; }
        html, body, #root { min-height: 100%; height: 100%; background: ${T.bg1}; overscroll-behavior: none; }
        ::-webkit-scrollbar { width: 3px; }
        ::-webkit-scrollbar-thumb { background: ${T.ln}; border-radius: 3px; }
        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes fadeUp { from { opacity:0; transform:translateY(14px); } to { opacity:1; transform:translateY(0); } }
        @keyframes slideIn { from { opacity:0; transform:translateX(16px); } to { opacity:1; transform:translateX(0); } }
        @keyframes toastIn { from { opacity:0; transform:translateX(-50%) translateY(8px); } to { opacity:1; transform:translateX(-50%) translateY(0); } }
        .tap:active { opacity:.75; transform:scale(.97); }
        button { cursor:pointer; font-family:inherit; }
        input, textarea { font-family:inherit; }
      `}</style>

      {/* ── app shell ── */}
      <div style={{ width: "100%", maxWidth: 520, height: "100dvh", background: T.bg1, borderRadius: 0,
        overflow: "hidden", display: "flex", flexDirection: "column", position: "relative",
        boxShadow: "none", paddingTop: "env(safe-area-inset-top)" }}>

        {!me ? (
          /* ── onboarding ── */
          <div style={{ flex: 1, overflow: "hidden", display: "flex", flexDirection: "column",
            animation: "fadeUp .4s ease" }}>
            <Onboarding onDone={u => { setMe(u); setScreen("mapa"); }} />
          </div>
        ) : (
          /* ── main ── */
          <div style={{ flex: 1, overflow: "hidden", display: "flex", flexDirection: "column" }}>

            {/* ══════ MAPA ══════ */}
            {screen === "mapa" && (
              <div style={{ ...ss, animation: "fadeUp .3s ease" }}>
                <div style={{ padding: "4px 16px 6px", display: "flex",
                  justifyContent: "space-between", alignItems: "center", flexShrink: 0 }}>
                  <div>
                    <div style={{ fontFamily: "'Playfair Display',serif", fontSize: 27,
                      color: T.tx1, lineHeight: 1, letterSpacing: -1 }}>
                      punto<span style={{ color: T.a1 }}>U</span>
                    </div>
                    <div style={{ fontSize: 9.5, color: T.tx3, marginTop: 1 }}>
                      {misiones.filter(m => m.estado === "abierta").length} {t.mapScreen.missionsCount} ·{" "}
                      <span style={{ color: T.ok }}>{t.liveDot}</span>
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <Btn sz="sm" onClick={() => navTo("nueva")}>{t.addMission}</Btn>
                    <Av name={me.nombre} size={32} src={me.photo_url} sx={{ cursor: "pointer" }}
                      onClick={() => navTo("perfil")} />
                  </div>
                </div>

                <div style={{ flex: 1, overflow: "hidden" }}>
                  <LeafletMap misiones={misiones}
                    onBuilding={bid => { setFbuild(bid); setFtype("all"); push("feed"); }}
                    onQuest={qid => { const m = misiones.find(x => x.id === qid); if (m) openMision(m); }}
                  />
                </div>

                {/* stats bar */}
                <div style={{ display: "flex", gap: 6, padding: "6px 12px 4px",
                  background: T.bg2, borderTop: `1px solid ${T.ln}`, flexShrink: 0 }}>
                  {Object.entries(rw).map(([type, cfg]) => {
                    const cnt = misiones.filter(m => m.reward_type === type && m.estado === "abierta").length;
                    const typeLabel = type === "money" ? t.mapScreen.money : type === "time" ? t.mapScreen.time : t.mapScreen.study;
                    return (
                      <div key={type} onClick={() => { setFtype(type); setFbuild(null); push("feed"); }}
                        className="tap" style={{ flex: 1, background: T.bg3,
                          border: `1px solid ${T.ln}`, borderRadius: 12,
                          padding: "8px 6px", cursor: "pointer", textAlign: "center" }}>
                        <div style={{ fontSize: 17 }}>{cfg.icon}</div>
                        <div style={{ fontSize: 17, fontWeight: 800, color: cfg.color,
                          lineHeight: 1.1, marginTop: 2 }}>{cnt}</div>
                        <div style={{ fontSize: 9, color: T.tx3, marginTop: 2 }}>
                          {typeLabel}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ══════ FEED ══════ */}
            {screen === "feed" && (
              <div style={{ ...ss, animation: "slideIn .3s ease" }}>
                {/* header */}
                <div style={{ padding: "8px 14px 0", display: "flex",
                  justifyContent: "space-between", alignItems: "center", flexShrink: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <BackBtn onClick={back} />
                    <div>
                      <div style={{ fontFamily: "'Playfair Display',serif", fontSize: 17, color: T.tx1 }}>
                        {fbuild ? facultyLabel(fbuild) : t.feed.active}
                      </div>
                      <div style={{ fontSize: 10, color: T.tx3 }}>
                        {feedItems.length} {t.feed.available} · <span style={{ color: T.ok }}>{t.liveDot}</span>
                      </div>
                    </div>
                  </div>
                  {fbuild && (
                    <button onClick={() => setFbuild(null)} style={{ background: "none", border: "none",
                      color: T.tx2, fontSize: 10.5, textDecoration: "underline" }}>{t.seeAll}</button>
                  )}
                </div>

                <div style={{ display: "flex", gap: 6, padding: "8px 13px 6px",
                  overflowX: "auto", flexShrink: 0 }}>
                  {[["all", t.feed.all, T.a1], ["money", t.feed.money, T.ok],
                    ["time", t.feed.timeFilter, T.warn], ["study", t.feed.studyFilter, rwGet(rw, "study").color]]
                    .map(([val, lbl, col]) => (
                    <button key={val} onClick={() => setFtype(val)} style={{
                      flexShrink: 0, background: ftype === val ? `${col}18` : "transparent",
                      border: `1px solid ${ftype === val ? col : T.ln}`,
                      borderRadius: 20, padding: "5px 12px", color: ftype === val ? col : T.tx2,
                      fontSize: 11, fontWeight: 600, cursor: "pointer",
                      transition: "all .12s", whiteSpace: "nowrap",
                    }}>{lbl}</button>
                  ))}
                </div>

                <div style={{ display: "flex", gap: 6, padding: "0 13px 8px",
                  overflowX: "auto", flexShrink: 0 }}>
                  {[["activas", t.feed.statusActive, T.ok], ["abierta", t.feed.statusOpen, T.a1],
                    ["en_curso", t.feed.statusProgress, T.warn], ["cerradas", t.feed.statusClosed, T.tx2]]
                    .map(([val, lbl, col]) => (
                    <button key={val} onClick={() => setFstatus(val)} style={{
                      flexShrink: 0, background: fstatus === val ? `${col}18` : "transparent",
                      border: `1px solid ${fstatus === val ? col : T.ln}`,
                      borderRadius: 20, padding: "5px 12px", color: fstatus === val ? col : T.tx2,
                      fontSize: 11, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap",
                    }}>{lbl}</button>
                  ))}
                </div>

                <div style={{ flex: 1, overflowY: "auto", padding: "0 12px 12px",
                  display: "flex", flexDirection: "column", gap: 8 }}>
                  {mLoad ? <Spin /> : feedItems.length === 0 ? (
                    <div style={{ textAlign: "center", padding: "48px 20px", color: T.tx2 }}>
                      <div style={{ fontSize: 36, marginBottom: 10 }}>🔍</div>
                      <div style={{ fontWeight: 600 }}>{t.feed.emptyTitle}</div>
                      <div style={{ fontSize: 11, color: T.tx3, marginTop: 5 }}>
                        {t.feed.emptyBody}
                      </div>
                    </div>
                  ) : feedItems.map(m => (
                    <QuestCard key={m.id} m={m} onClick={() => openMision(m)} />
                  ))}
                </div>
              </div>
            )}

            {/* ══════ SOCIAL ══════ */}
            {screen === "social" && (
              <div style={{ ...ss, animation: "fadeUp .3s ease" }}>
                <div style={{ padding: "8px 14px 10px", flexShrink: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                    <div>
                      <div style={{ fontFamily: "'Playfair Display',serif",
                        fontSize: 25, color: T.tx1, lineHeight: 1 }}>{t.social.title}</div>
                      <div style={{ fontSize: 10.5, color: T.tx3, marginTop: 4 }}>
                        {publicUsers.length} {t.social.people} · {feedItems.length} {t.social.activeMissions}
                      </div>
                    </div>
                    <Btn sz="sm" onClick={() => navTo("nueva")}>{t.addMission}</Btn>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 7, marginTop: 12 }}>
                    {[["misiones", t.social.missions], ["personas", t.social.peopleTab]].map(([id, label]) => (
                      <button key={id} onClick={() => setSocialTab(id)} style={{
                        background: socialTab === id ? `${T.a1}18` : T.bg2,
                        border: `1px solid ${socialTab === id ? T.a1 : T.ln}`,
                        color: socialTab === id ? T.a1 : T.tx2,
                        borderRadius: 11, padding: "9px 6px", fontSize: 12,
                        fontWeight: 800, fontFamily: "inherit",
                      }}>{label}</button>
                    ))}
                  </div>
                </div>

                <div style={{ flex: 1, overflowY: "auto", padding: "0 13px 14px",
                  display: "flex", flexDirection: "column", gap: 9 }}>
                  <div style={{ background: T.bg2, border: `1px solid ${T.ln}`,
                    borderRadius: 16, padding: 12, display: "flex", alignItems: "center", gap: 11 }}>
                    <Av name={me.nombre} src={me.photo_url} size={42} color={T.ok} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13.5, color: T.tx1, fontWeight: 800 }}>{me.nombre}</div>
                      <div style={{ fontSize: 11, color: T.tx3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {me.social_status || t.social.myStatusFallback}
                      </div>
                    </div>
                    <button onClick={() => push("wallet")} style={{
                      background: `${T.gold}18`, color: T.gold, border: `1px solid ${T.gold}35`,
                      borderRadius: 12, padding: "7px 10px", fontSize: 11, fontWeight: 900,
                      fontFamily: "inherit",
                    }}>U {wallet.points}</button>
                  </div>

                  {socialTab === "misiones" ? (
                    <>
                      {mLoad ? <Spin /> : feedItems.length === 0 ? (
                        <div style={{ textAlign: "center", padding: "44px 20px", color: T.tx2 }}>
                          <div style={{ fontSize: 36, marginBottom: 10 }}>📋</div>
                          <div style={{ fontWeight: 700 }}>{t.feed.emptyTitle}</div>
                          <div style={{ fontSize: 11, color: T.tx3, marginTop: 5 }}>{t.feed.emptyBody}</div>
                        </div>
                      ) : feedItems.slice(0, 20).map(m => (
                        <QuestCard key={m.id} m={m} onClick={() => openMision(m)} />
                      ))}
                    </>
                  ) : (
                    <>
                      {usersLoad ? <Spin /> : publicUsers.length === 0 ? (
                        <div style={{ textAlign: "center", padding: "44px 20px", color: T.tx2 }}>
                          <div style={{ fontSize: 36, marginBottom: 10 }}>👥</div>
                          <div style={{ fontWeight: 700 }}>{t.social.noPeople}</div>
                          <div style={{ fontSize: 11, color: T.tx3, marginTop: 5 }}>{t.social.noPeopleHint}</div>
                        </div>
                      ) : publicUsers.map(u => (
                        <div key={u.id} style={{
                          background: T.bg2, border: `1px solid ${T.ln}`, borderRadius: 16,
                          padding: 12, display: "flex", gap: 11, alignItems: "center",
                        }}>
                          <Av name={u.nombre} src={u.photo_url} size={46} />
                          <div onClick={() => openPerfil(u.id)} className="tap" style={{ flex: 1, minWidth: 0, cursor: "pointer" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                              <div style={{ fontSize: 14, color: T.tx1, fontWeight: 800,
                                overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{u.nombre}</div>
                              {u.rating > 0 && <span style={{ fontSize: 10, color: T.gold }}>★ {u.rating}</span>}
                            </div>
                            <div style={{ fontSize: 11, color: T.tx3, marginTop: 2 }}>
                              {facultyLabelFromText(u.facultad)} · {maskMatricula(u.matricula, t.profile.noMatricula)}
                            </div>
                            <div style={{ fontSize: 11.5, color: T.tx2, marginTop: 4,
                              overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {u.social_status || u.bio || t.social.profileFallback}
                            </div>
                          </div>
                          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                            <button onClick={() => openChat(u)} style={{
                              background: `${T.a1}18`, color: T.a1, border: `1px solid ${T.a1}35`,
                              borderRadius: 10, width: 38, height: 32, fontSize: 15,
                            }}>💬</button>
                            <button onClick={() => openPerfil(u.id)} style={{
                              background: T.bg3, color: T.tx2, border: `1px solid ${T.ln}`,
                              borderRadius: 10, width: 38, height: 32, fontSize: 15,
                            }}>👤</button>
                          </div>
                        </div>
                      ))}
                    </>
                  )}
                </div>
              </div>
            )}

            {/* ══════ DETALLE ══════ */}
            {screen === "detalle" && selMision && (() => {
              const m = localizeMission(selMision);
              const cfg = rwGet(rw, m.reward_type);
              const building = m.es_linea ? t.online : (facultyLabelFromText(m.edificio) || m.edificio);
              return (
                <div style={{ ...ss, animation: "slideIn .3s ease", overflowY: "auto" }}>
                  <div style={{ padding: "8px 14px 0",
                    display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                    <BackBtn onClick={back} />
                    <div style={{ fontFamily: "'Playfair Display',serif",
                      fontSize: 16, color: T.tx1, flex: 1 }}>{t.detail.title}</div>
                    <Chip icon={cfg.icon} label={cfg.label(m.reward)} color={cfg.color} />
                  </div>

                  <div style={{ padding: "10px 14px 24px",
                    display: "flex", flexDirection: "column", gap: 10 }}>

                    <div style={{ background: T.bg2, border: `1px solid ${T.ln}`,
                      borderRadius: 16, padding: 14 }}>
                      <div style={{ fontSize: 17, fontWeight: 700, color: T.tx1,
                        marginBottom: 8, lineHeight: 1.35 }}>{m.titulo}</div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginBottom: 8 }}>
                        <Chip label={statusOf(m.estado).label} color={statusOf(m.estado).color} />
                        <Chip label={building} color={T.a1} />
                        <Chip icon="U" label={`${uPointsForMission(m)} U Points`} color={T.gold} />
                        {m.salon && !m.es_linea && <Chip label={m.salon} color={T.tx2} />}
                        {m.es_linea && <Chip label={t.online} color={rwGet(rw, "study").color} />}
                      </div>
                      {safeImageSrc(m.image_url) && (
                        <img src={safeImageSrc(m.image_url)} alt="" style={{
                          width: "100%", maxHeight: 220, objectFit: "cover", borderRadius: 12,
                          border: `1px solid ${T.ln}`, marginBottom: 9,
                        }} />
                      )}
                      {m.descripcion && (
                        <div style={{ fontSize: 12.5, color: T.tx2, lineHeight: 1.75 }}>
                          {m.descripcion}
                        </div>
                      )}
                      <div style={{ fontSize: 10, color: T.tx3, marginTop: 8 }}>
                        {t.detail.published} {ago(m.created_at)}
                        {m.accepted_by_nombre ? ` · ${t.detail.acceptedBy} ${m.accepted_by_nombre}` : ""}
                      </div>
                    </div>

                    <div onClick={() => openPerfil(m.user_id)} className="tap" style={{
                      background: T.bg2, border: `1px solid ${T.ln}`, borderRadius: 16,
                      padding: "11px 13px", cursor: "pointer",
                      display: "flex", alignItems: "center", gap: 11 }}>
                      <Av name={m.user_nombre} size={44} />
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 9.5, color: T.tx3, fontWeight: 700,
                          letterSpacing: .6, marginBottom: 2 }}>{t.detail.postedBy}</div>
                        <div style={{ fontSize: 14, fontWeight: 700, color: T.tx1 }}>
                          {m.user_nombre}
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 5, marginTop: 2 }}>
                          <StarsRow v={m.user_rating || 0} size={11} />
                          <span style={{ fontSize: 10, color: T.tx3 }}>
                            {m.user_rating > 0 ? m.user_rating : t.new}
                          </span>
                        </div>
                      </div>
                      <span style={{ color: T.a1, fontSize: 20 }}>›</span>
                    </div>

                    <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                      {m.user_id !== me.id && m.estado === "abierta" && (
                        <Btn onClick={aceptarMision} sz="lg" sx={{ width: "100%" }}>{t.detail.accept}</Btn>
                      )}
                      {m.estado === "en_curso" && (m.user_id === me.id || m.accepted_by === me.id) && (
                        <Btn v="success" onClick={completarMision} sz="lg" sx={{ width: "100%" }}>{t.detail.complete}</Btn>
                      )}
                      {m.user_id === me.id && ["abierta", "en_curso"].includes(m.estado) && (
                        <Btn v="ghost" onClick={cancelarMision} sz="lg" sx={{ width: "100%" }}>{t.detail.cancel}</Btn>
                      )}
                      {["completada", "cancelada"].includes(m.estado) && (
                        <Btn v={m.estado === "completada" ? "success" : "ghost"} disabled sz="lg" sx={{ width: "100%" }}>
                          {m.estado === "completada" ? t.detail.completed : t.detail.canceled}
                        </Btn>
                      )}
                    </div>

                    <div style={{ background: T.bg2, border: `1px solid ${T.ln}`,
                      borderRadius: 16, padding: 13 }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: T.tx1,
                        marginBottom: 10, display: "flex", alignItems: "center", gap: 6 }}>
                        💬 {t.detail.comments} ({cmts.length})
                        <span style={{ fontSize: 9, color: T.ok, fontWeight: 400 }}>{t.liveDot}</span>
                      </div>

                      <div style={{ maxHeight: 190, overflowY: "auto",
                        display: "flex", flexDirection: "column", gap: 7, marginBottom: 10 }}>
                        {cmts.length === 0 ? (
                          <div style={{ fontSize: 11, color: T.tx3,
                            textAlign: "center", padding: "10px 0" }}>{t.detail.noComments}</div>
                        ) : cmts.map(c => (
                          <div key={c.id} style={{ display: "flex", gap: 8 }}>
                            <Av name={c.user_nombre} size={26} color={c.user_id === me.id ? T.ok : undefined} />
                            <div style={{ flex: 1, background: T.bg3, borderRadius: 10,
                              padding: "7px 11px" }}>
                              <div style={{ display: "flex",
                                justifyContent: "space-between", marginBottom: 2 }}>
                                <span style={{ fontSize: 10.5, fontWeight: 700,
                                  color: c.user_id === me.id ? T.ok : T.tx1 }}>{c.user_nombre}</span>
                                <span style={{ fontSize: 9, color: T.tx3 }}>{ago(c.created_at)}</span>
                              </div>
                              <div style={{ fontSize: 12, color: T.tx2, lineHeight: 1.5 }}>
                                {c.texto}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>

                      <div style={{ display: "flex", gap: 7 }}>
                        <Av name={me.nombre} size={26} color={T.ok} />
                        <input value={cmtText} onChange={e => setCmtText(e.target.value)}
                          onKeyDown={e => e.key === "Enter" && enviarCmt()}
                          placeholder={t.detail.commentPlaceholder}
                          style={{ flex: 1, background: T.bg3, border: `1px solid ${T.ln}`,
                            borderRadius: 20, padding: "7px 13px", color: T.tx1,
                            fontSize: 12, outline: "none" }} />
                        <button onClick={enviarCmt} disabled={!cmtText.trim() || cmtLoad}
                          style={{ background: cmtText.trim() ? T.a1 : T.ln, border: "none",
                            borderRadius: "50%", width: 32, height: 32, color: "#fff",
                            fontSize: 14, display: "flex", alignItems: "center",
                            justifyContent: "center", flexShrink: 0,
                            transition: "background .14s", lineHeight: 1, padding: 0 }}>↑</button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* ══════ NUEVA MISIÓN ══════ */}
            {screen === "nueva" && (
              <div style={{ ...ss, animation: "slideIn .3s ease", overflowY: "auto" }}>
                <div style={{ padding: "8px 14px 10px",
                  display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                  <BackBtn onClick={back} />
                  <div style={{ fontFamily: "'Playfair Display',serif",
                    fontSize: 19, color: T.tx1 }}>{t.newMissionScreen.title}</div>
                </div>

                <div style={{ padding: "0 14px 28px",
                  display: "flex", flexDirection: "column", gap: 13 }}>
                  <Field label={t.newMissionScreen.titleField} req value={nTitulo}
                    onChange={e => setNTitulo(e.target.value)} placeholder={t.newMissionScreen.titlePlaceholder} />

                  <div style={{ display: "flex", gap: 10 }}>
                    <div style={{ flex: 1 }}>
                      <Field label={t.newMissionScreen.reward} req type="number" value={nReward}
                        onChange={e => setNReward(e.target.value)} placeholder="50" />
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: .8,
                        color: T.tx3, textTransform: "uppercase", marginBottom: 6 }}>{t.newMissionScreen.type}</div>
                      <div style={{ display: "flex", gap: 5 }}>
                        {Object.entries(rw).map(([rtype, cfg]) => (
                          <button key={rtype} onClick={() => setNType(rtype)} className="tap" style={{
                            flex: 1, background: nType === rtype ? cfg.glow : T.bg3,
                            border: `2px solid ${nType === rtype ? cfg.color : T.ln}`,
                            borderRadius: 10, padding: "8px 0", fontSize: 19,
                            transition: "all .14s",
                          }}>{cfg.icon}</button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {nReward && (
                    <div style={{ background: rwGet(rw, nType).glow, border: `1px solid ${rwGet(rw, nType).color}40`,
                      borderRadius: 11, padding: "9px 13px", fontSize: 13, fontWeight: 700,
                      color: rwGet(rw, nType).color }}>
                      {rwGet(rw, nType).icon} {t.newMissionScreen.rewardPreview} {rwGet(rw, nType).label(nReward)}
                    </div>
                  )}

                  <div style={{ background: T.bg2, border: `1px solid ${T.ln}`,
                    borderRadius: 16, padding: 13 }}>
                    <div style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: .8,
                      color: T.tx3, textTransform: "uppercase", marginBottom: 10 }}>
                      {t.newMissionScreen.location} <span style={{ fontWeight: 400, color: T.tx3, fontSize: 9 }}>{t.optional}</span>
                    </div>
                    <Toggle on={nLinea} onClick={() => setNLinea(p => !p)} label={t.newMissionScreen.onlineToggle} />
                    {!nLinea && (
                      <>
                        <div style={{ height: 10 }} />
                        <div style={{ fontSize: 9.5, color: T.tx3, fontWeight: 700,
                          letterSpacing: .5, marginBottom: 6 }}>{t.newMissionScreen.faculty}</div>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 10 }}>
                          {FACULTADES.map(f => (
                            <FacPill key={f.id} id={f.id} label={facultyLabel(f.id)} active={nBuild === f.id}
                              cnt={0} onClick={() => setNBuild(f.id)} />
                          ))}
                        </div>
                        <Field label={t.newMissionScreen.room} value={nSalon}
                          onChange={e => setNSalon(e.target.value)}
                          placeholder={t.newMissionScreen.roomPlaceholder} style={{ background: T.bg3 }} />
                      </>
                    )}
                  </div>

                  <TArea label={t.newMissionScreen.description} value={nDesc}
                    onChange={e => setNDesc(e.target.value)}
                    placeholder={t.newMissionScreen.descriptionPlaceholder} rows={3} />

                  <ImagePick label={t.newMissionScreen.image} value={nImage} onChange={setNImage} />

                  <Btn onClick={publicar} disabled={!nTitulo.trim() || !nReward || publishing}
                    sz="lg" sx={{ width: "100%" }}>
                    {publishing ? t.newMissionScreen.publishing :
                      nTitulo.trim() && nReward ? t.newMissionScreen.publish : t.newMissionScreen.incomplete}
                  </Btn>
                </div>
              </div>
            )}

            {/* ══════ PERFIL ══════ */}
            {screen === "perfil" && (() => {
              const u = perfilData;
              const isMe = u?.id === me?.id;
              return (
                <div style={{ ...ss, animation: "slideIn .3s ease", overflowY: "auto" }}>
                  {/* hero */}
                  <div style={{ background: `linear-gradient(170deg,${T.a1}18 0%,transparent 55%)`,
                    padding: "8px 14px 16px", flexShrink: 0 }}>
                    <div style={{ display: "flex", justifyContent: "space-between",
                      alignItems: "center", marginBottom: 14 }}>
                      <BackBtn onClick={back} />
                      {u && !isMe && (
                        <div style={{ display: "flex", gap: 7 }}>
                          <Btn v="ghost" sz="sm" onClick={() => openChat(u)}>{t.profile.chatBtn}</Btn>
                          <Btn sz="sm" onClick={() => { setCalStars(0); setCalText(""); setCalTipo(t.rate.asRequester); push("calificar"); }}>
                            {t.profile.rate}
                          </Btn>
                        </div>
                      )}
                    </div>
                    {!u ? <Spin /> : (
                      <div style={{ display: "flex", flexDirection: "column",
                        alignItems: "center", gap: 7 }}>
                        <Av name={u.nombre} size={68} color={isMe ? T.ok : undefined} src={u.photo_url} />
                        <div style={{ fontFamily: "'Playfair Display',serif",
                          fontSize: 23, color: T.tx1, letterSpacing: -.5, lineHeight: 1.1 }}>
                          {u.nombre}
                        </div>
                        <div style={{ fontSize: 11.5, color: T.a1, fontWeight: 600 }}>
                          {facultyLabelFromText(u.facultad)} · {yearLabel(u.anio)}
                        </div>
                        <Chip icon="✓" label={`${t.profile.matricula} ${maskMatricula(u.matricula, t.profile.noMatricula)}`} color={T.ok} />
                        {u.total_reviews > 0 ? (
                          <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                            <StarsRow v={u.rating} size={14} />
                            <span style={{ fontSize: 17, fontWeight: 800, color: T.gold }}>
                              {u.rating}
                            </span>
                            <span style={{ fontSize: 10, color: T.tx3 }}>({u.total_reviews})</span>
                          </div>
                        ) : (
                          <div style={{ fontSize: 11, color: T.tx3 }}>{t.profile.noReviews}</div>
                        )}
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "center" }}>
                          <Chip icon="U" label={`${uPointEquiv(u.u_points).points} U Points`} color={T.gold} />
                          {u.social_status && <Chip label={u.social_status} color={T.a1} />}
                        </div>
                        {isMe && (
                          <div style={{ display: "flex", gap: 7, marginTop: 3 }}>
                            <Btn sz="sm" onClick={() => push("wallet")}>{t.wallet.title}</Btn>
                            <Btn v="ghost" sz="sm" onClick={salir}>{t.profile.switchProfile}</Btn>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {u && (
                    <div style={{ padding: "0 13px 24px",
                      display: "flex", flexDirection: "column", gap: 10 }}>
                      {isMe && (
                        <div style={{ background: T.bg2, border: `1px solid ${T.ln}`,
                          borderRadius: 16, padding: 13 }}>
                          <ImagePick label={t.profile.photo} value={u.photo_url} onChange={guardarFotoPerfil} round />
                        </div>
                      )}

                      <div style={{ background: T.bg2, border: `1px solid ${T.ln}`,
                        borderRadius: 16, padding: 13 }}>
                        {isMe && editStatus ? (
                          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                            <Field value={statusText} onChange={e => setStatusText(e.target.value)}
                              maxLength={90} placeholder={t.profile.statusPlaceholder} />
                            <div style={{ display: "flex", gap: 7 }}>
                              <Btn onClick={guardarStatus} sz="sm" sx={{ flex: 1 }}>{t.profile.editStatus}</Btn>
                              <Btn v="ghost" sz="sm" onClick={() => setEditStatus(false)} sx={{ flex: 1 }}>{t.profile.cancelBio}</Btn>
                            </div>
                          </div>
                        ) : (
                          <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                            <div style={{ flex: 1 }}>
                              <div style={{ fontSize: 9.5, color: T.tx3, fontWeight: 700,
                                letterSpacing: .7, textTransform: "uppercase", marginBottom: 5 }}>
                                {t.profile.publicStatus}
                              </div>
                              <div style={{ fontSize: 12.5, color: T.tx2, lineHeight: 1.6 }}>
                                {u.social_status || t.profile.noStatus}
                              </div>
                            </div>
                            {isMe && (
                              <button onClick={() => { setStatusText(u.social_status || ""); setEditStatus(true); }}
                                style={{ background: "none", border: `1px solid ${T.ln}`,
                                  borderRadius: 7, padding: "3px 8px", color: T.tx3,
                                  fontSize: 10, flexShrink: 0 }}>{t.profile.edit}</button>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Bio */}
                      <div style={{ background: T.bg2, border: `1px solid ${T.ln}`,
                        borderRadius: 16, padding: 13 }}>
                        {isMe && editBio ? (
                          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                            <TArea value={bioText} onChange={e => setBioText(e.target.value)} rows={3} />
                            <div style={{ display: "flex", gap: 7 }}>
                              <Btn onClick={guardarBio} sz="sm" sx={{ flex: 1 }}>{t.profile.editBio}</Btn>
                              <Btn v="ghost" sz="sm" onClick={() => setEditBio(false)} sx={{ flex: 1 }}>{t.profile.cancelBio}</Btn>
                            </div>
                          </div>
                        ) : (
                          <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                            <div style={{ fontSize: 12.5, color: T.tx2,
                              lineHeight: 1.75, fontStyle: "italic", flex: 1 }}>
                              "{u.bio || t.profile.noBio}"
                            </div>
                            {isMe && (
                              <button onClick={() => { setBioText(u.bio); setEditBio(true); }}
                                style={{ background: "none", border: `1px solid ${T.ln}`,
                                  borderRadius: 7, padding: "3px 8px", color: T.tx3,
                                  fontSize: 10, flexShrink: 0 }}>✏️</button>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Stats */}
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 7 }}>
                        {[
                          ["🗺️", t.profile.posted, u.quests_posted || 0, T.a1],
                          ["✅", t.profile.done, u.quests_done || 0, T.ok],
                          ["📅", t.profile.since, new Date(u.created_at).toLocaleDateString(lang === "en" ? "en-US" : "es-MX",
                            { month: "short", year: "2-digit" }), T.gold],
                        ].map(([ic, lb, val, col]) => (
                          <div key={lb} style={{ background: T.bg2, border: `1px solid ${T.ln}`,
                            borderRadius: 13, padding: "10px 6px", textAlign: "center" }}>
                            <div style={{ fontSize: 18, marginBottom: 3 }}>{ic}</div>
                            <div style={{ fontSize: typeof val === "number" ? 19 : 11,
                              fontWeight: 800, color: col, lineHeight: 1 }}>{val}</div>
                            <div style={{ fontSize: 9, color: T.tx3, marginTop: 3 }}>{lb}</div>
                          </div>
                        ))}
                      </div>

                      {/* Reseñas */}
                      <div style={{ fontFamily: "'Playfair Display',serif",
                        fontSize: 16, color: T.tx1, marginBottom: 2 }}>{t.profile.reviews}</div>
                      {!u.resenas?.length ? (
                        <div style={{ background: T.bg2, border: `1px solid ${T.ln}`,
                          borderRadius: 14, padding: 24, textAlign: "center",
                          color: T.tx3, fontSize: 12 }}>{t.profile.noReviewsYet}</div>
                      ) : u.resenas.slice().reverse().map(r => (
                        <div key={r.id} style={{ background: T.bg2, border: `1px solid ${T.ln}`,
                          borderRadius: 14, padding: 12, marginBottom: 5 }}>
                          <div style={{ display: "flex", alignItems: "center",
                            gap: 9, marginBottom: 7 }}>
                            <Av name={r.de_nombre} size={28} />
                            <div style={{ flex: 1 }}>
                              <div style={{ display: "flex", justifyContent: "space-between" }}>
                                <span style={{ fontSize: 12, fontWeight: 700,
                                  color: T.tx1 }}>{r.de_nombre}</span>
                                <span style={{ fontSize: 9.5, color: T.tx3 }}>{ago(r.created_at)}</span>
                              </div>
                              <div style={{ display: "flex", alignItems: "center",
                                gap: 5, marginTop: 2 }}>
                                <StarsRow v={r.estrellas} size={11} />
                                <span style={{ fontSize: 9, background: T.bg3, color: T.tx3,
                                  border: `1px solid ${T.ln}`, borderRadius: 5,
                                  padding: "1px 6px" }}>{rateTipoLabel(r.tipo)}</span>
                              </div>
                            </div>
                          </div>
                          <div style={{ fontSize: 12, color: T.tx2,
                            lineHeight: 1.65, paddingLeft: 37 }}>{r.texto}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* ══════ U POINTS ══════ */}
            {screen === "wallet" && (
              <div style={{ ...ss, animation: "slideIn .3s ease", overflowY: "auto" }}>
                <div style={{ padding: "8px 14px 12px",
                  display: "flex", alignItems: "center", gap: 8 }}>
                  <BackBtn onClick={back} />
                  <div>
                    <div style={{ fontFamily: "'Playfair Display',serif",
                      fontSize: 22, color: T.tx1, lineHeight: 1 }}>{t.wallet.title}</div>
                    <div style={{ fontSize: 10.5, color: T.tx3, marginTop: 3 }}>{t.wallet.subtitle}</div>
                  </div>
                </div>

                <div style={{ padding: "0 14px 28px", display: "flex", flexDirection: "column", gap: 12 }}>
                  <div style={{ background: `linear-gradient(145deg,${T.gold}22,${T.bg2} 55%)`,
                    border: `1px solid ${T.gold}40`, borderRadius: 18, padding: 18 }}>
                    <div style={{ fontSize: 10, color: T.gold, fontWeight: 900,
                      letterSpacing: 1, textTransform: "uppercase" }}>{t.wallet.balance}</div>
                    <div style={{ fontSize: 48, color: T.tx1, fontWeight: 900,
                      lineHeight: 1, marginTop: 8 }}>U {wallet.points}</div>
                    <div style={{ fontSize: 12, color: T.tx2, marginTop: 10, lineHeight: 1.6 }}>
                      {t.wallet.equiv.replace("{mxn}", wallet.mxn).replace("{min}", wallet.min)}
                    </div>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                    <div style={{ background: T.bg2, border: `1px solid ${T.ln}`,
                      borderRadius: 14, padding: 12 }}>
                      <div style={{ fontSize: 20 }}>💸</div>
                      <div style={{ color: T.ok, fontWeight: 900, fontSize: 20, marginTop: 4 }}>${wallet.mxn}</div>
                      <div style={{ fontSize: 10, color: T.tx3 }}>{t.wallet.moneyValue}</div>
                    </div>
                    <div style={{ background: T.bg2, border: `1px solid ${T.ln}`,
                      borderRadius: 14, padding: 12 }}>
                      <div style={{ fontSize: 20 }}>⏱</div>
                      <div style={{ color: T.warn, fontWeight: 900, fontSize: 20, marginTop: 4 }}>{wallet.min} min</div>
                      <div style={{ fontSize: 10, color: T.tx3 }}>{t.wallet.timeValue}</div>
                    </div>
                  </div>

                  <div style={{ background: T.bg2, border: `1px solid ${T.ln}`,
                    borderRadius: 16, padding: 13 }}>
                    <div style={{ fontSize: 13, fontWeight: 900, color: T.tx1, marginBottom: 7 }}>
                      {t.wallet.howTitle}
                    </div>
                    <div style={{ fontSize: 12, color: T.tx2, lineHeight: 1.7 }}>
                      {t.wallet.howBody}
                    </div>
                  </div>

                  <div style={{ fontFamily: "'Playfair Display',serif",
                    fontSize: 17, color: T.tx1 }}>{t.wallet.history}</div>
                  {myCompleted.length === 0 ? (
                    <div style={{ background: T.bg2, border: `1px solid ${T.ln}`,
                      borderRadius: 14, padding: 24, textAlign: "center",
                      color: T.tx3, fontSize: 12 }}>{t.wallet.emptyHistory}</div>
                  ) : myCompleted.slice(0, 10).map(m => (
                    <div key={m.id} style={{ background: T.bg2, border: `1px solid ${T.ln}`,
                      borderRadius: 14, padding: 12, display: "flex", alignItems: "center", gap: 10 }}>
                      <div style={{ width: 36, height: 36, borderRadius: 12,
                        background: `${T.gold}18`, color: T.gold, display: "flex",
                        alignItems: "center", justifyContent: "center", fontWeight: 900 }}>U</div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 12.5, color: T.tx1, fontWeight: 800,
                          overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {localizeMission(m).titulo}
                        </div>
                        <div style={{ fontSize: 10, color: T.tx3, marginTop: 2 }}>{ago(m.completed_at || m.created_at)}</div>
                      </div>
                      <div style={{ color: T.gold, fontWeight: 900 }}>+{uPointsForMission(m)}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ══════ CALIFICAR ══════ */}
            {screen === "calificar" && perfilData && (
              <div style={{ ...ss, animation: "slideIn .3s ease", overflowY: "auto" }}>
                <div style={{ padding: "8px 14px 12px",
                  display: "flex", alignItems: "center", gap: 8 }}>
                  <BackBtn onClick={back} />
                  <div style={{ fontFamily: "'Playfair Display',serif",
                    fontSize: 19, color: T.tx1 }}>{t.rate.title}</div>
                </div>
                <div style={{ padding: "0 14px 28px",
                  display: "flex", flexDirection: "column", gap: 12 }}>
                  <div style={{ background: T.bg2, border: `1px solid ${T.ln}`,
                    borderRadius: 16, padding: 13, display: "flex", alignItems: "center", gap: 11 }}>
                    <Av name={perfilData.nombre} size={48} />
                    <div>
                      <div style={{ fontSize: 15, fontWeight: 700, color: T.tx1 }}>
                        {perfilData.nombre}
                      </div>
                      <div style={{ fontSize: 11, color: T.tx2 }}>{facultyLabelFromText(perfilData.facultad)}</div>
                    </div>
                  </div>

                  <div style={{ background: T.bg2, border: `1px solid ${T.ln}`,
                    borderRadius: 16, padding: 14 }}>
                    <div style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: .8,
                      color: T.tx3, textTransform: "uppercase", marginBottom: 12 }}>{t.rate.rating}</div>
                    <div style={{ display: "flex", justifyContent: "center", gap: 8, marginBottom: 8 }}>
                      <StarsRow v={calStars} size={36} editable onChange={setCalStars} />
                    </div>
                    {calStars > 0 && (
                      <div style={{ textAlign: "center", fontSize: 13, color: T.gold, fontWeight: 700 }}>
                        {t.rate.stars[calStars]}
                      </div>
                    )}
                  </div>

                  <div style={{ background: T.bg2, border: `1px solid ${T.ln}`,
                    borderRadius: 16, padding: 13 }}>
                    <div style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: .8,
                      color: T.tx3, textTransform: "uppercase", marginBottom: 9 }}>{t.rate.role}</div>
                    <div style={{ display: "flex", gap: 7 }}>
                      {[t.rate.asRequester, t.rate.asHelper].map(r => (
                        <button key={r} onClick={() => setCalTipo(r)} style={{
                          flex: 1, background: calTipo === r ? `${T.a1}18` : T.bg3,
                          border: `2px solid ${calTipo === r ? T.a1 : T.ln}`,
                          borderRadius: 11, padding: "9px 4px", fontSize: 11, fontWeight: 600,
                          color: calTipo === r ? T.a1 : T.tx2, transition: "all .13s",
                        }}>
                          {r === t.rate.asRequester ? t.rate.requester : t.rate.helper}
                        </button>
                      ))}
                    </div>
                  </div>

                  <TArea label={t.rate.comment} value={calText}
                    onChange={e => setCalText(e.target.value)}
                    placeholder={t.rate.commentPlaceholder} rows={4} />

                  <Btn onClick={enviarCal} disabled={!calStars || !calText.trim() || calLoad}
                    sz="lg" sx={{ width: "100%" }}>
                    {calLoad ? t.rate.sending : t.rate.send}
                  </Btn>
                </div>
              </div>
            )}

            {screen === "chatlist" && (
              <div style={{ ...ss, animation: "fadeUp .3s ease" }}>
                <div style={{ padding: "8px 14px 12px", flexShrink: 0 }}>
                  <div style={{ fontFamily: "'Playfair Display',serif",
                    fontSize: 25, color: T.tx1 }}>{t.chat.title}</div>
                  <div style={{ fontSize: 10.5, color: T.tx3, marginTop: 2 }}>
                    {t.chat.subtitle} · <span style={{ color: T.ok }}>{t.liveActive}</span>
                  </div>
                </div>
                <div style={{ flex: 1, overflowY: "auto",
                  padding: "0 13px 14px", display: "flex", flexDirection: "column", gap: 7 }}>
                  {chatLoad ? <Spin /> : chatUsers.length === 0 ? (
                    <div style={{ textAlign: "center", padding: "48px 20px", color: T.tx2 }}>
                      <div style={{ fontSize: 38, marginBottom: 10 }}>💬</div>
                      <div style={{ fontWeight: 600 }}>{t.chat.emptyTitle}</div>
                      <div style={{ fontSize: 11, color: T.tx3, marginTop: 5 }}>
                        {t.chat.emptyBody}
                      </div>
                    </div>
                  ) : chatUsers.map(u => (
                    <div key={u.id} onClick={() => openChat(u)} className="tap" style={{
                      background: T.bg2, border: `1px solid ${T.ln}`, borderRadius: 16,
                      padding: "11px 13px", cursor: "pointer",
                      display: "flex", alignItems: "center", gap: 11,
                      transition: "border-color .13s",
                    }}
                      onMouseEnter={e => e.currentTarget.style.borderColor = T.ln2}
                      onMouseLeave={e => e.currentTarget.style.borderColor = T.ln}>
                      <Av name={u.nombre} size={44} src={u.photo_url} />
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 14, fontWeight: 700, color: T.tx1 }}>{u.nombre}</div>
                        <div style={{ fontSize: 11, color: T.tx3 }}>{facultyLabelFromText(u.facultad)} · {maskMatricula(u.matricula, t.profile.noMatricula)}</div>
                      </div>
                      <span style={{ color: T.a1, fontSize: 20 }}>›</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ══════ CHATROOM ══════ */}
            {screen === "chat" && chatWith && (
              <div style={{ ...ss, animation: "slideIn .3s ease" }}>
                <div style={{ padding: "8px 14px 10px",
                  display: "flex", alignItems: "center", gap: 9,
                  flexShrink: 0, borderBottom: `1px solid ${T.ln}` }}>
                  <BackBtn onClick={back} />
                  <Av name={chatWith.nombre} size={34} src={chatWith.photo_url} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 14, fontWeight: 700, color: T.tx1 }}>
                      {chatWith.nombre}
                    </div>
                    <div style={{ fontSize: 10, color: T.ok }}>{t.chat.online}</div>
                  </div>
                  <Btn v="ghost" sz="sm" onClick={() => openPerfil(chatWith.id)}>{t.profile.nav}</Btn>
                </div>

                <div style={{ flex: 1, overflowY: "auto",
                  padding: "12px 14px", display: "flex", flexDirection: "column", gap: 8 }}>
                  {msgs.length === 0 && (
                    <div style={{ textAlign: "center", color: T.tx3, fontSize: 12, padding: "24px 0" }}>
                      {t.chat.start}
                    </div>
                  )}
                  {msgs.map(m => {
                    const mine = m.de_user_id === me.id;
                    return (
                      <div key={m.id} style={{ display: "flex",
                        justifyContent: mine ? "flex-end" : "flex-start",
                        alignItems: "flex-end", gap: 7 }}>
                        {!mine && <Av name={chatWith.nombre} size={24} src={chatWith.photo_url} sx={{ flexShrink: 0 }} />}
                        <div style={{
                          maxWidth: "74%",
                          background: mine ? T.a1 : T.bg2,
                          border: `1px solid ${mine ? T.a1 : T.ln}`,
                          borderRadius: mine ? "16px 16px 4px 16px" : "16px 16px 16px 4px",
                          padding: "9px 13px",
                        }}>
                          <div style={{ fontSize: 13, color: mine ? "#fff" : T.tx1,
                            lineHeight: 1.5 }}>{m.texto}</div>
                          <div style={{ fontSize: 9, color: mine ? "rgba(255,255,255,.5)" : T.tx3,
                            marginTop: 3, textAlign: "right" }}>{ago(m.created_at)}</div>
                        </div>
                      </div>
                    );
                  })}
                  <div ref={chatEnd} />
                </div>

                <div style={{ padding: "9px 13px 11px",
                  borderTop: `1px solid ${T.ln}`, display: "flex", gap: 8, flexShrink: 0 }}>
                  <input value={msgText} onChange={e => setMsgText(e.target.value)}
                    onKeyDown={e => e.key === "Enter" && enviarMsg()}
                    placeholder={t.chat.placeholder}
                    style={{ flex: 1, background: T.bg2, border: `1px solid ${T.ln}`,
                      borderRadius: 22, padding: "9px 15px", color: T.tx1,
                      fontSize: 13, outline: "none" }} />
                  <button onClick={enviarMsg} className="tap" style={{
                    background: msgText.trim() ? T.a1 : T.ln, border: "none",
                    borderRadius: "50%", width: 38, height: 38, color: "#fff",
                    fontSize: 16, display: "flex", alignItems: "center",
                    justifyContent: "center", flexShrink: 0, transition: "background .14s",
                    lineHeight: 1, padding: 0,
                  }}>↑</button>
                </div>
              </div>
            )}

            {/* ── Toast ── */}
            {toast && (
              <div style={{
                position: "absolute", bottom: 82, left: "50%",
                background: T.bg2, border: `1px solid ${toastColor}`,
                borderRadius: 14, padding: "10px 18px", fontSize: 12.5, fontWeight: 600,
                color: toastColor, whiteSpace: "nowrap",
                animation: "toastIn .3s ease", zIndex: 999,
                boxShadow: `0 8px 32px rgba(0,0,0,.5), 0 0 20px ${toastColor}22`,
              }}>
                {toast.type === "ok" ? "✓ " : "✗ "}{toast.msg}
              </div>
            )}

            <LanguageBar compact />

            {/* ── Navbar ── */}
            <div style={{ height: 62, background: T.bg2, borderTop: `1px solid ${T.ln}`,
              display: "flex", alignItems: "center", justifyContent: "space-around",
              padding: "0 6px calc(6px + env(safe-area-inset-bottom))", flexShrink: 0,
              minHeight: "calc(62px + env(safe-area-inset-bottom))" }}>
              {[
                { id: "mapa",   icon: "🗺️", label: t.map    },
                { id: "social", icon: "👥", label: t.social.short},
                { id: "nueva",  icon: "+",  fab: true        },
                { id: "chat",   icon: "💬", label: t.chat.nav },
                { id: "perfil", icon: "👤", label: t.profile.nav },
              ].map(({ id, icon, label, fab }) => (
                <button key={id} onClick={() => navTo(id)} className="tap" style={{
                  display: "flex", flexDirection: "column", alignItems: "center", gap: 2,
                  background: fab ? T.a1 : "transparent", border: "none",
                  borderRadius: fab ? "50%" : 0, width: fab ? 48 : undefined,
                  height: fab ? 48 : undefined, minWidth: fab ? 48 : 54,
                  padding: fab ? 0 : "4px 6px",
                  boxShadow: fab ? `0 4px 20px ${T.aG}` : "none",
                  transform: fab ? "translateY(-10px)" : "none",
                  justifyContent: "center", color: fab ? "#fff" : "inherit",
                }}>
                  <span style={{
                    fontSize: fab ? 30 : 20, lineHeight: 1, display: "flex",
                    alignItems: "center", justifyContent: "center",
                    width: fab ? 48 : "auto", height: fab ? 48 : "auto",
                    fontWeight: fab ? 300 : 400,
                  }}>{icon}</span>
                  {!fab && (
                    <span style={{ fontSize: 8.5, fontWeight: 700, letterSpacing: .3,
                      color: navTab === id ? T.a1 : T.tx3, textTransform: "uppercase" }}>
                      {label}
                    </span>
                  )}
                </button>
              ))}
            </div>

          </div>
        )}
      </div>
    </div>
  );
}
