import { ChannelType, REST, Routes, SlashCommandBuilder } from 'discord.js';

import { botToken } from './config.ts';

export const statsCommand = new SlashCommandBuilder()
  .setName('stats')
  .setDescription('Get Wordle stats')
  .addChannelOption((option) =>
    option
      .setName('wordle-channel')
      .setDescription('Your Wordle text channel. The default is this channel.')
      .setRequired(false)
      .addChannelTypes(ChannelType.GuildText),
  )
  .addBooleanOption((option) =>
    option
      .setName('ignore-cache')
      .setDescription('If true, forces reprocessing of all messages in the channel')
      .setRequired(false),
  )
  .addIntegerOption((option) =>
    option
      .setName('history-days')
      .setDescription(
        'Number of days back the message history should be read. Defaults to read until 2025-05-01.',
      )
      .setMinValue(0)
      .setRequired(false),
  )
  .addIntegerOption((option) =>
    option
      .setName('fail-score')
      .setDescription(
        'The score a failed Wordle attempt (X/6) should count as. Defaults to your channel settings, then 7.',
      )
      .setMinValue(0)
      .setRequired(false),
  )
  .addStringOption((option) =>
    option
      .setName('sort-mode')
      .addChoices(
        { name: 'Average', value: 'average' },
        { name: 'Confidence', value: 'confidence' },
      )
      .setDescription(
        'Sort by average or 95% confidence upper bound. Defaults to your channel settings, then confidence.',
      )
      .setRequired(false),
  )
  .addIntegerOption((option) =>
    option
      .setName('min-plays')
      .setDescription(
        'Minimum number of plays to be on the leaderboard. Defaults to your channel settings, then 0.',
      )
      .setMinValue(0)
      .setRequired(false),
  );

export const nicknameCommand = new SlashCommandBuilder()
  .setName('nickname')
  .setDescription('Manage nickname mappings')
  .addSubcommand((sub) =>
    sub
      .setName('add')
      .setDescription('Link a past nickname to a user')
      .addUserOption((option) =>
        option.setName('user').setDescription('The user to link the nickname to').setRequired(true),
      )
      .addStringOption((option) =>
        option
          .setName('nickname')
          .setDescription('The nickname to link to the user')
          .setRequired(true),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName('remove')
      .setDescription('Remove a linked nickname')
      .addStringOption((nickname) =>
        nickname.setName('nickname').setDescription('The nickname to remove').setRequired(true),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName('list')
      .setDescription('List all nicknames')
      .addUserOption((option) =>
        option
          .setName('start-token')
          .setDescription(
            'Starts the list from this user. For lists longer than the message limit,',
          )
          .setRequired(false),
      ),
  );

export const settingsCommand = new SlashCommandBuilder()
  .setName('settings')
  .setDescription('Manage channel settings for the channel this command is run in')
  .addSubcommand((sub) =>
    sub
      .setName('set')
      .setDescription('Set channel setting default')
      .addIntegerOption((option) =>
        option
          .setName('fail-score')
          .setDescription('The score a failed Wordle attempt (X/6) should count as. Defaults to 7.')
          .setMinValue(0)
          .setRequired(false),
      )
      .addStringOption((option) =>
        option
          .setName('sort-mode')
          .setDescription('Sort by average or 95% confidence upper bound. Defaults to confidence.')
          .addChoices(
            { name: 'Average', value: 'average' },
            { name: 'Confidence', value: 'confidence' },
          )
          .setRequired(false),
      )
      .addIntegerOption((option) =>
        option
          .setName('min-plays')
          .setDescription('Minimum number of plays to be on the leaderboard. Defaults to 0.')
          .setMinValue(0)
          .setRequired(false),
      )
      .addStringOption((option) =>
        option
          .setName('min-date')
          .setDescription(
            'Earliest date for results to count on the leaderboard. Format YYYY-MM-DD (UTC).',
          )
          .setRequired(false),
      ),
  )
  .addSubcommandGroup((group) =>
    group
      .setName('unset')
      .setDescription('Reset channel setting to application default')
      .addSubcommand((sub) =>
        sub
          .setName('fail-score')
          .setDescription(
            'The score a failed Wordle attempt (X/6) should count as. Defaults to 7.',
          ),
      )
      .addSubcommand((sub) =>
        sub
          .setName('sort-mode')
          .setDescription('Sort by average or 95% confidence upper bound. Defaults to confidence.'),
      )
      .addSubcommand((sub) =>
        sub
          .setName('min-plays')
          .setDescription('Minimum number of plays to be on the leaderboard. Defaults to 0.'),
      )
      .addSubcommand((option) =>
        option
          .setName('min-date')
          .setDescription(
            'Earliest date for results to count on the leaderboard. Format YYYY-MM-DD (UTC).',
          ),
      ),
  )
  .addSubcommandGroup((group) =>
    group
      .setName('blocklist')
      .setDescription('Manage the list of players that will be excluded from the leaderboard')
      .addSubcommand((sub) =>
        sub
          .setName('add')
          .setDescription('Add a player to the blocklist')
          .addUserOption((option) =>
            option
              .setName('user')
              .setDescription('The player to add to the blocklist')
              .setRequired(true),
          ),
      )
      .addSubcommand((sub) =>
        sub
          .setName('remove')
          .setDescription('Remove a player from the blocklist')
          .addUserOption((option) =>
            option
              .setName('user')
              .setDescription('The player to remove from the blocklist')
              .setRequired(true),
          ),
      ),
  )
  .addSubcommand((sub) =>
    sub.setName('show').setDescription('Display the current channel settings'),
  );

export const inviteCommand = new SlashCommandBuilder()
  .setName('invite')
  .setDescription('Get an invite link');

const commands = [statsCommand, nicknameCommand, settingsCommand, inviteCommand];

export async function deployCommands(clientId: string): Promise<void> {
  const rest = new REST().setToken(botToken);
  await rest.put(Routes.applicationCommands(clientId), { body: commands.map((c) => c.toJSON()) });
}
