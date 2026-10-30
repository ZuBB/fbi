-- Legacy automation is gone. Its unsent commands are cancelled; dispatcher
-- commands and fishing-police answers (emergency lane) stay. Dispatcher rows
-- are matched by occurrence ID because `execution_id` is added after
-- migrations run on a fresh database.
UPDATE `outgoing_commands`
SET `status` = 'cancelled', `updated_at` = CURRENT_TIMESTAMP
WHERE `status` = 'pending'
  AND `lane` <> 'emergency'
  AND (
    `origin_occurrence_id` IS NULL
    OR (
      `origin_occurrence_id` NOT LIKE 'execution:%'
      AND `origin_occurrence_id` NOT LIKE 'filler:execution:%'
    )
  );
--> statement-breakpoint
DROP TABLE IF EXISTS `scheduled_actions`;
--> statement-breakpoint
DROP TABLE IF EXISTS `timed_series_state`;
--> statement-breakpoint
DROP TABLE IF EXISTS `outgoing_messages`;
--> statement-breakpoint
DROP TABLE IF EXISTS `emergency_outgoing_messages`;
--> statement-breakpoint
DROP TABLE IF EXISTS `occupation_snapshots`;
--> statement-breakpoint
DELETE FROM `inventory`
WHERE `object_type` IN ('player-water-position', 'location-scout-candidate')
  OR `object_type` LIKE 'command-response:%';
