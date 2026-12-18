import { PermissionFlagsBits, SlashCommandBuilder } from "discord.js";

export const slashCommand = new SlashCommandBuilder()
  .setName("post")
  .setDescription("Post an info card in this channel")
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addSubcommand((s) => s.setName("firefox").setDescription("Firefox Add-ons store card"))
  .addSubcommand((s) => s.setName("chrome").setDescription("Chrome Web Store card"))
  .addSubcommand((s) => s.setName("donation").setDescription("Ko-fi and GitHub Sponsors card"))
  .addSubcommand((s) => s.setName("website").setDescription("Website and library card"))
  .addSubcommand((s) => s.setName("github").setDescription("GitHub repositories card"))
  .addSubcommand((s) => s.setName("developers").setDescription("CLI and SDK card"));
