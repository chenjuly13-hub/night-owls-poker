CREATE TABLE `room_presence` (
	`room` text NOT NULL,
	`seat` text NOT NULL,
	`seen` integer NOT NULL,
	PRIMARY KEY(`room`, `seat`),
	FOREIGN KEY (`room`) REFERENCES `rooms`(`room`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `personal_owner_stamp` ON `personal_hands` (`owner`, `match`, `stamp`);
