CREATE TABLE IF NOT EXISTS `goods` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`name` text NOT NULL,
	`quantity` integer DEFAULT 0 NOT NULL,
	`price` integer,
	`owned_by` text NOT NULL,
	`observed_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `goods_owned_by_name_unique` ON `goods` (`owned_by`,`name`);
