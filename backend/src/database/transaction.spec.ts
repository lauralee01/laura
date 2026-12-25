import type { Pool } from 'pg';
import { withTransaction } from './transaction';

function setup() {
  const query = jest.fn<Promise<void>, [string]>().mockResolvedValue(undefined);
  const release = jest.fn();
  const client = { query, release };
  const pool = {
    connect: jest.fn().mockResolvedValue(client),
  } as unknown as Pool;
  return { pool, client, query, release };
}

describe('withTransaction', () => {
  it('runs work on the checked-out client and commits before returning', async () => {
    const { pool, client, query, release } = setup();
    const result = await withTransaction(pool, async (connection) => {
      expect(connection).toBe(client);
      await connection.query('SELECT 1');
      return 42;
    });
    expect(result).toBe(42);
    expect(query.mock.calls).toEqual([['BEGIN'], ['SELECT 1'], ['COMMIT']]);
    expect(release).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledWith(false);
  });

  it.each([false, true])(
    'preserves the original error when rollback failure is %s',
    async (fails) => {
      const { pool, query, release } = setup();
      const error = new Error('write failed');
      if (fails) {
        query
          .mockResolvedValueOnce(undefined)
          .mockRejectedValueOnce(new Error('disconnected'));
      }
      await expect(
        withTransaction(pool, () => Promise.reject(error)),
      ).rejects.toBe(error);
      expect(query.mock.calls).toEqual([['BEGIN'], ['ROLLBACK']]);
      expect(release).toHaveBeenCalledTimes(1);
      expect(release).toHaveBeenCalledWith(fails);
    },
  );
});
