import { env } from "@/config/env";
import { fromTranslationHtml, isRealTranslation, loadDetector, mayBeForeign, toTranslationHtml } from "@/utils/translation";

const TRANSLATE_URL = "https://api.cognitive.microsofttranslator.com/translate?api-version=3.0&to=en&textType=html";

export type Translation = { text: string; language: string };

type AzureResult = {
  detectedLanguage: { language: string; score: number };
  translations: { text: string }[];
};

/**
 * Returns null when there is nothing to translate. A free local check skips confident English,
 * then Azure has the final word.
 */
export const translateToEnglish = async (text: string): Promise<Translation | null> => {
  if (!mayBeForeign(await loadDetector(), text)) {
    return null;
  }

  const response = await fetch(TRANSLATE_URL, {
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
  const { language, score } = result.detectedLanguage;
  const translated = fromTranslationHtml(result.translations[0].text);

  return isRealTranslation(text, translated, language, score) ? { text: translated, language } : null;
};
