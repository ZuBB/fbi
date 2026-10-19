CREATE TABLE IF NOT EXISTS `players` (
	`id` text PRIMARY KEY NOT NULL,
	`twitch_login` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `players_twitch_login_unique`
ON `players` (`twitch_login`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `observations` (
	`message_id` text PRIMARY KEY NOT NULL,
	`player_id` text,
	`kind` text NOT NULL,
	`type` text,
	`text` text NOT NULL,
	`meaning` text,
	`occurred_at` text NOT NULL,
	`recorded_at` text NOT NULL,
	CONSTRAINT `observations_kind_check` CHECK (`kind` IN ('game', 'player'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `observations_player_kind_occurred_idx`
ON `observations` (`player_id`, `kind`, `occurred_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `observations_type_occurred_idx`
ON `observations` (`type`, `occurred_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `observations_recorded_idx`
ON `observations` (`recorded_at`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `command_executions` (
	`id` text PRIMARY KEY NOT NULL,
	`player_id` text NOT NULL,
	`run_id` text,
	`command_id` text NOT NULL,
	`request` text NOT NULL,
	`outgoing_id` integer NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`result` text,
	`timeout_ms` integer NOT NULL,
	`paused_ms` integer DEFAULT 0 NOT NULL,
	`last_tick_at` text,
	`delivered` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	`settled_at` text,
	CONSTRAINT `command_executions_status_check`
		CHECK (`status` IN ('pending', 'settled'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `command_executions_player_pending_unique`
ON `command_executions` (`player_id`) WHERE `status` = 'pending';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `command_executions_run_idx`
ON `command_executions` (`run_id`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `drill_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`player_id` text NOT NULL,
	`drill_id` text NOT NULL,
	`kind` text NOT NULL,
	`status` text NOT NULL,
	`phase` text NOT NULL,
	`cursor` integer DEFAULT 0 NOT NULL,
	`memory` text NOT NULL,
	`memory_version` integer DEFAULT 1 NOT NULL,
	`limits` text,
	`last_step` text,
	`reason` text,
	`retry_at` text,
	`boot_id` text,
	`created_at` text NOT NULL,
	`started_at` text,
	`updated_at` text NOT NULL,
	`ended_at` text,
	CONSTRAINT `drill_runs_kind_check`
		CHECK (`kind` IN ('startup', 'blocking', 'nonblocking')),
	CONSTRAINT `drill_runs_status_check`
		CHECK (`status` IN ('queued', 'starting', 'running', 'stopping',
			'stopped', 'completed', 'failed')),
	CONSTRAINT `drill_runs_phase_check`
		CHECK (`phase` IN ('pre-loop', 'loop', 'stop'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `drill_runs_player_blocking_active_unique`
ON `drill_runs` (`player_id`)
WHERE `kind` = 'blocking' AND `status` IN ('starting', 'running', 'stopping');
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `drill_runs_player_blocking_queued_unique`
ON `drill_runs` (`player_id`)
WHERE `kind` = 'blocking' AND `status` = 'queued';
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `drill_runs_player_drill_active_unique`
ON `drill_runs` (`player_id`, `drill_id`)
WHERE `status` IN ('queued', 'starting', 'running', 'stopping');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `drill_runs_player_status_idx`
ON `drill_runs` (`player_id`, `status`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `player_settings` (
	`player_id` text PRIMARY KEY NOT NULL,
	`fallback_drill_id` text,
	`adopted_at` text,
	`background_defaults_applied` integer DEFAULT 0 NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `control_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`payload_hash` text NOT NULL,
	`result` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
-- Outbox ownership columns (`player_id`, `execution_id`, `expires_at`) are added
-- idempotently by repairMessageSchedulerSchema, so ledger replays stay safe.
SELECT 1;
