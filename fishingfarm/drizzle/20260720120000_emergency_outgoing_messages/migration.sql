CREATE TABLE IF NOT EXISTS `emergency_outgoing_messages` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `channel` text NOT NULL,
  `message` text NOT NULL,
  `skip_command_sending` integer DEFAULT 0 NOT NULL,
  `status` text DEFAULT 'pending' NOT NULL,
  `attempt_count` integer DEFAULT 0 NOT NULL,
  `last_error` text,
  `rejection_reason` text,
  `next_attempt_at` text,
  `last_attempt_at` text,
  `created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
  `updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
  `sent_at` text
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `emergency_outgoing_messages_status_id_idx`
ON `emergency_outgoing_messages` (`status`,`id`);
