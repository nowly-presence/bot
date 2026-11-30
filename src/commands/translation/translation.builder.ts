import { DEFAULT_LANGUAGE, languageLabel, TRANSLATION_LANGUAGES } from "@/utils/translation";
import { ChannelType, InteractionContextType, PermissionFlagsBits, SlashCommandBuilder } from "discord.js";

export const slashCommand = new SlashCommandBuilder()
  .setName("translation")
  .setDescription("Choose the language a channel is translated into")
  .setContexts(InteractionContextType.Guild)
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
  .addStringOption((option) =>
    option
      .setName("language")
      .setDescription("Target language, English restores the default")
      .setRequired(true)
      // Discord allows 25 choices at most, which TRANSLATION_LANGUAGES is tested to respect.
      .addChoices(
        ...TRANSLATION_LANGUAGES.map((code) => ({
          name: code === DEFAULT_LANGUAGE ? `${languageLabel(code)} (default)` : languageLabel(code),
          value: code,
        })),
      )
  )
  .addChannelOption((option) =>
    option
      .setName("channel")
      .setDescription("Channel to configure, the current one if empty")
      .addChannelTypes(
        ChannelType.GuildText,
        ChannelType.GuildAnnouncement,
        ChannelType.GuildVoice,
        ChannelType.GuildStageVoice,
        ChannelType.GuildForum,
        ChannelType.GuildMedia,
      )
  );
