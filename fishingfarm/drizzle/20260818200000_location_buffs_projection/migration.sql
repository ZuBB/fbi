DROP VIEW IF EXISTS `buffs_projection`;
--> statement-breakpoint
DELETE FROM `buffs_snapshot` WHERE `buff_source` = 'location';
--> statement-breakpoint
CREATE VIEW `buffs_projection` AS
WITH `latest_location` AS (
	SELECT `buffs`, `started_at`, `status`
	FROM `scouted_spots_history`
	WHERE `status` IN ('active', 'expired', 'left')
	ORDER BY `started_at` DESC, `id` DESC
	LIMIT 1
)
SELECT
	`buff_source`,
	`buff_type`,
	`buff_operation`,
	`buff_value`,
	NULL AS `expires_at`
FROM `buffs_snapshot`
WHERE `buff_source` <> 'location'
UNION ALL
SELECT
	'recipes:' || `consumable_kind` || ':' || `recipe_id` ||
		':application-' || `id` || ':stack-' || `stack_index` AS `buff_source`,
	`buff_type`,
	'percent' AS `buff_operation`,
	`buff_value`,
	`expires_at`
FROM `cooked_consumables_history`
UNION ALL
SELECT
	'location' AS `buff_source`,
	json_extract(`location_buff`.`value`, '$.type') AS `buff_type`,
	'percent' AS `buff_operation`,
	CAST(json_extract(`location_buff`.`value`, '$.value') AS INTEGER)
		AS `buff_value`,
	strftime('%Y-%m-%dT%H:%M:%fZ', `latest_location`.`started_at`, '+2 hours')
		AS `expires_at`
FROM `latest_location`, json_each(`latest_location`.`buffs`) AS `location_buff`
WHERE `latest_location`.`status` = 'active'
	AND json_extract(`location_buff`.`value`, '$.type')
		IN ('rareness', 'cooldown', 'money')
	AND json_type(`location_buff`.`value`, '$.value') IN ('integer', 'real');
