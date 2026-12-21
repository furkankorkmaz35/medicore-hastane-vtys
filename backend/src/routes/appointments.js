// ============================================================================
// MediCore Backend — Randevu, Muayene, Fatura, Dashboard & View Rotaları
// Sorumlu: Mehmet Uygun (@MehmetUygun0 - 242804009) | Issue #6
// Stored Procedure ve View/UDF Entegrasyonu
// ============================================================================

const express = require('express');
const { withRole, normalizeRole, formatPgError } = require('../db');

const router = express.Router();
const getRole = (req) => normalizeRole(req.headers['x-db-role'] || req.query.role);

// 1. Meta (View tabanlı — her rol yetkili olduğu kadarını görür)
router.get('/meta', async (req, res) => {
  const role = getRole(req);
  try {
    const data = await withRole(role, async (client) => {
      let bolumler = [];
      let doktorlar = [];
      let ilaclar = [];

      try {
        bolumler = (
          await client.query('SELECT bolum_id, bolum_adi, kat_no FROM vw_bolum_doluluk_ve_gelir ORDER BY bolum_id')
        ).rows;
      } catch (_) {}

      try {
        doktorlar = (
          await client.query('SELECT doktor_id, doktor_ad_soyad, bolum_adi, muayene_ucreti FROM vw_doktor_is_yuku ORDER BY doktor_id')
        ).rows;
      } catch (_) {}

      try {
        ilaclar = (
          await client.query(
            'SELECT ilac_id, ilac_adi, etken_madde, birim_fiyat, stok_miktari, kritik_esik FROM ilaclar ORDER BY ilac_adi'
          )
        ).rows;
      } catch (_) {}

      return { role, bolumler, doktorlar, ilaclar };
    });
    res.json(data);
  } catch (err) {
    res.status(err.code === '42501' ? 403 : 500).json(formatPgError(err));
  }
});

// 2. Dashboard (View & Materialized View Raporları)
router.get('/dashboard', async (req, res) => {
  const role = getRole(req);
  try {
    const data = await withRole(role, async (client) => {
      let bolumler = [];
      let doktorlar = [];
      let kritikIlaclar = [];
      let aylikTrend = [];

      try {
        bolumler = (await client.query('SELECT * FROM vw_bolum_doluluk_ve_gelir ORDER BY brut_gelir DESC')).rows;
      } catch (_) {}

      try {
        doktorlar = (await client.query('SELECT * FROM vw_doktor_is_yuku ORDER BY tamamlanan_muayene DESC LIMIT 8')).rows;
      } catch (_) {}

      try {
        kritikIlaclar = (await client.query('SELECT * FROM vw_kritik_ilac_stogu')).rows;
      } catch (_) {}

      try {
        aylikTrend = (
          await client.query(`
            SELECT
              to_char(ay, 'YYYY-MM') AS ay,
              SUM(randevu_sayisi)::INT AS randevu_sayisi,
              SUM(tamamlanan_sayisi)::INT AS tamamlanan_sayisi,
              SUM(toplam_ciro)::NUMERIC(12,2) AS toplam_ciro,
              SUM(net_tahsilat)::NUMERIC(12,2) AS net_tahsilat
            FROM mv_aylik_bolum_performans
            GROUP BY ay
            ORDER BY ay DESC
            LIMIT 8
          `)
        ).rows.reverse();
      } catch (_) {}

      return { role, bolumler, doktorlar, kritikIlaclar, aylikTrend };
    });
    res.json(data);
  } catch (err) {
    res.status(err.code === '42501' ? 403 : 500).json(formatPgError(err));
  }
});

// 3. Aktif Randevular (vw_aktif_randevular)
router.get('/appointments', async (req, res) => {
  const role = getRole(req);
  const limit = Math.min(Number(req.query.limit || 40), 100);
  try {
    const rows = await withRole(role, async (client) => {
      const r = await client.query(
        'SELECT * FROM vw_aktif_randevular ORDER BY randevu_tarihi ASC, randevu_saati ASC LIMIT $1',
        [limit]
      );
      return r.rows;
    });
    res.json({ role, rows });
  } catch (err) {
    res.status(err.code === '42501' ? 403 : 500).json(formatPgError(err));
  }
});

// 4. UDF: fn_doktor_musaitlik_getir
router.get('/appointments/availability', async (req, res) => {
  const role = getRole(req);
  const doktorId = Number(req.query.doktor_id);
  const tarih = String(req.query.tarih || new Date().toISOString().slice(0, 10));
  if (!doktorId) {
    return res.status(400).json({ error: 'doktor_id parametresi zorunludur.' });
  }
  try {
    const slots = await withRole(role, async (client) => {
      const r = await client.query(
        "SELECT to_char(saat, 'HH24:MI') AS saat, musait FROM fn_doktor_musaitlik_getir($1, $2)",
        [doktorId, tarih]
      );
      return r.rows;
    });
    res.json({ role, doktor_id: doktorId, tarih, slots });
  } catch (err) {
    res.status(err.code === '42501' ? 403 : 500).json(formatPgError(err));
  }
});

// 5. SP 1: sp_randevu_olustur
router.post('/appointments', async (req, res) => {
  const role = getRole(req);
  const { hasta_id, doktor_id, randevu_tarihi, randevu_saati, sikayet } = req.body;
  try {
    const out = await withRole(role, async (client) => {
      const r = await client.query(
        'CALL sp_randevu_olustur($1::INT, $2::INT, $3::DATE, $4::TIME, $5::TEXT, NULL)',
        [hasta_id, doktor_id, randevu_tarihi, randevu_saati, sikayet || null]
      );
      return r.rows[0];
    });
    res.status(201).json({
      message: 'Randevu Stored Procedure (sp_randevu_olustur) ile başarıyla oluşturuldu.',
      randevu_id: out?.p_randevu_id,
    });
  } catch (err) {
    const status = err.code === '42501' ? 403 : 400;
    res.status(status).json(formatPgError(err));
  }
});

// 6. SP 2: sp_muayene_tamamla_ve_faturala
router.post('/appointments/:id/complete', async (req, res) => {
  const role = getRole(req);
  const randevuId = Number(req.params.id);
  const { tani_kodu, tani_aciklama, doktor_notu, ilac_id, dozaj, sure_gun, adet } = req.body;
  try {
    const out = await withRole(role, async (client) => {
      const r = await client.query(
        `CALL sp_muayene_tamamla_ve_faturala(
          $1::INT, $2::VARCHAR, $3::TEXT, $4::TEXT,
          $5::INT, $6::VARCHAR, $7::SMALLINT, $8::SMALLINT,
          NULL, NULL
        )`,
        [
          randevuId,
          tani_kodu || 'Z00.0',
          tani_aciklama || 'Genel tıbbi muayene',
          doktor_notu || null,
          ilac_id ? Number(ilac_id) : null,
          dozaj || 'Günde 2x1 tok karnına',
          sure_gun ? Number(sure_gun) : 7,
          adet ? Number(adet) : 1,
        ]
      );
      return r.rows[0];
    });
    res.json({
      message: 'Muayene, reçete, stok düşümü ve fatura tek atomik işlemde tamamlandı.',
      fatura_id: out?.p_fatura_id,
      odenecek_tutar: out?.p_odenecek_tutar,
    });
  } catch (err) {
    const status = err.code === '42501' ? 403 : 400;
    res.status(status).json(formatPgError(err));
  }
});

// 7. SP 3: sp_randevu_iptal_et
router.post('/appointments/:id/cancel', async (req, res) => {
  const role = getRole(req);
  const randevuId = Number(req.params.id);
  const { iptal_nedeni } = req.body || {};
  try {
    await withRole(role, async (client) => {
      await client.query('CALL sp_randevu_iptal_et($1::INT, $2::TEXT)', [
        randevuId,
        iptal_nedeni || 'Kullanıcı tarafından iptal edildi',
      ]);
    });
    res.json({ message: `Randevu #${randevuId} sp_randevu_iptal_et ile iptal edildi.` });
  } catch (err) {
    const status = err.code === '42501' ? 403 : 400;
    res.status(status).json(formatPgError(err));
  }
});

// 8. Faturalar ve Tahsilat
router.get('/invoices', async (req, res) => {
  const role = getRole(req);
  try {
    const rows = await withRole(role, async (client) => {
      const r = await client.query(`
        SELECT fatura_id, randevu_id, toplam_tutar, sigorta_indirim,
               odenecek_tutar, odeme_durumu, odeme_tarihi, olusturulma_tarihi
        FROM faturalar
        ORDER BY fatura_id DESC
        LIMIT 30
      `);
      return r.rows;
    });
    res.json({ role, rows });
  } catch (err) {
    res.status(err.code === '42501' ? 403 : 500).json(formatPgError(err));
  }
});

router.patch('/invoices/:id/pay', async (req, res) => {
  const role = getRole(req);
  const faturaId = Number(req.params.id);
  try {
    const updated = await withRole(role, async (client) => {
      const r = await client.query(
        `UPDATE faturalar
         SET odeme_durumu = 'ODENDI', odeme_tarihi = CURRENT_TIMESTAMP
         WHERE fatura_id = $1 AND odeme_durumu = 'ODENMEDI'
         RETURNING fatura_id, odeme_durumu, odeme_tarihi`,
        [faturaId]
      );
      return r.rows[0];
    });
    if (!updated) {
      return res.status(404).json({ error: 'Ödenmemiş fatura bulunamadı.' });
    }
    res.json({ message: 'Fatura tahsil edildi.', invoice: updated });
  } catch (err) {
    res.status(err.code === '42501' ? 403 : 500).json(formatPgError(err));
  }
});

// 9. Etkileşimli View İnceleyici (6 View + 1 Materialized View)
const ALLOWED_VIEWS = new Set([
  'vw_hasta_maskeli_profil',
  'vw_aktif_randevular',
  'vw_bolum_doluluk_ve_gelir',
  'vw_doktor_is_yuku',
  'vw_kritik_ilac_stogu',
  'vw_hasta_tibbi_ozet',
  'vw_kritik_tahlil_sonuclari',
  'mv_aylik_bolum_performans',
]);

router.get('/views/:viewName', async (req, res) => {
  const role = getRole(req);
  const { viewName } = req.params;
  if (!ALLOWED_VIEWS.has(viewName)) {
    return res.status(400).json({ error: 'Geçersiz view adı.' });
  }
  try {
    const rows = await withRole(role, async (client) => {
      const r = await client.query(`SELECT * FROM ${viewName} LIMIT 20`);
      return r.rows;
    });
    res.json({ role, viewName, rows });
  } catch (err) {
    res.status(err.code === '42501' ? 403 : 500).json(formatPgError(err));
  }
});

module.exports = router;
