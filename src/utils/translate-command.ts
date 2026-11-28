import { ApplicationCommandType, ContextMenuCommandBuilder, InteractionContextType } from "discord.js";

export const TRANSLATE_COMMAND = "Translate";
export const TRANSLATE_SELECT_PREFIX = "translate:";

// Open to every member: the answer is only visible to them and nothing is modified.
export const translateCommand = new ContextMenuCommandBuilder()
  .setName(TRANSLATE_COMMAND)
  .setType(ApplicationCommandType.Message)
  .setContexts(InteractionContextType.Guild);
