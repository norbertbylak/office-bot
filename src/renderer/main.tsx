import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./i18n";
import "./ui/theme.css";
import { Launch } from "./app/Launch";

const root = document.getElementById("root");
if (!root) {
  throw new Error("Missing root element");
}
createRoot(root).render(
  <StrictMode>
    <Launch />
  </StrictMode>,
);
