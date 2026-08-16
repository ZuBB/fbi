CREATE TABLE IF NOT EXISTS `inventory` (
	`changed_at` text NOT NULL,
	`valid_till` text,
	`object_type` text NOT NULL,
	`player` text,
	`state` text NOT NULL
);
--> statement-breakpoint
INSERT OR REPLACE INTO `inventory`
	(`changed_at`, `valid_till`, `object_type`, `player`, `state`)
SELECT `changed_at`, `valid_till`, `object_type`, `player`, `state`
FROM `states`
WHERE `object_type` <> 'weather';
--> statement-breakpoint
DROP TABLE `states`;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `inventory_object_type_player_changed_at_idx`
ON `inventory` (`object_type`, `player`, `changed_at`);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `inventory_object_type_player_unique`
ON `inventory` (`object_type`, `player`)
WHERE `player` IS NOT NULL;
