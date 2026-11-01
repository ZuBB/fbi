-- Fish caught per player and kind. Rows with `notes` are estimates seeded once
-- from the achievements tier and the aquarium; live catches add to them.
CREATE TABLE IF NOT EXISTS `fish_catches` (
  `player_id` text NOT NULL,
  `fish_name` text NOT NULL,
  `emoji` text,
  `aquarium_group` text,
  `rarity` text CHECK (`rarity` IS NULL OR `rarity` IN ('regular', 'rare', 'epic', 'legendary')),
  `count` integer DEFAULT 0 NOT NULL CHECK (`count` >= 0),
  `max_fur` integer,
  `max_xp` integer,
  `notes` text,
  `last_message_id` text,
  `created_at` text NOT NULL,
  `updated_at` text NOT NULL,
  PRIMARY KEY (`player_id`, `fish_name`)
);
