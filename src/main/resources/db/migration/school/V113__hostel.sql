-- Hostel module, phase 1: hostels, wardens, rooms, beds and who sleeps where.
-- Design: docs/architecture/hostel-module-design.md

CREATE TABLE `hostels` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `organisation_id` bigint NOT NULL,
  `campus_id` bigint NOT NULL,
  `name` varchar(100) NOT NULL,
  `gender_policy` varchar(20) NOT NULL,
  `status` varchar(20) NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  `created_by` bigint DEFAULT NULL,
  `updated_by` bigint DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_hostels_campus_name` (`organisation_id`,`campus_id`,`name`),
  KEY `idx_hostels_campus` (`campus_id`),
  CONSTRAINT `fk_hostels_campus` FOREIGN KEY (`campus_id`) REFERENCES `campuses` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `hostel_wardens` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `organisation_id` bigint NOT NULL,
  `hostel_id` bigint NOT NULL,
  `staff_profile_id` bigint NOT NULL,
  `warden_role` varchar(20) NOT NULL,
  `from_date` date NOT NULL,
  `to_date` date DEFAULT NULL,
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  `created_by` bigint DEFAULT NULL,
  `updated_by` bigint DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_hostel_wardens_hostel` (`hostel_id`),
  KEY `idx_hostel_wardens_staff` (`staff_profile_id`),
  CONSTRAINT `fk_hostel_wardens_hostel` FOREIGN KEY (`hostel_id`) REFERENCES `hostels` (`id`),
  CONSTRAINT `fk_hostel_wardens_staff` FOREIGN KEY (`staff_profile_id`) REFERENCES `staff_profiles` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `hostel_rooms` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `organisation_id` bigint NOT NULL,
  `hostel_id` bigint NOT NULL,
  `floor_name` varchar(50) DEFAULT NULL,
  `room_number` varchar(30) NOT NULL,
  `room_type` varchar(50) DEFAULT NULL,
  `status` varchar(20) NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  `created_by` bigint DEFAULT NULL,
  `updated_by` bigint DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_hostel_rooms_number` (`hostel_id`,`room_number`),
  CONSTRAINT `fk_hostel_rooms_hostel` FOREIGN KEY (`hostel_id`) REFERENCES `hostels` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `hostel_beds` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `organisation_id` bigint NOT NULL,
  `hostel_room_id` bigint NOT NULL,
  `label` varchar(30) NOT NULL,
  `status` varchar(20) NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  `created_by` bigint DEFAULT NULL,
  `updated_by` bigint DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_hostel_beds_label` (`hostel_room_id`,`label`),
  CONSTRAINT `fk_hostel_beds_room` FOREIGN KEY (`hostel_room_id`) REFERENCES `hostel_rooms` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- active_marker is 1 while the stay is ACTIVE and NULL otherwise, so the two unique keys allow at most one active
-- stay per bed and per student (same convention as V38).
CREATE TABLE `hostel_stays` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `organisation_id` bigint NOT NULL,
  `hostel_bed_id` bigint NOT NULL,
  `student_id` bigint NOT NULL,
  `student_enrollment_id` bigint NOT NULL,
  `student_fee_assignment_id` bigint DEFAULT NULL,
  `from_date` date NOT NULL,
  `to_date` date DEFAULT NULL,
  `status` varchar(20) NOT NULL,
  `active_marker` tinyint(1) DEFAULT NULL,
  `end_reason` varchar(500) DEFAULT NULL,
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  `created_by` bigint DEFAULT NULL,
  `updated_by` bigint DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_hostel_stays_bed_active` (`hostel_bed_id`,`active_marker`),
  UNIQUE KEY `uq_hostel_stays_student_active` (`student_id`,`active_marker`),
  KEY `idx_hostel_stays_enrollment` (`student_enrollment_id`),
  KEY `idx_hostel_stays_fee_assignment` (`student_fee_assignment_id`),
  CONSTRAINT `fk_hostel_stays_bed` FOREIGN KEY (`hostel_bed_id`) REFERENCES `hostel_beds` (`id`),
  CONSTRAINT `fk_hostel_stays_student` FOREIGN KEY (`student_id`) REFERENCES `students` (`id`),
  CONSTRAINT `fk_hostel_stays_enrollment` FOREIGN KEY (`student_enrollment_id`) REFERENCES `student_enrollments` (`id`),
  CONSTRAINT `fk_hostel_stays_fee_assignment` FOREIGN KEY (`student_fee_assignment_id`) REFERENCES `student_fee_assignments` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Not granted to any role: the module is off until the platform owner switches it on, and each school then decides
-- who gets these. Owners and ALL_FUNCTIONS roles hold them already.
INSERT INTO permissions (code, module, description, created_at, updated_at)
SELECT 'HOSTEL_VIEW', 'hostel', 'View hostels, beds and residents', NOW(6), NOW(6)
WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE code = 'HOSTEL_VIEW');
INSERT INTO permissions (code, module, description, created_at, updated_at)
SELECT 'HOSTEL_SETUP', 'hostel', 'Manage hostels, rooms, beds and wardens', NOW(6), NOW(6)
WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE code = 'HOSTEL_SETUP');
INSERT INTO permissions (code, module, description, created_at, updated_at)
SELECT 'HOSTEL_ALLOCATE', 'hostel', 'Allot, change and vacate hostel beds', NOW(6), NOW(6)
WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE code = 'HOSTEL_ALLOCATE');
