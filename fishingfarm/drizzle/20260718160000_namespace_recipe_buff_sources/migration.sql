UPDATE `current_buffs`
SET `buff_source` = CASE
		WHEN `buff_source` LIKE 'recipes:mushroom-soup:%'
			THEN 'recipes:meal:' || substr(`buff_source`, length('recipes:') + 1)
		WHEN `buff_source` = 'recipes:mushroom-soup'
			THEN 'recipes:meal:mushroom-soup'
		WHEN `buff_source` LIKE 'recipes:luck-potion:%'
			OR `buff_source` LIKE 'recipes:rare-elixir:%'
			THEN 'recipes:potion:' || substr(`buff_source`, length('recipes:') + 1)
		WHEN `buff_source` = 'recipes:luck-potion'
			OR `buff_source` = 'recipes:rare-elixir'
			THEN 'recipes:potion:' || substr(`buff_source`, length('recipes:') + 1)
		ELSE `buff_source`
	END
WHERE `buff_source` LIKE 'recipes:mushroom-soup%'
	OR `buff_source` LIKE 'recipes:luck-potion%'
	OR `buff_source` LIKE 'recipes:rare-elixir%';
