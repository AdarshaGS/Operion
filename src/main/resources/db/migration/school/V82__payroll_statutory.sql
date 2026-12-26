-- Phase 9 payroll: India statutory deductions (PF, ESI, Professional Tax).
-- No foreign key to organisations (the school database has none); FKs to other school tables are fine.
-- All default rates are UNVERIFIED conveniences: the organisation's CA must confirm them before anything is enabled.

-- One row per organisation per effective date. An organisation with no row has everything disabled (the service returns defaults).
CREATE TABLE `payroll_statutory_settings` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `organisation_id` bigint NOT NULL,
  `effective_from` date NOT NULL,
  `pf_enabled` tinyint(1) NOT NULL DEFAULT 0,
  `esi_enabled` tinyint(1) NOT NULL DEFAULT 0,
  `pt_enabled` tinyint(1) NOT NULL DEFAULT 0,
  `pf_employee_rate` decimal(5,2) NOT NULL DEFAULT 12.00,
  `pf_employer_rate` decimal(5,2) NOT NULL DEFAULT 12.00,
  `pf_wage_ceiling` decimal(12,2) NOT NULL DEFAULT 15000.00,
  `pf_cap_at_ceiling` tinyint(1) NOT NULL DEFAULT 1,
  `esi_employee_rate` decimal(5,2) NOT NULL DEFAULT 0.75,
  `esi_employer_rate` decimal(5,2) NOT NULL DEFAULT 3.25,
  `esi_wage_threshold` decimal(12,2) NOT NULL DEFAULT 21000.00,
  `pt_state` varchar(50) DEFAULT NULL,
  `version` bigint NOT NULL DEFAULT 0,
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  `created_by` bigint DEFAULT NULL,
  `updated_by` bigint DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_payroll_statutory_settings_org_from` (`organisation_id`,`effective_from`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Professional Tax slabs of one state, effective-dated. max_gross is an inclusive upper limit (NULL = no upper limit);
-- month_override (1-12) replaces monthly_amount with month_override_amount in that calendar month (e.g. February).
CREATE TABLE `pt_slabs` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `organisation_id` bigint NOT NULL,
  `state` varchar(50) NOT NULL,
  `effective_from` date NOT NULL,
  `min_gross` decimal(12,2) NOT NULL,
  `max_gross` decimal(12,2) DEFAULT NULL,
  `monthly_amount` decimal(12,2) NOT NULL,
  `month_override` tinyint DEFAULT NULL,
  `month_override_amount` decimal(12,2) DEFAULT NULL,
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  `created_by` bigint DEFAULT NULL,
  `updated_by` bigint DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_pt_slabs_org_state_from` (`organisation_id`,`state`,`effective_from`,`min_gross`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Statutory identifiers and the tax regime of one staff member (the regime fields are stored for phase 10 / TDS).
CREATE TABLE `staff_statutory_details` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `organisation_id` bigint NOT NULL,
  `staff_profile_id` bigint NOT NULL,
  `pan` varchar(10) DEFAULT NULL,
  `uan` varchar(12) DEFAULT NULL,
  `esi_number` varchar(17) DEFAULT NULL,
  `pf_opt_out` tinyint(1) NOT NULL DEFAULT 0,
  `tax_regime` varchar(10) NOT NULL DEFAULT 'NEW',
  `old_regime_annual_declared` decimal(12,2) DEFAULT NULL,
  `version` bigint NOT NULL DEFAULT 0,
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  `created_by` bigint DEFAULT NULL,
  `updated_by` bigint DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_staff_statutory_details_org_staff` (`organisation_id`,`staff_profile_id`),
  KEY `idx_staff_statutory_details_staff` (`staff_profile_id`),
  CONSTRAINT `fk_staff_statutory_details_staff` FOREIGN KEY (`staff_profile_id`) REFERENCES `staff_profiles` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Employer contributions and the wages they were computed on; NULL when the statutory item did not apply.
-- They are information only: they never enter gross, deductions or net pay.
ALTER TABLE `payslips`
  ADD COLUMN `employer_pf` decimal(12,2) DEFAULT NULL,
  ADD COLUMN `employer_esi` decimal(12,2) DEFAULT NULL,
  ADD COLUMN `pf_wage` decimal(12,2) DEFAULT NULL,
  ADD COLUMN `esi_wage` decimal(12,2) DEFAULT NULL;
