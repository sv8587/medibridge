import 'dotenv/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export const createPool = () => {
  if (!global._postgresPool) {
    const connectionString = process.env['DATABASE_URL'];

    if (!connectionString) {
      throw new Error('DATABASE_URL must be set to connect to the PostgreSQL database.');
    }

    global._postgresPool = new Pool({
      connectionString,
      // Supabase PostgreSQL requires TLS. For production, use the provider's
      // recommended connection string and certificate verification settings.
      ssl: { rejectUnauthorized: false },
      // Serverless instances should keep a very small pool. Supabase's
      // Session Pooler handles connection multiplexing across instances.
      max: 1,
      connectionTimeoutMillis: 10000,
      idleTimeoutMillis: 10000,
      allowExitOnIdle: true,
    });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle PostgreSQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });
