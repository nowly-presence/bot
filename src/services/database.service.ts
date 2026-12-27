import { env } from "@/config/env";
import {
  isWelcomePackName,
  WelcomePackName,
  WelcomeRarity,
} from "@/data/welcome-cards";
import { isWelcomeRarity } from "@/utils/welcome";
import { mkdirSync } from "fs";
import { DatabaseSync, StatementSync } from "node:sqlite";
import { dirname } from "path";

export type WelcomeSource = "join" | "command" | "rejoin";

export type WelcomePull = {
  userId: string;
  cardId: number;
  rarity: WelcomeRarity;
  pack: WelcomePackName;
  source: WelcomeSource;
  drawnAt: number;
};

export type TicketRating = 1 | 2 | 3 | 4 | 5;

export type TicketRatingStats = {
  total: number;
  counts: Record<TicketRating, number>;
  average: number | null;
  positive: number;
};

export type TicketClosureStats = {
  total: number;
  averageDurationMs: number | null;
};

export type UserActivity = {
  guildId: string;
  userId: string;
  firstJoinedAt: number | null;
  lastJoinedAt: number | null;
  leftAt: number | null;
  joinCount: number;
  messageCount: number;
};

export type GuildActivityStats = {
  trackedUsers: number;
  trackedMessages: number;
  trackedJoins: number;
  trackedLeaves: number;
};

export type DeletedTicketData = {
  ratings: number;
  closures: number;
};

type WelcomePullRow = {
  user_id: string;
  card_id: number;
  rarity: string;
  pack: string;
  source: string;
  drawn_at: number;
};

type WelcomePacketRow = {
  card_ids: string;
};

const toWelcomePull = (row: WelcomePullRow | undefined): WelcomePull | undefined => {
  if (!row || !isWelcomeRarity(row.rarity) || !isWelcomePackName(row.pack)) {
    return undefined;
  }

  return {
    userId: row.user_id,
    cardId: row.card_id,
    rarity: row.rarity,
    pack: row.pack,
    source: row.source as WelcomeSource,
    drawnAt: row.drawn_at,
  };
};

class DatabaseServiceClass {
  private database: DatabaseSync | null = null;

  connect = (): void => {
    if (this.database) {
      console.log(`SQLite already open at ${env.DISCORD_DB_PATH}`);
      return;
    }

    this.database = this.open();
  };

  isConnected = (): boolean => {
    return this.database !== null;
  };

  insertTicketRating = (ticketId: string, userId: string, rating: TicketRating): boolean => {
    const result = this.prepare(`
      INSERT INTO ticket_ratings (ticket_id, user_id, rating, rated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT (ticket_id) DO NOTHING
    `).run(ticketId, userId, rating, Date.now());

    return Number(result.changes) === 1;
  };

  getTicketRatingStats = (): TicketRatingStats => {
    const rows = this.prepare(`
      SELECT rating, COUNT(*) AS total
      FROM ticket_ratings
      GROUP BY rating
    `).all() as { rating: TicketRating; total: number }[];
    const counts: Record<TicketRating, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let total = 0;
    let scoreTotal = 0;
    let positive = 0;

    for (const row of rows) {
      counts[row.rating] = row.total;
      total += row.total;
      scoreTotal += row.rating * row.total;

      if (row.rating >= 3) {
        positive += row.total;
      }
    }

    return {
      total,
      counts,
      average: total > 0 ? scoreTotal / total : null,
      positive,
    };
  };

  recordTicketClosure = (ticketId: string, openedAt: number, closedAt: number): void => {
    this.prepare(`
      INSERT INTO ticket_closures (ticket_id, opened_at, closed_at, duration_ms)
      VALUES (?, ?, ?, ?)
      ON CONFLICT (ticket_id) DO NOTHING
    `).run(ticketId, openedAt, closedAt, Math.max(0, closedAt - openedAt));
  };

  getTicketClosureStats = (): TicketClosureStats => {
    const row = this.prepare(`
      SELECT COUNT(*) AS total, AVG(duration_ms) AS average_duration_ms
      FROM ticket_closures
    `).get() as { total: number; average_duration_ms: number | null };

    return {
      total: row.total,
      averageDurationMs: row.average_duration_ms,
    };
  };

  deleteTicketData = (ticketId: string): DeletedTicketData => {
    if (!this.database) {
      throw new Error("Database is not connected");
    }

    this.database.exec("BEGIN IMMEDIATE");

    try {
      const ratings = this.prepare("DELETE FROM ticket_ratings WHERE ticket_id = ?").run(ticketId);
      const closures = this.prepare("DELETE FROM ticket_closures WHERE ticket_id = ?").run(ticketId);

      this.database.exec("COMMIT");

      return {
        ratings: Number(ratings.changes),
        closures: Number(closures.changes),
      };
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  };

  getWelcomePull = (userId: string): WelcomePull | undefined => {
    const row = this.prepare(
      "SELECT user_id, card_id, rarity, pack, source, drawn_at FROM welcome_pulls WHERE user_id = ?",
    ).get(userId) as WelcomePullRow | undefined;

    return toWelcomePull(row);
  };

  // A vacated pull is the card a member held before leaving. It is kept aside so
  // a rejoin can hand the same card back, as long as nobody else drew it.
  getVacatedWelcomePull = (userId: string): WelcomePull | undefined => {
    const row = this.prepare(`
      SELECT user_id, card_id, rarity, pack, source, drawn_at
      FROM welcome_vacated_pulls
      WHERE user_id = ?
    `).get(userId) as WelcomePullRow | undefined;

    return toWelcomePull(row);
  };

  vacateWelcomePull = (userId: string): WelcomePull | undefined => {
    const pull = this.getWelcomePull(userId);

    if (!pull) {
      return undefined;
    }

    // Inserted before the delete, so a failure leaves the pull active rather
    // than losing it.
    this.prepare(`
      INSERT INTO welcome_vacated_pulls (user_id, card_id, rarity, pack, source, drawn_at, vacated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (user_id) DO UPDATE SET
        card_id = excluded.card_id,
        rarity = excluded.rarity,
        pack = excluded.pack,
        source = excluded.source,
        drawn_at = excluded.drawn_at,
        vacated_at = excluded.vacated_at
    `).run(
      pull.userId,
      pull.cardId,
      pull.rarity,
      pull.pack,
      pull.source,
      pull.drawnAt,
      Date.now(),
    );

    this.prepare("DELETE FROM welcome_pulls WHERE user_id = ?").run(userId);

    return pull;
  };

  deleteVacatedWelcomePull = (userId: string): void => {
    this.prepare("DELETE FROM welcome_vacated_pulls WHERE user_id = ?").run(userId);
  };

  insertWelcomePull = (pull: WelcomePull): boolean => {
    const result = this.prepare(`
      INSERT INTO welcome_pulls (user_id, card_id, rarity, pack, source, drawn_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (user_id) DO NOTHING
    `).run(pull.userId, pull.cardId, pull.rarity, pull.pack, pull.source, pull.drawnAt);

    return Number(result.changes) === 1;
  };

  getWelcomePacket = (name: WelcomePackName): number[] => {
    const row = this.prepare(
      "SELECT card_ids FROM welcome_packets WHERE name = ?",
    ).get(name) as WelcomePacketRow | undefined;

    if (!row) {
      return [];
    }

    try {
      const cardIds: unknown = JSON.parse(row.card_ids);

      if (!Array.isArray(cardIds)) {
        throw new Error("expected an array of card ids");
      }

      return cardIds.filter((cardId): cardId is number => Number.isInteger(cardId));
    } catch (error) {
      console.warn(
        `Stored welcome pack "${name}" is unreadable, it will be rebuilt from the full pack:`,
        error instanceof Error ? error.message : error,
      );

      return [];
    }
  };

  saveWelcomePacket = (name: WelcomePackName, cardIds: number[]): void => {
    this.prepare(`
      INSERT INTO welcome_packets (name, card_ids, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT (name) DO UPDATE SET
        card_ids = excluded.card_ids,
        updated_at = excluded.updated_at
    `).run(name, JSON.stringify(cardIds), Date.now());
  };

  hasSeenXFeedItem = (itemId: string): boolean => {
    const row = this.prepare("SELECT item_id FROM x_feed_items WHERE item_id = ?").get(itemId);

    return row !== undefined;
  };

  hasInitializedSocialFeed = (social: "x" | "bluesky"): boolean => {
    const row = this.prepare("SELECT initialized FROM social_feed_states WHERE social = ?")
      .get(social) as
      | { initialized: number }
      | undefined;

    return row?.initialized === 1;
  };

  markSocialFeedInitialized = (social: "x" | "bluesky"): void => {
    this.prepare(`
      INSERT INTO social_feed_states (social, initialized, updated_at)
      VALUES (?, 1, ?)
      ON CONFLICT (social) DO UPDATE SET initialized = 1, updated_at = excluded.updated_at
    `).run(social, Date.now());
  };

  markXFeedItemSeen = (itemId: string): void => {
    this.prepare("INSERT INTO x_feed_items (item_id, seen_at) VALUES (?, ?) ON CONFLICT DO NOTHING")
      .run(itemId, Date.now());
  };

  getSocialFeedSchedule = (social: "x" | "bluesky"): string | undefined => {
    const row = this.prepare("SELECT scheduled_time FROM social_feed_schedules WHERE social = ?")
      .get(social) as
      | { scheduled_time: string }
      | undefined;

    return row?.scheduled_time;
  };

  saveSocialFeedSchedule = (social: "x" | "bluesky", scheduledTime: string): void => {
    this.prepare(`
      INSERT INTO social_feed_schedules (social, scheduled_time, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT (social) DO UPDATE SET
        scheduled_time = excluded.scheduled_time,
        updated_at = excluded.updated_at
    `).run(social, scheduledTime, Date.now());
  };

  getChannelLanguage = (channelId: string): string | undefined => {
    const row = this.prepare("SELECT language FROM channel_languages WHERE channel_id = ?")
      .get(channelId) as { language: string } | undefined;

    return row?.language;
  };

  saveChannelLanguage = (channelId: string, language: string): void => {
    this.prepare(`
      INSERT INTO channel_languages (channel_id, language, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT (channel_id) DO UPDATE SET
        language = excluded.language,
        updated_at = excluded.updated_at
    `).run(channelId, language, Date.now());
  };

  deleteChannelLanguage = (channelId: string): void => {
    this.prepare("DELETE FROM channel_languages WHERE channel_id = ?").run(channelId);
  };

  /** True when any of the given channels or categories is excluded from automatic translation. */
  isTranslationExcluded = (...channelIds: (string | null | undefined)[]): boolean =>
    channelIds.some((channelId) =>
      !!channelId
      && this.prepare("SELECT 1 FROM translation_exclusions WHERE channel_id = ?").get(channelId) !== undefined);

  /** Returns true when the channel or category ends up excluded. */
  toggleTranslationExclusion = (channelId: string): boolean => {
    const removed = this.prepare("DELETE FROM translation_exclusions WHERE channel_id = ?").run(channelId);

    if (Number(removed.changes) > 0) {
      return false;
    }

    this.prepare("INSERT INTO translation_exclusions (channel_id, excluded_at) VALUES (?, ?)")
      .run(channelId, Date.now());

    return true;
  };

  /** Returns true the first time a member is marked, false when they were already announced. */
  markWelcomeAnnounced = (userId: string): boolean => {
    const result = this.prepare("INSERT INTO welcome_announced (user_id, announced_at) VALUES (?, ?) ON CONFLICT DO NOTHING")
      .run(userId, Date.now());

    return Number(result.changes) > 0;
  };

  recordMemberJoin = (guildId: string, userId: string, joinedAt: number): void => {
    this.prepare(`
      INSERT INTO user_activity (
        guild_id, user_id, first_joined_at, last_joined_at, left_at, join_count, message_count
      )
      VALUES (?, ?, ?, ?, NULL, 1, 0)
      ON CONFLICT (guild_id, user_id) DO UPDATE SET
        first_joined_at = COALESCE(MIN(user_activity.first_joined_at, excluded.first_joined_at), excluded.first_joined_at),
        last_joined_at = excluded.last_joined_at,
        left_at = NULL,
        join_count = user_activity.join_count + 1
    `).run(guildId, userId, joinedAt, joinedAt);
  };

  ensureMemberActivity = (guildId: string, userId: string, joinedAt: number): void => {
    this.prepare(`
      INSERT INTO user_activity (
        guild_id, user_id, first_joined_at, last_joined_at, left_at, join_count, message_count
      )
      VALUES (?, ?, ?, ?, NULL, 1, 0)
      ON CONFLICT (guild_id, user_id) DO NOTHING
    `).run(guildId, userId, joinedAt, joinedAt);
  };

  recordMemberLeave = (guildId: string, userId: string, leftAt: number): void => {
    this.prepare(`
      INSERT INTO user_activity (
        guild_id, user_id, first_joined_at, last_joined_at, left_at, join_count, message_count
      )
      VALUES (?, ?, NULL, NULL, ?, 0, 0)
      ON CONFLICT (guild_id, user_id) DO UPDATE SET left_at = excluded.left_at
    `).run(guildId, userId, leftAt);
  };

  recordMessage = (guildId: string, userId: string): void => {
    this.prepare(`
      INSERT INTO user_activity (
        guild_id, user_id, first_joined_at, last_joined_at, left_at, join_count, message_count
      )
      VALUES (?, ?, NULL, NULL, NULL, 0, 1)
      ON CONFLICT (guild_id, user_id) DO UPDATE SET message_count = user_activity.message_count + 1
    `).run(guildId, userId);
  };

  getUserActivity = (guildId: string, userId: string): UserActivity | undefined => {
    const row = this.prepare(`
      SELECT guild_id, user_id, first_joined_at, last_joined_at, left_at, join_count, message_count
      FROM user_activity
      WHERE guild_id = ? AND user_id = ?
    `).get(guildId, userId) as UserActivity | undefined;

    return row;
  };

  getGuildActivityStats = (guildId: string): GuildActivityStats => {
    const row = this.prepare(`
      SELECT
        COUNT(*) AS tracked_users,
        COALESCE(SUM(message_count), 0) AS tracked_messages,
        COALESCE(SUM(join_count), 0) AS tracked_joins,
        COUNT(left_at) AS tracked_leaves
      FROM user_activity
      WHERE guild_id = ?
    `).get(guildId) as {
      tracked_users: number;
      tracked_messages: number;
      tracked_joins: number;
      tracked_leaves: number;
    };

    return {
      trackedUsers: row.tracked_users,
      trackedMessages: row.tracked_messages,
      trackedJoins: row.tracked_joins,
      trackedLeaves: row.tracked_leaves,
    };
  };

  private prepare = (sql: string): StatementSync => {
    if (!this.database) {
      throw new Error("Database is not connected");
    }

    return this.database.prepare(sql);
  };

  // Tables created before the packs existed have no pack column. The default
  // backfills every pull ever handed out as a Genesis card, which is what they
  // are: the first pack is the only one that has been in play so far.
  private addMissingPackColumns = (database: DatabaseSync): void => {
    for (const table of ["welcome_pulls", "welcome_vacated_pulls"]) {
      const columns = database.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];

      if (columns.some((column) => column.name === "pack")) {
        continue;
      }

      database.exec(`ALTER TABLE ${table} ADD COLUMN pack TEXT NOT NULL DEFAULT 'genesis'`);

      const { total } = database
        .prepare(`SELECT COUNT(*) AS total FROM ${table}`)
        .get() as { total: number };

      console.log(`Backfilled ${total} Genesis pack value(s) in ${table}`);
    }
  };

  // Packs replaced the main and celestial packets, which were both part of
  // Genesis and are now a single pack. Merging them keeps every card that was
  // not drawn yet, so the cards already handed out are never dealt twice.
  private mergeLegacyPackets = (database: DatabaseSync): void => {
    const legacy = database
      .prepare("SELECT name, card_ids FROM welcome_packets WHERE name IN ('main', 'celestial')")
      .all() as { name: string; card_ids: string }[];

    if (legacy.length === 0) {
      return;
    }

    const readIds = (row: { card_ids: string }): number[] => {
      try {
        const parsed: unknown = JSON.parse(row.card_ids);

        return Array.isArray(parsed)
          ? parsed.filter((id): id is number => Number.isInteger(id))
          : [];
      } catch {
        return [];
      }
    };

    const merged = [...new Set(legacy.flatMap(readIds))];

    database
      .prepare(`
        INSERT INTO welcome_packets (name, card_ids, updated_at)
        VALUES ('genesis', ?, ?)
        ON CONFLICT (name) DO UPDATE SET
          card_ids = excluded.card_ids,
          updated_at = excluded.updated_at
      `)
      .run(JSON.stringify(merged), Date.now());

    database.prepare("DELETE FROM welcome_packets WHERE name IN ('main', 'celestial')").run();

    console.log(`Merged the legacy main and celestial packets into the genesis pack (${merged.length} card(s) left)`);
  };

  private open = (): DatabaseSync => {
    let database: DatabaseSync | null = null;

    try {
      mkdirSync(dirname(env.DISCORD_DB_PATH), { recursive: true });

      database = new DatabaseSync(env.DISCORD_DB_PATH);
      database.exec("PRAGMA journal_mode = WAL");
      database.exec(`
        CREATE TABLE IF NOT EXISTS welcome_pulls (
          user_id TEXT NOT NULL,
          card_id INTEGER NOT NULL,
          rarity TEXT NOT NULL,
          pack TEXT NOT NULL DEFAULT 'genesis',
          source TEXT NOT NULL,
          drawn_at INTEGER NOT NULL,
          PRIMARY KEY (user_id)
        ) STRICT
      `);
      database.exec(`
        CREATE TABLE IF NOT EXISTS welcome_packets (
          name TEXT NOT NULL,
          card_ids TEXT NOT NULL,
          updated_at INTEGER NOT NULL,
          PRIMARY KEY (name)
        ) STRICT
      `);
      database.exec(`
        CREATE TABLE IF NOT EXISTS welcome_vacated_pulls (
          user_id TEXT NOT NULL,
          card_id INTEGER NOT NULL,
          rarity TEXT NOT NULL,
          pack TEXT NOT NULL DEFAULT 'genesis',
          source TEXT NOT NULL,
          drawn_at INTEGER NOT NULL,
          vacated_at INTEGER NOT NULL,
          PRIMARY KEY (user_id)
        ) STRICT
      `);
      database.exec(`
        CREATE TABLE IF NOT EXISTS x_feed_items (
          item_id TEXT NOT NULL PRIMARY KEY,
          seen_at INTEGER NOT NULL
        ) STRICT
      `);
      database.exec(`
        CREATE TABLE IF NOT EXISTS social_feed_schedules (
          social TEXT NOT NULL PRIMARY KEY CHECK (social IN ('x', 'bluesky')),
          scheduled_time TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        ) STRICT
      `);
      database.exec(`
        CREATE TABLE IF NOT EXISTS x_feed_schedule (
          id INTEGER NOT NULL PRIMARY KEY CHECK (id = 1),
          scheduled_time TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        ) STRICT
      `);
      database.exec(`
        CREATE TABLE IF NOT EXISTS x_feed_state (
          id INTEGER NOT NULL PRIMARY KEY CHECK (id = 1),
          initialized INTEGER NOT NULL CHECK (initialized IN (0, 1)),
          updated_at INTEGER NOT NULL
        ) STRICT
      `);
      database.exec(`
        CREATE TABLE IF NOT EXISTS social_feed_states (
          social TEXT NOT NULL PRIMARY KEY CHECK (social IN ('x', 'bluesky')),
          initialized INTEGER NOT NULL CHECK (initialized IN (0, 1)),
          updated_at INTEGER NOT NULL
        ) STRICT
      `);
      database.exec(`
        CREATE TABLE IF NOT EXISTS ticket_ratings (
          ticket_id TEXT NOT NULL PRIMARY KEY,
          user_id TEXT NOT NULL,
          rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
          rated_at INTEGER NOT NULL
        ) STRICT
      `);
      database.exec(`
        CREATE TABLE IF NOT EXISTS ticket_closures (
          ticket_id TEXT NOT NULL PRIMARY KEY,
          opened_at INTEGER NOT NULL,
          closed_at INTEGER NOT NULL,
          duration_ms INTEGER NOT NULL CHECK (duration_ms >= 0)
        ) STRICT
      `);

      database.exec(`
        CREATE TABLE IF NOT EXISTS channel_languages (
          channel_id TEXT NOT NULL PRIMARY KEY,
          language TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        ) STRICT
      `);

      database.exec(`
        CREATE TABLE IF NOT EXISTS translation_exclusions (
          channel_id TEXT NOT NULL PRIMARY KEY,
          excluded_at INTEGER NOT NULL
        ) STRICT
      `);

      database.exec(`
        CREATE TABLE IF NOT EXISTS welcome_announced (
          user_id TEXT NOT NULL PRIMARY KEY,
          announced_at INTEGER NOT NULL
        ) STRICT
      `);
      database.exec(`
        CREATE TABLE IF NOT EXISTS user_activity (
          guild_id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          first_joined_at INTEGER,
          last_joined_at INTEGER,
          left_at INTEGER,
          join_count INTEGER NOT NULL DEFAULT 0,
          message_count INTEGER NOT NULL DEFAULT 0,
          PRIMARY KEY (guild_id, user_id)
        ) STRICT
      `);

      const legacyXSchedule = database
        .prepare("SELECT scheduled_time, updated_at FROM x_feed_schedule WHERE id = 1")
        .get() as { scheduled_time: string; updated_at: number } | undefined;

      if (legacyXSchedule) {
        database
          .prepare(`
            INSERT INTO social_feed_schedules (social, scheduled_time, updated_at)
            VALUES ('x', ?, ?)
            ON CONFLICT (social) DO NOTHING
          `)
          .run(legacyXSchedule.scheduled_time, legacyXSchedule.updated_at);
      }

      const legacyXState = database
        .prepare("SELECT initialized, updated_at FROM x_feed_state WHERE id = 1")
        .get() as { initialized: number; updated_at: number } | undefined;

      if (legacyXState?.initialized === 1) {
        database
          .prepare(`
            INSERT INTO social_feed_states (social, initialized, updated_at)
            VALUES ('x', 1, ?)
            ON CONFLICT (social) DO NOTHING
          `)
          .run(legacyXState.updated_at);
      }

      this.addMissingPackColumns(database);
      this.mergeLegacyPackets(database);

      const integrity = database.prepare("PRAGMA quick_check").get() as
        | { quick_check: string }
        | undefined;

      if (integrity?.quick_check !== "ok") {
        throw new Error(`integrity check returned "${integrity?.quick_check ?? "no result"}"`);
      }

      const { total } = database
        .prepare("SELECT COUNT(*) AS total FROM welcome_pulls")
        .get() as { total: number };

      console.log(
        `SQLite connected at ${env.DISCORD_DB_PATH} (integrity ok, ${total} welcome pull(s) stored)`,
      );

      return database;
    } catch (error) {
      database?.close();

      throw new Error(
        `Cannot open the SQLite database at ${env.DISCORD_DB_PATH}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  };
}

export const DatabaseService = new DatabaseServiceClass();
