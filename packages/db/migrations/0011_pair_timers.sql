CREATE TABLE "pair_timers" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"guild_id" text NOT NULL,
	"user_a" text NOT NULL,
	"user_b" text NOT NULL,
	"registered_at" timestamp with time zone DEFAULT now() NOT NULL,
	"release_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "pair_timers_guild_release_idx" ON "pair_timers" USING btree ("guild_id","release_at");--> statement-breakpoint
-- Supabase REST API 차단 (0004_enable_rls.sql 참고)
ALTER TABLE "pair_timers" ENABLE ROW LEVEL SECURITY;
