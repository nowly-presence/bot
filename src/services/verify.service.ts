import { env } from "@/config/env";
import { DatabaseService } from "@/services/database.service";
import { WelcomeService } from "@/services/welcome.service";
import { Client, Message, TextChannel } from "discord.js";

const VERIFY_CHANNEL_ID = "1555552153542725742";
const VERIFY_EMOJI_ID = "1516936626926784664";
const SWEEP_INTERVAL_MS = 60 * 60 * 1000;

export class VerifyServiceClass {
  private readonly emoji = VERIFY_EMOJI_ID;
  getConfiguredMessage = async (client: Client<true>): Promise<Message<true> | null> => {
    if (!env.DISCORD_VERIFY_MESSAGE_ID) return null;
    try {
      const channel = await client.channels.fetch(VERIFY_CHANNEL_ID);
      if (!(channel instanceof TextChannel)) throw new Error("verification channel is not a text channel");
      const message = await channel.messages.fetch(env.DISCORD_VERIFY_MESSAGE_ID);
      await message.react(this.emoji);
      return message;
    } catch (error) {
      console.error("Failed to prepare the verification message:", error);
      return null;
    }
  };

  isConfiguredMessage = (message: Message): boolean =>
    message.channelId === VERIFY_CHANNEL_ID &&
    message.id === env.DISCORD_VERIFY_MESSAGE_ID;

  start = (client: Client<true>): void => {
    if (!env.DISCORD_UNVERIFIED_ROLE_ID || !env.DISCORD_GUILD_ID) return;
    const sweep = () => void this.tagUnverified(client);
    sweep();
    setInterval(sweep, SWEEP_INTERVAL_MS);
  };

  // ponytail: fetches the whole member list hourly, fine for a small guild; track joins in the DB if it grows.
  private tagUnverified = async (client: Client<true>): Promise<void> => {
    const roleId = env.DISCORD_UNVERIFIED_ROLE_ID;
    if (!roleId) return;
    try {
      const guild = await client.guilds.fetch(env.DISCORD_GUILD_ID ?? "");
      const limit = Date.now() - env.DISCORD_UNVERIFIED_AFTER_HOURS * 60 * 60 * 1000;
      const members = await guild.members.fetch();
      for (const member of members.values()) {
        if (member.user.bot || member.roles.cache.has(env.DISCORD_MEMBER_ROLE_ID) || member.roles.cache.has(roleId)) continue;
        if (!member.joinedTimestamp || member.joinedTimestamp > limit) continue;
        await member.roles.add(roleId, "Not verified after the delay").catch((error) =>
          console.error(`Failed to add the unverified role to ${member.id}:`, error),
        );
      }
    } catch (error) {
      console.error("Failed to tag unverified members:", error);
    }
  };

  syncMember = async (message: Message<boolean>, userId: string, verified: boolean): Promise<void> => {
    if (!env.DISCORD_MEMBER_ROLE_ID || userId === message.client.user.id) return;
    try {
      const guild = message.guild ?? (await message.client.guilds.fetch(env.DISCORD_GUILD_ID ?? ""));
      const member = await guild.members.fetch(userId);
      if (verified) {
        await member.roles.add(env.DISCORD_MEMBER_ROLE_ID, "Verification reaction added");
        if (env.DISCORD_UNVERIFIED_ROLE_ID) await member.roles.remove(env.DISCORD_UNVERIFIED_ROLE_ID, "Verified");
        if (DatabaseService.isConnected() && DatabaseService.markWelcomeAnnounced(userId)) await WelcomeService.announceJoin(member);
      } else await member.roles.remove(env.DISCORD_MEMBER_ROLE_ID, "Verification reaction removed");
    } catch (error) {
      console.error(`Failed to sync verification role for ${userId}:`, error);
    }
  };
}

export const VerifyService = new VerifyServiceClass();
