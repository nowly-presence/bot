import { DatabaseService } from "@/services/database.service";
import { CommandExecute } from "@/utils/handler/command";
import { DEFAULT_LANGUAGE, languageLabel } from "@/utils/translation";
import { GuildBasedChannel, PermissionFlagsBits } from "discord.js";

export const execute: CommandExecute = async (command) => {
  const reply = async (content: string): Promise<void> => {
    await command.reply({ content, flags: ["Ephemeral"] });
  };

  if (!command.inCachedGuild()) {
    await reply("This command can only be used inside a server.");
    return;
  }

  const picked: GuildBasedChannel | null = command.options.getChannel("channel") ?? command.channel;
  // Threads follow their parent channel, so that is the one to configure.
  const channel = picked?.isThread() ? picked.parent : picked;

  if (!channel) {
    await reply("That channel could not be found.");
    return;
  }

  // Checked on the target: permissions where the command is typed prove nothing about it.
  if (!channel.permissionsFor(command.member).has(PermissionFlagsBits.ManageChannels)) {
    await reply(`You need the Manage Channels permission on <#${channel.id}> to change its language.`);
    return;
  }

  if (!DatabaseService.isConnected()) {
    await reply("The database is unavailable, the language cannot be saved.");
    return;
  }

  const language = command.options.getString("language", true);

  if (language === DEFAULT_LANGUAGE) {
    DatabaseService.deleteChannelLanguage(channel.id);
  } else {
    DatabaseService.saveChannelLanguage(channel.id, language);
  }

  const note = DatabaseService.isTranslationExcluded(channel.id, channel.parentId)
    ? " It is currently excluded: this applies once `/translation-exclude` includes it again."
    : "";

  await reply(`Messages in <#${channel.id}> are now translated into ${languageLabel(language)}.${note}`);
};
