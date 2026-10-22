-- The Twitch application's credentials, shared by every player. Players move
-- to `@login` IDs in the migration repair code, which can check the schema.
CREATE TABLE IF NOT EXISTS `auth_clients` (
	`provider` text PRIMARY KEY NOT NULL,
	`client_id` text NOT NULL,
	`client_secret` text NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
