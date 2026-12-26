CREATE TABLE `platform_configurations` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `module` varchar(50) NOT NULL,
  `name` varchar(100) NOT NULL,
  `value` text,
  `date_value` date DEFAULT NULL,
  `enabled` tinyint(1) NOT NULL DEFAULT 0,
  `is_trap_door` tinyint(1) NOT NULL DEFAULT 0,
  `description` varchar(300) DEFAULT NULL,
  `version` int NOT NULL DEFAULT 1,
  `lastmodified_date` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_platform_configurations_name` (`name`),
  KEY `idx_platform_configurations_module` (`module`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
