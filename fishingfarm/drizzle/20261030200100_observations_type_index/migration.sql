-- The world reads the latest observation of a few types per player, about 20
-- times per player per step. With `type` outside the player index, each read
-- walked the player's rows newest first and loaded every row to test its type.
CREATE INDEX IF NOT EXISTS `observations_player_kind_type_occurred_idx`
ON `observations` (`player_id`, `kind`, `type`, `occurred_at`, `recorded_at`);
--> statement-breakpoint
-- Without statistics the planner keeps the older player index for these reads.
ANALYZE;
