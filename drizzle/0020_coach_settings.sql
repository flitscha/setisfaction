CREATE TABLE "coach_settings" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"time_zone" text,
	"token_hash" text,
	"last_used_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "coach_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE UNIQUE INDEX "coach_settings_token_hash_idx" ON "coach_settings" USING btree ("token_hash");