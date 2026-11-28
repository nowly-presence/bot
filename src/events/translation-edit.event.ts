import { translateMessage } from "@/events/translation.event";
import { Event } from "@/utils/handler/event/event.type";
import { Events } from "discord.js";

// An English message edited into another language must not slip through.
const event: Event<Events.MessageUpdate> = {
  name: Events.MessageUpdate,
  execute: async (previous, message) => {
    // Discord also reports link previews and pins as updates: only real edits are checked.
    if (!message.editedTimestamp || (!previous.partial && previous.content === message.content)) {
      return;
    }

    await translateMessage(message);
  },
};

export default event;
