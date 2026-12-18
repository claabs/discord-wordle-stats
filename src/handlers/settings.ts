import { MessageFlags, userMention } from 'discord.js';

import { getChannelSettings, removeNickname, setChannelSettings } from '../data.ts';
import { assertModerator } from './utils.ts';

import type { ChatInputCommandInteraction } from 'discord.js';
import type { Logger } from 'pino';

import type { SortMode } from './stats.ts';

export async function handleShowSettings(
  interaction: ChatInputCommandInteraction<'cached' | 'raw'>,
  logger: Logger,
): Promise<void> {
  const { guildId, channelId } = interaction;

  assertModerator(interaction);

  logger.info('Showing channel settings');

  const settings = await getChannelSettings(guildId, channelId);

  const contentLines: string[] = [
    '### Current settings for this channel:',
    `- Fail score: ${settings?.failScore ?? 'unset'}`,
    `- Sort mode: ${settings?.sortMode ?? 'unset'}`,
    `- Minimum plays: ${settings?.minPlays ?? 'unset'}`,
    '### Blocked players:',
  ];

  if (settings?.playerBlocklist?.length) {
    for (const userId of settings.playerBlocklist) {
      contentLines.push(`- ${userMention(userId)}`);
      if (contentLines.join('\n').length > 2000) {
        contentLines.pop();
        break;
      }
    }
  } else {
    contentLines.push('- none');
  }

  await interaction.reply({
    content: contentLines.join('\n'),
    flags: MessageFlags.Ephemeral,
  });
}

export async function handleRemoveNickname(
  interaction: ChatInputCommandInteraction<'cached' | 'raw'>,
  logger: Logger,
): Promise<void> {
  const { guildId } = interaction;

  assertModerator(interaction);

  const nickname = interaction.options.getString('nickname', true);

  logger.info({ nickname }, 'Removing nickname');
  const removed = await removeNickname(guildId, nickname);
  if (removed) {
    await interaction.reply({
      content: `Removed nickname "${nickname}".`,
      flags: MessageFlags.Ephemeral,
    });
  } else {
    await interaction.reply({
      content: `Nickname "${nickname}" not found.`,
      flags: MessageFlags.Ephemeral,
    });
  }
}

export async function handleSetSettings(
  interaction: ChatInputCommandInteraction<'cached' | 'raw'>,
  logger: Logger,
): Promise<void> {
  const { guildId, channelId } = interaction;

  assertModerator(interaction);

  const failScore = interaction.options.getInteger('fail-score', false) ?? undefined;
  const sortMode = (interaction.options.getString('sort-mode', false) as SortMode) ?? undefined;
  const minPlays = interaction.options.getInteger('min-plays', false) ?? undefined;

  if (failScore === undefined && sortMode === undefined && minPlays === undefined) {
    await interaction.reply({
      content: 'No settings provided to set.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const oldSettings = await getChannelSettings(guildId, channelId);

  const newSettings = {
    ...oldSettings,
    guildId,
    channelId,
  };

  // Don't overwrite existing settings with undefined values
  if (failScore) newSettings.failScore = failScore;
  if (sortMode) newSettings.sortMode = sortMode;
  if (minPlays) newSettings.minPlays = minPlays;

  logger.info({ newSettings }, 'Setting channel settings');
  await setChannelSettings(newSettings);
  await interaction.reply({
    content: 'Updated channel settings successfully.',
    flags: MessageFlags.Ephemeral,
  });
}

export async function handleUnsetSettings(
  interaction: ChatInputCommandInteraction<'cached' | 'raw'>,
  logger: Logger,
): Promise<void> {
  const { guildId, channelId } = interaction;

  assertModerator(interaction);

  const subCommand = interaction.options.getSubcommand();

  const settings = await getChannelSettings(guildId, channelId);

  if (!settings) {
    await interaction.reply({
      content: 'No settings are set for this channel.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  if (subCommand === 'fail-score') {
    settings.failScore = undefined;
  } else if (subCommand === 'sort-mode') {
    settings.sortMode = undefined;
  } else if (subCommand === 'min-plays') {
    settings.minPlays = undefined;
  }

  logger.info({ settings }, 'Unsetting channel setting');
  await setChannelSettings(settings);
  await interaction.reply({
    content: `Reset ${subCommand} setting to application default.`,
    flags: MessageFlags.Ephemeral,
  });
}

export async function handleBlocklist(
  interaction: ChatInputCommandInteraction<'cached' | 'raw'>,
  logger: Logger,
): Promise<void> {
  const { guildId, channelId } = interaction;

  assertModerator(interaction);

  const subCommand = interaction.options.getSubcommand();

  const oldSettings = await getChannelSettings(guildId, channelId);

  const user = interaction.options.getUser('user', true);

  let playerBlocklist = oldSettings?.playerBlocklist ?? [];
  let replyContent = '';

  if (subCommand === 'add') {
    if (playerBlocklist.includes(user.id)) {
      await interaction.reply({
        content: `${userMention(user.id)} is already in the blocklist.`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    playerBlocklist.push(user.id);
    replyContent = `${userMention(user.id)} has been added to the blocklist.`;
  } else if (subCommand === 'remove') {
    const oldLength = playerBlocklist.length;
    playerBlocklist = playerBlocklist.filter((id) => id !== user.id);
    if (playerBlocklist.length === oldLength) {
      await interaction.reply({
        content: `${userMention(user.id)} is not in the blocklist.`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    replyContent = `${userMention(user.id)} has been removed from the blocklist.`;
  }

  const newSettings = {
    ...oldSettings,
    guildId,
    channelId,
    playerBlocklist,
  };
  logger.info({ newSettings }, 'Updating user blocklist');
  await setChannelSettings(newSettings);
  await interaction.reply({ content: replyContent, flags: MessageFlags.Ephemeral });
}
