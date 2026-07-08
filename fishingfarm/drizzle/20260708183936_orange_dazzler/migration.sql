CREATE TABLE IF NOT EXISTS `auth_credentials` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`provider` text NOT NULL,
	`purpose` text NOT NULL,
	`username` text NOT NULL,
	`user_id` text NOT NULL,
	`access_token` text NOT NULL,
	`refresh_token` text NOT NULL,
	`expires_at` text NOT NULL,
	`scopes` text DEFAULT '[]' NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `chat_messages` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`message_id` text,
	`occured_at` text DEFAULT '' NOT NULL,
	`message_type` text,
	`author` text DEFAULT '' NOT NULL,
	`addressee` text,
	`message` text DEFAULT '' NOT NULL,
	CONSTRAINT "chat_messages_bot_message_type_check" CHECK("author" != 'HomkasFishingBot' OR "message_type" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `fishing_police_questions` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`message_id` text NOT NULL,
	`addressee` text,
	`question` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`puzzle_type` text,
	`answers` text DEFAULT '[]' NOT NULL,
	`asked_at` text NOT NULL,
	`deadline_at` text NOT NULL,
	`closed_at` text
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `outgoing_messages` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`channel` text NOT NULL,
	`message` text NOT NULL,
	`skip_command_sending` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`attempt_count` integer DEFAULT 0 NOT NULL,
	`last_error` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`sent_at` text
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `states` (
	`changed_at` text NOT NULL,
	`valid_till` text,
	`object_type` text NOT NULL,
	`player` text,
	`state` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `auth_credentials_provider_user_purpose_unique` ON `auth_credentials` (`provider`,`user_id`,`purpose`);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `chat_messages_message_id_unique` ON `chat_messages` (`message_id`) WHERE "chat_messages"."message_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `fishing_police_questions_message_id_unique` ON `fishing_police_questions` (`message_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `fishing_police_questions_status_addressee_deadline_idx` ON `fishing_police_questions` (`status`,`addressee`,`deadline_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `outgoing_messages_status_id_idx` ON `outgoing_messages` (`status`,`id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `states_object_type_player_changed_at_idx` ON `states` (`object_type`,`player`,`changed_at`);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `states_object_type_player_unique` ON `states` (`object_type`,`player`) WHERE "states"."player" IS NOT NULL;--> statement-breakpoint
DROP TABLE IF EXISTS `schema_migrations`;
