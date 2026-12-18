import { ChannelType, PermissionFlagsBits, SlashCommandBuilder, SlashCommandSubcommandBuilder } from "discord.js";

const sub = (name: string, description: string) => (s: SlashCommandSubcommandBuilder) =>
  s.setName(name).setDescription(description).addChannelOption((o) =>
    o.setName("channel")
      .setDescription("Channel to post in (default: this channel)")
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
  );

export const slashCommand = new SlashCommandBuilder()
  .setName("post")
  .setDescription("Post an info card in this channel")
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addSubcommand(sub("firefox", "Firefox Add-ons store card"))
  .addSubcommand(sub("chrome", "Chrome Web Store card (Chromium browsers)"))
  .addSubcommand(sub("donation", "Ko-fi and GitHub Sponsors card"))
  .addSubcommand(sub("website", "Website and library card"))
  .addSubcommand(sub("github", "GitHub repositories card"))
  .addSubcommand(sub("developers", "CLI and SDK card"));
