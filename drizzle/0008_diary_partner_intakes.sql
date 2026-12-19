ALTER TABLE diary_sharing ADD COLUMN allow_partner_medications INTEGER NOT NULL DEFAULT 1
  CHECK (allow_partner_medications IN (0,1));

CREATE INDEX diary_meal_group ON diary_entry(person, COALESCE(json_extract(data, '$.groupId'), id))
  WHERE kind = 'meal' AND deleted = 0;
