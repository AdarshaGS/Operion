-- Per-student elective choices. Mandatory class subjects are implicit and never stored here.
-- A dropped elective stays as a DROPPED row (status flag, no separate history table); re-selecting reactivates it.
CREATE TABLE student_subject_selections (
  id bigint NOT NULL AUTO_INCREMENT,
  organisation_id bigint NOT NULL,
  student_enrollment_id bigint NOT NULL,
  class_subject_id bigint NOT NULL,
  status varchar(20) NOT NULL,
  selected_at datetime(6) NOT NULL,
  dropped_at datetime(6) DEFAULT NULL,
  created_at datetime(6) NOT NULL,
  updated_at datetime(6) NOT NULL,
  created_by bigint DEFAULT NULL,
  updated_by bigint DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_student_subject_selections (organisation_id, student_enrollment_id, class_subject_id),
  KEY idx_student_subject_selections_class_subject (class_subject_id, status),
  KEY fk_student_subject_selections_enrollment (student_enrollment_id),
  CONSTRAINT fk_student_subject_selections_enrollment FOREIGN KEY (student_enrollment_id) REFERENCES student_enrollments (id),
  CONSTRAINT fk_student_subject_selections_class_subject FOREIGN KEY (class_subject_id) REFERENCES class_subjects (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
