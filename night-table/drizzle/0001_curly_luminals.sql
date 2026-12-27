CREATE TABLE `hand_results` (
	`room` text NOT NULL,
	`hand` integer NOT NULL,
	`summary` text NOT NULL,
	PRIMARY KEY(`room`, `hand`),
	FOREIGN KEY (`room`) REFERENCES `rooms`(`room`) ON UPDATE no action ON DELETE cascade
);
