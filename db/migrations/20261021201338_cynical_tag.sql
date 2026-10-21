CREATE TABLE `assertion_challenges` (
	`id` text PRIMARY KEY NOT NULL,
	`staff_id` text NOT NULL,
	`challenge_hash` text NOT NULL,
	`issued_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`used_at` integer,
	FOREIGN KEY (`staff_id`) REFERENCES `staff`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "assertion_challenges_expiry_check" CHECK("assertion_challenges"."expires_at" > "assertion_challenges"."issued_at")
);
--> statement-breakpoint
CREATE INDEX `assertion_challenges_staff_idx` ON `assertion_challenges` (`staff_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `assertion_challenges_hash_unique` ON `assertion_challenges` (`challenge_hash`);