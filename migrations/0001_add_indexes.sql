CREATE INDEX "entries_habit_id_completion_date_idx" ON "entries" USING btree ("habit_id","completion_date" DESC NULLS FIRST);--> statement-breakpoint
CREATE UNIQUE INDEX "habit_tags_habit_id_tag_id_idx" ON "habit_tags" USING btree ("habit_id","tag_id");--> statement-breakpoint
CREATE INDEX "habit_tags_tag_id_idx" ON "habit_tags" USING btree ("tag_id");--> statement-breakpoint
CREATE INDEX "habits_user_id_created_at_idx" ON "habits" USING btree ("user_id","created_at" DESC NULLS FIRST);