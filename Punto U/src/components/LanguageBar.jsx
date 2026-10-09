import React from "react";
import { useLanguage } from "../i18n/LanguageProvider.jsx";

const T = {
  bg2: "#101622",
  ln: "#1C2640",
  tx2: "#8899BB",
  a1: "#4F8EF7",
};

export default function LanguageBar({ compact = false }) {
  const { lang, setLang } = useLanguage();

  return (
    <div style={{
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      gap: compact ? 6 : 8,
      padding: compact ? "6px 10px" : "8px 12px",
      background: T.bg2,
      borderTop: `1px solid ${T.ln}`,
      flexShrink: 0,
    }}>
      <button
        type="button"
        onClick={() => setLang("es")}
        className="tap"
        style={{
          background: lang === "es" ? `${T.a1}22` : "transparent",
          border: `1px solid ${lang === "es" ? T.a1 : T.ln}`,
          borderRadius: 999,
          padding: compact ? "4px 10px" : "5px 12px",
          color: lang === "es" ? T.a1 : T.tx2,
          fontSize: compact ? 10 : 11,
          fontWeight: 700,
          cursor: "pointer",
          fontFamily: "inherit",
        }}
      >
        Español
      </button>
      <button
        type="button"
        onClick={() => setLang("en")}
        className="tap"
        style={{
          background: lang === "en" ? `${T.a1}22` : "transparent",
          border: `1px solid ${lang === "en" ? T.a1 : T.ln}`,
          borderRadius: 999,
          padding: compact ? "4px 10px" : "5px 12px",
          color: lang === "en" ? T.a1 : T.tx2,
          fontSize: compact ? 10 : 11,
          fontWeight: 700,
          cursor: "pointer",
          fontFamily: "inherit",
        }}
      >
        English
      </button>
      {!compact && (
        <span style={{ fontSize: 10, color: T.tx2, marginLeft: 4 }}>
          {lang === "es" ? "· Cambiar idioma" : "· Change language"}
        </span>
      )}
    </div>
  );
}
