CREATE TABLE `current_buffs_new` (
	`buff_source` text NOT NULL,
	`buff_type` text NOT NULL,
	`buff_operation` text DEFAULT 'percent' NOT NULL,
	`buff_value` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY (`buff_source`, `buff_type`),
	CONSTRAINT `current_buffs_operation_check`
		CHECK (`buff_operation` IN ('percent', 'multiply'))
);
--> statement-breakpoint
INSERT INTO `current_buffs_new` (`buff_source`, `buff_type`, `buff_operation`, `buff_value`)
SELECT `buff_source`, `buff_type`, 'percent', `buff_value`
FROM `current_buffs`;
--> statement-breakpoint
DROP TABLE `current_buffs`;
--> statement-breakpoint
ALTER TABLE `current_buffs_new` RENAME TO `current_buffs`;
