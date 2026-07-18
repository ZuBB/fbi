UPDATE OR REPLACE `current_buffs`
SET `buff_type` = 'chance-to-catch'
WHERE `buff_type` = 'catch';
--> statement-breakpoint
UPDATE `buff_history`
SET `buff_type` = 'chance-to-catch'
WHERE `buff_type` = 'catch';
--> statement-breakpoint
UPDATE `weather_buff_stats`
SET `buff_type` = 'chance-to-catch'
WHERE `buff_type` = 'catch';
--> statement-breakpoint
INSERT OR REPLACE INTO `current_buffs` (`buff_source`, `buff_type`, `buff_value`)
SELECT `buff_source`, 'gathering-yield', `buff_value`
FROM `current_buffs`
WHERE `buff_source` = 'equipment:amulet'
	AND `buff_type` = 'resource-speed';
--> statement-breakpoint
INSERT OR REPLACE INTO `current_buffs` (`buff_source`, `buff_type`, `buff_value`)
SELECT `buff_source`, 'mining-yield', `buff_value`
FROM `current_buffs`
WHERE `buff_source` = 'equipment:amulet'
	AND `buff_type` = 'resource-speed';
--> statement-breakpoint
DELETE FROM `current_buffs`
WHERE `buff_source` = 'equipment:amulet'
	AND `buff_type` = 'resource-speed';
