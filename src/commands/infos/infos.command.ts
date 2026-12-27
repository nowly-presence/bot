import { DatabaseService, UserActivity } from "@/services/database.service";
import { CommandExecute } from "@/utils/handler/command";
import { EmbedBuilder, PermissionFlagsBits } from "discord.js";

const discordTime = (timestamp: number | null | undefined, fallback = "Inconnue"): string =>
  timestamp ? `<t:${Math.floor(timestamp / 1000)}:F> (<t:${Math.floor(timestamp / 1000)}:R>)` : fallback;

const activityValue = (activity: UserActivity | undefined, key: keyof UserActivity): number | null => {
  const value = activity?.[key];
  return typeof value === "number" ? value : null;
};

export const execute: CommandExecute = async (command) => {
  if (!command.guildId || !command.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
    await command.reply({
      content: "This command is restricted to server administrators.",
      flags: ["Ephemeral"],
    });
    return;
  }

  const user = command.options.getUser("user", true);
  const member = await command.guild?.members.fetch(user.id).catch(() => null) ?? null;

  if (DatabaseService.isConnected() && member && "joinedTimestamp" in member && member.joinedTimestamp) {
    DatabaseService.ensureMemberActivity(command.guildId, user.id, member.joinedTimestamp);
  }

  const activity = DatabaseService.isConnected()
    ? DatabaseService.getUserActivity(command.guildId, user.id)
    : undefined;
  const joinedAt = member && "joinedTimestamp" in member
    ? member.joinedTimestamp
    : activityValue(activity, "lastJoinedAt");
  const firstJoinedAt = activity?.firstJoinedAt ?? joinedAt;
  const isPresent = !!member;

  const embed = new EmbedBuilder()
    .setColor(0x62d0ff)
    .setTitle(`Information about ${user.tag}`)
    .setThumbnail(user.displayAvatarURL())
    .addFields(
      { name: "User", value: `<@${user.id}>\n\`${user.id}\``, inline: true },
      { name: "Account created", value: discordTime(user.createdTimestamp), inline: true },
      { name: "Status", value: isPresent ? "Currently in the server" : "Not currently in the server", inline: true },
      { name: "First joined", value: discordTime(firstJoinedAt) },
      { name: "Last joined", value: discordTime(activity?.lastJoinedAt ?? joinedAt) },
      { name: "Join count", value: String(activity?.joinCount ?? (joinedAt ? 1 : 0)), inline: true },
      { name: "Messages sent", value: String(activity?.messageCount ?? 0), inline: true },
      { name: "Left the server", value: activity?.leftAt ? `Yes, ${discordTime(activity.leftAt)}` : "No / no data", inline: true },
    )
    .setTimestamp();

  if (member && "roles" in member) {
    const roles = member.roles.cache
      .filter((role) => role.id !== command.guildId)
      .sort((a, b) => b.position - a.position)
      .map((role) => role.toString())
      .slice(0, 20);
    embed.addFields({
      name: "Roles",
      value: roles.length > 0 ? roles.join(", ") : "No roles",
    });
  }

  await command.reply({ embeds: [embed], flags: ["Ephemeral"] });
};
