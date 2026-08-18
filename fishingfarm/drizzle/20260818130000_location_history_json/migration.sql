CREATE TABLE `scouted_spots_history_next` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`spot_name` text NOT NULL,
	`buffs` text NOT NULL,
	`started_at` text NOT NULL,
	`status` text DEFAULT 'scouted' NOT NULL,
	CONSTRAINT `scouted_spots_history_status_check`
		CHECK (`status` IN ('scouted', 'ignored', 'active', 'expired', 'left')),
	CONSTRAINT `scouted_spots_history_buffs_json_check`
		CHECK (json_valid(`buffs`))
);
--> statement-breakpoint
INSERT INTO `scouted_spots_history_next`
	(`id`, `spot_name`, `buffs`, `started_at`, `status`)
SELECT min(`id`), `spot_name`,
	json_group_array(json_object('type', `buff_type`, 'value', `buff_value`)),
	`started_at`, `status`
FROM (
	SELECT * FROM `scouted_spots_history` ORDER BY `id`
)
GROUP BY `spot_name`, `started_at`, `status`;
--> statement-breakpoint
DROP TABLE `scouted_spots_history`;
--> statement-breakpoint
ALTER TABLE `scouted_spots_history_next`
RENAME TO `scouted_spots_history`;
--> statement-breakpoint
CREATE INDEX `scouted_spots_history_status_started_at_idx`
ON `scouted_spots_history` (`status`, `started_at`);
