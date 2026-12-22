CREATE TABLE "exercise_comments" (
	"user_id" uuid NOT NULL,
	"day" date NOT NULL,
	"exercise_id" uuid NOT NULL,
	"body" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "exercise_comments_user_id_day_exercise_id_pk" PRIMARY KEY("user_id","day","exercise_id")
);
--> statement-breakpoint
ALTER TABLE "exercise_comments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "step_devices" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"token_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_sync_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "step_devices" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "exercise_comments" ADD CONSTRAINT "exercise_comments_exercise_id_exercises_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."exercises"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "step_devices_token_hash_idx" ON "step_devices" USING btree ("token_hash");