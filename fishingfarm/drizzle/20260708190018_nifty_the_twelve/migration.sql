CREATE TABLE IF NOT EXISTS `goods` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`name` text NOT NULL,
	`quantity` integer DEFAULT 0 NOT NULL,
	`price` integer,
	`owned_by` text NOT NULL,
	`observed_at` text NOT NULL
);
