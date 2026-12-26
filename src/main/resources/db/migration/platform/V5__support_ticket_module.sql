ALTER TABLE support_tickets ADD COLUMN module VARCHAR(40) NULL;
CREATE INDEX idx_support_tickets_module ON support_tickets (module);
