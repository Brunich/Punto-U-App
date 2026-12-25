
function duration(hours) {
  const minutes=Math.round(Number(hours)*60);
  return [minutes>=60?Math.floor(minutes/60)+" h":"",minutes%60?(minutes%60)+" min":""].filter(Boolean).join(" ");
}
export const FACULTY_IDS = [
  { id: "fime", es: "FIME", en: "FIME" },
  { id: "fcfm", es: "FCFM", en: "FCFM" },
  { id: "farq", es: "Arquitectura", en: "Architecture" },
  { id: "fdr", es: "Derecho", en: "Law" },
  { id: "facpya", es: "FACPyA", en: "FACPyA" },
  { id: "ffyl", es: "Filosofía", en: "Philosophy" },
  { id: "fic", es: "Ing. Civil", en: "Civil Eng." },
  { id: "fq", es: "Fac. Química", en: "Chemistry" },
  { id: "fcb", es: "Biológicas", en: "Biological Sciences" },
  { id: "biblioteca", es: "Bib. Alfonsina", en: "Alfonsina Library" },
  { id: "rectoria", es: "Rectoría", en: "Rectorate" },
  { id: "estadio", es: "Estadio Univ.", en: "University Stadium" },
  { id: "cafeteria", es: "Cafetería FIME", en: "FIME cafeteria" },
  { id: "deportes", es: "Org. Deportiva", en: "Sports Org." },
  { id: "medicina", es: "Medicina", en: "Medicine" },
  { id: "psicologia", es: "Psicología", en: "Psychology" },
];

export const YEAR_OPTIONS = [
  { es: "1° Año", en: "1st Year" },
  { es: "2° Año", en: "2nd Year" },
  { es: "3° Año", en: "3rd Year" },
  { es: "4° Año", en: "4th Year" },
  { es: "5° Año", en: "5th Year" },
  { es: "Posgrado", en: "Graduate" },
];

// Reference points from OpenStreetMap and UANL. FIME uses building 1.
const locations = {
  fime:[25.725593,-100.313133], fcfm:[25.725591,-100.315284], farq:[25.725413,-100.311890],
  fdr:[25.726409,-100.310528], facpya:[25.727535,-100.309145], ffyl:[25.727164,-100.310541],
  fic:[25.724437,-100.314221], fq:[25.724435,-100.315465], fcb:[25.724516,-100.316385],
  biblioteca:[25.724426,-100.310634], rectoria:[25.725491,-100.310408], estadio:[25.722546,-100.311992],
  cafeteria:[25.725576,-100.313675], deportes:[25.727482,-100.312284],
  medicina:[25.688840,-100.347896], psicologia:[25.693260,-100.350726],
};

export const FACULTADES = FACULTY_IDS.map(({id,es}) => {
  const [lat,lng] = locations[id];
  return {id,label:es,lat,lng};
});

export const STRINGS = {
  es: {
    tagline: "Campus Universitario · UANL",
    language: "English",
    languageShort: "EN",
    live: "en vivo",
    demoLabel: "Prueba local",
    demoHint: "Usa los datos de ejemplo. Los cambios solo se guardan en este navegador.",
    liveDot: "● en vivo",
    liveActive: "● activo",
    online: "En línea",
    new: "Nuevo",
    optional: "(opcional)",
    retry: "Reintentar",
    seeAll: "Ver todo",
    profile: "Perfil",
    map: "Mapa",
    missions: "Misiones",
    chat: "Chat",
    newMission: "Misión",
    addMission: "＋ Misión",
    loadingMap: "Cargando mapa…",
    noConnection: "Sin conexión",
    noConnectionDb: "No se puede conectar con la base de datos.",
    noConnectionHint: "Verifica tu conexión o la configuración de Supabase.",
    mapPopupView: "Ver →",
    mapPopupMission: "misión",
    mapPopupMissions: "misiones",
    mapScreen: {
      missionsCount: "misiones",
      money: "Dinero",
      time: "Tiempo",
      study: "Estudio",
    },
    feed: {
      active: "Misiones Activas",
      available: "disponibles",
      all: "Todas",
      money: "Dinero",
      timeFilter: "Tiempo",
      studyFilter: "Estudio",
      statusActive: "Activas",
      statusOpen: "Abiertas",
      statusProgress: "En curso",
      statusClosed: "Cerradas",
      emptyTitle: "Sin misiones aquí",
      emptyBody: "¡Sé el primero en publicar!",
    },
    social: {
      short: "Social",
      title: "Social",
      people: "perfiles",
      activeMissions: "misiones",
      missions: "Misiones",
      peopleTab: "Personas",
      myStatusFallback: "Actualiza tu estado para que otros sepan en qué puedes ayudar.",
      noPeople: "Aún no hay otros perfiles",
      noPeopleHint: "Cuando más estudiantes entren, aparecerán aquí.",
      profileFallback: "Perfil público de estudiante.",
    },
    detail: {
      title: "Detalle de Misión",
      published: "Publicado",
      acceptedBy: "Aceptada por",
      postedBy: "PUBLICADO POR",
      accept: "✓ Aceptar Misión",
      complete: "✓ Marcar como completada",
      cancel: "Cancelar misión",
      completed: "✓ Misión completada",
      canceled: "Misión cancelada",
      comments: "Comentarios",
      noComments: "Sin comentarios aún",
      commentPlaceholder: "Escribe un comentario…",
      acceptedMsg: "¡Misión aceptada! Ya voy.",
      completedMsg: "Misión marcada como completada.",
      canceledMsg: "Misión cancelada por el solicitante.",
      chatOpen: "¡Hola! Acepté tu misión \"{title}\" 👋",
    },
    newMissionScreen: {
      title: "Nueva misión",
      titleField: "Título",
      titlePlaceholder: "¿Qué necesitas?",
      reward: "Recompensa",
      type: "Tipo",
      rewardPreview: "Recompensa:",
      location: "Ubicación",
      onlineToggle: "Es en línea",
      faculty: "FACULTAD",
      room: "Salón / Área",
      roomPlaceholder: "Ej. B-203",
      description: "Descripción",
      descriptionPlaceholder: "Explica con detalle lo que necesitas…",
      image: "Imagen opcional",
      publish: "Publicar misión",
      publishing: "Publicando…",
      incomplete: "Completa título y recompensa",
      tagNew: "Nueva",
      campus: "Campus",
    },
    profile: {
      nav: "Perfil",
      matricula: "Matrícula",
      noMatricula: "Sin matrícula",
      noReviews: "Sin reseñas aún",
      photo: "Foto pública",
      publicStatus: "Estado público",
      statusPlaceholder: "Ej. Ayudo con cálculo en FIME por las tardes",
      editStatus: "Guardar estado",
      edit: "Editar",
      editBio: "Guardar",
      cancelBio: "Cancelar",
      noStatus: "Sin estado público.",
      noBio: "Sin biografía todavía.",
      switchProfile: "Cambiar perfil",
      posted: "Publicadas",
      done: "Realizadas",
      since: "Desde",
      reviews: "Reseñas",
      noReviewsYet: "Sin reseñas aún ",
      rate: "Calificar",
      chatBtn: "Chat",
    },
    wallet: {
      title: "U Points",
      subtitle: "Reconocimiento por ayudar",
      balance: "Puntos acumulados",
      howTitle: "Cómo se ganan",
      howBody: "Cada misión que completas como ayudante suma 10 puntos cuando la otra persona confirma la entrega. Los puntos reflejan participación. No son dinero ni cambian tu calificación.",
      history: "Misiones que completaste",
      emptyHistory: "Completa una misión para ver movimientos aquí.",
    },
    rate: {
      title: "Calificar",
      rating: "Calificación",
      role: "Rol",
      requester: "Solicitante",
      helper: "Ayudante",
      comment: "Comentario",
      commentPlaceholder: "Describe tu experiencia…",
      send: "Publicar reseña",
      sending: "Enviando…",
      stars: ["", "Muy malo", "Regular", "Bien", "Muy bien", "¡Excelente!"],
      asRequester: "como solicitante",
      asHelper: "como ayudante",
    },
    chat: {
      nav: "Chat",
      title: "Chats",
      subtitle: "Mensajes en tiempo real",
      emptyTitle: "Sin conversaciones",
      emptyBody: "Acepta una misión o abre el perfil de alguien para chatear",
      online: "● En línea",
      start: "Inicia la conversación 👋",
      placeholder: "Escribe un mensaje…",
    },
    status: {
      abierta: "Abierta",
      en_curso: "En curso",
      completada: "Completada",
      cancelada: "Cancelada",
    },
    reward: {
      money: v => `$${v} MXN`,
      time: v => duration(v)+" de ayuda",
      study: v => duration(v)+" de tutoría",
    },
    toast: {
      published: "¡Misión publicada!",
      accepted: "¡Misión aceptada!",
      completed: "Misión completada",
      canceled: "Misión cancelada",
      commentError: "Error al comentar",
      sendError: "Error al enviar",
      ratingSent: "¡Calificación enviada! ",
      bioSaved: "Bio actualizada ✓",
      profileSaved: "Perfil actualizado ✓",
      saveError: "Error al guardar",
      noConn: "Sin conexión",
    },
    ago: { now: "ahora", m: "m", h: "h", d: "d" },
  },
  en: {
    tagline: "University Campus · UANL",
    language: "Español",
    languageShort: "ES",
    live: "live",
    demoLabel: "Local demo",
    demoHint: "Use the sample profile. Changes are saved only in this browser.",
    liveDot: "● live",
    liveActive: "● active",
    online: "Online",
    new: "New",
    optional: "(optional)",
    retry: "Retry",
    seeAll: "See all",
    profile: "Profile",
    map: "Map",
    missions: "Missions",
    chat: "Chat",
    newMission: "Mission",
    addMission: "＋ Mission",
    loadingMap: "Loading map…",
    noConnection: "No connection",
    noConnectionDb: "Cannot connect to the database.",
    noConnectionHint: "Check your connection or Supabase configuration.",
    mapPopupView: "View →",
    mapPopupMission: "mission",
    mapPopupMissions: "missions",
    mapScreen: {
      missionsCount: "missions",
      money: "Money",
      time: "Time",
      study: "Study",
    },
    feed: {
      active: "Active Missions",
      available: "available",
      all: "All",
      money: "Money",
      timeFilter: "Time",
      studyFilter: "Study",
      statusActive: "Active",
      statusOpen: "Open",
      statusProgress: "In progress",
      statusClosed: "Closed",
      emptyTitle: "No missions here",
      emptyBody: "Be the first to post one!",
    },
    social: {
      short: "Social",
      title: "Social",
      people: "profiles",
      activeMissions: "missions",
      missions: "Missions",
      peopleTab: "People",
      myStatusFallback: "Update your status so others know how you can help.",
      noPeople: "No other profiles yet",
      noPeopleHint: "When more students join, they will appear here.",
      profileFallback: "Public student profile.",
    },
    detail: {
      title: "Mission Details",
      published: "Posted",
      acceptedBy: "Accepted by",
      postedBy: "POSTED BY",
      accept: "✓ Accept Mission",
      complete: "✓ Mark as completed",
      cancel: "Cancel mission",
      completed: "✓ Mission completed",
      canceled: "Mission canceled",
      comments: "Comments",
      noComments: "No comments yet",
      commentPlaceholder: "Write a comment…",
      acceptedMsg: "Mission accepted! On my way.",
      completedMsg: "Mission marked as completed.",
      canceledMsg: "Mission canceled by requester.",
      chatOpen: "Hi! I accepted your mission \"{title}\" 👋",
    },
    newMissionScreen: {
      title: "New Mission",
      titleField: "Title",
      titlePlaceholder: "What do you need?",
      reward: "Reward",
      type: "Type",
      rewardPreview: "Reward:",
      location: "Location",
      onlineToggle: "Online",
      faculty: "FACULTY",
      room: "Room / Area",
      roomPlaceholder: "e.g. B-203",
      description: "Description",
      descriptionPlaceholder: "Explain in detail what you need…",
      image: "Optional image",
      publish: "Publish mission",
      publishing: "Publishing…",
      incomplete: "Fill in title and reward",
      tagNew: "New",
      campus: "Campus",
    },
    profile: {
      nav: "Profile",
      matricula: "Student ID",
      noMatricula: "No student ID",
      noReviews: "No reviews yet",
      photo: "Public photo",
      publicStatus: "Public status",
      statusPlaceholder: "e.g. I help with calculus at FIME in the afternoons",
      editStatus: "Save status",
      edit: "Edit",
      editBio: "Save",
      cancelBio: "Cancel",
      noStatus: "No public status.",
      noBio: "No bio yet.",
      switchProfile: "Switch profile",
      posted: "Posted",
      done: "Completed",
      since: "Since",
      reviews: "Reviews",
      noReviewsYet: "No reviews yet ",
      rate: "Rate",
      chatBtn: "Chat",
    },
    wallet: {
      title: "U Points",
      subtitle: "Credit for helping",
      balance: "Points earned",
      howTitle: "How to earn",
      howBody: "You earn 10 points each time the person you helped confirms completion. Points track participation. They do not change your rating and have no cash value.",
      history: "Missions you helped with",
      emptyHistory: "Complete a mission to see movements here.",
    },
    rate: {
      title: "Rate",
      rating: "Rating",
      role: "Role",
      requester: "Requester",
      helper: "Helper",
      comment: "Comment",
      commentPlaceholder: "Describe your experience…",
      send: "Send Rating ",
      sending: "Sending…",
      stars: ["", "Very bad", "Fair", "Good", "Very good", "Excellent!"],
      asRequester: "as requester",
      asHelper: "as helper",
    },
    chat: {
      nav: "Chat",
      title: "Chats",
      subtitle: "Real-time messages",
      emptyTitle: "No conversations",
      emptyBody: "Accept a mission or open someone's profile to chat",
      online: "● Online",
      start: "Start the conversation 👋",
      placeholder: "Write a message…",
    },
    status: {
      abierta: "Open",
      en_curso: "In progress",
      completada: "Completed",
      cancelada: "Canceled",
    },
    reward: {
      money: v => `$${v} MXN`,
      time: v => duration(v)+" of help",
      study: v => duration(v)+" tutoring",
    },
    toast: {
      published: "Mission published!",
      accepted: "Mission accepted!",
      completed: "Mission completed",
      canceled: "Mission canceled",
      commentError: "Failed to comment",
      sendError: "Failed to send",
      ratingSent: "Rating sent! ",
      bioSaved: "Bio updated ✓",
      profileSaved: "Profile updated ✓",
      saveError: "Failed to save",
      noConn: "No connection",
    },
    ago: { now: "now", m: "m", h: "h", d: "d" },
  },
};

export function facultyLabel(id, lang) {
  const f = FACULTY_IDS.find(x => x.id === id);
  return f ? f[lang] : id;
}

export function facultyLabelFromText(label, lang) {
  const f = FACULTY_IDS.find(x => x.es === label || x.en === label);
  return f ? f[lang] : label;
}

export function yearLabel(yearEs, lang) {
  const y = YEAR_OPTIONS.find(x => x.es === yearEs || x.en === yearEs);
  return y ? y[lang] : yearEs;
}

export function makeAgo(lang) {
  const a = STRINGS[lang].ago;
  return ts => {
    if (!ts) return "";
    const s = (Date.now() - new Date(ts)) / 1000;
    if (s < 60) return a.now;
    if (s < 3600) return `${~~(s / 60)}${a.m}`;
    if (s < 86400) return `${~~(s / 3600)}${a.h}`;
    return `${~~(s / 86400)}${a.d}`;
  };
}

export function makeRewardLabels(lang) {
  const r = STRINGS[lang].reward;
  return {
    money: { icon: "💰", color: "#006751", glow: "rgba(0,103,81,.09)", label: r.money },
    time: { icon: "⏱", color: "#9D481C", glow: "rgba(157,72,28,.09)", label: r.time },
    study: { icon: "📚", color: "#545092", glow: "rgba(84,80,146,.09)", label: r.study },
  };
}

export function makeStatusMap(lang) {
  const s = STRINGS[lang].status;
  return {
    abierta: { label: s.abierta, color: "#006751" },
    en_curso: { label: s.en_curso, color: "#9D481C" },
    completada: { label: s.completada, color: "#545092" },
    cancelada: { label: s.cancelada, color: "#A53024" },
  };
}

export const DEMO_MISSIONS_I18N = {
  "demo-m1": {
    en: {
      titulo: "Help with integral calculus",
      descripcion: "Need to review exercises for an assignment. Library or online works.",
      tags: ["Study"],
    },
  },
  "demo-m2": {
    en: {
      titulo: "Share programming notes",
      descripcion: "Looking for clear data structures notes for my notebook.",
      tags: ["FIME"],
    },
  },
  "demo-m3": {
    en: {
      titulo: "Hold my spot in line",
      descripcion: "Need someone to hold my turn while I get to the rectorate.",
      tags: ["Quick"],
    },
  },
};

export function localizeMission(m, lang) {
  if (lang === "es") return m;
  const tr = DEMO_MISSIONS_I18N[m.id]?.en;
  if (!tr) return { ...m, edificio: facultyLabelFromText(m.edificio, lang) || m.edificio };
  return {
    ...m,
    titulo: tr.titulo,
    descripcion: tr.descripcion,
    tags: tr.tags,
    edificio: facultyLabelFromText(m.edificio, lang) || m.edificio,
  };
}
