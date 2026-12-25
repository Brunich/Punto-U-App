import L from "leaflet";
import campusPlan from "./campus.svg";
import "leaflet/dist/leaflet.css";
import React, { useState, useEffect, useRef, useCallback } from "react";
import { useLanguage } from "./i18n/LanguageProvider.jsx";
import { FACULTADES, YEAR_OPTIONS } from "./i18n/translations.js";
import {api,client,remote as canUseSupabase,subscribe} from "./service.js";
import EmailEntry from "./EmailEntry.jsx";

const COMPLETION_POINTS = 10;

const DEMO_USERS = [
  { id: "demo-ana", nombre: "Ana García", avatar: "AG", facultad: "FIME", anio: "3° Año", bio: "Estudiante de FIME en CU UANL.", rating: 0, total_reviews: 0, quests_posted: 1, quests_done: 0, u_points: 0, social_status: "Disponible para asesorías rápidas", created_at: new Date(Date.now() - 86400000 * 8).toISOString() },
  { id: "demo-luis", nombre: "Luis Martínez", avatar: "LM", facultad: "FCFM", anio: "2° Año", bio: "Me gusta apoyar con cálculo y tareas rápidas.", rating: 0, total_reviews: 0, quests_posted: 2, quests_done: 0, u_points: 0, social_status: "Ayudo con mate y programación", created_at: new Date(Date.now() - 86400000 * 5).toISOString() },
];

const demoPlace = id => {
  const {lat,lng} = FACULTADES.find(f=>f.id===id);
  return {building_id:id,lat,lng};
};
const DEMO_MISIONES = [
  { id: "demo-m1", titulo: "Ayuda con cálculo integral", descripcion: "Necesito repasar ejercicios para una tarea. Puede ser en biblioteca o en línea.", reward: 80, reward_type: "money", edificio: "Bib. Alfonsina", salon: "2do piso", es_linea: false, ...demoPlace("biblioteca"), user_id: "demo-luis", user_nombre: "Luis Martínez", user_avatar: "LM", user_rating: 0, estado: "abierta", tags: ["Estudio"], created_at: new Date(Date.now() - 1000 * 60 * 35).toISOString() },
  { id: "demo-m2", titulo: "Apuntes de programación", descripcion: "Busco apuntes claros de estructuras de datos para completar mi libreta.", reward: 1, reward_type: "study", edificio: "FIME", salon: "Lab 4", es_linea: false, ...demoPlace("fime"), user_id: "demo-ana", user_nombre: "Ana García", user_avatar: "AG", user_rating: 0, estado: "abierta", tags: ["FIME"], created_at: new Date(Date.now() - 1000 * 60 * 90).toISOString() },
  { id: "demo-m3", titulo: "Guardar lugar en la fila", descripcion: "Ocupo apoyo para guardar turno mientras llego a rectoría.", reward: 2, reward_type: "time", edificio: "Rectoría", salon: "", es_linea: false, ...demoPlace("rectoria"), user_id: "demo-luis", user_nombre: "Luis Martínez", user_avatar: "LM", user_rating: 0, estado: "en_curso", accepted_by: "demo-ana", accepted_by_nombre: "Ana García", tags: ["Rápida"], created_at: new Date(Date.now() - 1000 * 60 * 12).toISOString() },
];

const seedFor = table => ({
  usuarios: DEMO_USERS,
  misiones: DEMO_MISIONES,
  comentarios: [],
  mensajes: [],
  resenas: [],
}[table] || []);

const storedRows = table => {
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

// Existing demos may contain counters from sample data. Use actual completed work and reviews.
function readLocal(table) {
  const rows=storedRows(table);
  if (table!=="usuarios") return rows;
  const jobs=storedRows("misiones");
  const reviews=storedRows("resenas");
  return rows.map(user=>{
    const completed=jobs.filter(m=>m.estado==="completada" && m.accepted_by===user.id);
    const received=reviews.filter(r=>r.para_user_id===user.id && r.mision_id);
    return {...user,quests_posted:jobs.filter(m=>m.user_id===user.id).length,
      quests_done:completed.length,u_points:completed.reduce((sum,m)=>sum+uPointsForMission(m),0),
      total_reviews:received.length,rating:received.length?+(received.reduce((sum,r)=>sum+r.estrellas,0)/received.length).toFixed(1):0};
  });
}

const writeLocal = (table, rows) => {
  localStorage.setItem(`pu_${table}`, JSON.stringify(rows));
  return rows;
};

const newId = table => `${table}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
function localGet(table, q = "") {
  let rows = [...readLocal(table)];
  const params = new URLSearchParams(q);
  const idIn = params.get("id")?.match(/^in\.\(([^)]+)\)/)?.[1];
  if (idIn) {
    const ids = idIn.split(",").map(v => v.trim());
    rows = rows.filter(r => ids.includes(String(r.id)));
  }
  ["id", "estado", "mision_id", "para_user_id", "de_user_id", "user_id", "accepted_by"].forEach(field => {
    const value = params.get(field)?.match(/^eq\.(.+)$/)?.[1];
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

const searchText = value => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
const db = canUseSupabase ? api : {get:async(...args)=>localGet(...args),
  insert:async(...args)=>localInsert(...args),patch:async(...args)=>localPatch(...args)};

const rwFallback = {
  money: { icon: "💰", color: "#006751", glow: "rgba(0,103,81,.09)", label: v => `$${v} MXN` },
  time:  { icon: "⏱", color: "#9D481C", glow: "rgba(157,72,28,.09)",  label: v => `${v} hrs` },
  study: { icon: "📚", color: "#545092", glow: "rgba(84,80,146,.09)", label: v => `${v}h` },
};
const rwGet = (rwMap, t) => rwMap[t] || rwFallback[t] || rwFallback.money;

// ─────────────────────────────────────────────────────────────────
//  UTILS
// ─────────────────────────────────────────────────────────────────
const inits = (n = "") => n.trim().split(/\s+/).map(w => w[0]).join("").toUpperCase().slice(0, 2) || "?";
const pal = (n="") => ["#19564c","#86401f","#565180","#495937"][n.length%4];
const cleanText = (v = "", max = 500) =>
  String(v).replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const cleanMultiline = (v = "", max = 900) =>
  String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ").trim().slice(0, max);
const cleanReward = (value,type) => {
  const n=Number(value);
  if (type==="money") return n>=1 && n<=5000 && n===Number(n.toFixed(2)) ? n : 0;
  return n>=0.25 && n<=8 && Number.isInteger(n*4) ? n : 0;
};
const safeImageSrc = src => {
  if (!src || typeof src !== "string") return "";
  if (/^data:image\/(png|jpe?g|webp);base64,/i.test(src)) return src;
  if (/^https:\/\/[^\s"'<>]+$/i.test(src)) return src;
  return "";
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
  u_points: Number.isFinite(Number(u.u_points)) ? Number(u.u_points) : 0,
  photo_url: safeImageSrc(u.photo_url),
  social_status: cleanText(u.social_status || "", 90),
}) : u;
const uPointsForMission = m => m?.estado==="completada" ? m.u_points ?? COMPLETION_POINTS : COMPLETION_POINTS;
const uPointEquiv = points => ({points:Math.max(0,Number(points)||0)});

// ─────────────────────────────────────────────────────────────────
//  DESIGN TOKENS  — estética "editorial universitario nocturno"
// ─────────────────────────────────────────────────────────────────
const T = {
  // backgrounds
  bg0:   "#F5F3EA",   // deepest
  bg1:   "#F6F5EF",   // page bg
  bg2:   "#FFFFFB",   // card bg
  bg3:   "#EDEFE6",   // raised card
  // borders
  ln:    "#D8DED2",
  ln2:   "#C4CDC1",
  // text
  tx1:   "#162F2B",
  tx2:   "#374F49",
  tx3:   "#52675D",
  // accent
  a1:    "#00654F",
  a2:    "#005C49",
  aG:    "rgba(0,67,53,.09)",
  // status
  ok:    "#006751",
  warn:  "#9D481C",
  err:   "#A53024",
  // special
  gold:  "#9D481C",
};


// ─────────────────────────────────────────────────────────────────
//  PRIMITIVES
// ─────────────────────────────────────────────────────────────────
const Av = ({ name = "?", size = 40, color, sx = {}, src = "", onClick }) => (
  <div onClick={onClick} style={{
    width: size, height: size, borderRadius: "50%", flexShrink: 0,
    background: color || pal(name),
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
      editable ? <button key={s} aria-label={s+" / 5"} aria-pressed={v===s} className="rate-star"
        style={{color:s<=v?T.gold:T.tx3}} onClick={()=>onChange(s)}>{s<=v?"★":"☆"}</button>
      :<span key={s} style={{fontSize:size,color:s<=Math.round(v)?T.gold:T.ln2}}>★</span>
    ))}
  </span>
);

const Chip = ({ label, icon, color = T.a1 }) => (
  <span style={{ display: "inline-flex", alignItems: "center", gap: 4,
    background: `${color}18`, border: `1px solid ${color}35`,
    borderRadius: 99, padding: "3px 10px", fontSize: 12, fontWeight: 600, color }}>
    {icon && <span>{icon}</span>}{label}
  </span>
);

const Toggle = ({ on, onClick, label }) => (
  <button type="button" role="switch" aria-checked={on} onClick={onClick} style={{ background:"none",border:0,width:"100%", minHeight:36, display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer", padding: "2px 0" }}>
    <span style={{ fontSize: 13, color: T.tx1 }}>{label}</span>
    <div style={{ width: 42, height: 23, borderRadius: 12,
      background: on ? T.a1 : T.ln, position: "relative", transition: "background .2s", flexShrink: 0 }}>
      <div style={{ position: "absolute", top: 3, left: on ? 22 : 3,
        width: 17, height: 17, borderRadius: "50%", background: "#fff", transition: "left .2s" }} />
    </div>
  </button>
);

const Field = ({ label, req, hint, ...props }) => (
  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
    {label && <label style={{ fontSize: 11, fontWeight: 700, letterSpacing: 0.8,
      color: req ? T.a1 : T.tx3, textTransform: "uppercase" }}>{label}{req && " *"}</label>}
    {hint && <div style={{ fontSize: 11.5, color: T.tx3, marginTop: -2 }}>{hint}</div>}
    <input aria-label={label} {...props} style={{
      background: T.bg0, border: `1px solid ${T.ln}`, borderRadius: 10,
      padding: "10px 13px", color: T.tx1, fontSize: 15, width: "100%",
      fontFamily: "inherit", outline: "none", transition: "border-color .15s", ...props.style,
    }} onFocus={e => e.target.style.borderColor = T.a1}
       onBlur={e => e.target.style.borderColor = T.ln} />
  </div>
);

const TArea = ({ label, ...props }) => (
  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
    {label && <label style={{ fontSize: 11, fontWeight: 700, letterSpacing: 0.8, color: T.tx3, textTransform: "uppercase" }}>{label}</label>}
    <textarea aria-label={label} {...props} style={{
      background: T.bg0, border: `1px solid ${T.ln}`, borderRadius: 10,
      padding: "10px 13px", color: T.tx1, fontSize: 15, width: "100%",
      fontFamily: "inherit", outline: "none", resize: "none", transition: "border-color .15s", ...props.style,
    }} onFocus={e => e.target.style.borderColor = T.a1}
       onBlur={e => e.target.style.borderColor = T.ln} />
  </div>
);

const ImagePick = ({ label, value, onChange, round = false }) => {
  const {lang} = useLanguage();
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
      {label && <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: .8,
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
            : <Icon name="photo"/>}
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={pick} style={{ display: "none" }} />
        </label>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 11, color: T.tx2, lineHeight: 1.45 }}>
            {lang === "es" ? "Toca para añadir una foto." : "Tap to add a photo."}
          </div>
          {value && <button onClick={() => onChange("")} style={{
            marginTop: 5, background: "transparent", border: "none", color: T.err,
            fontSize: 12, textDecoration: "underline", padding: 0,
          }}>Quitar imagen</button>}
          {err && <div style={{ fontSize: 11.5, color: T.err, marginTop: 4 }}>{err}</div>}
        </div>
      </div>
    </div>
  );
};

const Btn = ({ children, onClick, disabled, v = "fill", sz = "md", sx = {} }) => {
  const sizes = { sm: "11px 15px", md: "11px 18px", lg: "13px 22px" };
  const vars = {
    fill:    { background: disabled ? T.ln : T.a1, color: disabled ? T.tx3 : "#fff", boxShadow:"none", border: "none" },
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
      <div style={{ fontSize: 44 }}><Icon name="focus"/></div>
      <div style={{ fontFamily: "'Georgia', serif", fontSize: 20, color: T.tx1 }}>{t.noConnection}</div>
      <div style={{ fontSize: 12, color: T.tx2, lineHeight: 1.7, maxWidth: 280 }}>
        {t.noConnectionDb}<br/>{t.noConnectionHint}
      </div>
      <Btn onClick={onRetry} sx={{ marginTop: 6 }}>{t.retry}</Btn>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
//  MAPA LEAFLET
// ─────────────────────────────────────────────────────────────────
const paths = {
  layers:"M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5",
  edit:"M4 16L17 3l4 4-13 13-5 1zM14 6l4 4",
  check:"M4 12l5 5L20 6",
  calendar:"M4 5h16v16H4zM8 3v5M16 3v5M4 11h16",
  next: "M9 5l7 7-7 7",
  feed: "M8 5h13M8 12h13M8 19h13M3 5h.2M3 12h.2M3 19h.2",
  mapa: "M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16M15 5v16",
  social: "M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M12.5 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M16 4a4 4 0 0 1 0 7M18 14q4 1 4 6",
  nueva: "M5 12h14M12 5v14",
  chat: "M5 4h14q2 0 2 2v10q0 2-2 2H9l-6 4V6q0-2 2-2M7 9h10M7 13h6",
  perfil: "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21a8 7 0 0 1 16 0",
  money: "M2 5h20v14H2zM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0M5 12h.2M19 12h.2",
  time: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2",
  study: "M2 4q5-2 10 1 5-3 10-1v15q-5-2-10 1-5-3-10-1zM12 5v15",
  photo: "M3 6h4l2-3h6l2 3h4v14H3zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
  focus: "M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 1v5M12 18v5M1 12h5M18 12h5M12 12h.1",
};
function Icon({name, size=21}) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]}/></svg>;
}

// Map labels stay at reading size regardless of zoom. Reserve space for controls and pins first.
function drawLabels(map, layer, facultyLabel, groups) {
  const {x:w,y:h}=map.getSize();
  const occupied=[[0,0,130,58],[w-62,0,w,62],[w-65,h-122,w,h],[w-125,h-24,w,h]];
  const origin=map.getContainer().getBoundingClientRect();
  for (const node of map.getContainer().querySelectorAll(".pu-marker,.pin-name")) {
    const box=node.getBoundingClientRect();
    occupied.push([box.left-origin.left,box.top-origin.top,box.right-origin.left,box.bottom-origin.top]);
  }
  for (const f of FACULTADES) {
    if (!campusBounds.contains([f.lat,f.lng]) || groups.some(g=>g.id===f.id)) continue;
    const label=facultyLabel(f.id);
    const {x,y}=map.latLngToContainerPoint(f);
    const half=label.length*3.7+7;
    if (x<half || x+half>w || y<14 || y+14>h ||
        occupied.some(([l,t,r,b])=>x+half>l && x-half<r && y+13>t && y-13<b)) continue;
    const text=document.createElement("span");
    text.textContent=label;
    const icon=L.divIcon({className:"place-name",html:text,iconSize:[2*half,22],iconAnchor:[half,11]});
    L.marker(f,{icon,keyboard:false,interactive:false,zIndexOffset:-1000}).addTo(layer);
    occupied.push([x-half,y-12,x+half,y+12]);
  }
}

const campusBounds = L.latLngBounds([[25.7195,-100.319],[25.7315,-100.3035]]);
const campus = [25.7261, -100.3121];

function frameCampus(map, groups) {
  if (!groups.length) return map.setView(campus, 16);
  const bounds = L.latLngBounds(groups.map(g => [g.lat, g.lng]));
  map.fitBounds(bounds, {paddingTopLeft:[42,Math.min(75,map.getSize().y/3)], paddingBottomRight:[Math.min(88,map.getSize().x/3),42], maxZoom: map.getSize().x>710 && map.getSize().y>460 ? 18 : 17, animate:false});
}

// Group overlapping touch targets at the current zoom, independently of pan.
function markerGroups(map, buildings) {
  const clusters = [];
  for (const building of buildings) {
    const point = map.project([building.lat, building.lng]);
    const near = clusters.find(c => Math.abs(c.point.x-point.x)<52 && Math.abs(c.point.y-point.y)<54);
    if (near) near.members.push(building);
    else clusters.push({point, members:[building]});
  }
  return clusters;
}

function LeafletMap({ groups, current, select }) {
  const {t, facultyLabel, rw, lang} = useLanguage();
  const divRef = useRef(null);
  const mapRef = useRef(null);
  const [tileError, setTileError] = useState(false);
  const tiles = useRef(null);

  const [streets,setStreets] = useState(false);
  const outside = groups.some(g=>!campusBounds.contains([g.lat,g.lng]));
  const useStreets = streets || outside;
  useEffect(() => {
    const map = L.map(divRef.current, {center:campus, zoom:16, minZoom:useStreets?10:16,
      maxZoom:useStreets?19:18, zoomControl:false, attributionControl:false,
      maxBounds:useStreets?undefined:campusBounds, maxBoundsViscosity:1});
    L.control.attribution({prefix:false}).addTo(map);
    L.control.zoom({position:"bottomright", zoomInTitle:lang==="es"?"Acercar":"Zoom in", zoomOutTitle:lang==="es"?"Alejar":"Zoom out"}).addTo(map);
    const attribution = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
    const layer = useStreets
      ? L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {maxZoom:19,attribution})
      : L.imageOverlay(campusPlan,campusBounds,{attribution,alt:"Ciudad Universitaria"});
    setTileError(false);
    if (useStreets) layer.on("load",()=>setTileError(!Array.from(divRef.current?.querySelectorAll(".leaflet-tile") || []).some(tile=>tile.naturalWidth>0)));
    layer.addTo(map);
    mapRef.current = map;
    tiles.current = layer;
    return () => { layer.off("load"); map.remove(); mapRef.current=null; };
  }, [lang,useStreets]);

  useEffect(() => {
    const map = mapRef.current;
    const resize = () => {
      if (!divRef.current?.clientWidth) return;
      map.invalidateSize({pan:false});
      frameCampus(map, groups);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(divRef.current);
    return () => observer.disconnect();
  }, [groups,lang,useStreets]);

  useEffect(() => {
    const map = mapRef.current;
    const layer = L.layerGroup().addTo(map);
    const renderMarkers = () => {
      layer.clearLayers();
      for (const {members} of markerGroups(map,groups)) {
        const g = members[0], m = g.items[0], cfg = rwGet(rw,m.reward_type);
        const cluster = members.length > 1;
        const count = members.reduce((sum,b) => sum+b.items.length,0);
        const title = members.map(b=>facultyLabel(b.id)).join(", ") + " · " +
          (count > 1 ? count+" "+t.mapPopupMissions : cfg.label(m.reward));
        const active = members.includes(current);
        const label = document.createElement("div");
        label.className = "pin" + (active ? " chosen" : "");
        label.style.setProperty("--tone", count>1 ? T.a1 : cfg.color);
        if (count>1) label.textContent = count;
        else {
          const svg = document.createElementNS("http://www.w3.org/2000/svg","svg");
          svg.setAttribute("viewBox","0 0 24 24");
          const path = document.createElementNS(svg.namespaceURI,"path");
          path.setAttribute("d",paths[m.reward_type] || paths.mapa);
          svg.append(path);
          label.append(svg);
        }
        const icon = L.divIcon({className:"pu-marker",html:label,iconSize:[46,46],iconAnchor:[23,44]});
        const marker = L.marker([g.lat,g.lng],{icon,title,zIndexOffset:active?1000:0}).addTo(layer);
        marker.getElement().setAttribute("aria-label",title);
        if (active && !cluster) {
          const caption = document.createElement("span");
          caption.textContent = facultyLabel(g.id);
          const x = map.latLngToContainerPoint([g.lat,g.lng]).x;
          const align = x<76 ? "start" : x>map.getSize().x-128 ? "end" : "center";
          caption.className = "pin-name "+align;
          marker.getElement().append(caption);
        }
        marker.on("click", () => {
          if (cluster) map.setView([g.lat,g.lng],Math.min(19,map.getZoom()+2));
          else select(g.id);
        });
      }
    };
    const labels=L.layerGroup().addTo(map);
    const updateLabels=()=>{
      labels.clearLayers();
      if (!useStreets) drawLabels(map,labels,facultyLabel,groups);
    };
    renderMarkers();
    updateLabels();
    map.on("zoomend",renderMarkers);
    map.on("moveend",updateLabels);
    return () => {
      map.off("zoomend",renderMarkers);
      map.off("moveend",updateLabels);
      labels.remove();
      layer.remove();
    };
  }, [groups,current,select,facultyLabel,rw,t,useStreets]);
  return <section className="campus" aria-label={t.map}>
    <div ref={divRef} className="campus-map"/>
    {!outside && <button className="layers" onClick={()=>setStreets(!streets)}>
      <Icon name={streets?"mapa":"layers"} size={17}/>
      {streets?(lang==="es"?"Ver plano":"Campus plan"):(lang==="es"?"Ver calles":"Street map")}
    </button>}
    <button className="recenter" aria-label={lang==="es"?"Centrar campus":"Center campus"}
      onClick={()=>frameCampus(mapRef.current,groups)}><Icon name="focus"/></button>
    {tileError && <button className="retry" onClick={()=>{setTileError(false); tiles.current.redraw();}}>
      {lang==="es"?"Recargar mapa":"Reload map"}</button>}
  </section>;
}

function Explore({me,profile,misiones, open, browse, selection, select, filter, setFilter, toggleLang, loading, list, setList}) {
  const {lang,t,rw,facultyLabel,localizeMission} = useLanguage();
  const es = lang==="es";
  const available = React.useMemo(()=>misiones.filter(m=>m.estado==="abierta"),[misiones]);
  const visible = React.useMemo(()=>available.filter(m=>!filter || m.reward_type===filter),[available,filter]);
  const groups = React.useMemo(()=>FACULTADES.map(f=>({
    ...f,items:visible.filter(m=>!m.es_linea && m.building_id===f.id)
  })).filter(g=>g.items.length),[visible]);
  const current = groups.find(g=>g.id===selection) || groups.find(g=>g.items.includes(visible[0])) || groups[0];
  const first = current?.items[0];
  const results = useRef(null);
  useEffect(()=>{
    const item = results.current?.querySelector(".selected");
    if (item && !list) results.current.scrollTop = item.offsetTop;
  },[current,list]);
  const row = (m,highlight=false) => {
    const cfg = rwGet(rw,m.reward_type);
    return <button key={m.id} className={"mission-row"+(highlight?" selected":"")} style={{"--tone":cfg.color}}
      onClick={()=>open(m)}>
      <span><Icon name={m.reward_type}/></span>
      <div><small>{m.es_linea?t.online:facultyLabel(m.building_id)||m.edificio} · <b>{cfg.label(m.reward)}</b></small>
        <strong>{localizeMission(m).titulo}</strong>
        <small className="byline">{m.user_id===me.id?(es?"Tu publicación":"Your post"):m.user_nombre}{m.salon && !m.es_linea?" · "+m.salon:""}</small></div>
      <Icon name="next" size={17}/>
    </button>;
  };
  return <main className={"explore"+(list?" list-mode":"")}>
    <header>
      <h1><Wordmark/></h1>
      <div className="campus-title"><strong>Ciudad Universitaria</strong><small>UANL · {canUseSupabase?t.liveDot:t.demoLabel}</small></div>
      <button className="account" onClick={profile}><Av name={me.nombre} size={36} src={me.photo_url}/><span>{me.nombre}<small>{me.facultad}</small></span></button>
      <button className="switch-view" onClick={()=>setList(!list)}>
        <Icon name={list?"mapa":"feed"} size={18}/>{list?t.map:es?"Lista":"List"}
      </button>
      <button className="lang" aria-label={t.language} onClick={toggleLang}>{t.languageShort}</button>
    </header>
    <div className="campus-filters">
      {Object.entries(rw).map(([type,cfg])=>
        <button key={type} style={{"--tone":cfg.color}} aria-pressed={filter===type}
          onClick={()=>setFilter(filter===type?null:type)}>
          <Icon name={type} size={18}/>{t.mapScreen[type]}<b>{available.filter(m=>m.reward_type===type).length}</b>
        </button>)}
    </div>
    <LeafletMap groups={groups} current={current} select={select}/>
    <aside>
      <div className="results-title"><h2>{es?"Disponibles":"Available"} · {visible.length}</h2>
        <button onClick={()=>browse(null)}>{es?"Historial y filtros":"History & filters"} <Icon name="next" size={15}/></button>
      </div>
      <div className="results" ref={results}>
        {loading?<Spin/>:!visible.length?<div className="empty">{t.feed.emptyTitle}
          <button onClick={()=>filter?setFilter(null):browse(null)}>{t.seeAll}</button></div>:
          visible.map(m=>row(m,current?.items.includes(m)))}
      </div>
      <div className="summary" aria-live="polite">
        {current?.items.length>1?<button className="mission-row" onClick={()=>browse(current.id)}>
          <span>{current.items.length}</span><div><small>{facultyLabel(current.id)}</small>
          <strong>{es?"Ver misiones aquí":"View missions here"}</strong></div><Icon name="next"/></button>:
          first?row(first,true):visible.length?<button className="online" onClick={()=>setList(true)}>{es?"Ver en lista":"View list"} ({visible.length})</button>:!loading?<button className="online" onClick={()=>filter?setFilter(null):browse(null)}>{t.feed.emptyTitle} · {t.seeAll}</button>:null}
      </div>
    </aside>
  </main>;
}

// ─────────────────────────────────────────────────────────────────
//  ONBOARDING
// ─────────────────────────────────────────────────────────────────
function Wordmark() {
  return <span className="wordmark"><svg viewBox="0 0 40 44" aria-hidden="true">
    <path fill="currentColor" d="M20 43C17 39 2 26 2 19a18 18 0 1 1 36 0c0 7-15 20-18 24Z"/>
    <path fill="none" stroke="#fffdf4" strokeWidth="5" d="M12 11v9a8 8 0 0 0 16 0v-9"/>
  </svg>Punto U</span>;
}

function CampusCover(){ return (
    <div className="cover">
      <Wordmark/>
      <div className="print" aria-hidden="true"/>
      <svg className="locator" viewBox="0 0 110 110" aria-hidden="true">
        <circle cx="55" cy="55" r="52" fill="none" stroke="currentColor" strokeDasharray="2 5"/>
        <circle cx="55" cy="55" r="33" fill="none" stroke="currentColor"/>
        <path d="M55 0v29m0 52v29M0 55h29m52 0h29" stroke="currentColor" strokeWidth="2"/>
        <circle cx="55" cy="55" r="11" fill="#ff7841" stroke="#fffdf4" strokeWidth="3"/>
      </svg>
      <div className="cover-title">Ciudad<br/>Universitaria<span>.</span></div>
      <div className="imprint">UANL · San Nicolás de los Garza <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a></div>
    </div>
  ); }

function DemoEntry({onDone}) {
  const {lang,t,toggleLang,yearLabel} = useLanguage();
  const es = lang==="es";
  const [profiles]=useState(()=>{
    const users=readLocal("usuarios");
    const jobs=readLocal("misiones");
    return DEMO_USERS.map(seed=>{
      const user=normalizeUser(users.find(row=>row.id===seed.id)||seed);
      const active=jobs.filter(job=>job.estado==="en_curso" && [job.user_id,job.accepted_by].includes(user.id)).length;
      return {...user,active};
    });
  });
  const [selected,choose]=useState(profiles[0]);
  const [error,setError]=useState(false);
  function enter(event) {
    event.preventDefault();
    try {
      const user=readLocal("usuarios").find(u=>u.id===selected.id);
      if (!user) throw new Error("Missing demo user");
      localStorage.setItem("pu_demo_uid",user.id);
      onDone(normalizeUser(user));
    } catch { setError(true); }
  }
  return <main className="welcome">
    <CampusCover/>
    <section>
      <header><Wordmark/><span>{es?"Prueba local · UANL":"Local demo · UANL"}</span>
        <button className="lang" aria-label={t.language} onClick={toggleLang}>{t.languageShort}</button>
      </header>
      <form onSubmit={enter}>
        <h1>{es?"Elige un perfil":"Choose a profile"}</h1>
        <p>{es?"Publica una misión. Luego, en Perfil, elige «Cambiar perfil» para aceptarla con la otra cuenta.":"Post a mission. Then open Profile and choose “Switch profile” to accept it with the other account."}</p>
        <fieldset>
          <legend>{es?"Perfiles de ejemplo":"Sample profiles"}</legend>
          {profiles.map(u=><label key={u.id}>
            <input type="radio" name="demo" value={u.id} checked={selected.id===u.id} onChange={()=>choose(u)}/>
            <Av name={u.nombre} size={44} src={u.photo_url}/>
            <span><strong>{u.nombre}</strong><small>{u.facultad} · {yearLabel(u.anio)}</small></span>
            {u.active>0&&<span className="demo-active">{u.active} {es?"en curso":"active"}</span>}
          </label>)}
        </fieldset>
        <button className="enter" type="submit">{es?"Explorar el campus":"Explore campus"} · {selected.nombre.split(" ")[0]}<Icon name="next"/></button>
        <p className="local-note">{es?"Son perfiles ficticios. Tu actividad se guarda solo en este navegador.":"These are fictional profiles. Your activity stays in this browser."}</p>
        {error && <p role="alert">{es?"No se pudo abrir el perfil. Revisa el almacenamiento del navegador.":"Could not open this profile. Check browser storage."}</p>}
      </form>
    </section>
  </main>;
}

function QuestCard({ m, onClick }) {
  const { rw, ago, facultyLabelFromText, t } = useLanguage();
  const cfg = rwGet(rw, m.reward_type);
  const building = m.es_linea ? t.online : (facultyLabelFromText(m.edificio) || m.edificio);
  return (
    <div onClick={onClick} role="button" tabIndex={0} onKeyDown={e => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onClick(); }
    }} className="tap" style={{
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
          <div style={{ fontSize: 14, fontWeight: 700, color: T.tx1, marginBottom: 4,
            lineHeight: 1.35, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {m.titulo}
          </div>
          <div style={{ fontSize: 11.5, color: T.tx3, marginBottom: 8 }}>
            {building}{m.salon && !m.es_linea ? ` · ${m.salon}` : ""}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
            <Av name={m.user_nombre} size={20} />
            <span style={{ fontSize: 11, fontWeight: 600, color: T.tx2 }}>{m.user_nombre}</span>
            {m.user_rating > 0 && <>
              <StarsRow v={m.user_rating} size={9} />
              <span style={{ fontSize: 11, color: T.tx3 }}>{m.user_rating}</span>
            </>}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end",
          gap: 5, flexShrink: 0 }}>
          <div style={{ background: cfg.glow, border: `1px solid ${cfg.color}40`,
            borderRadius: 11, padding: "6px 10px", textAlign: "center",
            boxShadow: "none" }}>
            <div style={{ color:cfg.color }}><Icon name={m.reward_type} size={18}/></div>
            <div style={{ fontSize: 11, fontWeight: 800, color: cfg.color, marginTop: 2 }}>
              {cfg.label(m.reward)}
            </div>
          </div>
          <Chip label={`${uPointsForMission(m)} U Points`} color={T.gold} />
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
  const [account,setAccount]=useState(null);
  useEffect(()=>{
    if(!client)return;
    const {data:{subscription}}=client.auth.onAuthStateChange((event,session)=>{
      if (event==="SIGNED_OUT" || (account && session?.user?.id !== account.id)) setAccount(null);
    });
    return ()=>subscription.unsubscribe();
  },[account?.id]);
  return <Workspace key={account?.id || "guest"} account={account} enter={setAccount}/>;
}

function Workspace({account,enter}) {
  const { t, toggleLang, ago, rw, statusOf, facultyLabel, facultyLabelFromText, yearLabel, localizeMission, lang } = useLanguage();
  /* ── state ── */
  const [me,setMe] = useState(()=>normalizeUser(account));
  const [authLoad, setAuthLoad]       = useState(true);
  const [misiones, setMisiones]       = useState([]);
  const [missionsError,setMissionsError]=useState(false);
  const [mLoad, setMLoad]             = useState(true);
  const [cmts, setCmts]               = useState([]);
  const [msgs, setMsgs]               = useState([]);
  const [perfilData, setPerfilData]   = useState(null);
  const [chatUsers, setChatUsers]     = useState([]);
  const [chatLoad, setChatLoad]       = useState(false);
  const [usuarios, setUsuarios]       = useState([]);
  const [usersLoad, setUsersLoad]     = useState(false);
  const [socialTab, setSocialTab]     = useState("misiones");

  const shell = useRef(null);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const resize = () => {
      if (shell.current && viewport.scale === 1) shell.current.style.height = viewport.height+"px";
    };
    resize();
    viewport.addEventListener("resize",resize);
    return () => viewport.removeEventListener("resize",resize);
  }, [authLoad]);
  const [acting, setActing] = useState(false);
  const [selection, select] = useState(null);
  const [mapFilter, setMapFilter] = useState(null);
  const [screen, setScreen]           = useState("mapa");
  const [navTab, setNavTab]           = useState("mapa");
  const [history, setHistory]         = useState([]);

  const [selMision, setSelMision]     = useState(null);
  const [chatWith, setChatWith]       = useState(null);
  const [perfilUID, setPerfilUID]     = useState(null);
  const [search,setSearch] = useState("");
  const [list,setList] = useState(false);
  const [fbuild, setFbuild]           = useState(null);
  const [ftype, setFtype]             = useState("all");
  const [fstatus, setFstatus]         = useState("activas");
  const [participation, setParticipation] = useState("all");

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
  const [reviewed,setReviewed]=useState([]);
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

  /* toast */
  const [toast, setToast]             = useState(null);
  const toastTimer                    = useRef(null);
  const toast$ = (msg, type = "ok") => {
    setToast({ msg, type }); clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2800);
  };

  /* ── auth ── */
  useEffect(() => {
    if (!canUseSupabase) {
      const id=localStorage.getItem("pu_demo_uid");
      if (DEMO_USERS.some(u=>u.id===id)) setMe(normalizeUser(readLocal("usuarios").find(u=>u.id===id)));
      setAuthLoad(false);
      return;
    }
    setAuthLoad(false);
  }, []);

  useEffect(()=>{
    if (!me) return;
    let active=true;
    const load=()=>db.get("resenas",`de_user_id=eq.${me.id}`)
      .then(rows=>{if(active)setReviewed(rows.map(r=>r.mision_id))})
      .catch(()=>{if(active)toast$(t.toast.noConn,"err")});
    load();
    const stop=subscribe("resenas",load);
    return ()=>{active=false;stop()};
  },[me?.id]);

  /* ── misiones ── */
  const loadMisiones = useCallback(async () => {
    try {
      const data = await db.get("misiones", "");
      setMissionsError(false);
      setMisiones(data || []);
      setSelMision(prev=>prev?data.find(m=>m.id===prev.id)||prev:null);
    } catch (e) {
      setMissionsError(true);
    }
    setMLoad(false);
  }, []);
  useEffect(() => {
    if (!me) return;
    loadMisiones();
    return subscribe("misiones",loadMisiones);
  },[me?.id,loadMisiones]);

  const loadUsuarios = useCallback(async () => {
    setUsersLoad(true);
    try {
      const data = await db.get("usuarios", "");
      setUsuarios(data.map(normalizeUser));
      setMe(prev=>normalizeUser(data.find(u=>u.id===prev?.id)||prev));
    } catch (e) {
      console.warn("loadUsuarios error:", e.message);
    } finally {
      setUsersLoad(false);
    }
  }, []);
  useEffect(() => { if (me) loadUsuarios(); }, [me?.id, loadUsuarios]);
  useEffect(() => me ? subscribe("usuarios", loadUsuarios) : undefined, [me?.id,loadUsuarios]);

  /* ── comentarios ── */
  useEffect(() => {
    if (screen !== "detalle" || !selMision) return;
    let active = true;
    const load = () =>
      db.get("comentarios", `mision_id=eq.${selMision.id}&order=created_at.asc`)
        .then(d => active && setCmts(d || [])).catch(() => {});
    load();
    const stop = subscribe("comentarios", load);
    return () => { active=false; stop(); };
  }, [screen, selMision?.id]);

  /* ── mensajes ── */
  useEffect(() => {
    if (screen !== "chat" || !chatWith || !me) return;
    let active = true;
    const load = () =>
      db.get("mensajes",
        `or=(and(de_user_id.eq.${me.id},para_user_id.eq.${chatWith.id}),and(de_user_id.eq.${chatWith.id},para_user_id.eq.${me.id}))&order=created_at.asc`)
        .then(d => {
          if (!active) return;
          setMsgs(d || []);
          setTimeout(() => chatEnd.current?.scrollIntoView({ behavior: "smooth" }), 80);
        }).catch(() => {});
    load();
    const stop = subscribe("mensajes", load);
    return () => { active=false; stop(); };
  }, [screen, chatWith?.id, me?.id]);

  /* ── nav helpers ── */
  const push = s => { setHistory(h => [...h, screen]); setScreen(s); };
  const resetFeed = () => {
    setSearch(""); setFbuild(null); setFtype("all"); setFstatus("activas"); setParticipation("all");
  };
  const back = () => {
    if (screen === "feed") resetFeed();
    if (history.length) { setScreen(history[history.length - 1]); setHistory(h => h.slice(0, -1)); }
    else { setScreen("mapa"); setNavTab("mapa"); }
  };
  const navTo = tab => {
    setHistory([]); setNavTab(tab); resetFeed(); setList(false);
    if (tab === "mapa")     { loadMisiones(); setScreen("mapa"); }
    if (tab === "feed")     { loadMisiones(); setScreen("feed"); }
    if (tab === "social")   { loadMisiones(); loadUsuarios(); setScreen("social"); }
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
      setChatUsers(users.map(normalizeUser));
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
      if (!u) throw Error("Profile unavailable");
      if (u) {
        setPerfilData(normalizeUser({...u,resenas:resenas.filter(r=>r.mision_id)}));
      }
    } catch {toast$(t.toast.noConn,"err");back();}
  };

  /* ── actions ── */
  const publicar = async () => {
    const reward = cleanReward(nReward,nType);
    const titulo = cleanText(nTitulo, 90);
    const descripcion = cleanMultiline(nDesc, 800);
    if (publishing || !titulo || !reward || !me) return;
    setPublishing(true);
    try {
      const f = FACULTADES.find(x => x.id === nBuild);
      await db.insert("misiones", {
        titulo, descripcion,
        reward, reward_type: nType, u_points: uPointsForMission({ reward, reward_type: nType }),
        edificio: nLinea ? t.online : (facultyLabel(nBuild) || t.newMissionScreen.campus),
        salon: nLinea ? "" : nSalon,
        es_linea: nLinea, building_id: nLinea ? null : nBuild,
        lat: nLinea ? null : f?.lat, lng: nLinea ? null : f?.lng,
        user_id: me.id, user_nombre: me.nombre,
        user_avatar: inits(me.nombre), user_rating: me.rating || 0,
        image_url: safeImageSrc(nImage),
        estado: "abierta", tags: [t.newMissionScreen.tagNew],
      });
      if (!canUseSupabase) localPatch("usuarios",me.id,{});
      await loadUsuarios();
      setMapFilter(null); select(nLinea ? null : nBuild);
      setNTitulo(""); setNDesc(""); setNReward(""); setNLinea(false); setNSalon(""); setNImage("");
      await loadMisiones();
      toast$(t.toast.published);
      navTo("feed");
    } catch (e) {
      toast$((e.noConn || e.message === "SIN_CONEXION") ? t.toast.noConn : "Error: " + e.message.slice(0, 60), "err");
    }
    setPublishing(false);
  };

  const changeMission = async action => {
    const m=selMision;
    if (!m || acting || !me) return;
    setActing(true);
    try {
      let updated;
      if (canUseSupabase) updated=await api.transition(m.id,action);
      else {
        const latest=localGet("misiones",`id=eq.${m.id}`)[0];
        const owner=latest?.user_id===me.id;
        const now=new Date().toISOString();
        let patch;
        if(action==="accept" && latest?.estado==="abierta" && !owner) {
          patch={estado:"en_curso",accepted_by:me.id,accepted_by_nombre:me.nombre,accepted_at:now};
        } else if(action==="complete" && latest?.estado==="en_curso" && owner && latest.accepted_by && latest.accepted_by!==me.id) {
          const helper=localGet("usuarios",`id=eq.${latest.accepted_by}`)[0];
          if (!helper) throw Error("missing helper");
          patch={estado:"completada",completed_at:now,u_points:COMPLETION_POINTS};

        } else if(action==="cancel" && owner && ["abierta","en_curso"].includes(latest.estado)) {
          patch={estado:"cancelada",canceled_at:now};
        } else throw Error("invalid state");
        [updated]=localPatch("misiones",m.id,patch);
        if (action==="complete") localPatch("usuarios",latest.accepted_by,{});
      }
      setSelMision(prev=>prev?.id===updated.id?updated:prev);
      setMisiones(rows=>rows.map(row=>row.id===updated.id?updated:row));
      toast$(action==="accept"?t.toast.accepted:action==="complete"?t.toast.completed:t.toast.canceled);
      if (action==="accept") {
        try {
          await db.insert("mensajes",{de_user_id:me.id,para_user_id:m.user_id,texto:t.detail.chatOpen.replace("{title}",m.titulo)});
          const [owner]=await db.get("usuarios",`id=eq.${m.user_id}`);
          if (owner) openChat(owner);
        } catch {toast$(t.toast.sendError,"err")}
      }
    } catch {
      toast$(lang==="es"?"No se guardó el cambio. Revisa la misión.":"Change not saved. Check the mission.","err");
      await loadMisiones();
    } finally {setActing(false)}
  };

  const enviarCmt = async () => {
    if (cmtLoad || !cmtText.trim() || !selMision || !me) return;
    setCmtLoad(true);
    try {
      const rows = await db.insert("comentarios", {
        mision_id: selMision.id, user_id: me.id,
        user_nombre: me.nombre, user_avatar: inits(me.nombre), texto: cleanText(cmtText, 450),
      });
      setCmts(p=>[...p,...rows.filter(r=>!p.some(c=>c.id===r.id))]);
      setCmtText("");
    } catch { toast$(t.toast.commentError, "err"); }
    setCmtLoad(false);
  };

  const enviarMsg = async () => {
    if (!msgText.trim() || !chatWith || !me) return;
    const text = cleanText(msgText, 500); setMsgText("");
    try {
      const rows = await db.insert("mensajes", { de_user_id: me.id, para_user_id: chatWith.id, texto: text });
      setMsgs(p=>[...p,...rows.filter(r=>!p.some(c=>c.id===r.id))]);
      loadChatUsers();
      setTimeout(() => chatEnd.current?.scrollIntoView({ behavior: "smooth" }), 80);
    }
    catch { setMsgText(draft => draft || text); toast$(t.toast.sendError, "err"); }
  };

  const reviewTarget = m => !m || m.estado!=="completada" ? null :
    m.user_id===me?.id ? m.accepted_by : m.accepted_by===me?.id ? m.user_id : null;
  const enviarCal = async () => {
    const m=selMision;
    const target=reviewTarget(m);
    const texto=cleanText(calText,450);
    if (!target || target===me.id || !calStars || !texto || calLoad || reviewed.includes(m.id)) return;
    setCalLoad(true);
    try {
      if (canUseSupabase) await api.review(m.id,calStars,texto);
      else {
        const stored=localGet("misiones",`id=eq.${m.id}`)[0];
        if(reviewTarget(stored)!==target || localGet("resenas",`mision_id=eq.${m.id}&de_user_id=eq.${me.id}`).length)
          throw Error("invalid review");
        localInsert("resenas",{mision_id:m.id,de_user_id:me.id,para_user_id:target,de_nombre:me.nombre,
          de_avatar:inits(me.nombre),estrellas:calStars,texto,tipo:target===m.user_id?"como solicitante":"como ayudante"});
        localPatch("usuarios",target,{});
      }
      setReviewed(ids=>[...new Set([...ids,m.id])]);
      setCalStars(0);setCalText("");
      await loadUsuarios();
      toast$(t.toast.ratingSent);back();
    } catch {toast$(lang==="es"?"No se pudo registrar la reseña.":"Could not save review.","err")}
    finally {setCalLoad(false)}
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

  const salir = async () => {
    if (canUseSupabase) {
      const {error}=await client.auth.signOut({scope:"local"});
      if(error) toast$(t.toast.noConn,"err");
      else enter(null);
      return;
    }
    localStorage.removeItem("pu_demo_uid");
    setReviewed([]);
    setNTitulo(""); setNDesc(""); setNReward(""); setNLinea(false); setNSalon(""); setNImage("");
    setNBuild("fime"); setNType("money"); setMsgs([]); setChatUsers([]); setSelMision(null);
    setEditStatus(false); setEditBio(false);
    setUsuarios([]);setPerfilUID(null);setCalStars(0);setCalText("");
    setList(false); resetFeed(); select(null); setMapFilter(null); setMe(null); setPerfilData(null); setChatWith(null); setHistory([]); setScreen("mapa"); setNavTab("mapa");
  };

  const rateTipoLabel = tipo =>
    (tipo === "como solicitante" || tipo === t.rate.asRequester) ? t.rate.requester :
    (tipo === "como ayudante" || tipo === t.rate.asHelper) ? t.rate.helper : tipo;

  /* ── filtered feed ── */
  const query = searchText(search);
  const pendingReviews = participation === "pending";
  const filtered = Boolean(query || fbuild || ftype !== "all" || fstatus !== "activas" || participation !== "all");
  const matchesParticipation = m => {
    if (pendingReviews) return Boolean(reviewTarget(m)) && !reviewed.includes(m.id);
    if (participation === "posted") return m.user_id === me?.id;
    if (participation === "accepted") return m.accepted_by === me?.id;
    return true;
  };
  const currentRating=m=>usuarios.find(u=>u.id===m.user_id)?.rating ?? m.user_rating ?? 0;
  const feedItems = misiones.filter(m =>
    matchesParticipation(m) &&
    (!fbuild || (!m.es_linea && m.building_id === fbuild)) &&
    (ftype === "all" || m.reward_type === ftype) &&
    (pendingReviews || fstatus === "all" ||
      (fstatus === "activas" && ["abierta", "en_curso"].includes(m.estado)) ||
      (fstatus === "cerradas" && ["completada", "cancelada"].includes(m.estado)) ||
      m.estado === fstatus)
  ).map(m=>localizeMission({...m,user_rating:currentRating(m)})).filter(m=>!query || searchText([
    m.titulo,m.descripcion,m.user_nombre,m.es_linea ? t.online : facultyLabel(m.building_id),
    m.edificio,m.salon
  ].join(" ")).includes(query));
  const publicUsers = usuarios
    .filter(u => u.id !== me?.id)
    .sort((a, b) => (b.rating || 0) - (a.rating || 0) || new Date(b.created_at || 0) - new Date(a.created_at || 0));
  const wallet = uPointEquiv(me?.u_points);
  const myCompleted = misiones.filter(m => m.estado === "completada" && m.accepted_by === me?.id)
    .sort((a,b)=>new Date(b.completed_at||b.created_at)-new Date(a.completed_at||a.created_at));

  /* ── loading ── */
  if (authLoad) return (
    <div style={{ fontFamily: "'Georgia',serif", background: T.bg0,
      minHeight: "100vh", display: "flex", justifyContent: "center", alignItems: "center" }}>
      <div style={{ textAlign: "center" }}>
        <div style={{ fontSize: 46, color: T.tx1, letterSpacing: -2 }}>
          Punto <span style={{ color: T.a1 }}>U</span>
        </div>
        <Spin n={18} />
      </div>
    </div>
  );

  const ss = { flex: 1, overflow: "hidden", display: "flex", flexDirection: "column" };
  const toastColor = toast?.type === "err" ? T.err : toast?.type === "warn" ? T.warn : T.ok;

  return (
    <div ref={shell} style={{ fontFamily: "'Manrope',system-ui,sans-serif",
      background: T.bg1, height: "100dvh",
      display: "flex", justifyContent: "center", alignItems: "stretch", padding: 0,
      overflow: "hidden" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&display=swap');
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
      <div className="pu-shell" style={{ width: "100%", height: "100%", background: T.bg1, borderRadius: 0,
        overflow: "hidden", display: "flex", flexDirection: "column", position: "relative",
        boxShadow: "none", paddingTop: "env(safe-area-inset-top)" }}>

        {!me ? (
          /* ── onboarding ── */
          <div style={{ flex: 1, overflow: "hidden", display: "flex", flexDirection: "column",
            animation: "fadeUp .4s ease" }}>
            {canUseSupabase ? <EmailEntry brand={<CampusCover/>} onDone={enter}/> : <DemoEntry onDone={setMe}/>}
          </div>
        ) : (
          /* ── main ── */
          <div className="workspace">
            <div className={"content view-"+screen} key={screen}>

            {/* ══════ MAPA ══════ */}
            {screen==="mapa" && missionsError && <ConnError onRetry={loadMisiones}/>}
            {screen === "mapa" && !missionsError && (
              <Explore me={me} profile={()=>navTo("perfil")} list={list} setList={setList} misiones={misiones} loading={mLoad} open={openMision} toggleLang={toggleLang}
                selection={selection} select={select} filter={mapFilter} setFilter={setMapFilter}
                browse={bid => {
                  setSearch(""); setParticipation("all"); setFbuild(bid); setFtype(mapFilter || "all"); setFstatus(bid ? "abierta":"activas"); push("feed");
                }}/>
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
                      <div style={{ fontFamily: "'Georgia',serif", fontSize: 17, color: T.tx1 }}>
                        {fbuild ? facultyLabel(fbuild) : t.missions}
                      </div>
                      <div style={{ fontSize: 11.5, color: T.tx3 }}>
                        <span role="status">{feedItems.length} {lang==="es" ? (feedItems.length===1?"resultado":"resultados") : (feedItems.length===1?"result":"results")}</span> · <span style={{ color: T.ok }}>{canUseSupabase ? t.liveDot : t.demoLabel}</span>
                      </div>
                    </div>
                  </div>
                  {fbuild && (
                    <button onClick={() => setFbuild(null)} style={{ background: "none", border: "none",
                      color: T.tx2, fontSize: 12, textDecoration: "underline" }}>{t.seeAll}</button>
                  )}
                </div>

                <div className="feed-tools">
                  <input type="search" className="mission-search" value={search}
                    placeholder={lang==="es"?"Buscar misión, lugar o persona":"Search missions, places or people"}
                    aria-label={lang==="es"?"Buscar misiones":"Search missions"}
                    onChange={e=>setSearch(e.target.value)}/>
                  <select aria-label={lang==="es"?"Mi participación":"My participation"} value={participation}
                    onChange={e=>{
                      const value = e.target.value;
                      setParticipation(value);
                      if (value==="accepted" && fstatus==="abierta") setFstatus("activas");
                    }}>
                    <option value="all">{lang==="es"?"Todas":"All"}</option>
                    <option value="posted">{lang==="es"?"Publicadas por mí":"Posted by me"}</option>
                    <option value="accepted">{lang==="es"?"Aceptadas por mí":"Accepted by me"}</option>
                    <option value="pending">{lang==="es"?"Por calificar":"To review"}</option>
                  </select>
                  <button type="button" onClick={resetFeed} disabled={!filtered}>
                    {lang==="es"?"Limpiar filtros":"Clear filters"}
                  </button>
                </div>
                <div style={{ display: "flex", gap: 6, padding: "8px 13px 6px",
                  overflowX: "auto", flexShrink: 0 }}>
                  {[["all", t.feed.all, T.a1], ["money", t.feed.money, T.ok],
                    ["time", t.feed.timeFilter, T.warn], ["study", t.feed.studyFilter, rwGet(rw, "study").color]]
                    .map(([val, lbl, col]) => (
                    <button key={val} aria-pressed={ftype===val} onClick={() => setFtype(val)} style={{
                      flexShrink: 0, background: ftype === val ? `${col}18` : "transparent",
                      border: `1px solid ${ftype === val ? col : T.ln}`,
                      borderRadius: 20, padding: "5px 12px", color: ftype === val ? col : T.tx2,
                      fontSize: 11, fontWeight: 600, cursor: "pointer",
                      transition: "all .12s", whiteSpace: "nowrap",
                    }}>{lbl}</button>
                  ))}
                </div>

                {!pendingReviews && <div style={{ display: "flex", gap: 6, padding: "0 13px 8px",
                  overflowX: "auto", flexShrink: 0 }}>
                  {[["activas", t.feed.statusActive, T.ok], ["abierta", t.feed.statusOpen, T.a1],
                    ["en_curso", t.feed.statusProgress, T.warn], ["cerradas", t.feed.statusClosed, T.tx2]]
                    .filter(([val])=>participation!=="accepted" || val!=="abierta")
                    .map(([val, lbl, col]) => (
                    <button key={val} aria-pressed={fstatus===val} onClick={() => setFstatus(val)} style={{
                      flexShrink: 0, background: fstatus === val ? `${col}18` : "transparent",
                      border: `1px solid ${fstatus === val ? col : T.ln}`,
                      borderRadius: 20, padding: "5px 12px", color: fstatus === val ? col : T.tx2,
                      fontSize: 11, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap",
                    }}>{lbl}</button>
                  ))}
                </div>}

                <div className="feed-grid" style={{ flex: 1, overflowY: "auto", padding: "0 12px 12px",
                  display: "flex", flexDirection: "column", gap: 8 }}>
                  {mLoad ? <Spin /> : feedItems.length === 0 ? (
                    <div style={{ textAlign: "center", padding: "48px 20px", color: T.tx2 }}>
                      <div style={{ fontSize: 36, marginBottom: 10 }}><Icon name="focus"/></div>
                      <div style={{ fontWeight: 600 }}>{pendingReviews && !query && !fbuild && ftype==="all"
                        ? (lang==="es"?"No tienes misiones por calificar":"No missions left to review")
                        : t.feed.emptyTitle}</div>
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
                      <div style={{ fontFamily: "'Georgia',serif",
                        fontSize: 25, color: T.tx1, lineHeight: 1 }}>{t.social.title}</div>
                      <div style={{ fontSize: 12, color: T.tx3, marginTop: 4 }}>
                        {publicUsers.length} {publicUsers.length === 1 ? (lang === "es" ? "perfil" : "profile") : t.social.people} · {feedItems.length} {t.social.activeMissions}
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
                          <div style={{ fontSize: 36, marginBottom: 10 }}><Icon name="feed"/></div>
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
                          <div style={{ fontSize: 36, marginBottom: 10 }}><Icon name="social"/></div>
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
                              {u.rating > 0 && <span style={{ fontSize: 11.5, color: T.gold }}>★ {u.rating}</span>}
                            </div>
                            <div style={{ fontSize: 11, color: T.tx3, marginTop: 2 }}>
                              {facultyLabelFromText(u.facultad)} · {yearLabel(u.anio)}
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
                            }}><Icon name="chat"/></button>
                            <button onClick={() => openPerfil(u.id)} style={{
                              background: T.bg3, color: T.tx2, border: `1px solid ${T.ln}`,
                              borderRadius: 10, width: 38, height: 32, fontSize: 15,
                            }}><Icon name="perfil"/></button>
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
              const m = localizeMission({...misiones.find(row=>row.id===selMision.id)||selMision,user_rating:currentRating(selMision)});
              const cfg = rwGet(rw, m.reward_type);
              const building = m.es_linea ? t.online : (facultyLabelFromText(m.edificio) || m.edificio);
              return (
                <div style={{ ...ss, animation: "slideIn .3s ease", overflowY: "auto" }}>
                  <div style={{ padding: "8px 14px 0",
                    display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                    <BackBtn onClick={back} />
                    <div style={{ fontFamily: "'Georgia',serif",
                      fontSize: 16, color: T.tx1, flex: 1 }}>{t.detail.title}</div>
                    <Chip icon={<Icon name={m.reward_type} size={15}/>} label={cfg.label(m.reward)} color={cfg.color} />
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
                        <Chip label={`${uPointsForMission(m)} U Points`} color={T.gold} />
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
                      <div style={{ fontSize: 11.5, color: T.tx3, marginTop: 8 }}>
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
                          <span style={{ fontSize: 11.5, color: T.tx3 }}>
                            {m.user_rating > 0 ? m.user_rating : t.new}
                          </span>
                        </div>
                      </div>
                      <span style={{ color: T.a1, fontSize: 20 }}>›</span>
                    </div>

                    <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                      {m.user_id !== me.id && m.estado === "abierta" && (
                        <Btn disabled={acting} onClick={()=>changeMission("accept")} sz="lg" sx={{ width: "100%" }}>{t.detail.accept}</Btn>
                      )}
                      {m.estado==="en_curso" && m.user_id===me.id && <p className="confirmation">
                        {lang==="es"?"Confirma cuando hayas recibido la ayuda y entregado lo acordado":"Confirm once you have received help and provided the agreed reward"} · {cfg.label(m.reward)}
                      </p>}
                      {m.estado==="en_curso" && m.accepted_by && [m.user_id,m.accepted_by].includes(me.id) &&
                        <Btn v="ghost" onClick={async()=>{
                          try {
                            const id=m.user_id===me.id?m.accepted_by:m.user_id;
                            const [person]=await db.get("usuarios",`id=eq.${id}`);
                            if (person) openChat(person);
                            else toast$(t.toast.noConn,"err");
                          } catch {toast$(t.toast.noConn,"err");}
                        }}>
                          <Icon name="chat" size={18}/>{lang==="es"?"Escribir a ":"Message "}{m.user_id===me.id?m.accepted_by_nombre:m.user_nombre}
                        </Btn>}
                      {m.estado==="en_curso" && m.accepted_by===me.id && <p className="confirmation">
                        {lang==="es"?"Cuando termines, avisa por chat. Quien publicó la misión confirma la entrega y recibes los puntos.":"When you finish, send a message. You earn points when the person who posted confirms the work."}
                      </p>}
                      {m.estado === "en_curso" && m.user_id === me.id && m.accepted_by && (
                        <Btn v="success" disabled={acting} onClick={()=>changeMission("complete")} sz="lg" sx={{ width: "100%" }}>{t.detail.complete}</Btn>
                      )}
                      {m.user_id === me.id && ["abierta", "en_curso"].includes(m.estado) && (
                        <Btn v="ghost" disabled={acting} onClick={()=>changeMission("cancel")} sz="lg" sx={{ width: "100%" }}>{t.detail.cancel}</Btn>
                      )}
                      {reviewTarget(m) && (reviewed.includes(m.id)
                        ? <p className="confirmation">{lang==="es"?"Ya calificaste esta misión.":"You reviewed this mission."}</p>
                        : <Btn onClick={()=>{setCalStars(0);setCalText("");push("calificar")}}>
                            {lang==="es"?"Calificar a ":"Review "}{m.user_id===me.id?m.accepted_by_nombre:m.user_nombre}
                          </Btn>)}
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
                        {t.detail.comments} ({cmts.length})
                        <span style={{ fontSize: 11, color: T.ok, fontWeight: 400 }}>{canUseSupabase ? t.liveDot : t.demoLabel}</span>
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
                                <span style={{ fontSize: 12, fontWeight: 700,
                                  color: c.user_id === me.id ? T.ok : T.tx1 }}>{c.user_nombre}</span>
                                <span style={{ fontSize: 11, color: T.tx3 }}>{ago(c.created_at)}</span>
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
                  <div style={{ fontFamily: "'Georgia',serif",
                    fontSize: 24, color: T.tx1 }}>{t.newMissionScreen.title}</div>
                </div>

                <div className="mission-form" style={{ padding: "0 14px 28px",
                  display: "flex", flexDirection: "column", gap: 13 }}>
                  <Field label={t.newMissionScreen.titleField} req value={nTitulo}
                    onChange={e => setNTitulo(e.target.value)} placeholder={t.newMissionScreen.titlePlaceholder} />

                  <div style={{ display: "flex", gap: 10 }}>
                    <div style={{ flex: 1 }}>
                      <Field label={nType==="money"?(lang==="es"?"Monto en MXN":"Amount in MXN"):(lang==="es"?"Horas que ofreces":"Hours you offer")} req type="number" min={nType==="money"?1:0.25} max={nType==="money"?5000:8} step={nType==="money"?0.01:0.25} inputMode="decimal" value={nReward}
                        onChange={e => setNReward(e.target.value)} placeholder={nType==="money"?"50":"1"} />
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: .8,
                        color: T.tx3, textTransform: "uppercase", marginBottom: 6 }}>{t.newMissionScreen.type}</div>
                      <div style={{ display: "flex", gap: 5 }}>
                        {Object.entries(rw).map(([rtype, cfg]) => (
                          <button key={rtype} aria-label={t.mapScreen[rtype]} aria-pressed={nType === rtype} onClick={() => {if(rtype!==nType)setNReward("");setNType(rtype)}} className="tap" style={{
                            flex: 1, color: cfg.color, background: nType === rtype ? cfg.glow : T.bg3,
                            border: `2px solid ${nType === rtype ? cfg.color : T.ln}`,
                            borderRadius: 10, padding: "7px 0", fontSize: 19,
                            transition: "all .14s",
                          }}><Icon name={rtype}/><span style={{display:"block",fontSize:10,fontWeight:700}}>{t.mapScreen[rtype]}</span></button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="reward-info">
                    {nReward && !cleanReward(nReward,nType) && <p role="alert">
                      {nType==="money"?(lang==="es"?"Usa de 1 a 5000 MXN, con hasta dos decimales.":"Enter 1 to 5000 MXN with up to two decimals."):
                       (lang==="es"?"De 0.25 a 8 horas en incrementos de 15 minutos.":"Enter 0.25 to 8 hours in 15-minute steps.")}
                    </p>}
                    <strong>{lang==="es"?"Tú ofreces":"You offer"} · {cleanReward(nReward,nType)?rwGet(rw,nType).label(Number(nReward)):t.mapScreen[nType]}</strong>
                    <p>{nType==="money"?(lang==="es"?"Acuerden el pago por chat. Punto U no cobra ni transfiere dinero.":"Arrange payment in chat. Punto U does not collect or transfer money."):
                    nType==="time"?(lang==="es"?"Devuelves el favor con tu tiempo. Acuerden la tarea y el horario por chat.":"Return the favor with your time. Agree on the task and schedule in chat."):
                    (lang==="es"?"Ofreces una tutoría a quien te ayude. Indica el tema en la descripción.":"Offer tutoring to your helper. Include the topic in the description.")}</p>
                    <small>{lang==="es"?"Al confirmar la entrega, quien ayuda gana 10 puntos de participación.":"Your helper earns 10 participation points when you confirm completion."}</small>
                  </div>
                  <div style={{ background: T.bg2, border: `1px solid ${T.ln}`,
                    borderRadius: 16, padding: 13 }}>
                    <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: .8,
                      color: T.tx3, textTransform: "uppercase", marginBottom: 10 }}>
                      {t.newMissionScreen.location}
                    </div>
                    <Toggle on={nLinea} onClick={() => setNLinea(p => !p)} label={t.newMissionScreen.onlineToggle} />
                    {!nLinea && (
                      <>
                        <div style={{ height: 10 }} />
                        <div style={{ fontSize: 9.5, color: T.tx3, fontWeight: 700,
                          letterSpacing: .5, marginBottom: 6 }}>{t.newMissionScreen.faculty}</div>
                        <select aria-label={t.newMissionScreen.faculty} value={nBuild} onChange={e=>setNBuild(e.target.value)}>
                          {FACULTADES.map(f=><option key={f.id} value={f.id}>{facultyLabel(f.id)}</option>)}
                        </select>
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

                  <Btn onClick={publicar} disabled={!cleanText(nTitulo,90) || !cleanReward(nReward,nType) || publishing}
                    sz="lg" sx={{ width: "100%" }}>
                    {publishing ? t.newMissionScreen.publishing :
                      cleanText(nTitulo,90) && cleanReward(nReward,nType) ? t.newMissionScreen.publish : t.newMissionScreen.incomplete}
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
                        </div>
                      )}
                    </div>
                    {!u ? <Spin /> : (
                      <div style={{ display: "flex", flexDirection: "column",
                        alignItems: "center", gap: 7 }}>
                        <Av name={u.nombre} size={68} src={u.photo_url} />
                        <div style={{ fontFamily: "'Georgia',serif",
                          fontSize: 23, color: T.tx1, letterSpacing: -.5, lineHeight: 1.1 }}>
                          {u.nombre}
                        </div>
                        <div style={{ fontSize: 11.5, color: T.a1, fontWeight: 600 }}>
                          {facultyLabelFromText(u.facultad)} · {yearLabel(u.anio)}
                        </div>
                        <Chip label={canUseSupabase ? (lang==="es"?"Correo UANL confirmado":"UANL email confirmed") : t.demoLabel} color={T.ok} />
                        {u.total_reviews > 0 ? (
                          <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                            <StarsRow v={u.rating} size={14} />
                            <span style={{ fontSize: 17, fontWeight: 800, color: T.gold }}>
                              {u.rating}
                            </span>
                            <span style={{ fontSize: 11.5, color: T.tx3 }}>({u.total_reviews})</span>
                          </div>
                        ) : (
                          <div style={{ fontSize: 11, color: T.tx3 }}>{t.profile.noReviews}</div>
                        )}
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "center" }}>
                          <Chip label={`${uPointEquiv(u.u_points).points} U Points`} color={T.gold} />
                          {u.social_status && <Chip label={u.social_status} color={T.a1} />}
                        </div>
                        {isMe && (
                          <div style={{ display: "flex", gap: 7, marginTop: 3 }}>
                            <Btn sz="sm" onClick={() => push("wallet")}>{t.wallet.title}</Btn>
                            <Btn v="ghost" sz="sm" onClick={salir}>{canUseSupabase?(lang==="es"?"Cerrar sesión":"Sign out"):t.profile.switchProfile}</Btn>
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
                                  fontSize: 11.5, flexShrink: 0 }}>{t.profile.edit}</button>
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
                                  fontSize: 11.5, flexShrink: 0 }}><Icon name="edit"/></button>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Stats */}
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 7 }}>
                        {[
                          ["mapa", t.profile.posted, u.quests_posted || 0, T.a1],
                          ["check", t.profile.done, u.quests_done || 0, T.ok],
                          ["calendar", t.profile.since, new Date(u.created_at).toLocaleDateString(lang === "en" ? "en-US" : "es-MX",
                            { month: "short", year: "2-digit" }), T.gold],
                        ].map(([ic, lb, val, col]) => (
                          <div key={lb} style={{ background: T.bg2, border: `1px solid ${T.ln}`,
                            borderRadius: 13, padding: "10px 6px", textAlign: "center" }}>
                            <div style={{ fontSize: 18, marginBottom: 3 }}><Icon name={ic} size={18}/></div>
                            <div style={{ fontSize: typeof val === "number" ? 19 : 11,
                              fontWeight: 800, color: col, lineHeight: 1 }}>{val}</div>
                            <div style={{ fontSize: 11, color: T.tx3, marginTop: 3 }}>{lb}</div>
                          </div>
                        ))}
                      </div>

                      {/* Reseñas */}
                      <div style={{ fontFamily: "'Georgia',serif",
                        fontSize: 16, color: T.tx1, marginBottom: 2 }}>{t.profile.reviews}</div>
                      {!u.resenas?.length ? (
                        <div style={{ background: T.bg2, border: `1px solid ${T.ln}`,
                          borderRadius: 14, padding: 24, textAlign: "center",
                          color: T.tx3, fontSize: 12 }}>{t.profile.noReviewsYet}</div>
                      ) : u.resenas.map(r => (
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
                                <span style={{ fontSize: 11, background: T.bg3, color: T.tx3,
                                  border: `1px solid ${T.ln}`, borderRadius: 5,
                                  padding: "1px 6px" }}>{rateTipoLabel(r.tipo)}</span>
                              </div>
                            </div>
                          </div>
                          <div className="review-body">
                            <small>{lang==="es"?"Misión completada":"Completed mission"} · {localizeMission(misiones.find(m=>m.id===r.mision_id)||{}).titulo}</small>
                            <p>{r.texto}</p>
                          </div>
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
                    <div style={{ fontFamily: "'Georgia',serif",
                      fontSize: 22, color: T.tx1, lineHeight: 1 }}>{t.wallet.title}</div>
                    <div style={{ fontSize: 12, color: T.tx3, marginTop: 3 }}>{t.wallet.subtitle}</div>
                  </div>
                </div>

                <div style={{ padding: "0 14px 28px", display: "flex", flexDirection: "column", gap: 12 }}>
                  <div style={{ background: `linear-gradient(145deg,${T.gold}22,${T.bg2} 55%)`,
                    border: `1px solid ${T.gold}40`, borderRadius: 18, padding: 18 }}>
                    <div style={{ fontSize: 11.5, color: T.gold, fontWeight: 900,
                      letterSpacing: 1, textTransform: "uppercase" }}>{t.wallet.balance}</div>
                    <div style={{ fontSize: 48, color: T.tx1, fontWeight: 900,
                      lineHeight: 1, marginTop: 8 }}>U {wallet.points}</div>
                  </div>
                  <div style={{padding:12}}>
                    <div style={{fontSize:14,fontWeight:800,marginBottom:6}}>
                      {t.wallet.howTitle}
                    </div>
                    <div style={{ fontSize: 12, color: T.tx2, lineHeight: 1.7 }}>
                      {t.wallet.howBody}
                    </div>
                  </div>

                  <div style={{ fontFamily: "'Georgia',serif",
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
                        <div style={{ fontSize: 11.5, color: T.tx3, marginTop: 2 }}>{ago(m.completed_at || m.created_at)}</div>
                      </div>
                      <div style={{ color: T.gold, fontWeight: 900 }}>+{m.u_points ?? uPointsForMission(m)}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ══════ CALIFICAR ══════ */}
            {screen === "calificar" && reviewTarget(selMision) && (
              <div style={{ ...ss, animation: "slideIn .3s ease", overflowY: "auto" }}>
                <div style={{ padding: "8px 14px 12px",
                  display: "flex", alignItems: "center", gap: 8 }}>
                  <BackBtn onClick={back} />
                  <div style={{ fontFamily: "'Georgia',serif",
                    fontSize: 19, color: T.tx1 }}>{t.rate.title}</div>
                </div>
                <div style={{ padding: "0 14px 28px",
                  display: "flex", flexDirection: "column", gap: 12 }}>
                  <div style={{ background: T.bg2, border: `1px solid ${T.ln}`,
                    borderRadius: 16, padding: 13, display: "flex", alignItems: "center", gap: 11 }}>
                    <div><strong>{selMision.user_id===me.id?selMision.accepted_by_nombre:selMision.user_nombre}</strong>
                      <p className="review-context">{localizeMission(selMision).titulo} · {selMision.user_id===me.id?t.rate.helper:t.rate.requester}</p>
                    </div>
                  </div>

                  <div style={{ background: T.bg2, border: `1px solid ${T.ln}`,
                    borderRadius: 16, padding: 14 }}>
                    <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: .8,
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

                  <TArea maxLength={450} label={t.rate.comment} value={calText}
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
                  <div style={{ fontFamily: "'Georgia',serif",
                    fontSize: 25, color: T.tx1 }}>{t.chat.title}</div>
                  <div style={{ fontSize: 12, color: T.tx3, marginTop: 2 }}>
                    {t.chat.subtitle} · <span style={{ color: T.ok }}>{canUseSupabase ? t.liveActive : t.demoLabel}</span>
                  </div>
                </div>
                <div style={{ flex: 1, overflowY: "auto",
                  padding: "0 13px 14px", display: "flex", flexDirection: "column", gap: 7 }}>
                  {chatLoad ? <Spin /> : chatUsers.length === 0 ? (
                    <div style={{ textAlign: "center", padding: "48px 20px", color: T.tx2 }}>
                      <div style={{ fontSize: 38, marginBottom: 10 }}><Icon name="chat"/></div>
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
                        <div style={{ fontSize: 11, color: T.tx3 }}>{facultyLabelFromText(u.facultad)} · {yearLabel(u.anio)}</div>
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
                    <div style={{ fontSize: 11.5, color: T.ok }}>{t.chat.online}</div>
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
                          <div style={{ fontSize: 11, color: mine ? "rgba(255,255,255,.5)" : T.tx3,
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

            </div>
            {/* ── Toast ── */}
            {toast && (
              <div style={{
                position: "absolute", maxWidth:"92%", overflowWrap:"anywhere", bottom: 82, left: "50%",
                background: T.bg2, border: `1px solid ${toastColor}`,
                borderRadius: 14, padding: "10px 18px", fontSize: 12.5, fontWeight: 600,
                color: toastColor, pointerEvents:"none",
                animation: "toastIn .3s ease", zIndex: 999,
                boxShadow: `0 8px 32px rgba(0,0,0,.5), 0 0 20px ${toastColor}22`,
              }}>
                {toast.type === "ok" ? "✓ " : "✗ "}{toast.msg}
              </div>
            )}

            <nav className="pu-nav">
              {[["mapa",t.map], ["feed",lang==="es"?"Misiones":"Missions"], ["social",t.social.short], ["nueva",t.newMissionScreen.title], ["chat",t.chat.nav], ["perfil",t.profile.nav]].map(([id,label]) =>
                <button key={id} className={id === "nueva" ? "create" : ""} aria-label={label} aria-current={(screen === "feed" ? "feed" : navTab) === id ? "page" : undefined} onClick={() => navTo(id)}>
                  <Icon name={id} size={id === "nueva" ? 27 : 22}/><span>{label}</span>
                </button>)}
            </nav>
          </div>
        )}
      </div>
    </div>
  );
}
