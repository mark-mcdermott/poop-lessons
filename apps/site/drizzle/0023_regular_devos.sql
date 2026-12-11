ALTER TABLE "courses" ADD COLUMN "quiz" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "lesson_progress" ADD COLUMN "unscored" boolean DEFAULT false NOT NULL;