import { chunkMessage } from "@/utils/format";

export type Detector = {
  detect: (text: string) => { language: string; isReliable: () => boolean };
};

// eld is ESM only and the bot compiles to CommonJS: a literal import() would be
// rewritten to require(), which eld does not export.
const importEsm = new Function("specifier", "return import(specifier)") as (
  specifier: string,
) => Promise<{ eld: Detector }>;

let detector: Promise<Detector> | undefined;

export const loadDetector = (): Promise<Detector> => {
  detector ??= importEsm("eld/medium").then((module) => module.eld);
  return detector;
};

// Code, mentions, custom emojis, timestamps and links: never analysed, never translated.
const DISCORD_MARKUP =
  /```[\s\S]*?```|`[^`\n]+`|<a?:\w+:\d+>|<[@#][!&]?\d+>|<\/[^:<>]+:\d+>|<t:-?\d+(?::[tTdDfFR])?>|<?https?:\/\/[^\s<>]+>?|@everyone|@here/g;

// Reads the same in every language, yet detectors and translators guess at it.
const LAUGHTER = /(?<!\p{L})(?:a?(?:ha){2,}h?|(?:ah){2,}h*|x+d+|lo+l+)(?!\p{L})/giu;

// Below this length a language guess is only trusted when the translator is confident.
const SHORT_TEXT_LENGTH = 20;
// ponytail: one fixed score, raise it if short English messages get replaced.
const MIN_SHORT_TEXT_SCORE = 0.8;

const readableText = (text: string): string =>
  text
    .replace(DISCORD_MARKUP, " ")
    .replace(/\p{Extended_Pictographic}/gu, " ")
    .replace(LAUGHTER, " ")
    .replace(/\s+/g, " ")
    .trim();

export const DEFAULT_LANGUAGE = "en";

// The detector says "no" where Azure says "nb". It cannot tell the two Chinese scripts apart,
// so Chinese targets are always left to the translator.
const detectorCode = (language: string): string => language === "nb" ? "no" : language;

/** False only when nothing needs translating or the text is confidently in the target language. */
export const mayBeForeign = (languageDetector: Detector, text: string, target = DEFAULT_LANGUAGE): boolean => {
  const readable = readableText(text);

  if (!/\p{L}/u.test(readable)) {
    return false;
  }

  const result = languageDetector.detect(readable);

  return !(result.language === detectorCode(target) && result.isReliable());
};

const lettersOnly = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");

export const isRealTranslation = (
  original: string,
  translated: string,
  language: string,
  score: number,
  target = DEFAULT_LANGUAGE,
): boolean =>
  language !== target
  && lettersOnly(original) !== lettersOnly(translated)
  && (readableText(original).length >= SHORT_TEXT_LENGTH || score >= MIN_SHORT_TEXT_SCORE);

const escapeHtml = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const toTranslationHtml = (text: string): string => {
  let html = "";
  let end = 0;

  for (const match of text.matchAll(DISCORD_MARKUP)) {
    html += escapeHtml(text.slice(end, match.index));
    html += `<span class="notranslate">${escapeHtml(match[0])}</span>`;
    end = match.index + match[0].length;
  }

  return (html + escapeHtml(text.slice(end))).replace(/\r?\n/g, "<br>");
};

const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", "#39": "'" };

export const fromTranslationHtml = (html: string): string =>
  html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?span[^>]*>/gi, "")
    .replace(/&(amp|lt|gt|quot|apos|#39);/g, (_, name: string) => entities[name]);

// Discord rejects webhook names containing "discord" or "clyde", or longer than 80 characters.
export const webhookUsername = (name: string): string =>
  name
    .replace(/discord/gi, (word) => `${word.slice(0, 4)}0${word.slice(5)}`)
    .replace(/clyde/gi, (word) => `${word[0]}1${word.slice(2)}`)
    .trim()
    .slice(0, 80) || "Member";

const languageNames = new Intl.DisplayNames(["en"], { type: "language" });

export const formatTranslation = (text: string, language: string, replyLine?: string): string[] => {
  const header = replyLine ? `${replyLine}\n` : "";
  const footer = `\n-# Translated from ${languageNames.of(language) ?? language}`;
  // Room for both is reserved up front, otherwise the splitter can cut right after the header.
  const chunks = chunkMessage(text, 2000 - header.length - footer.length);

  chunks[0] = header + chunks[0];
  chunks[chunks.length - 1] += footer;

  return chunks;
};

// Azure language codes offered on demand. A Discord select menu holds 25 options at most.
export const TRANSLATION_LANGUAGES: string[] = [
  "en", "fr", "es", "de", "it", "pt", "nl", "pl", "ru", "uk", "ro", "cs", "sv",
  "da", "nb", "tr", "ar", "hi", "id", "vi", "th", "ja", "ko", "zh-Hans", "zh-Hant",
];

/** The language name written in that language, e.g. "Français". */
export const languageLabel = (code: string): string => {
  const name = new Intl.DisplayNames([code], { type: "language" }).of(code) ?? code;

  return name.charAt(0).toLocaleUpperCase(code) + name.slice(1);
};

// Discord locales whose Azure code is not simply their first part.
const LOCALE_LANGUAGES: Record<string, string> = { "zh-CN": "zh-Hans", "zh-TW": "zh-Hant", no: "nb" };

export const languageForLocale = (locale: string): string => {
  const language = LOCALE_LANGUAGES[locale] ?? locale.split("-")[0];

  return TRANSLATION_LANGUAGES.includes(language) ? language : "en";
};

/** Removes the notes added by formatTranslation, so a translated copy translates cleanly. */
export const withoutTranslationNotes = (content: string): string =>
  content.replace(/^-# (?:Translated from|↪ Replying to) .*$/gm, "").trim();
