CREATE TABLE `account` (
	`id` text PRIMARY KEY NOT NULL,
	`accountId` text NOT NULL,
	`providerId` text NOT NULL,
	`userId` text NOT NULL,
	`accessToken` text,
	`refreshToken` text,
	`idToken` text,
	`accessTokenExpiresAt` integer,
	`refreshTokenExpiresAt` integer,
	`scope` text,
	`password` text,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL,
	FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `account_userId_idx` ON `account` (`userId`);--> statement-breakpoint
CREATE TABLE `audit_log` (
	`id` text PRIMARY KEY NOT NULL,
	`venue_id` text,
	`actor_staff_id` text,
	`action` text NOT NULL,
	`target_type` text NOT NULL,
	`target_id` text,
	`detail` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`venue_id`) REFERENCES `venues`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`actor_staff_id`) REFERENCES `staff`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "audit_log_action_check" CHECK(length(trim("audit_log"."action")) BETWEEN 1 AND 64),
	CONSTRAINT "audit_log_target_type_check" CHECK(length(trim("audit_log"."target_type")) BETWEEN 1 AND 64)
);
--> statement-breakpoint
CREATE INDEX `audit_log_venue_created_at_idx` ON `audit_log` (`venue_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `corrections` (
	`id` text PRIMARY KEY NOT NULL,
	`venue_id` text NOT NULL,
	`mark_id` text NOT NULL,
	`requested_by_staff_id` text NOT NULL,
	`reason` text NOT NULL,
	`previous_values` text,
	`new_values` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`reviewed_by_staff_id` text,
	`reviewed_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`venue_id`) REFERENCES `venues`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`mark_id`) REFERENCES `marks`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`requested_by_staff_id`) REFERENCES `staff`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`reviewed_by_staff_id`) REFERENCES `staff`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "corrections_status_check" CHECK("corrections"."status" IN ('pending', 'approved', 'rejected')),
	CONSTRAINT "corrections_reason_check" CHECK(length(trim("corrections"."reason")) BETWEEN 1 AND 500)
);
--> statement-breakpoint
CREATE INDEX `corrections_venue_status_idx` ON `corrections` (`venue_id`,`status`);--> statement-breakpoint
CREATE INDEX `corrections_mark_idx` ON `corrections` (`mark_id`);--> statement-breakpoint
CREATE TABLE `marks` (
	`id` text PRIMARY KEY NOT NULL,
	`venue_id` text NOT NULL,
	`staff_id` text NOT NULL,
	`kind` text NOT NULL,
	`method` text NOT NULL,
	`assurance` text NOT NULL,
	`marked_at` integer NOT NULL,
	`client_marked_at` integer,
	`clock_skew_seconds` integer,
	`offline` integer DEFAULT false NOT NULL,
	`client_event_id` text,
	`device_id` text,
	`evidence` text,
	`created_by_staff_id` text,
	`note` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`venue_id`) REFERENCES `venues`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`staff_id`) REFERENCES `staff`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`created_by_staff_id`) REFERENCES `staff`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "marks_kind_check" CHECK("marks"."kind" IN ('entry', 'exit')),
	CONSTRAINT "marks_method_check" CHECK("marks"."method" IN ('passkey', 'qr_biometric', 'pin')),
	CONSTRAINT "marks_assurance_check" CHECK("marks"."assurance" IN ('high', 'medium', 'low')),
	CONSTRAINT "marks_offline_check" CHECK("marks"."offline" IN (0, 1)),
	CONSTRAINT "marks_method_assurance_check" CHECK(
      ("marks"."method" = 'passkey' AND "marks"."assurance" = 'high')
      OR ("marks"."method" = 'qr_biometric' AND "marks"."assurance" = 'medium')
      OR ("marks"."method" = 'pin' AND "marks"."assurance" = 'low')
    ),
	CONSTRAINT "marks_marked_at_check" CHECK(typeof("marks"."marked_at") = 'integer' AND "marks"."marked_at" BETWEEN 0 AND 9007199254740991)
);
--> statement-breakpoint
CREATE INDEX `marks_venue_marked_at_idx` ON `marks` (`venue_id`,`marked_at`);--> statement-breakpoint
CREATE INDEX `marks_staff_marked_at_idx` ON `marks` (`staff_id`,`marked_at`);--> statement-breakpoint
CREATE INDEX `marks_venue_staff_idx` ON `marks` (`venue_id`,`staff_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `marks_client_event_id_unique` ON `marks` (`client_event_id`);--> statement-breakpoint
CREATE TABLE `passkeys` (
	`id` text PRIMARY KEY NOT NULL,
	`staff_id` text NOT NULL,
	`credential_id` text NOT NULL,
	`public_key` text NOT NULL,
	`counter` integer DEFAULT 0 NOT NULL,
	`device_type` text,
	`backed_up` integer DEFAULT false NOT NULL,
	`transports` text,
	`aaguid` text,
	`last_used_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`staff_id`) REFERENCES `staff`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "passkeys_counter_check" CHECK(typeof("passkeys"."counter") = 'integer' AND "passkeys"."counter" BETWEEN 0 AND 9007199254740991)
);
--> statement-breakpoint
CREATE INDEX `passkeys_staff_idx` ON `passkeys` (`staff_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `passkeys_credential_id_unique` ON `passkeys` (`credential_id`);--> statement-breakpoint
CREATE TABLE `pin_credentials` (
	`id` text PRIMARY KEY NOT NULL,
	`staff_id` text NOT NULL,
	`pin_hash` text NOT NULL,
	`failed_attempts` integer DEFAULT 0 NOT NULL,
	`locked_until` integer,
	`rotated_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`staff_id`) REFERENCES `staff`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "pin_credentials_failed_attempts_check" CHECK(typeof("pin_credentials"."failed_attempts") = 'integer' AND "pin_credentials"."failed_attempts" BETWEEN 0 AND 9007199254740991)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pin_credentials_staff_unique` ON `pin_credentials` (`staff_id`);--> statement-breakpoint
CREATE TABLE `qr_tokens` (
	`id` text PRIMARY KEY NOT NULL,
	`venue_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`issued_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`used_at` integer,
	`used_by_staff_id` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`venue_id`) REFERENCES `venues`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`used_by_staff_id`) REFERENCES `staff`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "qr_tokens_expiry_check" CHECK("qr_tokens"."expires_at" > "qr_tokens"."issued_at")
);
--> statement-breakpoint
CREATE INDEX `qr_tokens_venue_expires_idx` ON `qr_tokens` (`venue_id`,`expires_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `qr_tokens_token_hash_unique` ON `qr_tokens` (`token_hash`);--> statement-breakpoint
CREATE TABLE `session` (
	`id` text PRIMARY KEY NOT NULL,
	`expiresAt` integer NOT NULL,
	`token` text NOT NULL,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL,
	`ipAddress` text,
	`userAgent` text,
	`userId` text NOT NULL,
	FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `session_token_unique` ON `session` (`token`);--> statement-breakpoint
CREATE INDEX `session_userId_idx` ON `session` (`userId`);--> statement-breakpoint
CREATE TABLE `shifts` (
	`id` text PRIMARY KEY NOT NULL,
	`venue_id` text NOT NULL,
	`staff_id` text NOT NULL,
	`starts_at` integer NOT NULL,
	`ends_at` integer NOT NULL,
	`label` text,
	`note` text,
	`created_by_staff_id` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`venue_id`) REFERENCES `venues`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`staff_id`) REFERENCES `staff`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`created_by_staff_id`) REFERENCES `staff`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "shifts_range_check" CHECK("shifts"."ends_at" > "shifts"."starts_at")
);
--> statement-breakpoint
CREATE INDEX `shifts_venue_starts_at_idx` ON `shifts` (`venue_id`,`starts_at`);--> statement-breakpoint
CREATE INDEX `shifts_staff_starts_at_idx` ON `shifts` (`staff_id`,`starts_at`);--> statement-breakpoint
CREATE TABLE `staff` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`employee_code` text NOT NULL,
	`full_name` text NOT NULL,
	`phone` text,
	`active` integer DEFAULT true NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "staff_full_name_check" CHECK(length(trim("staff"."full_name")) BETWEEN 1 AND 120),
	CONSTRAINT "staff_employee_code_check" CHECK(length(trim("staff"."employee_code")) BETWEEN 1 AND 32),
	CONSTRAINT "staff_active_check" CHECK("staff"."active" IN (0, 1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `staff_user_id_unique` ON `staff` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `staff_employee_code_unique` ON `staff` (`employee_code`);--> statement-breakpoint
CREATE TABLE `staff_devices` (
	`id` text PRIMARY KEY NOT NULL,
	`staff_id` text NOT NULL,
	`device_id` text NOT NULL,
	`label` text NOT NULL,
	`kind` text DEFAULT 'personal' NOT NULL,
	`revoked_at` integer,
	`last_seen_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`staff_id`) REFERENCES `staff`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "staff_devices_kind_check" CHECK("staff_devices"."kind" IN ('personal', 'shared')),
	CONSTRAINT "staff_devices_label_check" CHECK(length(trim("staff_devices"."label")) BETWEEN 1 AND 80)
);
--> statement-breakpoint
CREATE INDEX `staff_devices_staff_idx` ON `staff_devices` (`staff_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `staff_devices_staff_device_unique` ON `staff_devices` (`staff_id`,`device_id`);--> statement-breakpoint
CREATE TABLE `user` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`emailVerified` integer NOT NULL,
	`image` text,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_email_unique` ON `user` (`email`);--> statement-breakpoint
CREATE TABLE `venue_members` (
	`id` text PRIMARY KEY NOT NULL,
	`venue_id` text NOT NULL,
	`staff_id` text NOT NULL,
	`role` text DEFAULT 'worker' NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`venue_id`) REFERENCES `venues`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`staff_id`) REFERENCES `staff`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "venue_members_role_check" CHECK("venue_members"."role" IN ('worker', 'supervisor', 'admin')),
	CONSTRAINT "venue_members_active_check" CHECK("venue_members"."active" IN (0, 1))
);
--> statement-breakpoint
CREATE INDEX `venue_members_staff_idx` ON `venue_members` (`staff_id`);--> statement-breakpoint
CREATE INDEX `venue_members_venue_idx` ON `venue_members` (`venue_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `venue_members_venue_staff_unique` ON `venue_members` (`venue_id`,`staff_id`);--> statement-breakpoint
CREATE TABLE `venue_policies` (
	`venue_id` text PRIMARY KEY NOT NULL,
	`tolerance_minutes` integer DEFAULT 5 NOT NULL,
	`break_minutes` integer DEFAULT 30 NOT NULL,
	`break_after_minutes` integer DEFAULT 300 NOT NULL,
	`weekly_overtime_minutes` integer DEFAULT 2700 NOT NULL,
	`overtime_percent` integer DEFAULT 50 NOT NULL,
	`round_to_minutes` integer DEFAULT 1 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`venue_id`) REFERENCES `venues`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "venue_policies_tolerance_check" CHECK(typeof("venue_policies"."tolerance_minutes") = 'integer' AND "venue_policies"."tolerance_minutes" BETWEEN 0 AND 9007199254740991),
	CONSTRAINT "venue_policies_break_check" CHECK(typeof("venue_policies"."break_minutes") = 'integer' AND "venue_policies"."break_minutes" BETWEEN 0 AND 9007199254740991),
	CONSTRAINT "venue_policies_break_after_check" CHECK(typeof("venue_policies"."break_after_minutes") = 'integer' AND "venue_policies"."break_after_minutes" BETWEEN 0 AND 9007199254740991),
	CONSTRAINT "venue_policies_overtime_check" CHECK(typeof("venue_policies"."weekly_overtime_minutes") = 'integer' AND "venue_policies"."weekly_overtime_minutes" BETWEEN 0 AND 9007199254740991),
	CONSTRAINT "venue_policies_overtime_percent_check" CHECK(typeof("venue_policies"."overtime_percent") = 'integer' AND "venue_policies"."overtime_percent" BETWEEN 0 AND 9007199254740991),
	CONSTRAINT "venue_policies_round_check" CHECK(typeof("venue_policies"."round_to_minutes") = 'integer' AND "venue_policies"."round_to_minutes" BETWEEN 1 AND 9007199254740991)
);
--> statement-breakpoint
CREATE TABLE `venues` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`timezone` text DEFAULT 'America/Santiago' NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	CONSTRAINT "venues_name_check" CHECK(length(trim("venues"."name")) BETWEEN 1 AND 80),
	CONSTRAINT "venues_timezone_check" CHECK(length(trim("venues"."timezone")) BETWEEN 1 AND 64),
	CONSTRAINT "venues_active_check" CHECK("venues"."active" IN (0, 1))
);
--> statement-breakpoint
CREATE TABLE `verification` (
	`id` text PRIMARY KEY NOT NULL,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expiresAt` integer NOT NULL,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `verification_identifier_idx` ON `verification` (`identifier`);