import pg from 'pg';
import { env } from '../config/env.js';
import path from 'path';
import fs from 'fs';
import { AsyncLocalStorage } from 'node:async_hooks';

let clientInstance = null;
let isPool = false;
const transactionContext = new AsyncLocalStorage();

export async function getDb() {
  if (clientInstance) return clientInstance;

  if (env.DATABASE_URL && env.NODE_ENV !== 'test') {
    try {
      const pool = new pg.Pool({
        connectionString: env.DATABASE_URL,
        ssl: env.DATABASE_URL.includes('supabase') ? { rejectUnauthorized: false } : undefined,
        connectionTimeoutMillis: 6000
      });
      // Test connection
      const res = await pool.query('SELECT NOW()');
      console.log('Connected to remote PostgreSQL (pg pool):', res.rows[0].now);
      isPool = true;
      clientInstance = pool;
      return pool;
    } catch (err) {
      console.warn(`⚠️ Remote PostgreSQL connection failed (${err.message}). Falling back to embedded local PostgreSQL (PGlite)...`);
    }
  }

  // Use embedded PGlite for local development/test only when DATABASE_URL is absent
  const { PGlite } = await import('@electric-sql/pglite');
  const dataDir = env.NODE_ENV === 'test' ? undefined : path.resolve(process.cwd(), env.PG_DATA_DIR);
  if (dataDir && !fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  console.log(`Starting embedded PostgreSQL (PGlite) ${dataDir ? `at ${dataDir}` : 'in-memory'}...`);
  const pglite = new PGlite(dataDir);
  await pglite.waitReady;
  console.log('Embedded PostgreSQL (PGlite) ready.');
  isPool = false;
  clientInstance = pglite;
  return pglite;
}

export async function query(text, params = []) {
  const scopedQuery = transactionContext.getStore();
  if (scopedQuery) return scopedQuery(text, params);
  const db = await getDb();
  if (isPool) {
    const result = await db.query(text, params);
    return {
      rows: result.rows,
      rowCount: result.rowCount
    };
  } else {
    const result = await db.query(text, params);
    return {
      rows: result.rows || [],
      rowCount: result.affectedRows ?? (result.rows ? result.rows.length : 0)
    };
  }
}

export async function exec(sql) {
  const db = await getDb();
  if (isPool) {
    return await db.query(sql);
  } else {
    // PGlite has dedicated .exec() for multi-statement SQL
    return await db.exec(sql);
  }
}

export async function transaction(callback) {
  const scopedQuery = transactionContext.getStore();
  if (scopedQuery) return callback(scopedQuery);
  const db = await getDb();
  if (isPool) {
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      const txQuery = async (t, p = []) => {
        const res = await client.query(t, p);
        return { rows: res.rows, rowCount: res.rowCount };
      };
      const result = await transactionContext.run(txQuery, () => callback(txQuery));
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } else {
    return db.transaction(async tx => {
      const txQuery = async (text, params = []) => {
        const result = await tx.query(text, params);
        return { rows: result.rows || [], rowCount: result.affectedRows ?? result.rows?.length ?? 0 };
      };
      return transactionContext.run(txQuery, () => callback(txQuery));
    });
  }
}

export async function closeDb() {
  if (clientInstance) {
    if (isPool) {
      await clientInstance.end();
    } else {
      await clientInstance.close();
    }
    clientInstance = null;
  }
}
