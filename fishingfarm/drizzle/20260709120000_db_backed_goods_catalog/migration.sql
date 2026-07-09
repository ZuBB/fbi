CREATE TABLE IF NOT EXISTS `goods_catalog` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`internal_name` text NOT NULL,
	`icon` text,
	`external_name` text,
	`note` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `goods_catalog_internal_name_unique` ON `goods_catalog` (`internal_name`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `goods_catalog_icon_idx` ON `goods_catalog` (`icon`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `goods_catalog_external_name_idx` ON `goods_catalog` (`external_name`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `goods_catalog_icon_external_name_idx` ON `goods_catalog` (`icon`,`external_name`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `goods_catalog_candidates` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`candidate_key` text NOT NULL,
	`icon` text,
	`external_name` text,
	`raw_segment` text NOT NULL,
	`note` text,
	`message_type` text NOT NULL,
	`first_seen_at` text NOT NULL,
	`first_seen_in` text,
	`last_seen_at` text NOT NULL,
	`seen_count` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `goods_catalog_candidates_key_unique` ON `goods_catalog_candidates` (`candidate_key`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `goods_catalog_candidates_last_seen_at_idx` ON `goods_catalog_candidates` (`last_seen_at`);
--> statement-breakpoint
INSERT INTO `goods_catalog` (`internal_name`, `icon`, `external_name`) VALUES
	('berries', '🫐', 'Ягоди'),
	('carrot', '🥕', 'Морква'),
	('carrot_seed', '🌱', 'Насіння моркви'),
	('chamomile', '🌼', 'Ромашка'),
	('coral_berry', '🪸', 'Коралова ягода'),
	('exotic_moss', '🏵️', 'Екзотичний мох'),
	('flint', '🔥', 'Кремінь'),
	('garlic', '🧄', 'Часник'),
	('garlic_seed', '🥜', 'Насіння часнику'),
	('lavender', '🪻', 'Лаванда'),
	('lotus', '🪷', 'Лотос'),
	('mushroom', '🍄', 'Гриб'),
	('onion', '🧅', 'Цибуля'),
	('onion_seed', '🫛', 'Насіння цибулі'),
	('palm_oil', '🫒', 'Пальмова олія'),
	('pepper', '🌶️', 'Перець'),
	('pepper_seed', '🫑', 'Насіння перцю'),
	('potato', '🥔', 'Картопля'),
	('potato_seed', '🫘', 'Насіння картоплі'),
	('pumpkin', '🎃', 'Гарбуз'),
	('pumpkin_seed', '🥒', 'Насіння гарбуза'),
	('sea_salt', '🧂', 'Морська сіль'),
	('tomato', '🍅', 'Помідор'),
	('tropical_salt', '🐚', 'Тропічна сіль'),
	('worm', '🪱', 'Черв''як'),
	('wormwood', '🌾', 'Полин')
ON CONFLICT(`internal_name`) DO NOTHING;
