UPDATE OR REPLACE `current_buffs`
SET `buff_source` = CASE
		WHEN `buff_source` LIKE 'player-summary:consumable:%'
			THEN 'recipes:' || substr(`buff_source`, length('player-summary:consumable:') + 1)
		WHEN `buff_source` = 'player-summary:rod' THEN 'equipment:rod'
		WHEN `buff_source` = 'player-summary:prestige' THEN 'profile:prestige'
		ELSE substr(`buff_source`, length('player-summary:') + 1)
	END
WHERE `buff_source` LIKE 'player-summary:%';
