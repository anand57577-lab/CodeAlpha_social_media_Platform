ALTER TABLE "direct_messages"
ADD COLUMN "deleted_for_sender" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "deleted_for_recipient" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "deleted_for_everyone" BOOLEAN NOT NULL DEFAULT false;
