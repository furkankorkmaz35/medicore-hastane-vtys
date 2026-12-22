// ============================================================================
// MediCore Backend — Rol Bazlı Maskeleme ve Canlı RBAC Güvenlik Testi
// Sorumlu: Ahmet Alperen Aydoğdu (@MoonBorn0 - 242804012) | Issue #7
// RBAC, Dinamik Maskeleme ve RLS Doğrulama Rotaları
// ============================================================================

const express = require('express');
const { withRole, normalizeRole, formatPgError } = require('../db');
const { parseLimit } = require('../utils/validators');

const router = express.Router();
const getRole = (req) => normalizeRole(req.headers['x-db-role'] || req.query.role);

// Rol bazlı maskeli/maskesiz hasta listesi:
// - rol_hastane_admin -> doğrudan 'hastalar' tablosunu (açık TC/telefon) okur.
// - rol_doktor / rol_sekreter / rol_analist -> 'vw_hasta_maskeli_profil' görünümünü
//   (maskeli TC: 100******00, maskeli telefon: 0532***4567) okur.
router.get('/patients', async (req, res) => {
  const role = getRole(req);
  const search = String(req.query.search || '').trim();
  const limit = parseLimit(req.query.limit, 25, 100);
  if (limit === null) {
    return res.status(400).json({ error: 'limit parametresi pozitif bir tam sayı olmalıdır.' });
  }

  try {
    const data = await withRole(role, async (client, activeRole) => {
      const isAdmin = activeRole === 'rol_hastane_admin';
      if (isAdmin) {
        const params = [];
        let where = '';
        if (search) {
          params.push(`%${search}%`);
          where = `WHERE (ad || ' ' || soyad) ILIKE $1 OR tc_kimlik_no ILIKE $1`;
        }
        params.push(limit);
        const rows = (
          await client.query(
            `SELECT
              hasta_id,
              tc_kimlik_no AS tc_gosterim,
              ad,
              soyad,
              ad || ' ' || soyad AS ad_soyad,
              fn_hasta_yas_hesapla(dogum_tarihi) AS yas,
              cinsiyet,
              kan_grubu,
              telefon AS telefon_gosterim,
              email AS email_gosterim,
              sigorta_turu,
              kayit_tarihi
             FROM hastalar
             ${where}
             ORDER BY hasta_id DESC
             LIMIT $${params.length}`,
            params
          )
        ).rows;
        return { role: activeRole, masked: false, source: 'hastalar (Ham Tablo)', rows };
      }

      const params = [];
      let where = '';
      if (search) {
        params.push(`%${search}%`);
        where = `WHERE ad_soyad ILIKE $1 OR maskeli_tc ILIKE $1`;
      }
      params.push(limit);
      const rows = (
        await client.query(
          `SELECT
            hasta_id,
            maskeli_tc AS tc_gosterim,
            ad,
            soyad,
            ad_soyad,
            yas,
            cinsiyet,
            kan_grubu,
            maskeli_telefon AS telefon_gosterim,
            maskeli_email AS email_gosterim,
            sigorta_turu,
            kayit_tarihi
           FROM vw_hasta_maskeli_profil
           ${where}
           ORDER BY hasta_id DESC
           LIMIT $${params.length}`,
          params
        )
      ).rows;
      return {
        role: activeRole,
        masked: true,
        source: 'vw_hasta_maskeli_profil (Maskeli View)',
        rows,
      };
    });
    res.json(data);
  } catch (err) {
    res.status(err.code === '42501' ? 403 : 500).json(formatPgError(err));
  }
});

// Canlı PostgreSQL RBAC & Maskeleme Güvenlik Probu:
// 4 hassas SQL sorgusunu aktif rolle tek tek çalıştırır; PostgreSQL'in gerçekte
// hangi sorguya izin verdiğini, hangisinde 42501 (permission denied) attığını döner.
router.get('/security/probe', async (req, res) => {
  const role = getRole(req);
  const probes = [
    {
      id: 'raw_hastalar',
      title: 'Ham hastalar tablosu (Maskesiz TC Kimlik)',
      sql: 'SELECT hasta_id, tc_kimlik_no, telefon FROM hastalar LIMIT 3',
    },
    {
      id: 'masked_view',
      title: 'vw_hasta_maskeli_profil (Maskeli Görünüm)',
      sql: 'SELECT hasta_id, maskeli_tc, maskeli_telefon FROM vw_hasta_maskeli_profil LIMIT 3',
    },
    {
      id: 'muayeneler',
      title: 'muayeneler tablosu (Klinik Tanı & Doktor Notu)',
      sql: 'SELECT muayene_id, tani_kodu, tani_aciklama FROM muayeneler LIMIT 3',
    },
    {
      id: 'denetim_loglari',
      title: 'denetim_loglari tablosu (Sistem Denetim Kayıtları)',
      sql: 'SELECT log_id, tablo_adi, islem_tipi, aktif_rol FROM denetim_loglari ORDER BY log_id DESC LIMIT 3',
    },
  ];

  const results = [];
  for (const probe of probes) {
    try {
      const rows = await withRole(role, async (client) => {
        const r = await client.query(probe.sql);
        return r.rows;
      });
      results.push({ ...probe, allowed: true, sample: rows });
    } catch (err) {
      results.push({
        ...probe,
        allowed: false,
        pgCode: err.code,
        error: err.message,
      });
    }
  }

  res.json({ role, results });
});

module.exports = router;
