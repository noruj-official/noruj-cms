CREATE TABLE IF NOT EXISTS `categories` (
	`id` text PRIMARY KEY NOT NULL,
	`label` text NOT NULL,
	`short` text NOT NULL,
	`icon` text DEFAULT 'tag' NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
INSERT OR IGNORE INTO `categories` (`id`, `label`, `short`, `icon`, `sort_order`, `created_at`, `updated_at`) VALUES
	('ai', 'Artificial Intelligence', 'AI', 'sparkles', 1, unixepoch(), unixepoch()),
	('robotics', 'Robotics', 'Robotics', 'bot', 2, unixepoch(), unixepoch()),
	('electronics', 'Electronics', 'Electronics', 'cpu', 3, unixepoch(), unixepoch()),
	('automotive', 'Automobiles', 'Automotive', 'car', 4, unixepoch(), unixepoch()),
	('energy', 'Electricity & Energy', 'Energy', 'zap', 5, unixepoch(), unixepoch()),
	('software', 'Software', 'Software', 'code', 6, unixepoch(), unixepoch()),
	('engineering', 'Engineering', 'Engineering', 'wrench', 7, unixepoch(), unixepoch());
