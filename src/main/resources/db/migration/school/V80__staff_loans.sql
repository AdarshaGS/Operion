-- Phase 7 payroll: staff loans / salary advances recovered through payslips.
-- No foreign key to organisations (the school database has none); FKs to other school tables are fine.
CREATE TABLE `staff_loans` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `organisation_id` bigint NOT NULL,
  `staff_profile_id` bigint NOT NULL,
  `loan_type` varchar(20) NOT NULL,
  `principal` decimal(12,2) NOT NULL,
  `monthly_installment` decimal(12,2) NOT NULL,
  `start_month` date NOT NULL,
  `status` varchar(20) NOT NULL,
  `recovered_amount` decimal(12,2) NOT NULL DEFAULT 0,
  `note` varchar(255) DEFAULT NULL,
  `close_note` varchar(255) DEFAULT NULL,
  `version` bigint NOT NULL DEFAULT 0,
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  `created_by` bigint DEFAULT NULL,
  `updated_by` bigint DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_staff_loans_org_staff_status` (`organisation_id`,`staff_profile_id`,`status`),
  CONSTRAINT `fk_staff_loans_staff` FOREIGN KEY (`staff_profile_id`) REFERENCES `staff_profiles` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `staff_loan_recoveries` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `organisation_id` bigint NOT NULL,
  `loan_id` bigint NOT NULL,
  `payroll_run_id` bigint NOT NULL,
  `payslip_id` bigint NOT NULL,
  `amount` decimal(12,2) NOT NULL,
  `recovery_month` date NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  `created_by` bigint DEFAULT NULL,
  `updated_by` bigint DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_staff_loan_recoveries_org_run` (`organisation_id`,`payroll_run_id`),
  KEY `idx_staff_loan_recoveries_loan` (`loan_id`),
  CONSTRAINT `fk_staff_loan_recoveries_loan` FOREIGN KEY (`loan_id`) REFERENCES `staff_loans` (`id`),
  CONSTRAINT `fk_staff_loan_recoveries_run` FOREIGN KEY (`payroll_run_id`) REFERENCES `payroll_runs` (`id`),
  CONSTRAINT `fk_staff_loan_recoveries_payslip` FOREIGN KEY (`payslip_id`) REFERENCES `payslips` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- A LOAN payslip line points at the loan it recovers (NULL for every other line).
ALTER TABLE `payslip_lines` ADD COLUMN `staff_loan_id` bigint DEFAULT NULL;
