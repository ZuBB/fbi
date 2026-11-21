import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  sqliteView,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

import {
  BAD_CATCH_PENALTIES,
  type BadCatchVariant,
} from '../../shared/protocol/bad-catch.js';
import type { DeliveryMode } from '../../shared/protocol/commands/delivery-mode.js';
import type {
  BuffEffectType,
  BuffOperation,
} from '../../shared/protocol/current-buffs.js';
import { FISH_RARITIES } from '../../shared/protocol/fish.js';
import {
  SEA_BOSS_OUTCOMES,
  SeaBossOutcome,
} from '../../shared/protocol/sea-boss.js';
import {
  BUFFS_PROJECTION_VIEW_SQL,
  SHARED_BUFFS_PLAYER,
} from './buffs-projection-view.js';

const DEFAULT_OUTGOING_PRIORITY = 5;
const credentialStatuses = ['active', 'needs_reauth'] as const;

export const authCredentials = sqliteTable(
  'auth_credentials',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    provider: text('provider').notNull(),
    purpose: text('purpose').notNull(),
    username: text('username').notNull(),
    user_id: text('user_id').notNull(),
    access_token: text('access_token').notNull(),
    refresh_token: text('refresh_token').notNull(),
    expires_at: text('expires_at').notNull(),
    scopes: text('scopes').notNull().default('[]'),
    // `needs_reauth` once Twitch rejects the refresh token; a new grant resets it.
    status: text('status', { enum: credentialStatuses })
      .notNull()
      .default('active'),
    last_error: text('last_error'),
    validated_at: text('validated_at'),
    created_at: text('created_at')
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
    updated_at: text('updated_at')
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    uniqueIndex('auth_credentials_provider_user_purpose_unique').on(
      table.provider,
      table.user_id,
      table.purpose,
    ),
  ],
);

const outgoingCommandStatuses = [
  'pending',
  'sending',
  'sent',
  'failed',
  'delivery_unknown',
  // An ensure-mode command that Twitch never confirmed, waiting for a resend.
  'redelivering',
  'skipped',
  'rejected',
  'cancelled',
  'expired',
] as const;

// Emergency, urgent and probe are sent; timed and ordinal rows are history
// from the removed legacy automation. Probe rows are mute probes, the only
// sends that pass a mute pause.
const outgoingCommandLanes = [
  'emergency',
  'urgent',
  'probe',
  'timed',
  'ordinal',
] as const;

export const outgoingCommands = sqliteTable(
  'outgoing_commands',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    legacy_id: text('legacy_id'),
    channel: text('channel').notNull(),
    message: text('message').notNull(),
    skip_command_sending: integer('skip_command_sending').notNull().default(0),
    lane: text('lane', { enum: outgoingCommandLanes })
      .notNull()
      .default('ordinal'),
    priority: integer('priority').notNull().default(DEFAULT_OUTGOING_PRIORITY),
    queue_position: integer('queue_position').notNull().default(0),
    available_at: text('available_at'),
    origin_occurrence_id: text('origin_occurrence_id'),
    origin_series_id: text('origin_series_id'),
    required_position: text('required_position', { enum: ['shore', 'water'] }),
    status: text('status', { enum: outgoingCommandStatuses })
      .notNull()
      .default('pending'),
    attempt_count: integer('attempt_count').notNull().default(0),
    last_error: text('last_error'),
    rejection_reason: text('rejection_reason'),
    next_attempt_at: text('next_attempt_at'),
    last_attempt_at: text('last_attempt_at'),
    created_at: text('created_at')
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
    updated_at: text('updated_at')
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
    sent_at: text('sent_at'),
    bot_processed_at: text('bot_processed_at'),
    player_id: text('player_id'),
    execution_id: text('execution_id'),
    expires_at: text('expires_at'),
    // Null means report.
    delivery_mode: text('delivery_mode').$type<DeliveryMode>(),
    first_attempt_at: text('first_attempt_at'),
  },
  (table) => [
    index('outgoing_commands_selection_idx').on(
      table.status,
      table.lane,
      table.available_at,
      table.priority,
      table.queue_position,
    ),
    // The bot's 250 ms poll for sent commands it has not processed yet.
    index('outgoing_commands_unprocessed_idx').on(
      table.bot_processed_at,
      table.status,
      table.sent_at,
      table.id,
    ),
    uniqueIndex('outgoing_commands_occurrence_unique')
      .on(table.origin_occurrence_id)
      .where(sql`${table.origin_occurrence_id} IS NOT NULL`),
    uniqueIndex('outgoing_commands_legacy_id_unique')
      .on(table.legacy_id)
      .where(sql`${table.legacy_id} IS NOT NULL`),
    // Outbox retention prunes finished rows by age.
    index('outgoing_commands_status_created_at_idx').on(
      table.status,
      table.created_at,
    ),
    // Reply matching finds our own echo by when a command was sent or tried.
    index('outgoing_commands_sent_at_idx').on(table.sent_at),
    index('outgoing_commands_last_attempt_at_idx').on(table.last_attempt_at),
    index('outgoing_commands_first_attempt_at_idx').on(table.first_attempt_at),
  ],
);

export const deliveryAttempts = sqliteTable(
  'delivery_attempts',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    outgoing_command_id: integer('outgoing_command_id').notNull(),
    attempt_number: integer('attempt_number').notNull(),
    outcome: text('outcome', {
      enum: [
        'claimed',
        'sent',
        'failed',
        'delivery_unknown',
        'redelivering',
        'duplicate_confirmed',
        'released',
        'skipped',
      ],
    }).notNull(),
    error: text('error'),
    occurred_at: text('occurred_at')
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    index('delivery_attempts_command_idx').on(
      table.outgoing_command_id,
      table.attempt_number,
    ),
  ],
);

// `reason` is suffixed with `:@login` for a pause that holds one
// player; `player_id` is null for a pause that holds everyone.
export const schedulerPauses = sqliteTable('scheduler_pauses', {
  reason: text('reason').primaryKey(),
  player_id: text('player_id'),
  until: text('until'),
  scope: text('scope', { enum: ['normal', 'all'] })
    .notNull()
    .default('normal'),
  created_at: text('created_at')
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
  updated_at: text('updated_at')
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
});

export const messageSchedulerState = sqliteTable('message_scheduler_state', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updated_at: text('updated_at')
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
});

const fishingPoliceQuestionStatuses = [
  'pending',
  'answered',
  'failed',
] as const;

export const fishingPoliceQuestions = sqliteTable(
  'fishing_police_questions',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    message_id: text('message_id').notNull(),
    addressee: text('addressee'),
    question: text('question').notNull(),
    status: text('status', { enum: fishingPoliceQuestionStatuses })
      .notNull()
      .default('pending'),
    puzzle_type: text('puzzle_type'),
    answers: text('answers').notNull().default('[]'),
    asked_at: text('asked_at').notNull(),
    deadline_at: text('deadline_at').notNull(),
    closed_at: text('closed_at'),
  },
  (table) => [
    uniqueIndex('fishing_police_questions_message_id_unique').on(
      table.message_id,
    ),
    index('fishing_police_questions_status_addressee_deadline_idx').on(
      table.status,
      table.addressee,
      table.deadline_at,
    ),
  ],
);

export const inventory = sqliteTable(
  'inventory',
  {
    changed_at: text('changed_at').notNull(),
    valid_till: text('valid_till'),
    object_type: text('object_type').notNull(),
    player: text('player'),
    state: text('state').notNull(),
  },
  (table) => [
    index('inventory_object_type_player_changed_at_idx').on(
      table.object_type,
      table.player,
      table.changed_at,
    ),
    uniqueIndex('inventory_object_type_player_unique')
      .on(table.object_type, table.player)
      .where(sql`${table.player} IS NOT NULL`),
  ],
);

export const goods = sqliteTable(
  'goods',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    internal_name: text('internal_name').notNull(),
    quantity: integer('quantity').notNull().default(0),
    price: integer('price'),
    owned_by: text('owned_by').notNull(),
    observed_at: text('observed_at').notNull(),
  },
  (table) => [
    uniqueIndex('goods_owned_by_internal_name_unique').on(
      table.owned_by,
      table.internal_name,
    ),
  ],
);

export const goodsCatalog = sqliteTable(
  'goods_catalog',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    internal_name: text('internal_name').notNull(),
    icon: text('icon'),
    external_name: text('external_name'),
    note: text('note'),
    // What kind of good it is; see GoodsCategory in shared/protocol.
    category: text('category'),
    // The extended prestige level whose trips mint it; null for other goods.
    ep_level: integer('ep_level'),
    created_at: text('created_at')
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
    updated_at: text('updated_at')
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    uniqueIndex('goods_catalog_internal_name_unique').on(table.internal_name),
    index('goods_catalog_icon_idx').on(table.icon),
    index('goods_catalog_external_name_idx').on(table.external_name),
    index('goods_catalog_icon_external_name_idx').on(
      table.icon,
      table.external_name,
    ),
  ],
);

export const goodsCatalogCandidates = sqliteTable(
  'goods_catalog_candidates',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    candidate_key: text('candidate_key').notNull(),
    icon: text('icon'),
    external_name: text('external_name'),
    raw_segment: text('raw_segment').notNull(),
    note: text('note'),
    message_type: text('message_type').notNull(),
    first_seen_at: text('first_seen_at').notNull(),
    first_seen_in: text('first_seen_in'),
    last_seen_at: text('last_seen_at').notNull(),
    seen_count: integer('seen_count').notNull().default(1),
  },
  (table) => [
    uniqueIndex('goods_catalog_candidates_key_unique').on(table.candidate_key),
    index('goods_catalog_candidates_last_seen_at_idx').on(table.last_seen_at),
  ],
);

// One player's current buffs; the empty player holds the shared ones. The
// table is a projection that the processor rebuilds from stored states.
export const currentBuffs = sqliteTable(
  'buffs_snapshot',
  {
    player: text('player').notNull().default(SHARED_BUFFS_PLAYER),
    buff_source: text('buff_source').notNull(),
    buff_type: text('buff_type').notNull(),
    buff_operation: text('buff_operation')
      .$type<BuffOperation>()
      .notNull()
      .default('percent'),
    buff_value: integer('buff_value').notNull().default(0),
  },
  (table) => [
    primaryKey({
      columns: [table.player, table.buff_source, table.buff_type],
    }),
    check(
      'buffs_snapshot_operation_check',
      sql`${table.buff_operation} IN ('percent', 'multiply')`,
    ),
  ],
);

export const scoutedSpotsHistory = sqliteTable(
  'scouted_spots_history',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    // The player who scouted or arrived; added by migration repair.
    player: text('player'),
    spot_name: text('spot_name').notNull(),
    buffs: text('buffs').notNull(),
    started_at: text('started_at').notNull(),
    status: text('status')
      .$type<'scouted' | 'ignored' | 'active' | 'expired' | 'left'>()
      .notNull()
      .default('scouted'),
  },
  (table) => [
    check(
      'scouted_spots_history_status_check',
      sql`${table.status} IN ('scouted', 'ignored', 'active', 'expired', 'left')`,
    ),
    check(
      'scouted_spots_history_buffs_json_check',
      sql`json_valid(${table.buffs})`,
    ),
    index('scouted_spots_history_status_started_at_idx').on(
      table.status,
      table.started_at,
    ),
  ],
);

export const cookedConsumablesHistory = sqliteTable(
  'cooked_consumables_history',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    // The player who cooked it; added by migration repair.
    player: text('player'),
    consumable_kind: text('consumable_kind')
      .$type<'meal' | 'potion'>()
      .notNull(),
    recipe_id: text('recipe_id').notNull(),
    buff_type: text('buff_type').$type<BuffEffectType>().notNull(),
    buff_value: integer('buff_value').notNull(),
    stack_index: integer('stack_index').notNull().default(1),
    started_at: text('started_at').notNull(),
    expires_at: text('expires_at').notNull(),
  },
  (table) => [
    check(
      'cooked_consumables_history_kind_check',
      sql`${table.consumable_kind} IN ('meal', 'potion')`,
    ),
    index('cooked_consumables_history_expires_at_idx').on(table.expires_at),
    index('cooked_consumables_history_recipe_id_idx').on(table.recipe_id),
    uniqueIndex('cooked_consumables_history_application_effect_unique').on(
      table.recipe_id,
      table.buff_type,
      table.stack_index,
      table.started_at,
    ),
  ],
);

export const buffsProjection = sqliteView('buffs_projection', {
  player: text('player'),
  buff_source: text('buff_source').notNull(),
  buff_type: text('buff_type').$type<BuffEffectType>().notNull(),
  buff_operation: text('buff_operation').$type<BuffOperation>().notNull(),
  buff_value: integer('buff_value').notNull(),
  expires_at: text('expires_at'),
}).as(sql.raw(BUFFS_PROJECTION_VIEW_SQL));

export const weatherHistory = sqliteTable(
  'weather_history',
  {
    interval: text('interval').primaryKey(),
    details: text('details').notNull(),
    is_blank: integer('is_blank', { mode: 'boolean' }).notNull(),
  },
  (table) => [
    check('weather_history_is_blank_check', sql`${table.is_blank} IN (0, 1)`),
  ],
);

export const weatherConditionStats = sqliteTable(
  'weather_condition_stats',
  {
    hour: integer('hour').notNull(),
    condition: text('condition').notNull(),
    occurred: integer('occurred').notNull().default(0),
    blanks: integer('blanks').notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.hour, table.condition] }),
    check(
      'weather_condition_stats_hour_check',
      sql`${table.hour} BETWEEN 0 AND 23`,
    ),
    check(
      'weather_condition_stats_occurred_check',
      sql`${table.occurred} >= 0`,
    ),
    check(
      'weather_condition_stats_blanks_check',
      sql`${table.blanks} BETWEEN 0 AND ${table.occurred}`,
    ),
  ],
);

export const weatherBuffStats = sqliteTable(
  'weather_buff_stats',
  {
    hour: integer('hour').notNull(),
    buff_type: text('buff_type').notNull(),
    occurred: integer('occurred').notNull().default(0),
    blanks: integer('blanks').notNull().default(0),
    buff_value_sum: integer('buff_value_sum').notNull().default(0),
    min_buff_value: integer('min_buff_value'),
    max_buff_value: integer('max_buff_value'),
  },
  (table) => [
    primaryKey({ columns: [table.hour, table.buff_type] }),
    check('weather_buff_stats_hour_check', sql`${table.hour} BETWEEN 0 AND 23`),
    check('weather_buff_stats_occurred_check', sql`${table.occurred} >= 0`),
    check('weather_buff_stats_blanks_check', sql`${table.blanks} >= 0`),
    check(
      'weather_buff_stats_min_max_check',
      sql`(${table.occurred} = 0 AND ${table.min_buff_value} IS NULL AND ${table.max_buff_value} IS NULL)
        OR (${table.occurred} > 0 AND ${table.min_buff_value} IS NOT NULL
          AND ${table.max_buff_value} IS NOT NULL AND ${table.min_buff_value} <= ${table.max_buff_value})`,
    ),
  ],
);

const observationKinds = ['game', 'player'] as const;
const commandExecutionStatuses = ['pending', 'settled'] as const;
const drillKinds = ['startup', 'blocking', 'nonblocking'] as const;
const drillRunStatuses = [
  'queued',
  'starting',
  'running',
  'stopping',
  'stopped',
  'completed',
  'failed',
] as const;
const drillPhases = ['pre-loop', 'loop', 'stop'] as const;

// One row per Twitch account we play. `id` is the lowercase `@login` and
// `twitch_login` the same login without `@`; the main player's connection
// reads chat. The columns after `twitch_login` are added by migration repair.
export const players = sqliteTable(
  'players',
  {
    id: text('id').primaryKey(),
    twitch_login: text('twitch_login').notNull(),
    twitch_user_id: text('twitch_user_id').notNull(),
    is_main: integer('is_main').notNull().default(0),
    enabled: integer('enabled').notNull().default(1),
    created_at: text('created_at')
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    uniqueIndex('players_twitch_login_unique').on(table.twitch_login),
    uniqueIndex('players_twitch_user_id_unique').on(table.twitch_user_id),
    uniqueIndex('players_main_unique')
      .on(table.is_main)
      .where(sql`${table.is_main} = 1`),
  ],
);

// The Twitch application's client credentials, shared by every player.
export const authClients = sqliteTable('auth_clients', {
  provider: text('provider').primaryKey(),
  client_id: text('client_id').notNull(),
  client_secret: text('client_secret').notNull(),
  updated_at: text('updated_at')
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
});

// Accepted game messages and messages typed by our own players, keyed by the
// Twitch message ID. The dispatcher matches replies and reads latest evidence here.
export const observations = sqliteTable(
  'observations',
  {
    message_id: text('message_id').primaryKey(),
    player_id: text('player_id'),
    kind: text('kind', { enum: observationKinds }).notNull(),
    type: text('type'),
    text: text('text').notNull(),
    meaning: text('meaning'),
    occurred_at: text('occurred_at').notNull(),
    recorded_at: text('recorded_at').notNull(),
  },
  (table) => [
    index('observations_player_kind_occurred_idx').on(
      table.player_id,
      table.kind,
      table.occurred_at,
    ),
    // The world's latest-evidence reads: one player, a few types.
    index('observations_player_kind_type_occurred_idx').on(
      table.player_id,
      table.kind,
      table.type,
      table.occurred_at,
      table.recorded_at,
    ),
    index('observations_type_occurred_idx').on(table.type, table.occurred_at),
    index('observations_recorded_idx').on(table.recorded_at),
  ],
);

export const commandExecutions = sqliteTable(
  'command_executions',
  {
    id: text('id').primaryKey(),
    player_id: text('player_id').notNull(),
    run_id: text('run_id'),
    command_id: text('command_id').notNull(),
    request: text('request').notNull(),
    outgoing_id: integer('outgoing_id').notNull(),
    status: text('status', { enum: commandExecutionStatuses })
      .notNull()
      .default('pending'),
    result: text('result'),
    timeout_ms: integer('timeout_ms').notNull(),
    paused_ms: integer('paused_ms').notNull().default(0),
    last_tick_at: text('last_tick_at'),
    delivered: integer('delivered').notNull().default(0),
    created_at: text('created_at').notNull(),
    settled_at: text('settled_at'),
  },
  (table) => [
    uniqueIndex('command_executions_player_pending_unique')
      .on(table.player_id)
      .where(sql`${table.status} = 'pending'`),
    index('command_executions_run_idx').on(table.run_id),
  ],
);

export const drillRuns = sqliteTable(
  'drill_runs',
  {
    id: text('id').primaryKey(),
    player_id: text('player_id').notNull(),
    drill_id: text('drill_id').notNull(),
    kind: text('kind', { enum: drillKinds }).notNull(),
    status: text('status', { enum: drillRunStatuses }).notNull(),
    phase: text('phase', { enum: drillPhases }).notNull(),
    cursor: integer('cursor').notNull().default(0),
    memory: text('memory').notNull(),
    memory_version: integer('memory_version').notNull().default(1),
    limits: text('limits'),
    last_step: text('last_step'),
    reason: text('reason'),
    retry_at: text('retry_at'),
    boot_id: text('boot_id'),
    created_at: text('created_at').notNull(),
    started_at: text('started_at'),
    updated_at: text('updated_at').notNull(),
    ended_at: text('ended_at'),
  },
  (table) => [
    uniqueIndex('drill_runs_player_blocking_active_unique')
      .on(table.player_id)
      .where(
        sql`${table.kind} = 'blocking' AND ${table.status} IN ('starting', 'running', 'stopping')`,
      ),
    uniqueIndex('drill_runs_player_blocking_queued_unique')
      .on(table.player_id)
      .where(sql`${table.kind} = 'blocking' AND ${table.status} = 'queued'`),
    uniqueIndex('drill_runs_player_drill_active_unique')
      .on(table.player_id, table.drill_id)
      .where(
        sql`${table.status} IN ('queued', 'starting', 'running', 'stopping')`,
      ),
    index('drill_runs_player_status_idx').on(table.player_id, table.status),
  ],
);

export const playerSettings = sqliteTable('player_settings', {
  player_id: text('player_id').primaryKey(),
  fallback_drill_id: text('fallback_drill_id'),
  adopted_at: text('adopted_at'),
  background_defaults_applied: integer('background_defaults_applied')
    .notNull()
    .default(0),
  updated_at: text('updated_at')
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
});

export const controlRequests = sqliteTable('control_requests', {
  id: text('id').primaryKey(),
  payload_hash: text('payload_hash').notNull(),
  result: text('result').notNull(),
  created_at: text('created_at').notNull(),
});

// Fish kinds as the game shows them, the same for every player. Kind 1,
// `generic_fish`, holds the catches no kind can be named for.
export const fishKinds = sqliteTable(
  'fish_kinds',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    name: text('name').notNull(),
    emoji: text('emoji'),
    aquarium_group: text('aquarium_group'),
    rarity: text('rarity', { enum: FISH_RARITIES }),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (table) => [uniqueIndex('fish_kinds_name_unique').on(table.name)],
);

// Fish caught per player and kind. Rows with `notes` hold estimates seeded
// from the achievements tier; the others were counted catch by catch.
export const fishCatches = sqliteTable(
  'fish_catches',
  {
    player_id: text('player_id').notNull(),
    fish_id: integer('fish_id')
      .notNull()
      .references(() => fishKinds.id),
    count: integer('count').notNull().default(0),
    max_fur: integer('max_fur'),
    max_xp: integer('max_xp'),
    notes: text('notes'),
    // The catch counted last, so a retried message is not counted twice.
    last_message_id: text('last_message_id'),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.player_id, table.fish_id] }),
    check('fish_catches_count_check', sql`${table.count} >= 0`),
  ],
);

const muteProbeStages = ['start', 'end'] as const;
const muteProbeOutcomes = [
  'pending',
  'muted',
  'not-muted',
  'unknown',
  'not-sent',
  'error',
] as const;
const twitchModerationKinds = ['timeout', 'ban'] as const;

// Every 🎣💀 line, for any player: mutes and rod slow-downs alike.
export const badCatches = sqliteTable(
  'bad_catches',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    message_id: text('message_id').notNull(),
    // Without the '@'.
    player_login: text('player_login').notNull(),
    // Set only for our own players.
    player_id: text('player_id'),
    penalty: text('penalty', { enum: BAD_CATCH_PENALTIES }).notNull(),
    variant: text('variant').$type<BadCatchVariant>().notNull(),
    mute_seconds: integer('mute_seconds'),
    cooldown_multiplier: real('cooldown_multiplier'),
    text: text('text').notNull(),
    occurred_at: text('occurred_at').notNull(),
    created_at: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('bad_catches_message_id_unique').on(table.message_id),
    index('bad_catches_player_occurred_idx').on(
      table.player_login,
      table.occurred_at,
    ),
    check(
      'bad_catches_penalty_check',
      sql`${table.penalty} IN ('mute', 'cooldown', 'unknown')`,
    ),
  ],
);

// Test sends during a mute: Twitch refuses them while the player is muted.
// Kept while the mutes are being measured; drop once that is settled.
export const muteProbes = sqliteTable(
  'mute_probes',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    bad_catch_id: integer('bad_catch_id')
      .notNull()
      .references(() => badCatches.id),
    player_id: text('player_id').notNull(),
    stage: text('stage', { enum: muteProbeStages }).notNull(),
    outgoing_command_id: integer('outgoing_command_id').notNull(),
    scheduled_at: text('scheduled_at').notNull(),
    expires_at: text('expires_at').notNull(),
    outcome: text('outcome', { enum: muteProbeOutcomes })
      .notNull()
      .default('pending'),
    attempted_at: text('attempted_at'),
    // Twitch's "You are timed out for N more seconds".
    remaining_seconds: integer('remaining_seconds'),
    // From the catch to the end Twitch named.
    measured_mute_seconds: real('measured_mute_seconds'),
    twitch_message: text('twitch_message'),
    resolved_at: text('resolved_at'),
    created_at: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('mute_probes_bad_catch_stage_unique').on(
      table.bad_catch_id,
      table.stage,
    ),
    index('mute_probes_outcome_idx').on(table.outcome, table.scheduled_at),
    check('mute_probes_stage_check', sql`${table.stage} IN ('start', 'end')`),
    check(
      'mute_probes_outcome_check',
      sql`${table.outcome} IN ('pending', 'muted', 'not-muted', 'unknown', 'not-sent', 'error')`,
    ),
  ],
);

// Twitch's own timeout and ban events in the channel, for any account.
export const twitchTimeouts = sqliteTable(
  'twitch_timeouts',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    target_login: text('target_login').notNull(),
    target_user_id: text('target_user_id'),
    // Set only for our own players.
    player_id: text('player_id'),
    kind: text('kind', { enum: twitchModerationKinds }).notNull(),
    // Null for a ban.
    duration_seconds: integer('duration_seconds'),
    // Twitch's own send time.
    occurred_at: text('occurred_at').notNull(),
    // The first of our connections to see it; the others are duplicates.
    observed_by_player_id: text('observed_by_player_id').notNull(),
    recorded_at: text('recorded_at').notNull(),
  },
  (table) => [
    uniqueIndex('twitch_timeouts_target_occurred_unique').on(
      table.target_login,
      table.occurred_at,
    ),
    check(
      'twitch_timeouts_kind_check',
      sql`${table.kind} IN ('timeout', 'ban')`,
    ),
  ],
);

// Every profile reply of our players, beside what the world believed just
// before it. The gap shows XP the chat never named, and the events between the
// two replies hint at what paid it.
export const profileReconciliations = sqliteTable(
  'profile_reconciliations',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    message_id: text('message_id').notNull(),
    player_id: text('player_id').notNull(),
    replied_at: text('replied_at').notNull(),
    // The reply the estimate started from.
    previous_message_id: text('previous_message_id').notNull(),
    previous_replied_at: text('previous_replied_at').notNull(),
    estimated_level: integer('estimated_level').notNull(),
    estimated_prestige_level: integer('estimated_prestige_level').notNull(),
    estimated_extended_prestige_level: integer(
      'estimated_extended_prestige_level',
    ).notNull(),
    // Null when the previous reply was recorded before XP was read.
    estimated_xp: integer('estimated_xp'),
    level: integer('level').notNull(),
    prestige_level: integer('prestige_level').notNull(),
    extended_prestige_level: integer('extended_prestige_level').notNull(),
    xp: integer('xp'),
    // xp - estimated_xp: positive when the game paid more than the chat named.
    xp_gap: integer('xp_gap'),
    // The XP the chat named between the two replies.
    shown_xp: integer('shown_xp').notNull(),
    // The 📖x2 XP buff, from a story or an achievement, was on at some point
    // between the two replies.
    xp_book_active: integer('xp_book_active', { mode: 'boolean' }).notNull(),
    // JSON: how many of each message type the player got between the two
    // replies, with channel-wide ones under a 'shared:' prefix.
    events: text('events').notNull(),
    created_at: text('created_at').notNull(),
    // JSON: [{ type, at, text }] for each message between the two replies
    // that may have paid XP the chat never named, oldest first.
    suspects: text('suspects').notNull().default('[]'),
  },
  (table) => [
    uniqueIndex('profile_reconciliations_message_id_unique').on(
      table.message_id,
    ),
    index('profile_reconciliations_player_replied_idx').on(
      table.player_id,
      table.replied_at,
    ),
  ],
);

// Every appearance of a sea boss (not the guild raid's golem) and how it ended.
export const seaBosses = sqliteTable(
  'sea_bosses',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    // The announcement, so a replay adds no second boss.
    message_id: text('message_id').notNull(),
    // The SEA_BOSS_KINDS slug, or the announced name for an unknown boss.
    kind: text('kind').notNull(),
    // As announced.
    hp: integer('hp'),
    appeared_at: text('appeared_at').notNull(),
    // How long the announcement says it stays.
    stated_seconds: integer('stated_seconds'),
    // From the announcement to the end; null until an end is seen.
    lived_seconds: integer('lived_seconds'),
    outcome: text('outcome', { enum: SEA_BOSS_OUTCOMES })
      .notNull()
      .default(SeaBossOutcome.Active),
  },
  (table) => [
    uniqueIndex('sea_bosses_message_id_unique').on(table.message_id),
    index('sea_bosses_appeared_idx').on(table.appeared_at),
    check(
      'sea_bosses_outcome_check',
      sql`${table.outcome} IN ('active', 'defeated', 'fled', 'unknown')`,
    ),
  ],
);

// The hits of fights still going on. A boss's rows are summed into
// sea_boss_hits_stats and deleted when it ends.
export const seaBossHits = sqliteTable(
  'sea_boss_hits',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    sea_boss_id: integer('sea_boss_id')
      .notNull()
      .references(() => seaBosses.id),
    // The hit reply, so a retried message is not counted twice.
    message_id: text('message_id').notNull(),
    // Login without the '@', ours or anyone's.
    player: text('player').notNull(),
    damage: integer('damage').notNull(),
  },
  (table) => [
    uniqueIndex('sea_boss_hits_message_id_unique').on(table.message_id),
    index('sea_boss_hits_boss_idx').on(table.sea_boss_id),
  ],
);

// Each player's hits on a boss, written once when the boss ends.
export const seaBossHitsStats = sqliteTable(
  'sea_boss_hits_stats',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    sea_boss_id: integer('sea_boss_id')
      .notNull()
      .references(() => seaBosses.id),
    // Login without the '@', ours or anyone's.
    player: text('player').notNull(),
    total_hits: integer('total_hits').notNull(),
    total_damage: integer('total_damage').notNull(),
    avg_damage: real('avg_damage').notNull(),
    min_damage: integer('min_damage').notNull(),
    max_damage: integer('max_damage').notNull(),
  },
  (table) => [
    uniqueIndex('sea_boss_hits_stats_boss_player_unique').on(
      table.sea_boss_id,
      table.player,
    ),
  ],
);

export type BadCatchRow = typeof badCatches.$inferSelect;
export type ProfileReconciliationRow =
  typeof profileReconciliations.$inferSelect;
export type MuteProbeRow = typeof muteProbes.$inferSelect;
export type TwitchTimeoutRow = typeof twitchTimeouts.$inferSelect;
export type SeaBossRow = typeof seaBosses.$inferSelect;
export type SeaBossHitRow = typeof seaBossHits.$inferSelect;
export type SeaBossHitsStatsRow = typeof seaBossHitsStats.$inferSelect;

export type CurrentBuffRow = typeof currentBuffs.$inferSelect;
export type ScoutedSpotHistoryRow = typeof scoutedSpotsHistory.$inferSelect;
export type CookedConsumableHistoryRow =
  typeof cookedConsumablesHistory.$inferSelect;

export type AuthCredentialsTable = typeof authCredentials.$inferSelect;

export type AuthCredentialRow = AuthCredentialsTable;
export type UpsertAuthCredentialRow = Omit<
  AuthCredentialsTable,
  'id' | 'status' | 'last_error' | 'validated_at' | 'created_at' | 'updated_at'
>;
export type CredentialStatus = (typeof credentialStatuses)[number];

export type OutgoingCommandStatus = (typeof outgoingCommandStatuses)[number];
export type OutgoingCommandLane = (typeof outgoingCommandLanes)[number];
export type OutgoingCommandRow = typeof outgoingCommands.$inferSelect;

export type FishingPoliceQuestionStatus =
  (typeof fishingPoliceQuestionStatuses)[number];
// `undelivered` answers never reached the chat, so they were not wrong.
export type FishingPoliceQuestionAnswerStatus =
  | 'computed'
  | 'queued'
  | 'sent'
  | 'rejected'
  | 'undelivered';

export type FishingPoliceQuestionAnswer = {
  answer: string;
  computedAt: string;
  sentAt?: string;
  outgoingMessageId?: string;
  status: FishingPoliceQuestionAnswerStatus;
};

export type FishingPoliceQuestionsTable =
  typeof fishingPoliceQuestions.$inferSelect;

export type FishingPoliceQuestionRow = FishingPoliceQuestionsTable;
export type NewFishingPoliceQuestionRow = Pick<
  FishingPoliceQuestionsTable,
  'message_id' | 'addressee' | 'question' | 'asked_at' | 'deadline_at'
> & {
  puzzle_type?: string | null;
};

export type StatesTable = typeof inventory.$inferSelect;

export type NewStateRow = {
  changedAt: string;
  validTill?: string | null;
  objectType: string;
  player?: string | null;
  state: string;
};

export type PlayerRow = typeof players.$inferSelect;
export type AuthClientRow = typeof authClients.$inferSelect;
export type ObservationRow = typeof observations.$inferSelect;
export type ObservationKind = (typeof observationKinds)[number];
export type CommandExecutionRow = typeof commandExecutions.$inferSelect;
export type DrillRunRow = typeof drillRuns.$inferSelect;
export type DrillKindValue = (typeof drillKinds)[number];
export type DrillRunStatusValue = (typeof drillRunStatuses)[number];
export type DrillPhaseValue = (typeof drillPhases)[number];
export type PlayerSettingsRow = typeof playerSettings.$inferSelect;
export type FishKindRow = typeof fishKinds.$inferSelect;
export type FishCatchRow = typeof fishCatches.$inferSelect;

export type GoodsTable = typeof goods.$inferSelect;

export type GoodsRow = GoodsTable;
export type NewGoodsRow = Pick<GoodsTable, 'internal_name' | 'quantity'> & {
  ownedBy: string;
  observedAt: string;
  price?: number | null;
};

export type GoodsCatalogTable = typeof goodsCatalog.$inferSelect;

export type GoodsCatalogRow = GoodsCatalogTable;

export type NewGoodsCatalogCandidateRow = Pick<
  typeof goodsCatalogCandidates.$inferInsert,
  | 'candidate_key'
  | 'icon'
  | 'external_name'
  | 'raw_segment'
  | 'note'
  | 'message_type'
  | 'first_seen_at'
  | 'first_seen_in'
  | 'last_seen_at'
>;
