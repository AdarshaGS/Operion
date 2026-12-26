-- Versioned, immutable pricing model: saving inserts a new pricing_models row (version = max + 1)
-- with its slabs; the current model is the highest version. Platform-level, not organisation-scoped.

CREATE TABLE pricing_models (
  id bigint NOT NULL AUTO_INCREMENT,
  version int NOT NULL,
  calculation_method varchar(20) NOT NULL,
  minimum_annual_price decimal(12,2) NOT NULL,
  terms_per_year int NOT NULL,
  notes text,
  created_by_platform_admin_id bigint DEFAULT NULL,
  created_at datetime(6) NOT NULL,
  updated_at datetime(6) NOT NULL,
  created_by bigint DEFAULT NULL,
  updated_by bigint DEFAULT NULL,
  PRIMARY KEY (id),
  CONSTRAINT uq_pricing_models_version UNIQUE (version)
);

CREATE TABLE pricing_model_slabs (
  id bigint NOT NULL AUTO_INCREMENT,
  pricing_model_id bigint NOT NULL,
  sort_order int NOT NULL,
  label varchar(50) NOT NULL,
  min_students int NOT NULL,
  max_students int DEFAULT NULL,
  per_student_per_month decimal(12,2) NOT NULL,
  setup_fee decimal(12,2) NOT NULL,
  created_at datetime(6) NOT NULL,
  updated_at datetime(6) NOT NULL,
  created_by bigint DEFAULT NULL,
  updated_by bigint DEFAULT NULL,
  PRIMARY KEY (id),
  KEY idx_pricing_model_slabs_model (pricing_model_id),
  CONSTRAINT fk_pricing_model_slabs_model FOREIGN KEY (pricing_model_id) REFERENCES pricing_models (id)
);

INSERT INTO pricing_models (id, version, calculation_method, minimum_annual_price, terms_per_year, notes, created_at, updated_at)
VALUES (1, 1, 'WHOLE_SCHOOL', 20000.00, 3,
  CONCAT('One-time setup fee covers importing students, parents, classes, fee structures and staff from Excel.', CHAR(10), 'SMS, WhatsApp and payment-gateway charges are billed at cost.', CHAR(10), 'All modules are included in every slab.'),
  CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6));

INSERT INTO pricing_model_slabs (pricing_model_id, sort_order, label, min_students, max_students, per_student_per_month, setup_fee, created_at, updated_at) VALUES
  (1, 1, 'Up to 500', 1, 500, 12.00, 5000.00, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
  (1, 2, '501–1,500', 501, 1500, 10.00, 10000.00, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
  (1, 3, '1,500+', 1501, NULL, 8.00, 20000.00, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6));
