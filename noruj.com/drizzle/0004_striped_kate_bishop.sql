CREATE INDEX `contact_messages_email_date` ON `contact_messages` (`email`,`created_at`);--> statement-breakpoint
CREATE INDEX `lab_entries_status_published` ON `lab_entries` (`status`,`published_at`);--> statement-breakpoint
CREATE INDEX `lab_entries_cat_status_published` ON `lab_entries` (`category`,`status`,`published_at`);--> statement-breakpoint
CREATE INDEX `lab_entries_featured_status` ON `lab_entries` (`featured`,`status`);