import { neon } from '@neondatabase/serverless';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set');
const client = neon(url);

/** Parameterised query ($1, $2 ...). Values never go into the SQL text, so there is no SQL injection. */
export async function q<T = Record<string, any>>(text: string, params: unknown[] = []): Promise<T[]> {
  return (await client.query(text, params)) as T[];
}

export const dbSecret = url;
