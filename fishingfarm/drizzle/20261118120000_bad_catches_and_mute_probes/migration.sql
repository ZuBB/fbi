-- Bad catches (🎣💀) are tracked for every player. The ones that mute get
-- probe sends that test the mute, and Twitch's own timeout events are kept
-- beside them. The one bad-catch type splits into a mute penalty and a
-- cooldown penalty.
CREATE TABLE IF NOT EXISTS `bad_catches` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `message_id` text NOT NULL,
  `player_login` text NOT NULL,
  `player_id` text,
  `penalty` text NOT NULL,
  `variant` text NOT NULL,
  `mute_seconds` integer,
  `cooldown_multiplier` real,
  `text` text NOT NULL,
  `occurred_at` text NOT NULL,
  `created_at` text NOT NULL,
  CONSTRAINT `bad_catches_penalty_check` CHECK (`penalty` IN ('mute', 'cooldown', 'unknown'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `bad_catches_message_id_unique` ON `bad_catches` (`message_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `bad_catches_player_occurred_idx` ON `bad_catches` (`player_login`, `occurred_at`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `mute_probes` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `bad_catch_id` integer NOT NULL REFERENCES `bad_catches`(`id`),
  `player_id` text NOT NULL,
  `stage` text NOT NULL,
  `outgoing_command_id` integer NOT NULL,
  `scheduled_at` text NOT NULL,
  `expires_at` text NOT NULL,
  `outcome` text DEFAULT 'pending' NOT NULL,
  `attempted_at` text,
  `remaining_seconds` integer,
  `measured_mute_seconds` real,
  `twitch_message` text,
  `resolved_at` text,
  `created_at` text NOT NULL,
  CONSTRAINT `mute_probes_stage_check` CHECK (`stage` IN ('start', 'end')),
  CONSTRAINT `mute_probes_outcome_check` CHECK (`outcome` IN ('pending', 'muted', 'not-muted', 'unknown', 'not-sent', 'error'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `mute_probes_bad_catch_stage_unique` ON `mute_probes` (`bad_catch_id`, `stage`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `mute_probes_outcome_idx` ON `mute_probes` (`outcome`, `scheduled_at`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `twitch_timeouts` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `target_login` text NOT NULL,
  `target_user_id` text,
  `player_id` text,
  `kind` text NOT NULL,
  `duration_seconds` integer,
  `occurred_at` text NOT NULL,
  `observed_by_player_id` text NOT NULL,
  `recorded_at` text NOT NULL,
  CONSTRAINT `twitch_timeouts_kind_check` CHECK (`kind` IN ('timeout', 'ban'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `twitch_timeouts_target_occurred_unique` ON `twitch_timeouts` (`target_login`, `occurred_at`);
--> statement-breakpoint
UPDATE `observations`
SET `type` = 'fishing-cooldown-penalty'
WHERE `type` = 'fishing-sadness'
  AND (`text` LIKE '%кулдаун%' OR `text` LIKE '%Кулдаун%');
--> statement-breakpoint
UPDATE `observations`
SET `type` = 'fishing-mute-penalty'
WHERE `type` = 'fishing-sadness';
--> statement-breakpoint
UPDATE OR IGNORE `scheduler_pauses`
SET `reason` = 'fishing-mute-penalty' || substr(`reason`, length('fishing-sadness') + 1)
WHERE `reason` LIKE 'fishing-sadness%';
--> statement-breakpoint
INSERT OR IGNORE INTO `bad_catches` (
  `message_id`, `player_login`, `player_id`, `penalty`, `variant`,
  `mute_seconds`, `cooldown_multiplier`, `text`, `occurred_at`, `created_at`
)
SELECT
  `message_id`,
  substr(`player_id`, 2),
  `player_id`,
  CASE
    WHEN `type` = 'fishing-cooldown-penalty' THEN 'cooldown'
    WHEN json_valid(`meaning`) AND json_extract(`meaning`, '$.durationMinutes') > 0 THEN 'mute'
    ELSE 'unknown'
  END,
  CASE
    WHEN `text` LIKE '%склянку%' THEN 'spirit'
    WHEN `text` LIKE '%медузу%' THEN 'jellyfish'
    WHEN `text` LIKE '%скриню%' THEN 'chest'
    WHEN `text` LIKE '%рука водяника%' THEN 'water-hand'
    WHEN `text` LIKE '%їжака%' THEN 'urchin'
    WHEN `text` LIKE '%водорість%' THEN 'toxic-algae'
    WHEN `text` LIKE '%якір%' THEN 'anchor'
    WHEN `text` LIKE '%русалку%' THEN 'mermaid'
    WHEN `text` LIKE '%телефон%' THEN 'phone'
    ELSE 'unknown'
  END,
  CASE
    WHEN `type` = 'fishing-mute-penalty' AND json_valid(`meaning`) AND json_extract(`meaning`, '$.durationMinutes') > 0
      THEN CAST(round(json_extract(`meaning`, '$.durationMinutes') * 60) AS integer)
  END,
  CASE WHEN `type` = 'fishing-cooldown-penalty' AND `text` LIKE '%x2%' THEN 2.0 END,
  `text`,
  `occurred_at`,
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM `observations`
WHERE `kind` = 'game'
  AND `type` IN ('fishing-mute-penalty', 'fishing-cooldown-penalty')
  AND `player_id` IS NOT NULL;
