-- Phase 10 payroll: monthly income-tax deduction at source (TDS) on salary.
-- No foreign key to organisations (the school database has none).
-- Every default number the application copies into these tables is an UNVERIFIED default: the CA must confirm it.

-- One row per organisation per effective date (the 1st of a month). An organisation with no row has TDS disabled.
CREATE TABLE `tds_settings` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `organisation_id` bigint NOT NULL,
  `effective_from` date NOT NULL,
  `financial_year_start` date NOT NULL,
  `tds_enabled` tinyint(1) NOT NULL DEFAULT 0,
  `new_regime_standard_deduction` decimal(12,2) NOT NULL DEFAULT 0.00,
  `old_regime_standard_deduction` decimal(12,2) NOT NULL DEFAULT 0.00,
  `rebate_87a_new_limit` decimal(12,2) NOT NULL DEFAULT 0.00,
  `rebate_87a_new_max` decimal(12,2) NOT NULL DEFAULT 0.00,
  `rebate_87a_old_limit` decimal(12,2) NOT NULL DEFAULT 0.00,
  `rebate_87a_old_max` decimal(12,2) NOT NULL DEFAULT 0.00,
  `cess_rate` decimal(5,2) NOT NULL DEFAULT 0.00,
  `no_pan_rate` decimal(5,2) NOT NULL DEFAULT 20.00,
  `version` bigint NOT NULL DEFAULT 0,
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  `created_by` bigint DEFAULT NULL,
  `updated_by` bigint DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_tds_settings_org_from` (`organisation_id`,`effective_from`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Income-tax slabs of one regime (NEW or OLD) for one financial year. max_income is an inclusive upper limit (NULL = no limit);
-- the rate is a percentage applied to the part of the taxable income inside the slab.
CREATE TABLE `tds_slabs` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `organisation_id` bigint NOT NULL,
  `financial_year_start` date NOT NULL,
  `regime` varchar(10) NOT NULL,
  `min_income` decimal(14,2) NOT NULL,
  `max_income` decimal(14,2) DEFAULT NULL,
  `rate` decimal(5,2) NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  `created_by` bigint DEFAULT NULL,
  `updated_by` bigint DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_tds_slabs_org_fy_regime` (`organisation_id`,`financial_year_start`,`regime`,`min_income`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- The TDS working shown on a payslip: projected tax for the whole year and TDS deducted before this month (NULL = TDS did not apply).
ALTER TABLE `payslips`
  ADD COLUMN `tds_projected_annual_tax` decimal(12,2) DEFAULT NULL,
  ADD COLUMN `tds_ytd_before` decimal(12,2) DEFAULT NULL;

-- Basic part of an ARREARS line (PF wage). NULL on lines created before this existed: the whole amount is then used.
ALTER TABLE `payslip_lines`
  ADD COLUMN `basic_share` decimal(12,2) DEFAULT NULL;
