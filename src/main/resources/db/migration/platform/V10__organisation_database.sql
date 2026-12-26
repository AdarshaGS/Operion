CREATE TABLE `organisation_database` (
  `organisation_id` bigint NOT NULL,
  `mode` varchar(20) NOT NULL,
  `jdbc_url` varchar(500) DEFAULT NULL,
  `username` varchar(100) DEFAULT NULL,
  `password_enc` text,
  `status` varchar(20) NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  PRIMARY KEY (`organisation_id`),
  CONSTRAINT `fk_organisation_database_organisation` FOREIGN KEY (`organisation_id`) REFERENCES `organisations` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
