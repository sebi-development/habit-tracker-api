CREATE TYPE "public"."frequency" AS ENUM('daily', 'weekly', 'monthly');--> statement-breakpoint
UPDATE "habits" SET "frequency" = lower(trim("frequency"));--> statement-breakpoint
ALTER TABLE "habits" ALTER COLUMN "frequency" SET DATA TYPE "public"."frequency" USING "frequency"::"public"."frequency";
