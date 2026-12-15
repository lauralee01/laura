import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { UserPreferencesService } from '../src/chat/user-preferences.service';
import { PendingRequestService } from '../src/chat/pending-request.service';

const connectionString = process.env.PENDING_TEST_DATABASE_URL;
const databaseSuite = connectionString ? describe : describe.skip;

databaseSuite('PostgreSQL pending state', () => {
  const schema = 'pending_' + randomUUID().replaceAll('-', '');
  const db = new Pool({ connectionString });
  let prefs: UserPreferencesService;
  let requests: PendingRequestService;

  beforeAll(async () => {
    await db.query(`CREATE SCHEMA ${schema}`);
    await db.query(`CREATE TABLE ${schema}.user_preferences (
      user_id text PRIMARY KEY, pending_action jsonb, updated_at timestamptz
    )`);
    const url = new URL(connectionString!);
    url.searchParams.set('options', '-c search_path=' + schema);
    const previous = process.env.DATABASE_URL;
    try {
      process.env.DATABASE_URL = url.href;
      prefs = new UserPreferencesService();
      requests = new PendingRequestService(prefs);
    } finally {
      if (previous === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = previous;
    }
  });

  afterAll(async () => {
    await prefs?.onModuleDestroy();
    await db.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await db.end();
  });

  const base = {
    originalMessage: 'test',
    payload: {},
    missingSlots: [],
    collectedSlots: {},
  };

  it('preserves concurrent first writes, including separate tool and contact entries', async () => {
    const id = randomUUID();
    await Promise.all([
      prefs.setLastEmailDraft(id, {
        draftId: 'draft',
        recipients: [],
        subject: 'test',
        body: 'text',
      }),
      requests.setPending(id, { ...base, actionType: 'email_send' }),
      requests.setPending(id, { ...base, actionType: 'calendar_create' }),
      ...['Alice', 'Bob'].map((name) =>
        prefs.upsertEmailContact(id, 'chat', name, name + '@example.com'),
      ),
    ]);
    expect((await prefs.getLastEmailDraft(id))?.draftId).toBe('draft');
    expect(Object.keys(await requests.snapshotTools(id)).sort()).toEqual([
      'calendar_create',
      'email_send',
    ]);
    for (const name of ['Alice', 'Bob']) {
      expect((await prefs.findEmailContact(id, 'chat', name))?.name).toBe(name);
    }
    await Promise.all([
      requests.clearPending(id, 'email_send'),
      prefs.clearLastEmailDraft(id),
    ]);
    expect(await prefs.getLastEmailDraft(id)).toBeNull();
    expect(Object.keys(await requests.snapshotTools(id))).toEqual([
      'calendar_create',
    ]);
  });

  it('keeps a renewal when pruning an expired bootstrap snapshot', async () => {
    const id = randomUUID();
    const actionType = 'email_send';
    await requests.setPending(id, { ...base, actionType, ttlMs: -1 });
    const stale = await prefs.getToolPendingMap(id);
    expect(stale.email_send).toBeDefined();
    await requests.setPending(id, { ...base, actionType });
    await requests.activateToolsSnapshot(id, stale);
    expect(await requests.getPending(id, actionType)).toBeTruthy();
  });
});
