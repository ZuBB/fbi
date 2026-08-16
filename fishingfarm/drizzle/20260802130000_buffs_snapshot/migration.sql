CREATE TABLE IF NOT EXISTS `buffs_snapshot` (
	`buff_source` text NOT NULL,
	`buff_type` text NOT NULL,
	`buff_operation` text DEFAULT 'percent' NOT NULL,
	`buff_value` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY (`buff_source`, `buff_type`),
	CONSTRAINT `buffs_snapshot_operation_check`
		CHECK (`buff_operation` IN ('percent', 'multiply'))
);
--> statement-breakpoint
INSERT OR REPLACE INTO `buffs_snapshot`
	(`buff_source`, `buff_type`, `buff_operation`, `buff_value`)
SELECT `buff_source`, `buff_type`, `buff_operation`, `buff_value`
FROM `current_buffs`;
--> statement-breakpoint
DROP TABLE `current_buffs`;
