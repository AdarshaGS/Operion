-- GST billing profiles: the platform's own (supplier) details - a single row, id = 1 - and one billing
-- profile per organisation (the recipient). Both are editable at any time; only future invoices are affected.

CREATE TABLE platform_company_profile (
  id bigint NOT NULL,
  legal_name varchar(200) DEFAULT NULL,
  trade_name varchar(200) DEFAULT NULL,
  address_line1 varchar(200) DEFAULT NULL,
  address_line2 varchar(200) DEFAULT NULL,
  city varchar(100) DEFAULT NULL,
  state_code char(2) DEFAULT NULL,
  pincode varchar(6) DEFAULT NULL,
  gstin varchar(15) DEFAULT NULL,
  pan varchar(10) DEFAULT NULL,
  bank_name varchar(100) DEFAULT NULL,
  bank_account_number varchar(30) DEFAULT NULL,
  bank_ifsc varchar(11) DEFAULT NULL,
  bank_branch varchar(100) DEFAULT NULL,
  logo_data_uri mediumtext,
  invoice_number_format varchar(60) NOT NULL DEFAULT 'OP/{FY}/{SEQ:4}',
  credit_note_number_format varchar(60) NOT NULL DEFAULT 'OP/CN/{FY}/{SEQ:3}',
  default_sac varchar(8) DEFAULT NULL,
  default_gst_rate decimal(5,2) NOT NULL DEFAULT 18.00,
  payment_terms_days int NOT NULL DEFAULT 15,
  invoice_footer text,
  version bigint NOT NULL DEFAULT 0,
  created_at datetime(6) NOT NULL,
  updated_at datetime(6) NOT NULL,
  created_by bigint DEFAULT NULL,
  updated_by bigint DEFAULT NULL,
  PRIMARY KEY (id)
);

INSERT INTO platform_company_profile (id, invoice_number_format, credit_note_number_format, default_gst_rate, payment_terms_days, version, created_at, updated_at)
VALUES (1, 'OP/{FY}/{SEQ:4}', 'OP/CN/{FY}/{SEQ:3}', 18.00, 15, 0, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6));

CREATE TABLE organisation_billing_profiles (
  id bigint NOT NULL AUTO_INCREMENT,
  organisation_id bigint NOT NULL,
  legal_name varchar(200) DEFAULT NULL,
  address_line1 varchar(200) DEFAULT NULL,
  address_line2 varchar(200) DEFAULT NULL,
  city varchar(100) DEFAULT NULL,
  state_code char(2) DEFAULT NULL,
  pincode varchar(6) DEFAULT NULL,
  gstin varchar(15) DEFAULT NULL,
  contact_name varchar(150) DEFAULT NULL,
  contact_email varchar(200) DEFAULT NULL,
  contact_phone varchar(30) DEFAULT NULL,
  po_number varchar(60) DEFAULT NULL,
  version bigint NOT NULL DEFAULT 0,
  created_at datetime(6) NOT NULL,
  updated_at datetime(6) NOT NULL,
  created_by bigint DEFAULT NULL,
  updated_by bigint DEFAULT NULL,
  PRIMARY KEY (id),
  CONSTRAINT uq_organisation_billing_profiles_org UNIQUE (organisation_id),
  CONSTRAINT fk_organisation_billing_profiles_org FOREIGN KEY (organisation_id) REFERENCES organisations (id)
);
