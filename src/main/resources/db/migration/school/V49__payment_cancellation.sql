-- Payment cancellation: staff can void a CLEARED payment entered by mistake (status CANCELLED). The books are
-- reversed like a bounce, the receipt number is kept and never reused. Permission seeded to no role (owners bypass).
ALTER TABLE payments
    ADD COLUMN cancel_reason VARCHAR(500) NULL,
    ADD COLUMN cancel_approved_by BIGINT NULL,
    ADD COLUMN cancelled_at DATETIME(6) NULL,
    ADD COLUMN cancelled_by_user_id BIGINT NULL;

INSERT IGNORE INTO permissions (code, module, description, created_at, updated_at) VALUES
    ('FEE_PAYMENT_CANCEL', 'finance', 'Cancel a cleared fee payment entered by mistake (reverses the books; does not return money)', NOW(6), NOW(6));
