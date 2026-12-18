import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, MessageFlags, SectionBuilder, TextDisplayBuilder,
  type ChatInputCommandInteraction,
} from "discord.js";

type LinkCard = {
  title: string;
  description: string;
  thumbnail?: string;
  links: { label: string; url: string; emoji: string }[];
};

// Public Components V2 card: title, description, then link buttons.
export const sendLinkCard = (card: LinkCard) => async (command: ChatInputCommandInteraction): Promise<void> => {
  const texts = [
    new TextDisplayBuilder().setContent(`## ${card.title}`),
    new TextDisplayBuilder().setContent(card.description),
  ];
  const container = new ContainerBuilder();

  if (card.thumbnail) {
    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(...texts)
        .setThumbnailAccessory((t) => t.setURL(card.thumbnail!)),
    );
  } else {
    container.addTextDisplayComponents(...texts);
  }

  container.addActionRowComponents(
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      card.links.map((link) =>
        new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(link.url).setLabel(link.label).setEmoji(link.emoji),
      ),
    ),
  );

  const target = command.options.getChannel("channel");
  if (!target) {
    await command.reply({ components: [container], flags: MessageFlags.IsComponentsV2 });
    return;
  }

  const channel = await command.client.channels.fetch(target.id);
  if (!channel?.isSendable()) {
    await command.reply({ content: "I can't send messages in that channel.", flags: MessageFlags.Ephemeral });
    return;
  }

  try {
    await channel.send({ components: [container], flags: MessageFlags.IsComponentsV2 });
    await command.reply({ content: `Posted in <#${target.id}>.`, flags: MessageFlags.Ephemeral });
  } catch {
    await command.reply({ content: `I can't post in <#${target.id}> (missing permissions?).`, flags: MessageFlags.Ephemeral });
  }
};
