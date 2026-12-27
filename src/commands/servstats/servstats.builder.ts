import { InteractionContextType, SlashCommandBuilder } from "discord.js";

export const slashCommand = new SlashCommandBuilder()
  .setName("servstats")
  .setDescription("Display server statistics")
  .setContexts(InteractionContextType.Guild);
