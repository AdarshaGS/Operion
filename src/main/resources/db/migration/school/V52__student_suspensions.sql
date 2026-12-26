-- Dated suspension / long-leave records on a student. The student's own status is NOT changed (stays ACTIVE), so
-- billing, exports, promotion and exit are unaffected. Insert-only apart from the one-time ended_on.
CREATE TABLE student_suspensions (
  id bigint NOT NULL AUTO_INCREMENT,
  organisation_id bigint NOT NULL,
  student_id bigint NOT NULL,
  kind varchar(20) NOT NULL,
  from_date date NOT NULL,
  to_date date DEFAULT NULL,
  reason varchar(500) NOT NULL,
  approved_by bigint DEFAULT NULL,
  ended_on date DEFAULT NULL,
  created_at datetime(6) NOT NULL,
  updated_at datetime(6) NOT NULL,
  created_by bigint DEFAULT NULL,
  updated_by bigint DEFAULT NULL,
  PRIMARY KEY (id),
  KEY fk_student_suspensions_organisation (organisation_id),
  KEY idx_student_suspensions_student (student_id, from_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

INSERT INTO permissions (code, module, description, created_at, updated_at)
SELECT 'STUDENT_SUSPEND', 'student', 'Record student suspensions and long leave', NOW(6), NOW(6)
WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE code = 'STUDENT_SUSPEND');

-- Grant it wherever STUDENT_EXIT_MANAGE is already granted (existing roles and the role templates).
INSERT INTO role_permissions (role_id, permission_id)
    SELECT rp.role_id, np.id
    FROM role_permissions rp
    JOIN permissions op ON op.id = rp.permission_id AND op.code = 'STUDENT_EXIT_MANAGE'
    JOIN permissions np ON np.code = 'STUDENT_SUSPEND'
    WHERE NOT EXISTS (SELECT 1 FROM role_permissions x WHERE x.role_id = rp.role_id AND x.permission_id = np.id);

UPDATE school_template_master_items
    SET permission_codes = CONCAT(permission_codes, ',STUDENT_SUSPEND')
    WHERE category = 'ROLE' AND permission_codes IS NOT NULL
      AND FIND_IN_SET('STUDENT_EXIT_MANAGE', permission_codes) > 0 AND FIND_IN_SET('STUDENT_SUSPEND', permission_codes) = 0;
UPDATE school_template_items
    SET permission_codes = CONCAT(permission_codes, ',STUDENT_SUSPEND')
    WHERE category = 'ROLE' AND permission_codes IS NOT NULL
      AND FIND_IN_SET('STUDENT_EXIT_MANAGE', permission_codes) > 0 AND FIND_IN_SET('STUDENT_SUSPEND', permission_codes) = 0;
