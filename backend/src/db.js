// ============================================================================
// MediCore Backend — PostgreSQL Bağlantı Havuzu ve Rol Katmanı
// Sorumlu: Furkan Korkmaz (@furkankorkmaz35 - 2528002008) | Issue #4
// ============================================================================

const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  host: process.env.PGHOST || 'localhost',
  port: Number(process.env.PGPORT || 5432),
  database: process.env.PGDATABASE || 'medicore_db',
  user: process.env.PGUSER || 'postgres',
  password: process.env.PGPASSWORD || '',
  max: 15,
  idleTimeoutMillis: 30000,
});

const ALLOWED_ROLES = new Set([
  'rol_hastane_admin',
  'rol_doktor',
  'rol_sekreter',
  'rol_analist',
]);

function normalizeRole(roleHeader) {
  const r = String(roleHeader || 'rol_hastane_admin').trim();
  return ALLOWED_ROLES.has(r) ? r : 'rol_hastane_admin';
}

/**
 * Seçili PostgreSQL rolü altında (SET LOCAL ROLE) işlem yürütür.
 * Issue #7 (04_roles_security_masking.sql) uygulandığında tüm GRANT/REVOKE ve RLS
 * kuralları PostgreSQL seviyesinde gerçek zamanlı olarak devreye girer.
 */
async function withRole(roleName, fn) {
  const safeRole = normalizeRole(roleName);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const roleCheck = await client.query(
      'SELECT EXISTS(SELECT 1 FROM pg_roles WHERE rolname = $1) AS ok',
      [safeRole]
    );
    if (roleCheck.rows[0]?.ok) {
      await client.query(`SET LOCAL ROLE ${safeRole}`);
    }

    const result = await fn(client, safeRole);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (_) {
      // ignore rollback errors
    }
    throw err;
  } finally {
    client.release();
  }
}

function formatPgError(err) {
  return {
    error: err.message || 'Veritabanı hatası oluştu.',
    pgCode: err.code || null,
    constraint: err.constraint || null,
    detail: err.detail || null,
    hint: err.hint || null,
  };
}

module.exports = {
  pool,
  withRole,
  normalizeRole,
  formatPgError,
  ALLOWED_ROLES,
};
