-- A teacher's own record of whether a student did a piece of homework (schools have no student logins).
-- Separate from homework_submissions, which stays for a future online submission flow.
CREATE TABLE `homework_checks` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `organisation_id` bigint NOT NULL,
  `homework_id` bigint NOT NULL,
  `student_id` bigint NOT NULL,
  `result` varchar(20) NOT NULL,
  `note` varchar(200) DEFAULT NULL,
  `checked_by_person_id` bigint NOT NULL,
  `checked_at` datetime(6) NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  `created_by` bigint DEFAULT NULL,
  `updated_by` bigint DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_homework_checks_student` (`homework_id`,`student_id`),
  KEY `idx_homework_checks_organisation` (`organisation_id`),
  KEY `idx_homework_checks_student` (`student_id`),
  KEY `idx_homework_checks_by` (`checked_by_person_id`),
  CONSTRAINT `fk_homework_checks_homework` FOREIGN KEY (`homework_id`) REFERENCES `homework` (`id`),
  CONSTRAINT `fk_homework_checks_student` FOREIGN KEY (`student_id`) REFERENCES `students` (`id`),
  CONSTRAINT `fk_homework_checks_by` FOREIGN KEY (`checked_by_person_id`) REFERENCES `persons` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
