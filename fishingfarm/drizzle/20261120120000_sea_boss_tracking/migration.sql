-- Sea bosses (not the guild raid's golem): each appearance with its HP, how
-- long it says it stays, how long it lived and how it ended. Hits of a fight
-- still going on wait in sea_boss_hits; when the boss ends they are summed
-- per player into sea_boss_hits_stats and deleted. `bun run
-- sea-bosses:backfill` fills them from the observations still kept.
CREATE TABLE IF NOT EXISTS `sea_bosses` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `message_id` text NOT NULL,
  `kind` text NOT NULL,
  `hp` integer,
  `appeared_at` text NOT NULL,
  `stated_seconds` integer,
  `lived_seconds` integer,
  `outcome` text DEFAULT 'active' NOT NULL,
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
  `player` text NOT NULL,
  `damage` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `sea_boss_hits_message_id_unique` ON `sea_boss_hits` (`message_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `sea_boss_hits_boss_idx` ON `sea_boss_hits` (`sea_boss_id`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `sea_boss_hits_stats` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `sea_boss_id` integer NOT NULL REFERENCES `sea_bosses`(`id`),
  `player` text NOT NULL,
  `total_hits` integer NOT NULL,
  `total_damage` integer NOT NULL,
  `avg_damage` real NOT NULL,
  `min_damage` integer NOT NULL,
  `max_damage` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `sea_boss_hits_stats_boss_player_unique` ON `sea_boss_hits_stats` (`sea_boss_id`, `player`);
