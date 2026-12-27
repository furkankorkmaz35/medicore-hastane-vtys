// ============================================================================
// MediCore Backend — İleri Seviye Modüller
// Sorumlu: Oğuz Han Uyar (@theOguz16 - 242802016)
//   - pgcrypto Kullanıcı Girişi (/api/auth/login)
//   - Canlı PostgreSQL Sistem Katalog Gezgini (/api/schema/catalog)
//   - JSONB Laboratuvar Tahlilleri (/api/labs)
//   - Atomik İlaç Stok Girişi SP (/api/medications/:id/restock)
//   - Excel Uyumlu UTF-8 BOM CSV Dışa Aktarım (/api/reports/export/departments.csv)
// ============================================================================

const express = require('express');
const {
  pool,
  withRole,
  resolveAuthContext,
  signAuthToken,
  verifyAuthToken,
  formatPgError,
} = require('../db');
const { parseLimit, parsePositiveInt } = require('../utils/validators');

const router = express.Router();

// 1. pgcrypto Bcrypt Kullanıcı Girişi (fn_kullanici_dogrula + İmzalı HMAC Token)
router.post('/auth/login', async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'E-posta ve parola zorunludur.' });
  }
  try {
    const r = await pool.query(
      'SELECT kullanici_id, ad_soyad, email, pg_rolu, doktor_id FROM fn_kullanici_dogrula($1, $2)',
      [email, password]
    );
    if (!r.rows.length) {
      return res.status(401).json({ error: 'E-posta veya parola hatalı.' });
    }
    const user = r.rows[0];
    const token = signAuthToken(user);
    res.json({
      message: 'pgcrypto doğrulaması başarılı.',
      user,
      token,
    });
  } catch (err) {
    res.status(500).json(formatPgError(err));
  }
});

// 1b. Yeni Kullanıcı Kaydı (pgcrypto Bcrypt + kullanicilar tablosuna kayıt)
router.post('/auth/register', async (req, res) => {
  const { ad_soyad, email, password, pg_rolu, doktor_id } = req.body || {};
  const cleanName = String(ad_soyad || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPassword = String(password || '');
  const cleanRole = String(pg_rolu || 'rol_sekreter').trim();

  if (cleanName.length < 2) {
    return res.status(400).json({ error: 'Ad soyad en az 2 karakter olmalıdır.' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({ error: 'Geçerli bir e-posta adresi giriniz.' });
  }
  if (cleanPassword.length < 6) {
    return res.status(400).json({ error: 'Şifre en az 6 karakter olmalıdır.' });
  }
  if (!['rol_sekreter', 'rol_doktor', 'rol_analist'].includes(cleanRole)) {
    return res.status(403).json({
      error: 'Kayıt ekranından yalnızca Sekreter, Doktor veya Analist hesabı oluşturulabilir.',
    });
  }

  let doktorIdVal = null;
  if (cleanRole === 'rol_doktor') {
    doktorIdVal = doktor_id ? parsePositiveInt(doktor_id) : 1;
    if (!doktorIdVal) {
      return res.status(400).json({ error: 'doktor_id pozitif bir tam sayı olmalıdır.' });
    }
  }

  try {
    const r = await pool.query(
      'SELECT kullanici_id, ad_soyad, email, pg_rolu, doktor_id FROM fn_kullanici_kayit($1, $2, $3, $4, $5)',
      [cleanName, cleanEmail, cleanPassword, cleanRole, doktorIdVal]
    );
    const user = r.rows[0];
    const token = signAuthToken(user);
    res.status(201).json({
      message: 'Hesap başarıyla oluşturuldu ve veritabanına kaydedildi.',
      user,
      token,
    });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({
        error: 'Bu e-posta adresi ile kayıtlı bir hesap zaten mevcut.',
        pgCode: err.code,
      });
    }
    const status = err.code === '42501' ? 403 : err.code === '22023' ? 400 : 500;
    res.status(status).json(formatPgError(err));
  }
});

// 1c. Aktif Oturum Doğrulama (Sayfa yenilendiğinde Bearer token geçerliliğini kontrol eder)
router.get('/auth/me', (req, res) => {
  const payload = verifyAuthToken(req.headers.authorization);
  if (!payload) {
    return res.status(401).json({ error: 'Geçerli oturum bulunamadı.' });
  }
  res.json({
    user: {
      kullanici_id: payload.kullanici_id,
      ad_soyad: payload.ad_soyad,
      email: payload.email,
      pg_rolu: payload.pg_rolu,
      doktor_id: payload.doktor_id || null,
    },
  });
});

// 2. Canlı PostgreSQL Sistem Kataloğu (Tablolar, Kısıtlar, View'lar, SP/UDF, Trigger'lar)
router.get('/schema/catalog', async (req, res) => {
  try {
    const [tables, constraints, routines, views, triggers] = await Promise.all([
      pool.query(`
        SELECT
          c.relname AS tablo_adi,
          COALESCE(s.n_live_tup, 0)::BIGINT AS tahmini_satir,
          pg_size_pretty(pg_total_relation_size(c.oid)) AS toplam_boyut
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        LEFT JOIN pg_stat_user_tables s ON s.relid = c.oid
        WHERE n.nspname = 'public' AND c.relkind = 'r'
        ORDER BY c.relname
      `),
      pool.query(`
        SELECT
          conname AS kisit_adi,
          conrelid::regclass::TEXT AS tablo_adi,
          CASE contype
            WHEN 'p' THEN 'PRIMARY KEY'
            WHEN 'f' THEN 'FOREIGN KEY'
            WHEN 'u' THEN 'UNIQUE'
            WHEN 'c' THEN 'CHECK'
            ELSE contype::TEXT
          END AS kisit_turu,
          pg_get_constraintdef(oid) AS tanim
        FROM pg_constraint
        WHERE connamespace = 'public'::regnamespace
        ORDER BY tablo_adi, kisit_turu, kisit_adi
      `),
      pool.query(`
        SELECT
          p.proname AS nesne_adi,
          CASE p.prokind WHEN 'p' THEN 'STORED PROCEDURE' ELSE 'FUNCTION (UDF)' END AS tur,
          pg_get_function_identity_arguments(p.oid) AS parametreler
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
          AND (p.proname LIKE 'fn_%' OR p.proname LIKE 'sp_%')
        ORDER BY tur, nesne_adi
      `),
      pool.query(`
        SELECT viewname AS gorunum_adi, 'VIEW' AS tur FROM pg_views WHERE schemaname = 'public'
        UNION ALL
        SELECT matviewname AS gorunum_adi, 'MATERIALIZED VIEW' AS tur FROM pg_matviews WHERE schemaname = 'public'
        ORDER BY tur, gorunum_adi
      `),
      pool.query(`
        SELECT
          t.tgname AS trigger_adi,
          c.relname AS tablo_adi,
          p.proname AS fonksiyon_adi
        FROM pg_trigger t
        JOIN pg_class c ON c.oid = t.tgrelid
        JOIN pg_proc p ON p.oid = t.tgfoid
        WHERE NOT t.tgisinternal
        ORDER BY tablo_adi, trigger_adi
      `),
    ]);

    res.json({
      tables: tables.rows,
      constraints: constraints.rows,
      routines: routines.rows,
      views: views.rows,
      triggers: triggers.rows,
    });
  } catch (err) {
    res.status(500).json(formatPgError(err));
  }
});

// 3. JSONB Laboratuvar Tahlil Sonuçları (vw_kritik_tahlil_sonuclari + JSONB filtreleme)
router.get('/labs', async (req, res) => {
  const ctx = resolveAuthContext(req);
  const onlyCritical = req.query.critical === 'true';
  const jsonKey = String(req.query.key || '').trim();
  const limit = parseLimit(req.query.limit, 25, 100);
  if (limit === null) {
    return res.status(400).json({ error: 'limit parametresi pozitif bir tam sayı olmalıdır.' });
  }

  try {
    const rows = await withRole(ctx, async (client) => {
      const conds = [];
      const params = [];
      if (onlyCritical) {
        conds.push('kritik_bulgu = TRUE');
      }
      if (jsonKey) {
        params.push(jsonKey);
        conds.push(`sonuc_json ? $${params.length}`);
      }
      params.push(limit);
      const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
      const r = await client.query(
        `SELECT * FROM vw_kritik_tahlil_sonuclari ${where} LIMIT $${params.length}`,
        params
      );
      return r.rows;
    });
    res.json({ role: ctx.role, rows });
  } catch (err) {
    res.status(err.code === '42501' ? 403 : 500).json(formatPgError(err));
  }
});

router.post('/labs', async (req, res) => {
  const ctx = resolveAuthContext(req);
  const { randevu_id, tahlil_turu, sonuc_json, kritik_bulgu } = req.body || {};
  const randevuId = parsePositiveInt(randevu_id);
  if (!randevuId || !tahlil_turu || String(tahlil_turu).trim() === '') {
    return res.status(400).json({ error: 'randevu_id (pozitif tam sayı) ve tahlil_turu zorunludur.' });
  }

  let parsedJson;
  try {
    parsedJson = typeof sonuc_json === 'string' ? JSON.parse(sonuc_json) : sonuc_json;
  } catch (_) {
    return res.status(400).json({ error: 'sonuc_json geçerli bir JSON metni olmalıdır.' });
  }
  if (!parsedJson || typeof parsedJson !== 'object' || Array.isArray(parsedJson)) {
    return res.status(400).json({ error: 'sonuc_json bir JSON nesnesi ({ ... }) olmalıdır.' });
  }

  try {
    const created = await withRole(ctx, async (client) => {
      const r = await client.query(
        `INSERT INTO tahliller (randevu_id, tahlil_turu, sonuc_json, kritik_bulgu)
         VALUES ($1, $2, $3::jsonb, $4)
         RETURNING tahlil_id, randevu_id, tahlil_turu, sonuc_json, kritik_bulgu, tahlil_tarihi`,
        [randevuId, String(tahlil_turu).trim(), JSON.stringify(parsedJson), Boolean(kritik_bulgu)]
      );
      return r.rows[0];
    });
    res.status(201).json({ message: 'JSONB tahlil kaydı oluşturuldu.', lab: created });
  } catch (err) {
    const status = err.code === '42501' ? 403 : 400;
    res.status(status).json(formatPgError(err));
  }
});

// 4. SP 4: sp_ilac_stok_ekle (Yalnızca Admin yetkili)
router.post('/medications/:id/restock', async (req, res) => {
  const ctx = resolveAuthContext(req);
  const ilacId = parsePositiveInt(req.params.id);
  if (!ilacId) {
    return res.status(400).json({ error: 'Geçersiz ilaç ID.' });
  }
  const rawMiktar = req.body?.miktar;
  const miktar = rawMiktar === undefined ? 50 : parsePositiveInt(rawMiktar);
  if (!miktar) {
    return res.status(400).json({ error: 'miktar pozitif bir tam sayı olmalıdır.' });
  }
  const aciklama = String(req.body?.aciklama || 'Panelden hızlı stok ikmali');

  try {
    const out = await withRole(ctx, async (client) => {
      const r = await client.query(
        'CALL sp_ilac_stok_ekle($1::INT, $2::INT, $3::TEXT, NULL)',
        [ilacId, miktar, aciklama]
      );
      return r.rows[0];
    });
    res.json({
      message: `İlaç #${ilacId} stoğuna +${miktar} adet eklendi (Yeni stok: ${out?.p_yeni_stok}).`,
      yeni_stok: out?.p_yeni_stok,
    });
  } catch (err) {
    const status = err.code === '42501' ? 403 : 400;
    res.status(status).json(formatPgError(err));
  }
});

// 5. Excel Uyumlu UTF-8 BOM CSV Rapor Dışa Aktarımı
router.get('/reports/export/departments.csv', async (req, res) => {
  const ctx = resolveAuthContext(req);
  try {
    const rows = await withRole(ctx, async (client) => {
      const r = await client.query('SELECT * FROM vw_bolum_doluluk_ve_gelir ORDER BY brut_gelir DESC');
      return r.rows;
    });

    const header = [
      'Bolum ID',
      'Poliklinik',
      'Kat',
      'Doktor Sayisi',
      'Toplam Randevu',
      'Tamamlanan',
      'Aktif',
      'Iptal',
      'Tamamlanma (%)',
      'Brut Gelir (TL)',
      'Tahsil Edilen (TL)',
    ];

    const lines = [
      header.join(';'),
      ...rows.map((b) =>
        [
          b.bolum_id,
          `"${String(b.bolum_adi).replace(/"/g, '""')}"`,
          b.kat_no,
          b.doktor_sayisi,
          b.toplam_randevu,
          b.tamamlanan_randevu,
          b.aktif_randevu,
          b.iptal_randevu,
          b.tamamlanma_orani_yuzde,
          b.brut_gelir,
          b.tahsil_edilen_gelir,
        ].join(';')
      ),
    ];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="medicore_bolum_raporu.csv"');
    res.send('\uFEFF' + lines.join('\r\n'));
  } catch (err) {
    res.status(err.code === '42501' ? 403 : 500).json(formatPgError(err));
  }
});

module.exports = router;
