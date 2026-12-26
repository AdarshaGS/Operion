-- GST invoicing: extends platform_invoices (DRAFT/ISSUED/PAID/CANCELLED, credit notes), adds invoice lines and the numbering counters.
ALTER TABLE `platform_invoices`
  ADD COLUMN `document_type` varchar(20) NOT NULL DEFAULT 'INVOICE',
  ADD COLUMN `legacy` tinyint(1) NOT NULL DEFAULT 0,
  ADD COLUMN `invoice_number` varchar(16) DEFAULT NULL,
  ADD COLUMN `financial_year` char(5) DEFAULT NULL,
  ADD COLUMN `sequence_no` int DEFAULT NULL,
  ADD COLUMN `invoice_date` date DEFAULT NULL,
  ADD COLUMN `place_of_supply` char(2) DEFAULT NULL,
  ADD COLUMN `supply_type` varchar(10) DEFAULT NULL,
  ADD COLUMN `currency` char(3) DEFAULT 'INR',
  ADD COLUMN `taxable_total` decimal(12,2) DEFAULT NULL,
  ADD COLUMN `cgst_total` decimal(12,2) DEFAULT NULL,
  ADD COLUMN `sgst_total` decimal(12,2) DEFAULT NULL,
  ADD COLUMN `igst_total` decimal(12,2) DEFAULT NULL,
  ADD COLUMN `round_off` decimal(12,2) DEFAULT NULL,
  ADD COLUMN `supplier_snapshot` text,
  ADD COLUMN `recipient_snapshot` text,
  ADD COLUMN `original_invoice_id` bigint DEFAULT NULL,
  ADD COLUMN `corrected_from_id` bigint DEFAULT NULL,
  ADD COLUMN `cancel_reason` varchar(500) DEFAULT NULL,
  ADD COLUMN `cancelled_at` datetime(6) DEFAULT NULL,
  ADD COLUMN `notes` varchar(1000) DEFAULT NULL,
  ADD COLUMN `po_number` varchar(100) DEFAULT NULL,
  ADD COLUMN `version` bigint NOT NULL DEFAULT 0,
  MODIFY COLUMN `issued_at` datetime(6) NULL;

-- Every row that exists before this migration is a pre-GST invoice.
UPDATE `platform_invoices` SET `legacy` = 1;

ALTER TABLE `platform_invoices`
  ADD CONSTRAINT `uk_platform_invoices_type_number` UNIQUE (`document_type`, `invoice_number`);

CREATE TABLE `platform_invoice_lines` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `invoice_id` bigint NOT NULL,
  `line_no` int NOT NULL,
  `description` varchar(500) NOT NULL,
  `sac` varchar(10) DEFAULT NULL,
  `quantity` decimal(12,3) NOT NULL,
  `unit_price` decimal(12,2) NOT NULL,
  `discount` decimal(12,2) NOT NULL,
  `gst_rate` decimal(5,2) NOT NULL,
  `taxable_value` decimal(12,2) NOT NULL,
  `cgst` decimal(12,2) NOT NULL,
  `sgst` decimal(12,2) NOT NULL,
  `igst` decimal(12,2) NOT NULL,
  `line_total` decimal(12,2) NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  `created_by` bigint DEFAULT NULL,
  `updated_by` bigint DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_platform_invoice_lines_invoice` (`invoice_id`),
  CONSTRAINT `fk_platform_invoice_lines_invoice` FOREIGN KEY (`invoice_id`) REFERENCES `platform_invoices` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `platform_document_counters` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `document_type` varchar(20) NOT NULL,
  `financial_year` char(5) NOT NULL,
  `next_number` bigint NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  `created_by` bigint DEFAULT NULL,
  `updated_by` bigint DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_platform_document_counters_type_fy` (`document_type`, `financial_year`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
