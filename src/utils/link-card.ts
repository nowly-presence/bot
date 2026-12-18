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

  await command.reply({ components: [container], flags: MessageFlags.IsComponentsV2 });
};
