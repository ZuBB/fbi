-- Sea bosses (not the guild raid's golem) are tracked from their announcement
-- to their end, with every hit reply, and one stream frame the overlay takes
-- shortly after each appears. `bun run sea-bosses:backfill` fills them from
-- the observations still kept.
CREATE TABLE IF NOT EXISTS `sea_bosses` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `message_id` text NOT NULL,
  `name` text NOT NULL,
  `marker` text,
  `announced_hp` integer,
  `announced_minutes` integer,
  `appeared_at` text NOT NULL,
  `observed_hp` integer,
  `outcome` text DEFAULT 'active' NOT NULL,
  `ended_at` text,
  `end_message_id` text,
  `end_text` text,
  `participants` integer,
  `reward_each` integer,
  `top_attackers` text,
  `damage_percent` integer,
  `rewarded_fighters` integer,
  `min_hits_for_reward` integer,
  `penalized_idlers` integer,
  `idler_penalty` integer,
  `created_at` text NOT NULL,
  `updated_at` text NOT NULL,
  CONSTRAINT `sea_bosses_outcome_check` CHECK (`outcome` IN ('active', 'defeated', 'fled', 'unknown'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `sea_bosses_message_id_unique` ON `sea_bosses` (`message_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `sea_bosses_appeared_idx` ON `sea_bosses` (`appeared_at`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `sea_boss_hits` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `sea_boss_id` integer NOT NULL REFERENCES `sea_bosses`(`id`),
  `message_id` text NOT NULL,
  `player_login` text NOT NULL,
  `player_id` text,
  `marker` text,
  `damage` integer NOT NULL,
  `hp_left` integer NOT NULL,
  `hp_max` integer NOT NULL,
  `occurred_at` text NOT NULL,
  `created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `sea_boss_hits_message_id_unique` ON `sea_boss_hits` (`message_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `sea_boss_hits_boss_occurred_idx` ON `sea_boss_hits` (`sea_boss_id`, `occurred_at`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `sea_boss_screenshots` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `sea_boss_id` integer NOT NULL REFERENCES `sea_bosses`(`id`),
  `request_id` text NOT NULL,
  `delay_seconds` integer NOT NULL,
  `status` text DEFAULT 'requested' NOT NULL,
  `requested_at` text NOT NULL,
  `overlays` integer NOT NULL,
  `captured_at` text,
  `file_path` text,
  `width` integer,
  `height` integer,
  `error` text,
  `details` text,
  `resolved_at` text,
  `created_at` text NOT NULL,
  CONSTRAINT `sea_boss_screenshots_status_check` CHECK (`status` IN ('requested', 'captured', 'failed', 'no-overlay', 'expired'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `sea_boss_screenshots_boss_unique` ON `sea_boss_screenshots` (`sea_boss_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `sea_boss_screenshots_request_unique` ON `sea_boss_screenshots` (`request_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `sea_boss_screenshots_status_idx` ON `sea_boss_screenshots` (`status`, `requested_at`);
