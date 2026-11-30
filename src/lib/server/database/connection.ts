import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { env } from '$env/dynamic/private';

// Import PostgreSQL schema
import * as schema from './schema.js';

// Database type from environment (default to postgres)
const dbType = env.DATABASE_TYPE || 'postgres';

// PostgreSQL connection (runtime env; no build-time inlining)
const connectionString = env.DATABASE_URL || 'postgresql://localhost:5432/singuage';
const pg = postgres(connectionString);
const db = drizzle(pg, { schema });

// Export database instance
export { db };

// Export raw database instance if needed
export { pg };

// Export database type
export const databaseType = dbType;

// Export schema
export { schema };
