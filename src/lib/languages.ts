/** Lingue del riconoscimento vocale (Web Speech API, una alla volta) e nome passato a Claude per le slide. */
export const LANGUAGES = [
  { code: "it-IT", label: "Italiano", name: "italiano" },
  { code: "en-US", label: "English (US)", name: "inglese" },
  { code: "en-GB", label: "English (UK)", name: "inglese" },
  { code: "es-ES", label: "Español", name: "spagnolo" },
  { code: "fr-FR", label: "Français", name: "francese" },
  { code: "de-DE", label: "Deutsch", name: "tedesco" },
  { code: "pt-BR", label: "Português (BR)", name: "portoghese" },
  { code: "pt-PT", label: "Português (PT)", name: "portoghese" },
  { code: "nl-NL", label: "Nederlands", name: "olandese" },
  { code: "pl-PL", label: "Polski", name: "polacco" },
  { code: "ja-JP", label: "日本語", name: "giapponese" },
  { code: "zh-CN", label: "中文", name: "cinese" },
] as const;

export type LanguageCode = (typeof LANGUAGES)[number]["code"];
export const DEFAULT_LANGUAGE: LanguageCode = "it-IT";

export const languageOf = (code: string) => LANGUAGES.find((l) => l.code === code) ?? LANGUAGES[0];
