CREATE TABLE IF NOT EXISTS `message_scheduler_state` (
  `key` text PRIMARY KEY NOT NULL,
  `value` text NOT NULL,
  `updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `timed_series_state` (
  `series_id` text PRIMARY KEY NOT NULL,
  `last_processed_at` text,
  `cancelled_at` text,
  `updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
