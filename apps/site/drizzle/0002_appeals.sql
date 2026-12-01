ALTER TABLE "attempts" ADD COLUMN "appeal" text;--> statement-breakpoint
ALTER TABLE "review_logs" ADD COLUMN "answer_text" text;--> statement-breakpoint
ALTER TABLE "review_logs" ADD COLUMN "before" jsonb;--> statement-breakpoint
ALTER TABLE "review_logs" ADD COLUMN "appeal" text;