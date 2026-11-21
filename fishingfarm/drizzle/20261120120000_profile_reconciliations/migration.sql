-- Every profile reply of our players is kept beside the profile the world
-- estimated just before it, so XP the chat never names shows up as a gap.
CREATE TABLE IF NOT EXISTS `profile_reconciliations` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `message_id` text NOT NULL,
  `player_id` text NOT NULL,
  `replied_at` text NOT NULL,
  `previous_message_id` text NOT NULL,
  `previous_replied_at` text NOT NULL,
  `estimated_level` integer NOT NULL,
  `estimated_prestige_level` integer NOT NULL,
  `estimated_extended_prestige_level` integer NOT NULL,
  `estimated_xp` integer,
  `level` integer NOT NULL,
  `prestige_level` integer NOT NULL,
  `extended_prestige_level` integer NOT NULL,
  `xp` integer,
  `xp_gap` integer,
  `shown_xp` integer NOT NULL,
  `xp_book_active` integer NOT NULL,
  `events` text NOT NULL,
  `created_at` text NOT NULL,
  `suspects` text DEFAULT '[]' NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `profile_reconciliations_message_id_unique` ON `profile_reconciliations` (`message_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `profile_reconciliations_player_replied_idx` ON `profile_reconciliations` (`player_id`, `replied_at`);
