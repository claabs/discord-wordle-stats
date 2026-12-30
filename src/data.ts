/* eslint-disable no-underscore-dangle */
import path from 'node:path';

import PouchDB from 'pouchdb';
import PouchdbFind from 'pouchdb-find';

import { dataPath } from './config.ts';
import { baseLogger as logger } from './logger.ts';

import type { UserNicknames } from './handlers/nickname.ts';
import type { SortMode } from './handlers/stats.ts';

PouchDB.plugin(PouchdbFind);

interface BaseWinner {
  score: number | 'X';
}
interface UserWinner extends BaseWinner {
  id: string;
}
interface NicknameWinner extends BaseWinner {
  nickname: string;
}

export type Winner = UserWinner | NicknameWinner;

export interface ResultDoc {
  type: 'result';
  guildId: string;
  channelId: string;
  messageId: string;
  timestamp: number;
  content: string;
  winners: Winner[];
}

export interface NicknameDoc {
  type: 'nickname';
  guildId: string;
  nickname: string;
  userId: string;
}

export interface LastMessageDoc {
  type: 'lastMessage';
  guildId: string;
  channelId: string;
  messageId: string;
}

export interface UserStats {
  sum: number;
  count: number;
  failCount: number;
  average: number;
  upperBound: number;
  userIdOrNickname: string;
  isNickname: boolean;
}

export interface StatSummaryDoc {
  type: 'statSummary';
  guildId: string;
  channelId: string;
  messageId: string;
  timestamp: number;
  userStats: UserStats[];
}

export interface ChannelSettingsDoc {
  type: 'channelSettings';
  guildId: string;
  channelId: string;
  failScore?: number;
  sortMode?: SortMode;
  minPlays?: number;
  minDate?: string; // YYYY-MM-DD format
  playerBlocklist?: string[];
}

export type NicknameEntry = Pick<NicknameDoc, 'nickname' | 'userId'>;

const db = new PouchDB<
  ResultDoc | NicknameDoc | LastMessageDoc | StatSummaryDoc | ChannelSettingsDoc
>(path.join(dataPath, 'db'), {});

await db.createIndex({ index: { fields: ['type', 'guildId', 'nickname'] } });
await db.createIndex({ index: { fields: ['userId', 'type', 'guildId'] } });
await db.createIndex({ index: { fields: ['type', 'guildId', 'channelId'] } });

async function shutdown() {
  await db.close();
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

function nicknameId(guildId: string, nickname: string): string {
  // encode nickname to be safe in _id
  return `nickname:${guildId}:${encodeURIComponent(nickname)}`;
}

function lastMessageId(guildId: string, channelId: string): string {
  return `lastMessage:${guildId}:${channelId}`;
}

function statSummaryId(guildId: string, channelId: string): string {
  return `statSummary:${guildId}:${channelId}`;
}

function channelSettingsId(guildId: string, channelId: string): string {
  return `channelSettings:${guildId}:${channelId}`;
}

// Nickname helpers
export async function addNickname(
  guildId: string,
  nickname: string,
  userId: string,
): Promise<void> {
  const id = nicknameId(guildId, nickname);
  const existing = await db.get<NicknameDoc>(id).catch(() => {});
  const baseDoc: PouchDB.Core.Document<NicknameDoc> = {
    _id: id,
    type: 'nickname',
    guildId,
    nickname,
    userId,
  };
  if (existing) {
    const doc: PouchDB.Core.ExistingDocument<NicknameDoc> = { ...baseDoc, _rev: existing._rev };
    await db.put(doc, { force: true });
  } else {
    await db.put(baseDoc);
  }
}

export async function addNicknames(guildId: string, entries: NicknameEntry[]): Promise<void> {
  if (entries.length === 0) return;
  await db.bulkDocs(
    entries.map((entry) => {
      const id = nicknameId(guildId, entry.nickname);
      const doc: PouchDB.Core.Document<NicknameDoc> = {
        _id: id,
        type: 'nickname',
        guildId,
        nickname: entry.nickname,
        userId: entry.userId,
      };
      return doc;
    }),
  );
}

export async function getUserIdsFromNicknames(
  guildId: string,
  nicknames: string[],
): Promise<Record<string, string>> {
  const res = await db.allDocs<NicknameDoc>({
    include_docs: true,
    keys: nicknames.map((nickname) => nicknameId(guildId, nickname)),
    limit: 5000,
  });
  const docs = res.rows
    .map((row) => 'doc' in row && row.doc)
    .filter((doc): doc is PouchDB.Core.ExistingDocument<NicknameDoc> => !!doc);
  return Object.fromEntries(docs.map((doc) => [doc.nickname, doc.userId]));
}

export async function getAllUserNicknames(
  guildId: string,
  startToken?: string,
): Promise<UserNicknames[]> {
  const selector: PouchDB.Find.Selector = {
    type: 'nickname',
    guildId,
    userId: startToken ? { $gte: startToken } : { $exists: true },
  };
  const res = (await db.find({
    selector,
    fields: ['nickname', 'userId'],
    sort: ['userId'],
    limit: 80,
  })) as PouchDB.Find.FindResponse<NicknameEntry>;
  if (res.warning) {
    logger.warn({ warning: res.warning }, 'getAllNicknames warning');
  }
  const userNicknames: UserNicknames[] = [];
  for (const nicknameEntry of res.docs) {
    const { userId, nickname } = nicknameEntry;
    const lastEntry = userNicknames.at(-1);
    if (lastEntry?.userId === userId) {
      lastEntry.nicknames.push(nickname);
    } else {
      userNicknames.push({ userId, nicknames: [nickname] });
    }
  }
  return userNicknames;
}

export async function getAllNicknamesIn(
  guildId: string,
  notInNicknames: Set<string>,
): Promise<Set<string>> {
  const res = (await db.find({
    selector: { type: 'nickname', guildId, nickname: { $in: [...notInNicknames] } },
    fields: ['nickname'],
    limit: 10_000,
  })) as PouchDB.Find.FindResponse<NicknameEntry>;
  if (res.warning) {
    logger.warn({ warning: res.warning }, 'getAllNicknames warning');
  }
  return new Set(res.docs.map((d) => d.nickname));
}

export async function removeNickname(guildId: string, nickname: string): Promise<boolean> {
  const id = nicknameId(guildId, nickname);
  try {
    const doc = await db.get<NicknameDoc>(id);
    await db.remove(doc);
    return true;
  } catch {
    return false;
  }
}

export async function addResults(results: Omit<ResultDoc, 'type'>[]): Promise<void> {
  if (results.length === 0) return;
  await db.bulkDocs(
    results.map((result) => {
      const id = `result:${result.guildId}:${result.channelId}:${result.messageId}`;
      const doc: PouchDB.Core.Document<ResultDoc> = { _id: id, type: 'result', ...result };
      return doc;
    }),
  );
}

export async function getLastMessageId(
  guildId: string,
  channelId: string,
): Promise<string | undefined> {
  const id = lastMessageId(guildId, channelId);
  try {
    const res = await db.get<LastMessageDoc>(id);
    return res.messageId;
  } catch {
    return undefined;
  }
}
export async function setLastMessageId(
  guildId: string,
  channelId: string,
  messageId: string,
): Promise<void> {
  const id = lastMessageId(guildId, channelId);
  const existing = await db.get<LastMessageDoc>(id).catch(() => {});
  const baseDoc: PouchDB.Core.Document<LastMessageDoc> = {
    _id: id,
    type: 'lastMessage',
    guildId,
    channelId,
    messageId,
  };
  if (existing) {
    const doc: PouchDB.Core.ExistingDocument<LastMessageDoc> = { ...baseDoc, _rev: existing._rev };
    await db.put(doc, { force: true });
  } else {
    await db.put(baseDoc);
  }
}

export async function getResults(guildId: string, channelId: string): Promise<ResultDoc[]> {
  const res = (await db.find({
    selector: { type: 'result', guildId, channelId },
    limit: 10_000,
  })) as PouchDB.Find.FindResponse<ResultDoc>;
  if (res.warning) {
    logger.warn({ warning: res.warning }, 'getResults warning');
  }

  return res.docs;
}

export async function setLatestStatSummary(doc: Omit<StatSummaryDoc, 'type'>): Promise<void> {
  const id = statSummaryId(doc.guildId, doc.channelId);
  const existing = await db.get<StatSummaryDoc>(id).catch(() => {});
  const baseDoc: PouchDB.Core.Document<StatSummaryDoc> = {
    _id: id,
    type: 'statSummary',
    ...doc,
  };
  if (existing) {
    const revDoc: PouchDB.Core.ExistingDocument<StatSummaryDoc> = {
      ...baseDoc,
      _rev: existing._rev,
    };
    await db.put(revDoc, { force: true });
  } else {
    await db.put(baseDoc);
  }
}

export async function getLatestStatSummary(
  guildId: string,
  channelId: string,
): Promise<StatSummaryDoc | undefined> {
  const id = statSummaryId(guildId, channelId);
  try {
    const res = await db.get<StatSummaryDoc>(id);
    return res;
  } catch {
    return undefined;
  }
}

/**
 * Does not automatically update an existing document if one exists and you don't pass in a _rev.
 */
export async function setChannelSettings(
  doc: Omit<ChannelSettingsDoc, 'type'> | PouchDB.Core.ExistingDocument<ChannelSettingsDoc>,
): Promise<void> {
  if ('_rev' in doc) {
    await db.put(doc, { force: true });
    return;
  }
  const id = channelSettingsId(doc.guildId, doc.channelId);
  const baseDoc: PouchDB.Core.Document<ChannelSettingsDoc> = {
    _id: id,
    type: 'channelSettings',
    ...doc,
  };
  await db.put(baseDoc);
}

export async function getChannelSettings(
  guildId: string,
  channelId: string,
): Promise<PouchDB.Core.ExistingDocument<ChannelSettingsDoc> | undefined> {
  const id = channelSettingsId(guildId, channelId);
  try {
    const res = await db.get<ChannelSettingsDoc>(id);
    return res;
  } catch {
    return undefined;
  }
}
