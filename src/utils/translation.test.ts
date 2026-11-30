import {
  formatTranslation,
  fromTranslationHtml,
  isRealTranslation,
  languageForLocale,
  languageLabel,
  loadDetector,
  mayBeForeign,
  TRANSLATION_LANGUAGES,
  toTranslationHtml,
  webhookUsername,
  withoutTranslationNotes,
} from "@/utils/translation";
import assert from "node:assert/strict";
import { test } from "node:test";

test("sends anything not confidently English to the translator", async () => {
  const detector = await loadDetector();

  for (const text of [
    "Salut, la presence YouTube ne s'affiche plus depuis hier",
    "merci",
    "ça bug encore",
    "mdr",
    "谢谢",
    "Не работает расширение после обновления",
    "Разширението не работи след актуализацията",
    "I installed it but ça marche pas du tout on my computer",
  ]) {
    assert.equal(mayBeForeign(detector, text), true, text);
  }
});

test("keeps confident English local", async () => {
  const detector = await loadDetector();

  for (const text of ["thank you", "good night", "Hi, the YouTube presence hasn't been showing since yesterday"]) {
    assert.equal(mayBeForeign(detector, text), false, text);
  }
});

test("follows the channel's target language", async () => {
  const detector = await loadDetector();
  const french = "Salut tout le monde, comment allez-vous aujourd'hui ?";
  const english = "Hi, the YouTube presence hasn't been showing since yesterday";
  const norwegian = "Jeg kan ikke installere programmet på datamaskinen min i dag";

  assert.equal(mayBeForeign(detector, french, "fr"), false);
  assert.equal(mayBeForeign(detector, english, "fr"), true);
  assert.equal(mayBeForeign(detector, norwegian, "nb"), false);
  assert.equal(isRealTranslation("thank you very much", "merci beaucoup", "en", 1, "fr"), true);
  assert.equal(isRealTranslation("merci", "merci !", "fr", 1, "fr"), false);
});

test("ignores text with nothing to translate: links, code, mentions, emojis, laughter", async () => {
  const detector = await loadDetector();

  for (const text of [
    "<@123456789> https://example.com/une/adresse ```bonjour tout le monde``` 🎉",
    "123 !!! ??",
    "ahahah xD lol hahaha",
  ]) {
    assert.equal(mayBeForeign(detector, text), false, text);
  }
});

test("accepts a translation only when it is trustworthy and changes something", () => {
  assert.equal(isRealTranslation("merci", "thank you", "fr", 0.98), true);
  assert.equal(isRealTranslation("slt", "hi", "fr", 0.86), true);
  assert.equal(isRealTranslation("thanks", "thanks", "en", 1), false);
  assert.equal(isRealTranslation("np", "np", "pl", 0.99), false);
  assert.equal(isRealTranslation("PTDR !", "ptdr", "fr", 1), false);
  // Short text, doubtful guess: Azure reads "non" as Italian and answers "name".
  assert.equal(isRealTranslation("non", "name", "it", 0.64), false);
  // A long text is trusted even with a lower score.
  assert.equal(isRealTranslation("jeg kan ikke installere programmet", "I cannot install the program", "da", 0.6), true);
});

test("protects Discord markup from the translator and restores it", () => {
  const original = "Regarde <@123> <:nolo:456> https://nowly.me/a?b=1&c=2\n`a < b` & \"ok\" <br>";
  const html = toTranslationHtml(original);

  assert.ok(html.includes('<span class="notranslate">&lt;@123&gt;</span>'));
  assert.ok(html.includes('<span class="notranslate">https://nowly.me/a?b=1&amp;c=2</span>'));
  assert.ok(html.includes("<br>"));
  assert.equal(fromTranslationHtml(html), original);
});

test("keeps webhook usernames within Discord's rules", () => {
  assert.equal(webhookUsername("Marie"), "Marie");
  assert.doesNotMatch(webhookUsername("Discord Clyde fan"), /discord|clyde/i);
  assert.equal(webhookUsername("x".repeat(100)).length, 80);
  assert.equal(webhookUsername("   "), "Member");
});

test("labels the translation and splits it under 2000 characters", () => {
  assert.deepEqual(formatTranslation("Hello", "fr"), ["Hello\n-# Translated from French"]);

  const chunks = formatTranslation("word ".repeat(900), "es", "-# Replying to someone");

  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((chunk) => chunk.length <= 2000));
  assert.ok(chunks[0].startsWith("-# Replying to someone\n"));
  assert.ok(chunks.at(-1)?.endsWith("-# Translated from Spanish"));
});

test("offers at most 25 languages, the limit of a Discord select menu", () => {
  assert.ok(TRANSLATION_LANGUAGES.length <= 25);
  assert.equal(new Set(TRANSLATION_LANGUAGES).size, TRANSLATION_LANGUAGES.length);
  assert.equal(languageLabel("fr"), "Français");
  assert.equal(languageLabel("es"), "Español");
});

test("picks the language matching the member's Discord locale, English otherwise", () => {
  assert.equal(languageForLocale("fr"), "fr");
  assert.equal(languageForLocale("es-ES"), "es");
  assert.equal(languageForLocale("es-419"), "es");
  assert.equal(languageForLocale("pt-BR"), "pt");
  assert.equal(languageForLocale("zh-CN"), "zh-Hans");
  assert.equal(languageForLocale("zh-TW"), "zh-Hant");
  assert.equal(languageForLocale("no"), "nb");
  assert.equal(languageForLocale("en-GB"), "en");
  assert.equal(languageForLocale("lt"), "en");
});

test("drops the bot's own notes before translating a copy again", () => {
  const copy = [
    "-# ↪ Replying to <@1>: https://discord.com/channels/1/2/3",
    "Hello Paris",
    "-# Translated from French",
  ];
  const handWritten = ["-# a subtext written by someone", "Hello"].join("\n");

  assert.equal(withoutTranslationNotes(copy.join("\n")), "Hello Paris");
  assert.equal(withoutTranslationNotes(handWritten), handWritten);
});
