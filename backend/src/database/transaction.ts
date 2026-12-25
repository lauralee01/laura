import type { Pool, PoolClient } from 'pg';

/** Use the supplied client for every query in the transaction. */
export async function withTransaction<T>(
  pool: Pool,
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  let discard = false;
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Never return a client with uncertain transaction state to the pool.
      discard = true;
    }
    throw error;
  } finally {
    client.release(discard);
  }
}
