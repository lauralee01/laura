-- Step 5b: data is owned by a user, not an anonymous session.
-- Renames `session_id` -> `user_id` and `session_preferences` -> `user_preferences`.
-- Guarded so it is safe on any database state (fresh, existing, or half-migrated).
-- Data is not changed here; the clean sweep and foreign keys come in step 7.

DO $$
DECLARE
  t text;
BEGIN
  -- Columns
  FOREACH t IN ARRAY ARRAY[
    'conversations',
    'writing_drafts',
    'google_oauth_tokens',
    'oauth_states',
    'session_preferences'
  ]
  LOOP
    IF EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = t
        AND column_name = 'session_id'
    ) THEN
      EXECUTE format('ALTER TABLE %I RENAME COLUMN session_id TO user_id', t);
    END IF;
  END LOOP;

  -- Table
  IF to_regclass('public.session_preferences') IS NOT NULL
     AND to_regclass('public.user_preferences') IS NULL THEN
    ALTER TABLE session_preferences RENAME TO user_preferences;
  END IF;

  -- Constraints on the renamed table
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = to_regclass('public.user_preferences')
      AND conname = 'session_preferences_tone_check'
  ) THEN
    ALTER TABLE user_preferences
      RENAME CONSTRAINT session_preferences_tone_check TO user_preferences_tone_check;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = to_regclass('public.user_preferences')
      AND conname = 'session_preferences_meeting_minutes_check'
  ) THEN
    ALTER TABLE user_preferences
      RENAME CONSTRAINT session_preferences_meeting_minutes_check
      TO user_preferences_meeting_minutes_check;
  END IF;

  -- Indexes
  IF to_regclass('public.session_preferences_pkey') IS NOT NULL THEN
    ALTER INDEX session_preferences_pkey RENAME TO user_preferences_pkey;
  END IF;

  IF to_regclass('public.idx_conversations_session_id') IS NOT NULL THEN
    ALTER INDEX idx_conversations_session_id RENAME TO idx_conversations_user_id;
  END IF;

  IF to_regclass('public.idx_writing_drafts_session_updated') IS NOT NULL THEN
    ALTER INDEX idx_writing_drafts_session_updated RENAME TO idx_writing_drafts_user_updated;
  END IF;
END $$;
