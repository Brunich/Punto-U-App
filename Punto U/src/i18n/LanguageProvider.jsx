import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import {
  STRINGS,
  facultyLabel,
  facultyLabelFromText,
  yearLabel,
  makeAgo,
  makeRewardLabels,
  makeStatusMap,
  localizeMission,
} from "./translations.js";

const LanguageContext = createContext(null);
const STORAGE_KEY = "pu_lang";

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved === "en" ? "en" : "es";
  });

  const setLang = next => {
    const value = next === "en" ? "en" : "es";
    setLangState(value);
    localStorage.setItem(STORAGE_KEY, value);
  };

  const toggleLang = () => setLang(lang === "es" ? "en" : "es");

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const value = useMemo(() => ({
    lang,
    setLang,
    toggleLang,
    t: STRINGS[lang],
    facultyLabel: id => facultyLabel(id, lang),
    facultyLabelFromText: label => facultyLabelFromText(label, lang),
    yearLabel: year => yearLabel(year, lang),
    ago: makeAgo(lang),
    rw: makeRewardLabels(lang),
    statusOf: s => makeStatusMap(lang)[s] || makeStatusMap(lang).abierta,
    localizeMission: m => localizeMission(m, lang),
  }), [lang]);

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error("useLanguage must be used within LanguageProvider");
  return ctx;
}
