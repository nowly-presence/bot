import { env } from "@/config/env";
import { fromTranslationHtml, isRealTranslation, loadDetector, mayBeForeign, toTranslationHtml } from "@/utils/translation";

const TRANSLATE_URL = "https://api.cognitive.microsofttranslator.com/translate?api-version=3.0&textType=html";

export type Translation = { text: string; language: string };

type AzureResult = {
  detectedLanguage: { language: string; score: number };
  translations: { text: string }[];
};

/** Translates into the given language. The returned language is the detected source one. */
export const translate = async (text: string, to: string): Promise<Translation & { score: number }> => {
  const response = await fetch(`${TRANSLATE_URL}&to=${to}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Ocp-Apim-Subscription-Key": env.AZURE_TRANSLATOR_KEY ?? "",
    },
    body: JSON.stringify([{ Text: toTranslationHtml(text) }]),
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    throw new Error(`Azure Translator error: ${response.status}`);
  }

  const [result] = await response.json() as AzureResult[];

  return { ...result.detectedLanguage, text: fromTranslationHtml(result.translations[0].text) };
};

/**
 * Returns null when there is nothing to translate. A free local check skips text confidently in
 * the target language, then Azure has the final word.
 */
export const translateIfForeign = async (text: string, to: string): Promise<Translation | null> => {
  if (!mayBeForeign(await loadDetector(), text, to)) {
    return null;
  }

  const { text: translated, language, score } = await translate(text, to);

  return isRealTranslation(text, translated, language, score, to) ? { text: translated, language } : null;
};
