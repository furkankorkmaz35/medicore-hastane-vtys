// ============================================================================
// MediCore Backend — Temel Çekirdek Endpoint'ler (Core Routes)
// Sorumlu: Ali Polatzada (@elipoladzade-coder - 242802084) | Issue #4
// ============================================================================

const express = require('express');
const { pool, withRole, resolveAuthContext, formatPgError } = require('../db');
const { parseLimit, parsePositiveInt } = require('../utils/validators');

const router = express.Router();

// 1. Sistem Sağlık ve Veritabanı Satır Sayısı Özeti
router.get('/health', async (req, res) => {
  try {
    const versionRes = await pool.query('SELECT version(), current_database() AS db');
    const countsRes = await pool.query(`
      SELECT
        (SELECT COUNT(*) FROM bolumler)::INT          AS bolum_sayisi,
        (SELECT COUNT(*) FROM doktorlar)::INT         AS doktor_sayisi,
        (SELECT COUNT(*) FROM hastalar)::INT          AS hasta_sayisi,
        (SELECT COUNT(*) FROM randevular)::INT        AS randevu_sayisi,
        (SELECT COUNT(*) FROM muayeneler)::INT        AS muayene_sayisi,
        (SELECT COUNT(*) FROM receteler)::INT         AS recete_sayisi,
        (SELECT COUNT(*) FROM ilaclar)::INT           AS ilac_sayisi,
        (SELECT COUNT(*) FROM faturalar)::INT         AS fatura_sayisi,
        (SELECT COUNT(*) FROM denetim_loglari)::INT   AS log_sayisi
    `);
    res.json({
      status: 'ok',
      database: versionRes.rows[0].db,
      version: versionRes.rows[0].version,
      counts: countsRes.rows[0],
    });
  } catch (err) {
    res.status(500).json(formatPgError(err));
  }
});

// 2. Bölümler (Poliklinikler)
router.get('/departments', async (req, res) => {
  const ctx = resolveAuthContext(req);
  try {
    const rows = await withRole(ctx, async (client) => {
      const r = await client.query(
        'SELECT bolum_id, bolum_adi, kat_no, telefon, aktif FROM bolumler ORDER BY bolum_id'
      );
      return r.rows;
    });
    res.json({ role: ctx.role, rows });
  } catch (err) {
    res.status(err.code === '42501' ? 403 : 500).json(formatPgError(err));
  }
});

// 3. Doktorlar
router.get('/doctors', async (req, res) => {
  const ctx = resolveAuthContext(req);
  let bolumId = null;
  if (req.query.bolum_id !== undefined && String(req.query.bolum_id).trim() !== '') {
    bolumId = parsePositiveInt(req.query.bolum_id);
    if (!bolumId) {
      return res.status(400).json({ error: 'bolum_id pozitif bir tam sayı olmalıdır.' });
    }
  }
  try {
    const rows = await withRole(ctx, async (client) => {
      const params = [];
      let where = '';
      if (bolumId) {
        params.push(bolumId);
        where = 'WHERE d.bolum_id = $1';
      }
      const r = await client.query(
        `SELECT d.doktor_id, d.sicil_no, d.unvan, d.ad, d.soyad,
                d.unvan || ' ' || d.ad || ' ' || d.soyad AS ad_soyad,
                d.muayene_ucreti, d.aktif, b.bolum_id, b.bolum_adi
         FROM doktorlar d
         JOIN bolumler b ON b.bolum_id = d.bolum_id
         ${where}
         ORDER BY d.doktor_id`,
        params
      );
      return r.rows;
    });
    res.json({ role: ctx.role, rows });
  } catch (err) {
    res.status(err.code === '42501' ? 403 : 500).json(formatPgError(err));
  }
});

// 4. İlaçlar
router.get('/medications', async (req, res) => {
  const ctx = resolveAuthContext(req);
  try {
    const rows = await withRole(ctx, async (client) => {
      const r = await client.query(
        `SELECT ilac_id, barkod, ilac_adi, etken_madde, birim_fiyat, stok_miktari, kritik_esik, recete_tipi
         FROM ilaclar
         ORDER BY ilac_adi`
      );
      return r.rows;
    });
    res.json({ role: ctx.role, rows });
  } catch (err) {
    res.status(err.code === '42501' ? 403 : 500).json(formatPgError(err));
  }
});

// 5. Hastalar — Temel Listeleme & Arama (Issue #5 ve #7 birleşince rol bazlı maskeleme aktifleşir)
router.get('/patients', async (req, res) => {
  const ctx = resolveAuthContext(req);
  const search = String(req.query.search || '').trim();
  const limit = parseLimit(req.query.limit, 25, 100);
  if (limit === null) {
    return res.status(400).json({ error: 'limit parametresi pozitif bir tam sayı olmalıdır.' });
  }
  try {
    const rows = await withRole(ctx, async (client) => {
      const params = [];
      let where = '';
      if (search) {
        params.push(`%${search}%`);
        where = `WHERE (ad || ' ' || soyad) ILIKE $1 OR tc_kimlik_no ILIKE $1`;
      }
      params.push(limit);
      const r = await client.query(
        `SELECT hasta_id, tc_kimlik_no, ad, soyad, dogum_tarihi, cinsiyet,
                kan_grubu, telefon, email, sigorta_turu, kayit_tarihi
         FROM hastalar
         ${where}
         ORDER BY hasta_id DESC
         LIMIT $${params.length}`,
        params
      );
      return r.rows;
    });
    res.json({ role: ctx.role, rows });
  } catch (err) {
    res.status(err.code === '42501' ? 403 : 500).json(formatPgError(err));
  }
});

// 6. Yeni Hasta Kaydı (CHECK & UNIQUE kısıtlarını doğrular)
router.post('/patients', async (req, res) => {
  const ctx = resolveAuthContext(req);
  const {
    tc_kimlik_no,
    ad,
    soyad,
    dogum_tarihi,
    cinsiyet,
    kan_grubu,
    telefon,
    email,
    adres,
    sigorta_turu,
  } = req.body || {};

  try {
    const created = await withRole(ctx, async (client) => {
      const r = await client.query(
        `INSERT INTO hastalar
           (tc_kimlik_no, ad, soyad, dogum_tarihi, cinsiyet, kan_grubu, telefon, email, adres, sigorta_turu)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         RETURNING hasta_id, ad, soyad, sigorta_turu, kayit_tarihi`,
        [
          tc_kimlik_no,
          ad,
          soyad,
          dogum_tarihi,
          cinsiyet,
          kan_grubu || '0+',
          telefon,
          email || null,
          adres || null,
          sigorta_turu || 'SGK',
        ]
      );
      return r.rows[0];
    });
    res.status(201).json({ message: 'Hasta kaydı oluşturuldu.', patient: created });
  } catch (err) {
    const status =
      err.code === '42501'
        ? 403
        : err.code?.startsWith('22') || err.code?.startsWith('23')
        ? 400
        : 500;
    res.status(status).json(formatPgError(err));
  }
});

// 7. Denetim Kayıtları (Audit Trail — Trigger ile otomatik dolar)
router.get('/audit-logs', async (req, res) => {
  const ctx = resolveAuthContext(req);
  const limit = parseLimit(req.query.limit, 25, 100);
  if (limit === null) {
    return res.status(400).json({ error: 'limit parametresi pozitif bir tam sayı olmalıdır.' });
  }
  try {
    const rows = await withRole(ctx, async (client) => {
      const r = await client.query(
        'SELECT * FROM denetim_loglari ORDER BY log_id DESC LIMIT $1',
        [limit]
      );
      return r.rows;
    });
    res.json({ role: ctx.role, rows });
  } catch (err) {
    res.status(err.code === '42501' ? 403 : 500).json(formatPgError(err));
  }
});

module.exports = router;
