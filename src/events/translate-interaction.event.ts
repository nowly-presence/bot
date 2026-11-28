import { env } from "@/config/env";
import { translate } from "@/services/translation.service";
import { createNowlyEmbed } from "@/utils/embed";
import { truncate } from "@/utils/format";
import { Event } from "@/utils/handler/event/event.type";
import { TRANSLATE_COMMAND, TRANSLATE_SELECT_PREFIX } from "@/utils/translate-command";
import { languageForLocale, languageLabel, TRANSLATION_LANGUAGES, withoutTranslationNotes } from "@/utils/translation";
import { ActionRowBuilder, Events, Message, StringSelectMenuBuilder } from "discord.js";

const EMBED_DESCRIPTION_LIMIT = 4096;

/** Text of a message, or of its embeds for announcements posted by bots. */
const textOf = (message: Message): string =>
  withoutTranslationNotes(message.content)
  || message.embeds
    .flatMap((embed) => [embed.title, embed.description])
    .filter(Boolean)
    .join("\n");

const languageMenu = (messageId: string, selected: string) =>
  new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`${TRANSLATE_SELECT_PREFIX}${messageId}`)
      .setPlaceholder("Translate to...")
      .addOptions(TRANSLATION_LANGUAGES.map((code) => ({
        label: languageLabel(code),
        value: code,
        default: code === selected,
      }))),
  );

const event: Event<Events.InteractionCreate> = {
  name: Events.InteractionCreate,
  execute: async (interaction) => {
    const isCommand = interaction.isMessageContextMenuCommand()
      && interaction.commandName === TRANSLATE_COMMAND;
    const isSelect = interaction.isStringSelectMenu()
      && interaction.customId.startsWith(TRANSLATE_SELECT_PREFIX);

    if (!isCommand && !isSelect) return;
    if (!interaction.isMessageContextMenuCommand() && !interaction.isStringSelectMenu()) return;

    try {
      // A new language choice rewrites the same private answer.
      if (interaction.isStringSelectMenu()) {
        await interaction.deferUpdate();
      } else {
        await interaction.deferReply({ flags: ["Ephemeral"] });
      }

      if (!env.AZURE_TRANSLATOR_KEY) {
        await interaction.editReply("Translation is not configured.");
        return;
      }

      const message = interaction.isMessageContextMenuCommand()
        ? interaction.targetMessage
        : await interaction.channel?.messages.fetch(interaction.customId.slice(TRANSLATE_SELECT_PREFIX.length));
      const text = message ? textOf(message) : "";

      if (!message || !text) {
        await interaction.editReply("This message has no text to translate.");
        return;
      }

      const target = interaction.isStringSelectMenu()
        ? interaction.values[0]
        : languageForLocale(interaction.locale);
      const translation = await translate(text, target);

      await interaction.editReply({
        content: "",
        embeds: [
          // ponytail: a translation longer than one embed is cut, split it if that ever happens.
          createNowlyEmbed(undefined, truncate(translation.text, EMBED_DESCRIPTION_LIMIT))
            .setFooter({ text: `${languageLabel(translation.language)} → ${languageLabel(target)}` }),
        ],
        components: [languageMenu(message.id, target)],
      });
    } catch (error) {
      console.error("Failed to translate a message on demand:", error);
      await interaction.editReply("Unable to translate this message. Please try again later.").catch(() => {});
    }
  },
};

export default event;
