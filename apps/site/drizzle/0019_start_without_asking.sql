ALTER TABLE "courses" ADD COLUMN "restarted" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "learners" ADD COLUMN "level" text;