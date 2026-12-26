-- A login whose password was chosen by someone else (HR / an admin) must reset it on first sign-in.
-- Set at creation, cleared when the user sets their own password (change, reset, invite claim).
ALTER TABLE `users` ADD COLUMN `force_reset_password` BOOLEAN NOT NULL DEFAULT FALSE;
