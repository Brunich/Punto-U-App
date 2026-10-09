import React from "react";
import { createRoot } from "react-dom/client";
import PuntoU from "./PuntoU.jsx";
import { LanguageProvider } from "./i18n/LanguageProvider.jsx";
import "./styles.css";

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <LanguageProvider>
      <PuntoU />
    </LanguageProvider>
  </React.StrictMode>
);
