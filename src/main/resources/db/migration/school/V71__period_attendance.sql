-- Period-wise attendance, alongside (never replacing) daily attendance. Only used when the organisation turns on
-- the PERIOD_ATTENDANCE_ENABLED setting (global_configurations). One register per section + date + period,
-- created lazily from the published timetable entry; submitted registers are locked.
CREATE TABLE period_attendance_registers (
  id bigint NOT NULL AUTO_INCREMENT,
  organisation_id bigint NOT NULL,
  academic_year_id bigint NOT NULL,
  section_id bigint NOT NULL,
  attendance_date date NOT NULL,
  timetable_entry_id bigint NOT NULL,
  period_id bigint NOT NULL,
  subject_id bigint NOT NULL,
  marked_by_person_id bigint DEFAULT NULL,
  status varchar(20) NOT NULL,
  submitted_at datetime(6) DEFAULT NULL,
  created_at datetime(6) NOT NULL,
  updated_at datetime(6) NOT NULL,
  created_by bigint DEFAULT NULL,
  updated_by bigint DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_period_attendance_registers_section_date_period (organisation_id, section_id, attendance_date, period_id),
  KEY fk_period_attendance_registers_academic_year (academic_year_id),
  KEY fk_period_attendance_registers_subject (subject_id),
  KEY idx_period_attendance_registers_section_date (organisation_id, section_id, attendance_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE student_period_attendances (
  id bigint NOT NULL AUTO_INCREMENT,
  organisation_id bigint NOT NULL,
  register_id bigint NOT NULL,
  student_enrollment_id bigint NOT NULL,
  status varchar(20) NOT NULL,
  remark varchar(500) DEFAULT NULL,
  created_at datetime(6) NOT NULL,
  updated_at datetime(6) NOT NULL,
  created_by bigint DEFAULT NULL,
  updated_by bigint DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_student_period_attendances_register_enrollment (register_id, student_enrollment_id),
  KEY fk_student_period_attendances_enrollment (student_enrollment_id),
  CONSTRAINT fk_student_period_attendances_register FOREIGN KEY (register_id) REFERENCES period_attendance_registers (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
