-- A fish kind is the same for every player. Kind 1, `generic_fish`, holds the
-- catches no kind can be named for. Repair code then moves `fish_catches` onto
-- kind IDs, because that depends on the table's current shape.
CREATE TABLE IF NOT EXISTS `fish_kinds` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `name` text NOT NULL,
  `emoji` text,
  `aquarium_group` text,
  `rarity` text CHECK (`rarity` IS NULL OR `rarity` IN ('regular', 'rare', 'epic', 'legendary')),
  `created_at` text NOT NULL,
  `updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `fish_kinds_name_unique` ON `fish_kinds` (`name`);
--> statement-breakpoint
INSERT OR IGNORE INTO `fish_kinds` (`id`, `name`, `created_at`, `updated_at`)
SELECT 1, 'generic_fish', `at`, `at`
FROM (
  SELECT coalesce(min(`created_at`), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) AS `at`
  FROM `fish_catches`
);
