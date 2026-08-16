CREATE TABLE IF NOT EXISTS `occupation_snapshots` (
	`player` text NOT NULL,
	`type` text NOT NULL,
	`occupation_name` text NOT NULL,
	`started_at` text,
	`finishing_at` text,
	PRIMARY KEY (`player`, `type`),
	CONSTRAINT `occupation_snapshots_type_check`
		CHECK (`type` IN ('primary', 'secondary')),
	CONSTRAINT `occupation_snapshots_name_check`
		CHECK (`occupation_name` IN ('sailing', 'digging', 'gathering'))
);
