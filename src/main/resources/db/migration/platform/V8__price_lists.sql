CREATE TABLE `price_lists` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `list_version` int NOT NULL,
  `minimum_annual_amount` decimal(12,2) NOT NULL,
  `setup_fee` decimal(12,2) NOT NULL,
  `terms_per_year` int NOT NULL,
  `quote_terms` text NOT NULL,
  `change_note` varchar(300) DEFAULT NULL,
  `published_at` datetime(6) NOT NULL,
  `published_by_platform_admin_id` bigint DEFAULT NULL,
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  `created_by` bigint DEFAULT NULL,
  `updated_by` bigint DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_price_lists_list_version` (`list_version`),
  CONSTRAINT `chk_price_lists_terms` CHECK (`terms_per_year` IN (1,2,3,4,6,12)),
  CONSTRAINT `chk_price_lists_amounts` CHECK (`minimum_annual_amount` >= 0 AND `setup_fee` >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `price_list_packs` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `price_list_id` bigint NOT NULL,
  `code` varchar(30) NOT NULL,
  `name` varchar(100) NOT NULL,
  `description` varchar(300) DEFAULT NULL,
  `core` tinyint(1) NOT NULL DEFAULT 0,
  `price_per_student_per_year` decimal(10,2) NOT NULL,
  `sort_order` int NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  `created_by` bigint DEFAULT NULL,
  `updated_by` bigint DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_price_list_packs_list_code` (`price_list_id`, `code`),
  CONSTRAINT `fk_price_list_packs_list` FOREIGN KEY (`price_list_id`) REFERENCES `price_lists` (`id`),
  CONSTRAINT `chk_price_list_packs_price` CHECK (`price_per_student_per_year` >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `price_list_pack_modules` (
  `pack_id` bigint NOT NULL,
  `module_code` varchar(40) NOT NULL,
  PRIMARY KEY (`pack_id`, `module_code`),
  CONSTRAINT `fk_price_list_pack_modules_pack` FOREIGN KEY (`pack_id`) REFERENCES `price_list_packs` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `price_list_discount_slabs` (
  `price_list_id` bigint NOT NULL,
  `min_students` int NOT NULL,
  `discount_percent` decimal(5,2) NOT NULL,
  PRIMARY KEY (`price_list_id`, `min_students`),
  CONSTRAINT `fk_price_list_discount_slabs_list` FOREIGN KEY (`price_list_id`) REFERENCES `price_lists` (`id`),
  CONSTRAINT `chk_price_list_discount_slabs` CHECK (`min_students` >= 1 AND `discount_percent` > 0 AND `discount_percent` <= 90)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

ALTER TABLE `crm_leads` ADD COLUMN `interested_packs` varchar(300) DEFAULT NULL;

INSERT INTO `price_lists` (`id`, `list_version`, `minimum_annual_amount`, `setup_fee`, `terms_per_year`, `quote_terms`, `change_note`, `published_at`, `created_at`, `updated_at`)
VALUES (1, 1, 20000.00, 10000.00, 3,
  'Prices are reviewed every year. Shared hosting costs are split across all schools on Operion, so this price may come down at renewal as more schools join. Prices exclude GST at 18%.',
  'Initial price list', CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6));

INSERT INTO `price_list_packs` (`price_list_id`, `code`, `name`, `description`, `core`, `price_per_student_per_year`, `sort_order`, `created_at`, `updated_at`) VALUES
  (1, 'CORE', 'Core', 'Dashboard, students and admissions, academics, attendance, certificates, members and roles, settings, parent and teacher portals.', 1, 100.00, 1, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
  (1, 'ACADEMICS_PLUS', 'Academics+', 'Examinations, learning and library.', 0, 30.00, 2, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
  (1, 'FEES_OPS', 'Fees & operations', 'Fees, transport, communication, messaging and reports.', 0, 40.00, 3, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
  (1, 'STORES', 'Stores', 'Inventory, purchase and sales.', 0, 10.00, 4, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
  (1, 'STAFF', 'Staff', 'HR, payroll and performance.', 0, 15.00, 5, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6));

INSERT INTO `price_list_pack_modules` (`pack_id`, `module_code`)
SELECT p.`id`, m.`module_code`
FROM `price_list_packs` p
JOIN (
  SELECT 'CORE' AS `pack`, 'DASHBOARD' AS `module_code`
  UNION ALL SELECT 'CORE', 'STUDENTS' UNION ALL SELECT 'CORE', 'ACADEMICS' UNION ALL SELECT 'CORE', 'ATTENDANCE' UNION ALL SELECT 'CORE', 'COMPLIANCE'
  UNION ALL SELECT 'ACADEMICS_PLUS', 'EXAMINATIONS' UNION ALL SELECT 'ACADEMICS_PLUS', 'LEARNING' UNION ALL SELECT 'ACADEMICS_PLUS', 'LIBRARY'
  UNION ALL SELECT 'FEES_OPS', 'FEES' UNION ALL SELECT 'FEES_OPS', 'TRANSPORT' UNION ALL SELECT 'FEES_OPS', 'COMMUNICATION'
  UNION ALL SELECT 'FEES_OPS', 'MESSAGING' UNION ALL SELECT 'FEES_OPS', 'REPORTS'
  UNION ALL SELECT 'STORES', 'INVENTORY' UNION ALL SELECT 'STORES', 'PURCHASE' UNION ALL SELECT 'STORES', 'SALES'
  UNION ALL SELECT 'STAFF', 'HR' UNION ALL SELECT 'STAFF', 'PAYROLL' UNION ALL SELECT 'STAFF', 'PERFORMANCE'
) m ON m.`pack` COLLATE utf8mb4_0900_ai_ci = p.`code`
WHERE p.`price_list_id` = 1;

INSERT INTO `price_list_discount_slabs` (`price_list_id`, `min_students`, `discount_percent`) VALUES (1, 2000, 10.00);
