ALTER TABLE diary_sharing ADD COLUMN allow_partner_symptoms INTEGER NOT NULL DEFAULT 0
  CHECK (allow_partner_symptoms IN (0,1));
