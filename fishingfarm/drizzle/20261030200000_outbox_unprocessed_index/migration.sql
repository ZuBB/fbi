-- The bot polls for sent commands it has not processed yet every 250 ms.
-- Without this index the poll walks every `sent` row to test
-- `bot_processed_at`, which grows with the outbox.
CREATE INDEX IF NOT EXISTS `outgoing_commands_unprocessed_idx`
ON `outgoing_commands` (`bot_processed_at`, `status`, `sent_at`, `id`);
