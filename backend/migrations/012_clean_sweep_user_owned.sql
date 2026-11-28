-- Step 7: clean sweep (docs/AUTH_MIGRATION_PLAN.md, section 3.5).
-- Every row keyed by an anonymous session id is deleted. Accounts (users, auth_sessions) are kept.
-- Each user-owned table then gets a foreign key to users(id), so deleting an account removes its data.
-- This wipes existing chats, memories, drafts, preferences and Google connections. Users reconnect once.

TRUNCATE TABLE
  messages,
  conversations,
  memories,
  writing_drafts,
  oauth_states,
  google_oauth_tokens,
  user_preferences
RESTART IDENTITY;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'conversations',
    'memories',
    'writing_drafts',
    'oauth_states',
    'google_oauth_tokens',
    'user_preferences'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_constraint
      WHERE conname = t || '_user_id_fkey'
    ) THEN
      EXECUTE format(
        'ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE',
        t,
        t || '_user_id_fkey'
      );
    END IF;
  END LOOP;
END $$;
