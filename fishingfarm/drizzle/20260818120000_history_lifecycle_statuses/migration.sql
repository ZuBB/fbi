CREATE TABLE `cooked_consumables_history_next` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`consumable_kind` text NOT NULL,
	`recipe_id` text NOT NULL,
	`buff_type` text NOT NULL,
	`buff_value` integer NOT NULL,
	`stack_index` integer DEFAULT 1 NOT NULL,
	`started_at` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	CONSTRAINT `cooked_consumables_history_kind_check`
		CHECK (`consumable_kind` IN ('meal', 'potion')),
	CONSTRAINT `cooked_consumables_history_status_check`
		CHECK (`status` IN ('active', 'expired'))
);
--> statement-breakpoint
INSERT INTO `cooked_consumables_history_next`
	(`id`, `consumable_kind`, `recipe_id`, `buff_type`, `buff_value`,
	 `stack_index`, `started_at`, `status`)
SELECT `id`, `consumable_kind`, `recipe_id`, `buff_type`, `buff_value`,
	`stack_index`, `applied_at`,
	CASE
		WHEN unixepoch(`expires_at`) > unixepoch('now') THEN 'active'
		ELSE 'expired'
	END
FROM `cooked_consumables_history`;
--> statement-breakpoint
DROP TABLE `cooked_consumables_history`;
--> statement-breakpoint
ALTER TABLE `cooked_consumables_history_next`
RENAME TO `cooked_consumables_history`;
--> statement-breakpoint
CREATE INDEX `cooked_consumables_history_status_started_at_idx`
ON `cooked_consumables_history` (`status`, `started_at`);
--> statement-breakpoint
CREATE INDEX `cooked_consumables_history_recipe_id_idx`
ON `cooked_consumables_history` (`recipe_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `cooked_consumables_history_application_effect_unique`
ON `cooked_consumables_history`
	(`recipe_id`, `buff_type`, `stack_index`, `started_at`);
--> statement-breakpoint
CREATE TABLE `scouted_spots_history_next` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`spot_name` text NOT NULL,
	`buff_type` text NOT NULL,
	`buff_value` integer NOT NULL,
	`started_at` text NOT NULL,
	`status` text DEFAULT 'scouted' NOT NULL,
	CONSTRAINT `scouted_spots_history_status_check`
		CHECK (`status` IN ('scouted', 'ignored', 'active', 'expired', 'left'))
);
--> statement-breakpoint
INSERT INTO `scouted_spots_history_next`
	(`id`, `spot_name`, `buff_type`, `buff_value`, `started_at`, `status`)
SELECT `id`, `spot_name`, `buff_type`, `buff_value`, `arrived_at`,
	CASE
		WHEN `ended_at` IS NULL
			AND unixepoch(`arrived_at`) + 7200 > unixepoch('now') THEN 'active'
		WHEN `ended_at` IS NULL THEN 'expired'
		WHEN unixepoch(`ended_at`) = unixepoch(`arrived_at`) + 7200
			THEN 'expired'
		ELSE 'left'
	END
FROM `scouted_spots_history`;
--> statement-breakpoint
DROP TABLE `scouted_spots_history`;
--> statement-breakpoint
ALTER TABLE `scouted_spots_history_next`
RENAME TO `scouted_spots_history`;
--> statement-breakpoint
CREATE INDEX `scouted_spots_history_status_started_at_idx`
ON `scouted_spots_history` (`status`, `started_at`);
