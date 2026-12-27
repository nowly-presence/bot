import { DatabaseService } from "@/services/database.service";
import { CommandExecute } from "@/utils/handler/command";
import {
  ChannelType,
  ContainerBuilder,
  MessageFlags,
  SeparatorBuilder,
  TextDisplayBuilder,
} from "discord.js";

const formatDate = (timestamp: number): string => {
  const seconds = Math.floor(timestamp / 1000);

  return `<t:${seconds}:F> · <t:${seconds}:R>`;
};

const number = (value: number): string => value.toLocaleString("en-US");

const verificationLabels = ["None", "Low", "Medium", "High", "Very high"];

const statBlock = (rows: [string, string][]): string => {
  const width = Math.max(...rows.map(([label]) => label.length));
  const lines = rows.map(([label, value]) => `${label.padEnd(width)}  ${value}`);

  return `\`\`\`\n${lines.join("\n")}\n\`\`\``;
};

export const execute: CommandExecute = async (command) => {
  if (!command.guild) {
    await command.reply({
      content: "This command can only be used in a server.",
      flags: ["Ephemeral"],
    });
    return;
  }

  const guild = command.guild;
  const owner = await guild.fetchOwner().catch(() => null);
  const channels = guild.channels.cache;
  const activity = DatabaseService.isConnected()
    ? DatabaseService.getGuildActivityStats(guild.id)
    : null;

  const textChannels = channels.filter((channel) =>
    channel.type === ChannelType.GuildText || channel.type === ChannelType.GuildAnnouncement
  ).size;
  const voiceChannels = channels.filter((channel) =>
    channel.type === ChannelType.GuildVoice || channel.type === ChannelType.GuildStageVoice
  ).size;
  const forumChannels = channels.filter((channel) => channel.type === ChannelType.GuildForum).size;
  const categories = channels.filter((channel) => channel.type === ChannelType.GuildCategory).size;
  const botMembersInCache = guild.members.cache.filter((member) => member.user.bot).size;
  const humanMembersInCache = guild.members.cache.filter((member) => !member.user.bot).size;

  const overview = [
    `# Server Statistics`,
    `## ${guild.name}`,
    guild.description ?? "No description set for this server.",
    "",
    "### Overview",
    statBlock([
      ["Members", number(guild.memberCount)],
      ["Humans in cache", number(humanMembersInCache)],
      ["Known bots in cache", number(botMembersInCache)],
      ["Boosts", `${number(guild.premiumSubscriptionCount ?? 0)} (level ${guild.premiumTier})`],
      ["Verification level", verificationLabels[guild.verificationLevel] ?? "Unknown"],
    ]),
    `**Owner:** ${owner?.user.tag ?? "Unavailable"}`,
    `**Server created:** ${formatDate(guild.createdTimestamp)}`,
  ].join("\n");

  const structure = [
    "### Server structure",
    statBlock([
      ["All channels", number(channels.size)],
      ["Text channels", number(textChannels)],
      ["Voice channels", number(voiceChannels)],
      ["Forums", number(forumChannels)],
      ["Categories", number(categories)],
      ["Roles", number(Math.max(0, guild.roles.cache.size - 1))],
      ["Emojis", number(guild.emojis.cache.size)],
      ["Stickers", number(guild.stickers.cache.size)],
    ]),
  ].join("\n");

  const container = new ContainerBuilder()
    .setAccentColor(0x62d0ff)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(overview))
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(structure));

  if (activity) {
    const activityText = [
      "### Activity tracked by the bot",
      "These values are counted since tracking was enabled and may be lower than the server's actual history.",
      statBlock([
        ["Tracked users", number(activity.trackedUsers)],
        ["Tracked messages", number(activity.trackedMessages)],
        ["Tracked joins", number(activity.trackedJoins)],
        ["Currently absent members", number(activity.trackedLeaves)],
      ]),
      "Online member count is not displayed because the bot does not collect presence data.",
    ].join("\n");

    container
      .addSeparatorComponents(new SeparatorBuilder())
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(activityText));
  }

  await command.reply({
    components: [container],
    flags: MessageFlags.IsComponentsV2,
  });
};
