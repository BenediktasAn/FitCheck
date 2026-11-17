ALTER TABLE "users" DROP CONSTRAINT "users_team_id_fkey";

ALTER TABLE "chat_messages" DROP CONSTRAINT "chat_messages_user_id_fkey";

ALTER TABLE "users" DROP COLUMN "team_id";

DROP TABLE "teams";

DROP TABLE "chat_messages";

DROP TYPE "ChatRole";

