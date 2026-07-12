CREATE TABLE IF NOT EXISTS `current_buffs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`buff_source` text NOT NULL,
	`buff_type` text NOT NULL,
	`buff_value` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `current_buffs_source_type_unique` ON `current_buffs` (`buff_source`,`buff_type`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `buff_history` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`spot_name` text NOT NULL,
	`buff_type` text NOT NULL,
	`buff_value` integer NOT NULL,
	`arrived_at` text NOT NULL,
	`ended_at` text
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `buff_history_arrived_at_idx` ON `buff_history` (`arrived_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `buff_history_ended_at_idx` ON `buff_history` (`ended_at`);
--> statement-breakpoint
INSERT OR IGNORE INTO `current_buffs` (`buff_source`, `buff_type`, `buff_value`) VALUES
	('location', 'rareness', 0),
	('location', 'cooldown', 0),
	('location', 'money', 25);
--> statement-breakpoint
INSERT INTO `buff_history` (`spot_name`, `buff_type`, `buff_value`, `arrived_at`, `ended_at`)
SELECT 'Затонулий корабель', 'money', 25, '2026-07-12T11:26:40.997Z', NULL
WHERE NOT EXISTS (
	SELECT 1 FROM `buff_history`
	WHERE `spot_name` = 'Затонулий корабель'
		AND `buff_type` = 'money'
		AND `arrived_at` = '2026-07-12T11:26:40.997Z'
);
