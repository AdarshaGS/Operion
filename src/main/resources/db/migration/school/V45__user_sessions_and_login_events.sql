-- Login history + session management (part 1): one user_sessions row per sign-in, refresh tokens
-- tied to it, and an insert-only login_events trail (successes and failures).

CREATE TABLE `user_sessions` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `organisation_id` bigint NOT NULL,
  `user_id` bigint NOT NULL,
  `last_seen_at` datetime(6) NOT NULL,
  `ip_address` varchar(64) DEFAULT NULL,
  `user_agent` varchar(512) DEFAULT NULL,
  `revoked_at` datetime(6) DEFAULT NULL,
  `revoked_by_user_id` bigint DEFAULT NULL,
  `revoke_reason` varchar(32) DEFAULT NULL,
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  `created_by` bigint DEFAULT NULL,
  `updated_by` bigint DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_user_sessions_org_user_revoked` (`organisation_id`,`user_id`,`revoked_at`),
  CONSTRAINT `fk_user_sessions_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

ALTER TABLE `refresh_tokens` ADD COLUMN `session_id` bigint DEFAULT NULL;
ALTER TABLE `refresh_tokens` ADD KEY `idx_refresh_tokens_session` (`session_id`);
ALTER TABLE `refresh_tokens` ADD CONSTRAINT `fk_refresh_tokens_session` FOREIGN KEY (`session_id`) REFERENCES `user_sessions` (`id`);

CREATE TABLE `login_events` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `organisation_id` bigint NOT NULL,
  `user_id` bigint DEFAULT NULL,
  `email` varchar(255) NOT NULL,
  `outcome` varchar(32) NOT NULL,
  `session_id` bigint DEFAULT NULL,
  `ip_address` varchar(64) DEFAULT NULL,
  `user_agent` varchar(512) DEFAULT NULL,
  `created_at` datetime(6) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_login_events_org_created` (`organisation_id`,`created_at`),
  KEY `idx_login_events_org_user_created` (`organisation_id`,`user_id`,`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
