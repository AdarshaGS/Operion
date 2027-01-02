-- Syllabus tracker: the topics of a subject in a class, and which sections have completed each one.
CREATE TABLE `syllabus_topics` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `organisation_id` bigint NOT NULL,
  `school_class_id` bigint NOT NULL,
  `subject_id` bigint NOT NULL,
  `chapter` varchar(200) NOT NULL,
  `title` varchar(250) NOT NULL,
  `ordinal` int NOT NULL,
  `planned_date` date DEFAULT NULL,
  `status` varchar(20) NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  `created_by` bigint DEFAULT NULL,
  `updated_by` bigint DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_syllabus_topics_class_subject` (`organisation_id`,`school_class_id`,`subject_id`),
  KEY `idx_syllabus_topics_subject` (`subject_id`),
  CONSTRAINT `fk_syllabus_topics_class` FOREIGN KEY (`school_class_id`) REFERENCES `school_classes` (`id`),
  CONSTRAINT `fk_syllabus_topics_subject` FOREIGN KEY (`subject_id`) REFERENCES `subjects` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `syllabus_progress` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `organisation_id` bigint NOT NULL,
  `syllabus_topic_id` bigint NOT NULL,
  `section_id` bigint NOT NULL,
  `completed_on` date NOT NULL,
  `marked_by_person_id` bigint NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  `created_by` bigint DEFAULT NULL,
  `updated_by` bigint DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_syllabus_progress_topic_section` (`syllabus_topic_id`,`section_id`),
  KEY `idx_syllabus_progress_organisation` (`organisation_id`),
  KEY `idx_syllabus_progress_section` (`section_id`),
  KEY `idx_syllabus_progress_by` (`marked_by_person_id`),
  CONSTRAINT `fk_syllabus_progress_topic` FOREIGN KEY (`syllabus_topic_id`) REFERENCES `syllabus_topics` (`id`),
  CONSTRAINT `fk_syllabus_progress_section` FOREIGN KEY (`section_id`) REFERENCES `sections` (`id`),
  CONSTRAINT `fk_syllabus_progress_by` FOREIGN KEY (`marked_by_person_id`) REFERENCES `persons` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

ALTER TABLE `lesson_plans`
  ADD COLUMN `syllabus_topic_id` bigint DEFAULT NULL,
  ADD KEY `idx_lesson_plans_syllabus_topic` (`syllabus_topic_id`),
  ADD CONSTRAINT `fk_lesson_plans_syllabus_topic` FOREIGN KEY (`syllabus_topic_id`) REFERENCES `syllabus_topics` (`id`);

ALTER TABLE `learning_materials`
  ADD COLUMN `syllabus_topic_id` bigint DEFAULT NULL,
  ADD KEY `idx_learning_materials_syllabus_topic` (`syllabus_topic_id`),
  ADD CONSTRAINT `fk_learning_materials_syllabus_topic` FOREIGN KEY (`syllabus_topic_id`) REFERENCES `syllabus_topics` (`id`);
