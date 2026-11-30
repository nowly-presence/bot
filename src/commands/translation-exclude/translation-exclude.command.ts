import { DatabaseService } from "@/services/database.service";
import { CommandExecute } from "@/utils/handler/command";
import { GuildBasedChannel, PermissionFlagsBits } from "discord.js";

export const execute: CommandExecute = async (command) => {
  const reply = async (content: string): Promise<void> => {
    await command.reply({ content, flags: ["Ephemeral"] });
  };

  if (!command.inCachedGuild()) {
    await reply("This command can only be used inside a server.");
    return;
  }

  const channel: GuildBasedChannel = command.options.getChannel("channel", true);

  // Checked on the target: permissions where the command is typed prove nothing about it.
  if (!channel.permissionsFor(command.member).has(PermissionFlagsBits.ManageChannels)) {
    await reply(`You need the Manage Channels permission on <#${channel.id}> to change its translation.`);
    return;
  }

  if (!DatabaseService.isConnected()) {
    await reply("The database is unavailable, the exclusion cannot be saved.");
    return;
  }

  if (DatabaseService.toggleTranslationExclusion(channel.id)) {
    await reply(`<#${channel.id}> is now excluded: nothing is translated there automatically.`);
  } else if (DatabaseService.isTranslationExcluded(channel.parentId)) {
    await reply(`<#${channel.id}> is no longer excluded by itself, but its category still is.`);
  } else {
    await reply(`<#${channel.id}> is no longer excluded: automatic translation is back.`);
  }
};
