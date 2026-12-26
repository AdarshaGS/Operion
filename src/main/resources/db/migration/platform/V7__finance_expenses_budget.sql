CREATE TABLE `expense_categories` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `name` varchar(100) NOT NULL,
  `cost_type` varchar(20) NOT NULL,
  `sort_order` int NOT NULL,
  `active` tinyint(1) NOT NULL DEFAULT 1,
  `version` bigint NOT NULL DEFAULT 0,
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  `created_by` bigint DEFAULT NULL,
  `updated_by` bigint DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_expense_categories_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `expenses` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `expense_date` date NOT NULL,
  `category_id` bigint NOT NULL,
  `vendor` varchar(150) NOT NULL,
  `amount_excl_gst` decimal(12,2) NOT NULL,
  `gst_paid` decimal(12,2) NOT NULL DEFAULT 0,
  `payment_mode` varchar(20) NOT NULL,
  `reference` varchar(100) DEFAULT NULL,
  `note` varchar(1000) DEFAULT NULL,
  `repeats_monthly` tinyint(1) NOT NULL DEFAULT 0,
  `series_id` bigint DEFAULT NULL,
  `version` bigint NOT NULL DEFAULT 0,
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  `created_by` bigint DEFAULT NULL,
  `updated_by` bigint DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_expenses_date` (`expense_date`),
  KEY `idx_expenses_series` (`series_id`),
  CONSTRAINT `fk_expenses_category` FOREIGN KEY (`category_id`) REFERENCES `expense_categories` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `budget_lines` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `financial_year` char(5) NOT NULL,
  `category_id` bigint NOT NULL,
  `amount` decimal(12,2) NOT NULL,
  `notes` varchar(500) DEFAULT NULL,
  `version` bigint NOT NULL DEFAULT 0,
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  `created_by` bigint DEFAULT NULL,
  `updated_by` bigint DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_budget_lines_fy_category` (`financial_year`, `category_id`),
  CONSTRAINT `fk_budget_lines_category` FOREIGN KEY (`category_id`) REFERENCES `expense_categories` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Seed: the operator's own FY 26-27 budget (total 4,12,200.00). Every row is editable from the Expenses page.
INSERT INTO `expense_categories` (`name`, `cost_type`, `sort_order`, `active`, `version`, `created_at`, `updated_at`) VALUES
  ('AWS base (servers, DB, backups)', 'SHARED_FIXED', 1, 1, 0, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
  ('AWS usage (grows with students)', 'PER_STUDENT', 2, 1, 0, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
  ('Technical support', 'SHARED_FIXED', 3, 1, 0, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
  ('Maintenance', 'SHARED_FIXED', 4, 1, 0, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
  ('Deployment management', 'PER_SCHOOL', 5, 1, 0, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
  ('Training and adoption', 'PER_SCHOOL', 6, 1, 0, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
  ('Travel and meetings', 'PER_SCHOOL', 7, 1, 0, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
  ('Customer acquisition', 'SHARED_FIXED', 8, 1, 0, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
  ('Referral commission', 'PER_SCHOOL', 9, 1, 0, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
  ('Sponsorship', 'SHARED_FIXED', 10, 1, 0, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
  ('Administration', 'SHARED_FIXED', 11, 1, 0, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
  ('Contingency', 'SHARED_FIXED', 12, 1, 0, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6));

INSERT INTO `budget_lines` (`financial_year`, `category_id`, `amount`, `version`, `created_at`, `updated_at`)
SELECT '26-27', c.`id`, b.`amount`, 0, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)
FROM `expense_categories` c
JOIN (
  SELECT 'AWS base (servers, DB, backups)' AS `name`, 235200.00 AS `amount`
  UNION ALL SELECT 'AWS usage (grows with students)', 0.00
  UNION ALL SELECT 'Technical support', 36000.00
  UNION ALL SELECT 'Maintenance', 30000.00
  UNION ALL SELECT 'Deployment management', 12000.00
  UNION ALL SELECT 'Training and adoption', 18000.00
  UNION ALL SELECT 'Travel and meetings', 24000.00
  UNION ALL SELECT 'Customer acquisition', 15000.00
  UNION ALL SELECT 'Referral commission', 15000.00
  UNION ALL SELECT 'Sponsorship', 6000.00
  UNION ALL SELECT 'Administration', 6000.00
  UNION ALL SELECT 'Contingency', 15000.00
) b ON b.`name` COLLATE utf8mb4_0900_ai_ci = c.`name`;
