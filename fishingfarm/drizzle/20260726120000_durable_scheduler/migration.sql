CREATE TABLE IF NOT EXISTS `outgoing_commands` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `legacy_id` text,
  `channel` text NOT NULL,
  `message` text NOT NULL,
  `skip_command_sending` integer DEFAULT 0 NOT NULL,
  `lane` text DEFAULT 'ordinal' NOT NULL,
  `priority` integer DEFAULT 5 NOT NULL,
  `queue_position` integer DEFAULT 0 NOT NULL,
  `available_at` text,
  `origin_occurrence_id` text,
  `origin_series_id` text,
  `status` text DEFAULT 'pending' NOT NULL,
  `attempt_count` integer DEFAULT 0 NOT NULL,
  `last_error` text,
  `rejection_reason` text,
  `next_attempt_at` text,
  `last_attempt_at` text,
  `created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
  `updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
  `sent_at` text,
  `bot_processed_at` text
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `outgoing_commands_selection_idx`
ON `outgoing_commands` (`status`, `lane`, `available_at`, `priority`, `queue_position`);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `outgoing_commands_occurrence_unique`
ON `outgoing_commands` (`origin_occurrence_id`)
WHERE `origin_occurrence_id` IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `outgoing_commands_legacy_id_unique`
ON `outgoing_commands` (`legacy_id`)
WHERE `legacy_id` IS NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `scheduled_actions` (
  `id` text PRIMARY KEY NOT NULL,
  `channel` text NOT NULL,
  `message` text NOT NULL,
  `skip_command_sending` integer DEFAULT 0 NOT NULL,
  `schedule_type` text NOT NULL,
  `next_run_at` text NOT NULL,
  `every_seconds` integer,
  `end_at` text,
  `target_lane` text DEFAULT 'timed' NOT NULL,
  `missed_policy` text DEFAULT 'omit-stale' NOT NULL,
  `status` text DEFAULT 'active' NOT NULL,
  `created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
  `updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `scheduled_actions_due_idx`
ON `scheduled_actions` (`status`, `next_run_at`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `delivery_attempts` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `outgoing_command_id` integer NOT NULL,
  `attempt_number` integer NOT NULL,
  `outcome` text NOT NULL,
  `error` text,
  `occurred_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `delivery_attempts_command_idx`
ON `delivery_attempts` (`outgoing_command_id`, `attempt_number`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `scheduler_pauses` (
  `reason` text PRIMARY KEY NOT NULL,
  `until` text,
  `created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
  `updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
