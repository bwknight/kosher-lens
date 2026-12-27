import he from "./he.json";

export type Lang = "en" | "he";
let lang: Lang = "en";
export function setLang(l: Lang) {
  lang = l;
  document.documentElement.lang = l;
  document.documentElement.dir = l === "he" ? "rtl" : "ltr";
}
export const getLang = () => lang;
export const t = (text: string): string => (lang === "he" ? (he as Record<string, string>)[text] : undefined) ?? text;
