import { env } from "@/config/env";
import { DatabaseService } from "@/services/database.service";
import { TICKET_CATEGORY_ID } from "@/services/ticket.service";
import { Translation, translateIfForeign } from "@/services/translation.service";
import { truncate } from "@/utils/format";
import { Event } from "@/utils/handler/event/event.type";
import { DEFAULT_LANGUAGE, formatTranslation, webhookUsername } from "@/utils/translation";
import {
  AnyThreadChannel,
  ChannelType,
  Events,
  ForumChannel,
  MediaChannel,
  Message,
  MessageFlags,
  MessageType,
  NewsChannel,
  OmitPartialGroupDMChannel,
  PermissionFlagsBits,
  StageChannel,
  TextChannel,
  VoiceChannel,
  WebhookMessageCreateOptions,
} from "discord.js";

const WEBHOOK_NAME = "Nowly Translator";

type WebhookHost = TextChannel | NewsChannel | VoiceChannel | StageChannel | ForumChannel | MediaChannel;

const getWebhook = async (channel: WebhookHost) => {
  const webhooks = await channel.fetchWebhooks();
  const existing = webhooks.find((webhook) => webhook.owner?.id === channel.client.user.id && webhook.token);

  return existing ?? channel.createWebhook({ name: WEBHOOK_NAME });
};

/** Options making a webhook message look like it comes from the original author. */
const impersonate = (message: Message<true>): WebhookMessageCreateOptions => ({
  username: webhookUsername(message.member?.displayName ?? message.author.displayName),
  avatarURL: (message.member ?? message.author).displayAvatarURL(),
  allowedMentions: { parse: [] },
  // A webhook is not bound by the author's permissions, so embeds have to be restricted here.
  flags: message.channel.permissionsFor(message.author)?.has(PermissionFlagsBits.EmbedLinks)
    ? undefined
    : MessageFlags.SuppressEmbeds,
});

const attachmentsOf = (message: Message) =>
  message.attachments.map((file) => ({
    attachment: file.url,
    name: file.name,
    description: file.description ?? undefined,
  }));

/** Posts the translation through a webhook, then removes the original. The original survives any failure. */
const replaceMessage = async (message: Message<true>, translation: Translation): Promise<void> => {
  const { channel } = message;
  const host = channel.isThread() ? channel.parent : channel;

  if (!host) {
    return;
  }

  const replyLine = message.type === MessageType.Reply && message.reference?.messageId
    ? `-# ↪ Replying to ${message.mentions.repliedUser ?? "a message"}: https://discord.com/channels/${message.guildId}/${message.channelId}/${message.reference.messageId}`
    : undefined;
  const chunks = formatTranslation(translation.text, translation.language, replyLine);
  const webhook = await getWebhook(host);
  const threadId = channel.isThread() ? channel.id : undefined;
  const sent: string[] = [];

  try {
    for (const [index, content] of chunks.entries()) {
      const copy = await webhook.send({
        ...impersonate(message),
        content,
        threadId,
        files: index === chunks.length - 1 ? attachmentsOf(message) : [],
      });
      sent.push(copy.id);
    }

    // Fails if the author deleted the message while it was being translated: the copy must go too.
    await message.delete();
  } catch (error) {
    await Promise.allSettled(sent.map((id) => webhook.deleteMessage(id, threadId)));
    throw error;
  }
};

const hasReplies = async (thread: AnyThreadChannel): Promise<boolean> =>
  (await thread.messages.fetch({ limit: 2, cache: false })).size > 1;

/**
 * Recreates a brand new forum post, translated. Returns false, leaving the post untouched,
 * as soon as someone has replied: deleting it would erase the conversation.
 */
const recreatePost = async (
  message: Message<true>,
  thread: AnyThreadChannel,
  forum: ForumChannel | MediaChannel,
  title: string,
  translation: Translation,
): Promise<boolean> => {
  if (await hasReplies(thread)) {
    return false;
  }

  const [first, ...rest] = formatTranslation(translation.text, translation.language);
  const files = attachmentsOf(message);
  const webhook = await getWebhook(forum);
  const post = await webhook.send({
    ...impersonate(message),
    content: first,
    threadName: title,
    appliedTags: thread.appliedTags,
    files: rest.length ? [] : files,
  });

  try {
    for (const [index, content] of rest.entries()) {
      await webhook.send({
        ...impersonate(message),
        content,
        threadId: post.channelId,
        files: index === rest.length - 1 ? files : [],
      });
    }

    if (await hasReplies(thread)) {
      await message.client.rest.delete(`/channels/${post.channelId}`);
      return false;
    }

    await thread.delete("Recreated as a translation");
  } catch (error) {
    await message.client.rest.delete(`/channels/${post.channelId}`).catch(() => {});
    throw error;
  }

  // The old post is gone from here on: a failure must not send the caller back to it.
  try {
    const newThread = await message.guild.channels.fetch(post.channelId);

    if (newThread?.isThread()) {
      await newThread.members.add(message.author.id);
    }
  } catch (error) {
    console.error(`Failed to add ${message.author.id} to the recreated post ${post.channelId}:`, error);
  }

  return true;
};

const translateForumPost = async (
  message: Message<true>,
  thread: AnyThreadChannel,
  forum: ForumChannel | MediaChannel,
  target: string,
): Promise<void> => {
  const translation = await translateIfForeign(message.content, target);
  const translatedTitle = await translateIfForeign(thread.name, target);
  const title = truncate(translatedTitle?.text ?? thread.name, 100);

  if (translation) {
    const recreated = await recreatePost(message, thread, forum, title, translation).catch((error) => {
      console.error(`Failed to recreate forum post ${thread.id}:`, error);
      return false;
    });

    if (recreated) {
      return;
    }

    if (title !== thread.name) {
      await thread.setName(title, "Translated");
    }

    for (const content of formatTranslation(translation.text, translation.language)) {
      await message.reply({ content, allowedMentions: { parse: [], repliedUser: false } });
    }
  } else if (translatedTitle) {
    await thread.setName(title, "Translated");
  }
};

export const translateMessage = async (message: OmitPartialGroupDMChannel<Message>): Promise<void> => {
  if (
    !env.AZURE_TRANSLATOR_KEY
    || !message.inGuild()
    || message.author.bot
    || message.webhookId
    || (message.type !== MessageType.Default && message.type !== MessageType.Reply)
  ) {
    return;
  }

  const { channel } = message;
  const categoryId = channel.isThread() ? channel.parent?.parentId : channel.parentId;

  if (categoryId === TICKET_CATEGORY_ID) {
    return;
  }

  // Webhooks cannot carry stickers, polls or forwards, and a started thread would be orphaned.
  if (message.stickers.size || message.poll || message.messageSnapshots.size || message.hasThread) {
    return;
  }

  const permissions = channel.permissionsFor(message.client.user);

  if (!permissions?.has([PermissionFlagsBits.ManageWebhooks, PermissionFlagsBits.ManageMessages])) {
    return;
  }

  try {
    const parent = channel.isThread() ? channel.parent : null;
    const isStarter = message.id === message.channelId;
    // Threads and forum posts follow their parent channel. If the settings cannot be read, this
    // throws and the original stays: better than replacing it against them.
    const channelId = (channel.isThread() && channel.parentId) || channel.id;

    if (DatabaseService.isTranslationExcluded(channelId, categoryId)) {
      return;
    }

    const target = DatabaseService.getChannelLanguage(channelId) ?? DEFAULT_LANGUAGE;

    if (
      isStarter
      && channel.isThread()
      && (parent?.type === ChannelType.GuildForum || parent?.type === ChannelType.GuildMedia)
    ) {
      if (permissions.has(PermissionFlagsBits.ManageThreads)) {
        await translateForumPost(message, channel, parent, target);
      }
      return;
    }

    const translation = await translateIfForeign(message.content, target);

    if (translation) {
      await replaceMessage(message, translation);
    }
  } catch (error) {
    console.error(`Failed to translate message ${message.id}:`, error);
  }
};

const event: Event<Events.MessageCreate> = {
  name: Events.MessageCreate,
  execute: translateMessage,
};

export default event;
