import { DatabaseService } from "@/services/database.service";
import { CommandExecute } from "@/utils/handler/command";
import { ChannelType, EmbedBuilder } from "discord.js";

const formatDate = (timestamp: number): string =>
  `<t:${Math.floor(timestamp / 1000)}:D> (<t:${Math.floor(timestamp / 1000)}:R>)`;

const number = (value: number): string => value.toLocaleString("fr-FR");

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

  const overview = new EmbedBuilder()
    .setColor(0x62d0ff)
    .setTitle(`Statistics for ${guild.name}`)
    .setDescription([
      guild.description ?? "No description set for this server.",
      "",
      statBlock([
        ["Members", number(guild.memberCount)],
        ["Humans in cache", number(humanMembersInCache)],
        ["Known bots in cache", number(botMembersInCache)],
        ["Boosts", `${number(guild.premiumSubscriptionCount ?? 0)} (level ${guild.premiumTier})`],
        ["Owner", owner?.user.tag ?? "Unavailable"],
        ["Verification level", verificationLabels[guild.verificationLevel] ?? "Unknown"],
        ["Server created", formatDate(guild.createdTimestamp)],
      ]),
    ].join("\n"));

  const iconUrl = guild.iconURL({ size: 256 });
  if (iconUrl) {
    overview.setThumbnail(iconUrl);
  }

  const structure = new EmbedBuilder()
    .setColor(0x62d0ff)
    .setTitle("Server structure")
    .setDescription(statBlock([
      ["All channels", number(channels.size)],
      ["Text channels", number(textChannels)],
      ["Voice channels", number(voiceChannels)],
      ["Forums", number(forumChannels)],
      ["Categories", number(categories)],
      ["Roles", number(Math.max(0, guild.roles.cache.size - 1))],
      ["Emojis", number(guild.emojis.cache.size)],
      ["Stickers", number(guild.stickers.cache.size)],
    ]));

  const embeds = [overview, structure];
  if (activity) {
    embeds.push(new EmbedBuilder()
      .setColor(0x62d0ff)
      .setTitle("Activity tracked by the bot")
      .setDescription([
        "These values are counted since tracking was enabled and may be lower than the server's actual history.",
        "",
        statBlock([
          ["Tracked users", number(activity.trackedUsers)],
          ["Tracked messages", number(activity.trackedMessages)],
          ["Tracked joins", number(activity.trackedJoins)],
          ["Currently absent members", number(activity.trackedLeaves)],
        ]),
        "",
        "Online member count is not displayed because the bot does not collect presence data.",
      ].join("\n")),
    );
  }

  await command.reply({ embeds });
};
