import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { en } from "./en";
import { pl } from "./pl";

declare module "i18next" {
  interface CustomTypeOptions {
    resources: { translation: typeof en };
  }
}
window.addEventListener("office-language", (event) => {
  if (
    event instanceof CustomEvent &&
    (event.detail === "en" || event.detail === "pl")
  )
    void i18n.changeLanguage(event.detail as string);
});
const preference = "office-bot.language";
i18n.on("languageChanged", (language) => {
  document.documentElement.lang = language;
  localStorage.setItem(preference, language);
});
void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, pl: { translation: pl } },
  lng: localStorage.getItem(preference) === "pl" ? "pl" : "en",
  fallbackLng: "en",
  initAsync: false,
  interpolation: { escapeValue: false },
});
