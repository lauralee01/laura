ALTER TABLE session_preferences
ADD COLUMN IF NOT EXISTS pending_action JSONB;