export type Language = "en" | "ro";

let apiLanguage: Language = "en";

export function getApiLanguage(): Language {
  return apiLanguage;
}

export function setApiLanguage(language: Language): void {
  apiLanguage = language;
}

export function localizedText(language: Language, english: string, romanian: string): string {
  return language === "ro" ? romanian : english;
}
