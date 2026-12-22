CREATE TABLE "pair_timer_violations" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"guild_id" text NOT NULL,
	"timer_id" bigint NOT NULL,
	"a_session_id" bigint NOT NULL,
	"b_session_id" bigint NOT NULL,
	"channel_name" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "pair_timer_violations" ADD CONSTRAINT "pair_timer_violations_timer_id_pair_timers_id_fk" FOREIGN KEY ("timer_id") REFERENCES "public"."pair_timers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "pair_timer_violations_sessions_uq" ON "pair_timer_violations" USING btree ("timer_id","a_session_id","b_session_id");--> statement-breakpoint
CREATE INDEX "pair_timer_violations_timer_idx" ON "pair_timer_violations" USING btree ("timer_id","started_at");--> statement-breakpoint
-- Supabase REST API 차단 (0004_enable_rls.sql 참고)
ALTER TABLE "pair_timer_violations" ENABLE ROW LEVEL SECURITY;
