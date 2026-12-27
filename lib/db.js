import postgres from 'postgres';

// One pooled client per server instance. prepare:false is needed for Supabase's transaction pooler.
let sql;
export function db() {
  if (!sql) {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
    sql = postgres(process.env.DATABASE_URL, { prepare: false, max: 5, idle_timeout: 20, connect_timeout: 15 });
  }
  return sql;
}
