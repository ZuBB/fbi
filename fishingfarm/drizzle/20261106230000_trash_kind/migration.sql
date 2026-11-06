-- The game's catch total counts trash too, so trash gets a kind of its own.
-- Repair code moves the trash already seen out of `generic_fish`.
INSERT OR IGNORE INTO `fish_kinds` (`name`, `created_at`, `updated_at`)
VALUES (
  'trash',
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
);
