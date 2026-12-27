import { DatabaseService } from "@/services/database.service";
import { WelcomeService } from "@/services/welcome.service";
import { Event } from "@/utils/handler/event/event.type";
import { Events } from "discord.js";

const event: Event<Events.GuildMemberAdd> = {
  name: Events.GuildMemberAdd,
  execute: async (member) => {
    if (member.user.bot) {
      return;
    }

    if (DatabaseService.isConnected()) {
      DatabaseService.recordMemberJoin(member.guild.id, member.id, member.joinedTimestamp ?? Date.now());
    }

    // The public welcome message is sent once the member verifies, see VerifyService.
    try {
      await WelcomeService.grantWelcomeCard(member, "join", undefined, undefined, false);
    } catch (error) {
      console.error(`Failed to assign welcome card to ${member.user.tag}:`, error);
    }
  },
};

export default event;
