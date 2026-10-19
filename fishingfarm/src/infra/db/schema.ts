import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  sqliteView,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

import type {
  BuffEffectType,
  BuffOperation,
} from '../../shared/protocol/current-buffs.js';

const DEFAULT_OUTGOING_PRIORITY = 5;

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

const outgoingMessageStatuses = [
  'pending',
  'sending',
  'sent',
  'failed',
  'delivery_unknown',
  'skipped',
  'rejected',
  'cancelled',
] as const;

const outgoingCommandStatuses = [
  ...outgoingMessageStatuses,
  'expired',
] as const;

const outgoingCommandLanes = [
  'emergency',
  'urgent',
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
  },
  (table) => [
    index('outgoing_commands_selection_idx').on(
      table.status,
      table.lane,
      table.available_at,
      table.priority,
      table.queue_position,
    ),
    uniqueIndex('outgoing_commands_occurrence_unique')
      .on(table.origin_occurrence_id)
      .where(sql`${table.origin_occurrence_id} IS NOT NULL`),
    uniqueIndex('outgoing_commands_legacy_id_unique')
      .on(table.legacy_id)
      .where(sql`${table.legacy_id} IS NOT NULL`),
  ],
);

export const scheduledActions = sqliteTable(
  'scheduled_actions',
  {
    id: text('id').primaryKey(),
    channel: text('channel').notNull(),
    message: text('message').notNull(),
    skip_command_sending: integer('skip_command_sending').notNull().default(0),
    schedule_type: text('schedule_type', {
      enum: ['once', 'series'],
    }).notNull(),
    next_run_at: text('next_run_at').notNull(),
    every_seconds: integer('every_seconds'),
    end_at: text('end_at'),
    target_lane: text('target_lane', { enum: ['timed'] })
      .notNull()
      .default('timed'),
    missed_policy: text('missed_policy', { enum: ['enqueue', 'omit-stale'] })
      .notNull()
      .default('omit-stale'),
    required_position: text('required_position', { enum: ['shore', 'water'] }),
    status: text('status', { enum: ['active', 'cancelled', 'completed'] })
      .notNull()
      .default('active'),
    created_at: text('created_at')
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
    updated_at: text('updated_at')
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    index('scheduled_actions_due_idx').on(table.status, table.next_run_at),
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

export const schedulerPauses = sqliteTable('scheduler_pauses', {
  reason: text('reason').primaryKey(),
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

export const outgoingMessages = sqliteTable(
  'outgoing_messages',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    channel: text('channel').notNull(),
    message: text('message').notNull(),
    skip_command_sending: integer('skip_command_sending').notNull().default(0),
    backend: text('backend', { enum: ['urgent', 'ordinal'] })
      .notNull()
      .default('ordinal'),
    priority: integer('priority').notNull().default(DEFAULT_OUTGOING_PRIORITY),
    queue_position: integer('queue_position').notNull().default(0),
    origin_occurrence_id: text('origin_occurrence_id'),
    origin_series_id: text('origin_series_id'),
    status: text('status', { enum: outgoingMessageStatuses })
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
  },
  (table) => [
    index('outgoing_messages_status_id_idx').on(table.status, table.id),
    index('outgoing_messages_scheduler_idx').on(
      table.status,
      table.backend,
      table.priority,
      table.queue_position,
    ),
  ],
);

export const emergencyOutgoingMessages = sqliteTable(
  'emergency_outgoing_messages',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    channel: text('channel').notNull(),
    message: text('message').notNull(),
    skip_command_sending: integer('skip_command_sending').notNull().default(0),
    status: text('status', { enum: outgoingMessageStatuses })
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
  },
  (table) => [
    index('emergency_outgoing_messages_status_id_idx').on(
      table.status,
      table.id,
    ),
  ],
);

export const messageSchedulerState = sqliteTable('message_scheduler_state', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updated_at: text('updated_at')
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
});

export const timedSeriesState = sqliteTable('timed_series_state', {
  series_id: text('series_id').primaryKey(),
  last_processed_at: text('last_processed_at'),
  cancelled_at: text('cancelled_at'),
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

export const occupationSnapshots = sqliteTable(
  'occupation_snapshots',
  {
    player: text('player').notNull(),
    type: text('type').$type<'primary' | 'secondary'>().notNull(),
    occupation_name: text('occupation_name')
      .$type<'sailing' | 'digging' | 'gathering'>()
      .notNull(),
    started_at: text('started_at'),
    finishing_at: text('finishing_at'),
  },
  (table) => [
    primaryKey({ columns: [table.player, table.type] }),
    check(
      'occupation_snapshots_type_check',
      sql`${table.type} IN ('primary', 'secondary')`,
    ),
    check(
      'occupation_snapshots_name_check',
      sql`${table.occupation_name} IN ('sailing', 'digging', 'gathering')`,
    ),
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

export const currentBuffs = sqliteTable(
  'buffs_snapshot',
  {
    buff_source: text('buff_source').notNull(),
    buff_type: text('buff_type').notNull(),
    buff_operation: text('buff_operation')
      .$type<BuffOperation>()
      .notNull()
      .default('percent'),
    buff_value: integer('buff_value').notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.buff_source, table.buff_type] }),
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
  buff_source: text('buff_source').notNull(),
  buff_type: text('buff_type').$type<BuffEffectType>().notNull(),
  buff_operation: text('buff_operation').$type<BuffOperation>().notNull(),
  buff_value: integer('buff_value').notNull(),
  expires_at: text('expires_at'),
}).as(sql`
  WITH latest_location AS (
    SELECT buffs, started_at, status
    FROM scouted_spots_history
    WHERE status IN ('active', 'expired', 'left')
    ORDER BY started_at DESC, id DESC
    LIMIT 1
  ),
  latest_weather AS (
    SELECT interval, details
    FROM weather_history
    ORDER BY interval DESC
    LIMIT 1
  )
  SELECT
    buff_source,
    buff_type,
    buff_operation,
    buff_value,
    NULL AS expires_at
  FROM buffs_snapshot
  WHERE buff_source NOT IN ('location', 'weather')
  UNION ALL
  SELECT
    'recipes:' || consumable_kind || ':' || recipe_id ||
      ':application-' || id || ':stack-' || stack_index AS buff_source,
    buff_type,
    'percent' AS buff_operation,
    buff_value,
    expires_at
  FROM cooked_consumables_history
  UNION ALL
  SELECT
    'location' AS buff_source,
    json_extract(location_buff.value, '$.type') AS buff_type,
    'percent' AS buff_operation,
    CAST(json_extract(location_buff.value, '$.value') AS INTEGER) AS buff_value,
    strftime(
      '%Y-%m-%dT%H:%M:%fZ',
      latest_location.started_at,
      '+2 hours'
    ) AS expires_at
  FROM latest_location, json_each(latest_location.buffs) AS location_buff
  WHERE latest_location.status = 'active'
    AND json_extract(location_buff.value, '$.type')
      IN ('rareness', 'cooldown', 'money')
    AND json_type(location_buff.value, '$.value') IN ('integer', 'real')
  UNION ALL
  SELECT
    'weather' AS buff_source,
    weather_buff.key AS buff_type,
    'percent' AS buff_operation,
    CAST(weather_buff.value AS INTEGER) AS buff_value,
    strftime(
      '%Y-%m-%dT%H:%M:%fZ',
      latest_weather.interval,
      '+1 hour'
    ) AS expires_at
  FROM latest_weather,
    json_each(
      CASE WHEN json_valid(latest_weather.details)
        THEN latest_weather.details ELSE '{}' END,
      '$.buffs'
    ) AS weather_buff
  WHERE weather_buff.key IN ('chance-to-catch', 'rareness', 'curse')
    AND weather_buff.type IN ('integer', 'real')
`);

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

export const players = sqliteTable(
  'players',
  {
    id: text('id').primaryKey(),
    twitch_login: text('twitch_login').notNull(),
    created_at: text('created_at')
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    uniqueIndex('players_twitch_login_unique').on(table.twitch_login),
  ],
);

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

export type CurrentBuffRow = typeof currentBuffs.$inferSelect;
export type ScoutedSpotHistoryRow = typeof scoutedSpotsHistory.$inferSelect;
export type CookedConsumableHistoryRow =
  typeof cookedConsumablesHistory.$inferSelect;

export type AuthCredentialsTable = typeof authCredentials.$inferSelect;

export type AuthCredentialRow = AuthCredentialsTable;
export type UpsertAuthCredentialRow = Omit<
  AuthCredentialsTable,
  'id' | 'created_at' | 'updated_at'
>;

export type OutgoingMessageStatus = (typeof outgoingMessageStatuses)[number];
export type OutgoingCommandStatus = (typeof outgoingCommandStatuses)[number];
export type OutgoingCommandLane = (typeof outgoingCommandLanes)[number];
export type OutgoingCommandRow = typeof outgoingCommands.$inferSelect;
export type ScheduledActionRow = typeof scheduledActions.$inferSelect;

export type OutgoingMessagesTable = typeof outgoingMessages.$inferSelect;
export type EmergencyOutgoingMessagesTable =
  typeof emergencyOutgoingMessages.$inferSelect;

export type OutgoingMessageRow = OutgoingMessagesTable;
export type NewOutgoingMessageRow = Pick<
  OutgoingMessagesTable,
  'channel' | 'message'
> & {
  skipCommandSending?: boolean;
};

export type FishingPoliceQuestionStatus =
  (typeof fishingPoliceQuestionStatuses)[number];
export type FishingPoliceQuestionAnswerStatus =
  | 'computed'
  | 'queued'
  | 'sent'
  | 'rejected';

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
export type OccupationSnapshotRow = typeof occupationSnapshots.$inferSelect;
export type OccupationType = OccupationSnapshotRow['type'];
export type OccupationName = OccupationSnapshotRow['occupation_name'];

export type NewStateRow = {
  changedAt: string;
  validTill?: string | null;
  objectType: string;
  player?: string | null;
  state: string;
};

export type PlayerRow = typeof players.$inferSelect;
export type ObservationRow = typeof observations.$inferSelect;
export type ObservationKind = (typeof observationKinds)[number];
export type CommandExecutionRow = typeof commandExecutions.$inferSelect;
export type DrillRunRow = typeof drillRuns.$inferSelect;
export type DrillKindValue = (typeof drillKinds)[number];
export type DrillRunStatusValue = (typeof drillRunStatuses)[number];
export type DrillPhaseValue = (typeof drillPhases)[number];
export type PlayerSettingsRow = typeof playerSettings.$inferSelect;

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
