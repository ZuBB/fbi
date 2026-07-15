CREATE TABLE IF NOT EXISTS `weather_history` (
  `interval` text PRIMARY KEY NOT NULL,
  `details` text NOT NULL,
  `is_blank` integer NOT NULL CHECK (`is_blank` IN (0, 1))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `weather_condition_stats` (
  `hour` integer NOT NULL CHECK (`hour` BETWEEN 0 AND 23),
  `condition` text NOT NULL,
  `occurred` integer DEFAULT 0 NOT NULL CHECK (`occurred` >= 0),
  `blanks` integer DEFAULT 0 NOT NULL CHECK (`blanks` >= 0 AND `blanks` <= `occurred`),
  PRIMARY KEY (`hour`, `condition`)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `weather_buff_stats` (
  `hour` integer NOT NULL CHECK (`hour` BETWEEN 0 AND 23),
  `buff_type` text NOT NULL,
  `occurred` integer DEFAULT 0 NOT NULL CHECK (`occurred` >= 0),
  `blanks` integer DEFAULT 0 NOT NULL CHECK (`blanks` >= 0),
  `buff_value_sum` integer DEFAULT 0 NOT NULL,
  `min_buff_value` integer,
  `max_buff_value` integer,
  PRIMARY KEY (`hour`, `buff_type`),
  CHECK ((`occurred` = 0 AND `min_buff_value` IS NULL AND `max_buff_value` IS NULL)
    OR (`occurred` > 0 AND `min_buff_value` IS NOT NULL AND `max_buff_value` IS NOT NULL AND `min_buff_value` <= `max_buff_value`))
);
