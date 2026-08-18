DROP VIEW IF EXISTS `buffs_projection`;
--> statement-breakpoint
CREATE TABLE `cooked_consumables_history_next` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`consumable_kind` text NOT NULL,
	`recipe_id` text NOT NULL,
	`buff_type` text NOT NULL,
	`buff_value` integer NOT NULL,
	`stack_index` integer DEFAULT 1 NOT NULL,
	`started_at` text NOT NULL,
	`expires_at` text NOT NULL,
	CONSTRAINT `cooked_consumables_history_kind_check`
		CHECK (`consumable_kind` IN ('meal', 'potion'))
);
--> statement-breakpoint
INSERT INTO `cooked_consumables_history_next`
	(`id`, `consumable_kind`, `recipe_id`, `buff_type`, `buff_value`,
	 `stack_index`, `started_at`, `expires_at`)
SELECT `id`, `consumable_kind`, `recipe_id`, `buff_type`, `buff_value`,
	`stack_index`, `started_at`,
	strftime('%Y-%m-%dT%H:%M:%fZ', `started_at`,
		'+' || CASE `recipe_id`
			WHEN 'carrot-soup' THEN 4
			WHEN 'mushroom-soup' THEN 4
			WHEN 'vegetable-salad' THEN 4
			WHEN 'spicy-snack' THEN 5
			WHEN 'pumpkin-pie' THEN 6
			WHEN 'luck-potion' THEN 5
			WHEN 'strength-potion' THEN 5
			WHEN 'speed-potion' THEN 5
			WHEN 'rare-elixir' THEN 8
			ELSE 0
		END || ' hours')
FROM `cooked_consumables_history`;
--> statement-breakpoint
DROP TABLE `cooked_consumables_history`;
--> statement-breakpoint
ALTER TABLE `cooked_consumables_history_next`
RENAME TO `cooked_consumables_history`;
--> statement-breakpoint
CREATE INDEX `cooked_consumables_history_expires_at_idx`
ON `cooked_consumables_history` (`expires_at`);
--> statement-breakpoint
CREATE INDEX `cooked_consumables_history_recipe_id_idx`
ON `cooked_consumables_history` (`recipe_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `cooked_consumables_history_application_effect_unique`
ON `cooked_consumables_history`
	(`recipe_id`, `buff_type`, `stack_index`, `started_at`);
--> statement-breakpoint
DELETE FROM `buffs_snapshot`
WHERE `buff_source` LIKE 'recipes:meal:%'
	OR `buff_source` LIKE 'recipes:potion:%';
--> statement-breakpoint
CREATE VIEW `buffs_projection` AS
SELECT
	`buff_source`,
	`buff_type`,
	`buff_operation`,
	`buff_value`,
	NULL AS `expires_at`
FROM `buffs_snapshot`
UNION ALL
SELECT
	'recipes:' || `consumable_kind` || ':' || `recipe_id` ||
		':application-' || `id` || ':stack-' || `stack_index` AS `buff_source`,
	`buff_type`,
	'percent' AS `buff_operation`,
	`buff_value`,
	`expires_at`
FROM `cooked_consumables_history`;
