-- Outbox retention deletes finished rows older than a week.
CREATE INDEX IF NOT EXISTS `outgoing_commands_status_created_at_idx`
ON `outgoing_commands` (`status`, `created_at`);
--> statement-breakpoint
-- Reply matching looks for our own echo of a typed command by when it was
-- sent or attempted. Without these indexes every lookup reads the whole
-- outbox. `first_attempt_at` is added by repair code, which also indexes it.
CREATE INDEX IF NOT EXISTS `outgoing_commands_sent_at_idx`
ON `outgoing_commands` (`sent_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `outgoing_commands_last_attempt_at_idx`
ON `outgoing_commands` (`last_attempt_at`);
