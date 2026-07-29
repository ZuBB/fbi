UPDATE `outgoing_commands`
SET `origin_series_id` = 'continuous-fishing'
WHERE `origin_series_id` = 'temporary-repeat-fishing-until-morning';
--> statement-breakpoint

UPDATE `scheduled_actions`
SET `id` = 'continuous-fishing'
WHERE `id` = 'temporary-repeat-fishing-until-morning'
  AND NOT EXISTS (
    SELECT 1 FROM `scheduled_actions` WHERE `id` = 'continuous-fishing'
  );
--> statement-breakpoint

DELETE FROM `scheduled_actions`
WHERE `id` = 'temporary-repeat-fishing-until-morning';
--> statement-breakpoint

UPDATE `outgoing_commands`
SET `origin_series_id` = 'continuous-scout'
WHERE `origin_series_id` = 'repeat-exploration-until-morning';
--> statement-breakpoint

UPDATE `scheduled_actions`
SET `id` = 'continuous-scout'
WHERE `id` = 'repeat-exploration-until-morning'
  AND NOT EXISTS (
    SELECT 1 FROM `scheduled_actions` WHERE `id` = 'continuous-scout'
  );
--> statement-breakpoint

DELETE FROM `scheduled_actions`
WHERE `id` = 'repeat-exploration-until-morning';
