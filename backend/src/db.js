// ============================================================================
// MediCore Backend — PostgreSQL Bağlantı Havuzu ve Rol Katmanı
// Sorumlu: Ali Polatzada (@elipoladzade-coder - 242802084) | Issue #4
// ============================================================================

const crypto = require('crypto');
const { Pool, types } = require('pg');
require('dotenv').config();

// PostgreSQL DATE (OID 1082) tipini JS Date nesnesine çevirmeden 'YYYY-MM-DD'
// metni olarak döndür — GMT+3 saat diliminde 1 gün geri kayma hatasını önler.
types.setTypeParser(1082, (val) => val);

// Bağlantı havuzu (Connection Pool): Her HTTP isteğinde yeniden TCP bağlantısı
// açmak yerine en fazla 15 hazır PostgreSQL bağlantısını paylaşarak hız kazandırır.
const pool = new Pool({
  host: process.env.PGHOST || 'localhost',
  port: Number(process.env.PGPORT || 5432),
  database: process.env.PGDATABASE || 'medicore_db',
  user: process.env.PGUSER || 'postgres',
  password: process.env.PGPASSWORD || '',
  max: 15,
  idleTimeoutMillis: 30000,
});

// SQL Injection koruması: Yalnızca tanımlı 4 PostgreSQL rolüne geçişe izin verilir.
const ALLOWED_ROLES = new Set([
  'rol_hastane_admin',
  'rol_doktor',
  'rol_sekreter',
  'rol_analist',
]);

// Fail-closed varsayılan rol: Başlık yoksa veya geçersizse en kısıtlı salt-okunur
// role (rol_analist) düşer; giriş/yetki olmadan maskesiz admin verisi sızmaz.
const DEFAULT_ROLE = 'rol_analist';
const DEFAULT_DEMO_DOKTOR_ID = 1;
// Repoda sabit/açık gizli anahtar tutulmaz: .env içinde AUTH_SECRET verilmezse
// uygulama açılışında 256-bit kriptografik rastgele anahtar üretilir.
const AUTH_SECRET = process.env.AUTH_SECRET || crypto.randomBytes(32).toString('hex');

function isDemoRoleHeaderEnabled() {
  return String(process.env.ALLOW_DEMO_ROLE_HEADER ?? 'true').toLowerCase() !== 'false';
}

function normalizeRole(roleHeader) {
  const r = String(roleHeader || '').trim();
  return ALLOWED_ROLES.has(r) ? r : DEFAULT_ROLE;
}

function parseOptionalDoktorId(val) {
  if (val === undefined || val === null || String(val).trim() === '') return null;
  const s = String(val).trim();
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

function signAuthToken(user) {
  const payload = Buffer.from(
    JSON.stringify({
      kullanici_id: user.kullanici_id,
      ad_soyad: user.ad_soyad,
      email: user.email,
      pg_rolu: normalizeRole(user.pg_rolu),
      doktor_id: user.doktor_id || null,
      iat: Math.floor(Date.now() / 1000),
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', AUTH_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAuthToken(authHeader) {
  if (!authHeader || !String(authHeader).startsWith('Bearer ')) return null;
  const token = String(authHeader).slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  const expectedSig = crypto
    .createHmac('sha256', AUTH_SECRET)
    .update(payloadB64)
    .digest('base64url');
  const a = Buffer.from(sigB64);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!parsed || !ALLOWED_ROLES.has(parsed.pg_rolu)) return null;
    return parsed;
  } catch (_) {
    return null;
  }
}

/**
 * İstekten aktif PostgreSQL rolünü ve (doktor rolünde) RLS doktor kimliğini çözer:
 * 1) Geçerli imzalı Bearer token varsa token'daki pg_rolu ve doktor_id kullanılır.
 * 2) Aksi hâlde canlı demo için X-DB-Role / ?role başlığı okunur; yoksa veya
 *    geçersizse en kısıtlı rol olan rol_analist'e (fail-closed) düşer.
 */
function resolveAuthContext(req) {
  const tokenPayload = verifyAuthToken(req?.headers?.authorization);
  if (tokenPayload) {
    const role = normalizeRole(tokenPayload.pg_rolu);
    const doktorId =
      role === 'rol_doktor'
        ? parseOptionalDoktorId(tokenPayload.doktor_id) || DEFAULT_DEMO_DOKTOR_ID
        : null;
    return { role, doktorId, authenticated: true, user: tokenPayload };
  }

  if (!isDemoRoleHeaderEnabled()) {
    return { role: DEFAULT_ROLE, doktorId: null, authenticated: false, user: null };
  }

  const role = normalizeRole(req?.headers?.['x-db-role'] || req?.query?.role);
  const reqDoktorId = parseOptionalDoktorId(
    req?.headers?.['x-doktor-id'] || req?.query?.doktor_id
  );
  const doktorId = role === 'rol_doktor' ? reqDoktorId || DEFAULT_DEMO_DOKTOR_ID : null;
  return { role, doktorId, authenticated: false, user: null };
}

/**
 * Seçili PostgreSQL rolü altında (SET LOCAL ROLE) işlem yürütür.
 * rol_doktor aktif olduğunda app.current_doktor_id oturum değişkenini transaction
 * bazlı (SET LOCAL / set_config(..., true)) ayarlayarak RLS kurallarını devreye sokar.
 */
async function withRole(roleOrCtx, fn) {
  const ctx =
    typeof roleOrCtx === 'object' && roleOrCtx !== null
      ? roleOrCtx
      : { role: roleOrCtx, doktorId: null };
  const safeRole = normalizeRole(ctx.role);
  const effectiveDoktorId =
    safeRole === 'rol_doktor'
      ? parseOptionalDoktorId(ctx.doktorId) || DEFAULT_DEMO_DOKTOR_ID
      : null;

  const client = await pool.connect();
  try {
    // 1. Transaction başlat — SET LOCAL ROLE ve set_config(..., true) sadece bu işlemde geçerlidir
    await client.query('BEGIN');

    // 2. İstenen rol veritabanında tanımlıysa bağlantının aktif rolünü değiştir
    const roleCheck = await client.query(
      'SELECT EXISTS(SELECT 1 FROM pg_roles WHERE rolname = $1) AS ok',
      [safeRole]
    );
    if (roleCheck.rows[0]?.ok) {
      await client.query(`SET LOCAL ROLE ${safeRole}`);
    }

    // 3. Doktor rolünde RLS (Row-Level Security) için app.current_doktor_id değişkenini ata
    if (safeRole === 'rol_doktor' && effectiveDoktorId) {
      await client.query("SELECT set_config('app.current_doktor_id', $1, true)", [
        String(effectiveDoktorId),
      ]);
    }

    // 4. Asıl iş sorgusunu o rolün GRANT/REVOKE ve RLS yetkileri altında çalıştır
    const result = await fn(client, safeRole, effectiveDoktorId);
    await client.query('COMMIT'); // Transaction bitince rol ve oturum değişkeni otomatik sıfırlanır
    return result;
  } catch (err) {
    // Hata veya yetki reddi (42501) durumunda transaction'ı temizle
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
  resolveAuthContext,
  signAuthToken,
  verifyAuthToken,
  formatPgError,
  ALLOWED_ROLES,
  DEFAULT_ROLE,
};
