PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_marks` (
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
	CONSTRAINT "marks_kind_check" CHECK("__new_marks"."kind" IN ('entry', 'exit')),
	CONSTRAINT "marks_method_check" CHECK("__new_marks"."method" IN ('passkey', 'qr_biometric', 'pin')),
	CONSTRAINT "marks_assurance_check" CHECK("__new_marks"."assurance" IN ('high', 'medium', 'low')),
	CONSTRAINT "marks_offline_check" CHECK("__new_marks"."offline" IN (0, 1)),
	CONSTRAINT "marks_method_assurance_check" CHECK(
      ("__new_marks"."method" = 'passkey' AND "__new_marks"."assurance" = 'high')
      OR ("__new_marks"."method" = 'qr_biometric' AND "__new_marks"."assurance" IN ('medium', 'low'))
      OR ("__new_marks"."method" = 'pin' AND "__new_marks"."assurance" = 'low')
    ),
	CONSTRAINT "marks_marked_at_check" CHECK(typeof("__new_marks"."marked_at") = 'integer' AND "__new_marks"."marked_at" BETWEEN 0 AND 9007199254740991)
);
--> statement-breakpoint
INSERT INTO `__new_marks`("id", "venue_id", "staff_id", "kind", "method", "assurance", "marked_at", "client_marked_at", "clock_skew_seconds", "offline", "client_event_id", "device_id", "evidence", "created_by_staff_id", "note", "created_at") SELECT "id", "venue_id", "staff_id", "kind", "method", "assurance", "marked_at", "client_marked_at", "clock_skew_seconds", "offline", "client_event_id", "device_id", "evidence", "created_by_staff_id", "note", "created_at" FROM `marks`;--> statement-breakpoint
DROP TABLE `marks`;--> statement-breakpoint
ALTER TABLE `__new_marks` RENAME TO `marks`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `marks_venue_marked_at_idx` ON `marks` (`venue_id`,`marked_at`);--> statement-breakpoint
CREATE INDEX `marks_staff_marked_at_idx` ON `marks` (`staff_id`,`marked_at`);--> statement-breakpoint
CREATE INDEX `marks_venue_staff_idx` ON `marks` (`venue_id`,`staff_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `marks_client_event_id_unique` ON `marks` (`client_event_id`);--> statement-breakpoint
-- tarjeta 13: corrección de datos.
-- 1) Las marcas QR históricas bajan a garantía `low`: su `userVerified` venía
--    del cliente y nunca constituyó prueba verificable. Se preserva el método
--    y el resto de los datos de asistencia.
UPDATE `marks` SET `assurance` = 'low' WHERE `method` = 'qr_biometric';--> statement-breakpoint
-- 2) Las filas de método PIN no guardan evidencia: se limpia también lo ya
--    persistido.
UPDATE `marks` SET `evidence` = NULL WHERE `method` = 'pin';