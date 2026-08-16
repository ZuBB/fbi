DROP INDEX IF EXISTS `buff_history_arrived_at_idx`;
--> statement-breakpoint
DROP INDEX IF EXISTS `buff_history_ended_at_idx`;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `scouted_spots_history` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`spot_name` text NOT NULL,
	`buff_type` text NOT NULL,
	`buff_value` integer NOT NULL,
	`arrived_at` text NOT NULL,
	`ended_at` text
);
--> statement-breakpoint
INSERT OR IGNORE INTO `scouted_spots_history`
	(`id`, `spot_name`, `buff_type`, `buff_value`, `arrived_at`, `ended_at`)
SELECT `id`, `spot_name`, `buff_type`, `buff_value`, `arrived_at`, `ended_at`
FROM `buff_history`;
--> statement-breakpoint
DROP TABLE `buff_history`;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `scouted_spots_history_arrived_at_idx`
ON `scouted_spots_history` (`arrived_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `scouted_spots_history_ended_at_idx`
ON `scouted_spots_history` (`ended_at`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `cooked_consumables_history` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`consumable_kind` text NOT NULL,
	`recipe_id` text NOT NULL,
	`buff_type` text NOT NULL,
	`buff_value` integer NOT NULL,
	`stack_index` integer DEFAULT 1 NOT NULL,
	`applied_at` text NOT NULL,
	`expires_at` text NOT NULL,
	CONSTRAINT `cooked_consumables_history_kind_check`
		CHECK (`consumable_kind` IN ('meal', 'potion'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `cooked_consumables_history_applied_at_idx`
ON `cooked_consumables_history` (`applied_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `cooked_consumables_history_expires_at_idx`
ON `cooked_consumables_history` (`expires_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `cooked_consumables_history_recipe_id_idx`
ON `cooked_consumables_history` (`recipe_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `cooked_consumables_history_application_effect_unique`
ON `cooked_consumables_history` (`recipe_id`, `buff_type`, `stack_index`, `applied_at`);
