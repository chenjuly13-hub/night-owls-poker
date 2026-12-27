CREATE TABLE `personal_hands` (
	`owner` text NOT NULL,
	`match` text NOT NULL,
	`hand` integer NOT NULL,
	`stamp` integer NOT NULL,
	`net` integer NOT NULL,
	`played` integer NOT NULL,
	`meta` text NOT NULL,
	`summary` text NOT NULL,
	PRIMARY KEY(`owner`, `match`, `hand`)
);
