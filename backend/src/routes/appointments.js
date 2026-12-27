// ============================================================================
// MediCore Backend — Randevu, Muayene, Fatura, Dashboard & View Rotaları
// Sorumlu: Mehmet Uygun (@MehmetUygun0 - 242804009) | Issue #6
// Stored Procedure ve View/UDF Entegrasyonu
// ============================================================================

const express = require('express');
const { withRole, resolveAuthContext, formatPgError } = require('../db');
const {
  parseLimit,
  parsePositiveInt,
  isValidDateStr,
  safeRoleQuery,
} = require('../utils/validators');

const router = express.Router();

// 1. Meta (View tabanlı — SAVEPOINT ile bir yetkisiz sorgu diğerlerini iptal etmez)
router.get('/meta', async (req, res) => {
  const ctx = resolveAuthContext(req);
  try {
    const data = await withRole(ctx, async (client, activeRole) => {
      const bolumler = await safeRoleQuery(
        client,
        'sp_meta_bolumler',
        'SELECT bolum_id, bolum_adi, kat_no FROM vw_bolum_doluluk_ve_gelir ORDER BY bolum_id'
      );
      const doktorlar = await safeRoleQuery(
        client,
        'sp_meta_doktorlar',
        'SELECT doktor_id, doktor_ad_soyad, bolum_adi, muayene_ucreti FROM vw_doktor_is_yuku ORDER BY doktor_id'
      );
      const ilaclar = await safeRoleQuery(
        client,
        'sp_meta_ilaclar',
        'SELECT ilac_id, ilac_adi, etken_madde, birim_fiyat, stok_miktari, kritik_esik FROM ilaclar ORDER BY ilac_adi'
      );

      return { role: activeRole, bolumler, doktorlar, ilaclar };
    });
    res.json(data);
  } catch (err) {
    res.status(err.code === '42501' ? 403 : 500).json(formatPgError(err));
  }
});

// 2. Dashboard (View & Materialized View Raporları — SAVEPOINT korumalı)
router.get('/dashboard', async (req, res) => {
  const ctx = resolveAuthContext(req);
  try {
    const data = await withRole(ctx, async (client, activeRole) => {
      const bolumler = await safeRoleQuery(
        client,
        'sp_dash_bolumler',
        'SELECT * FROM vw_bolum_doluluk_ve_gelir ORDER BY brut_gelir DESC'
      );
      const doktorlar = await safeRoleQuery(
        client,
        'sp_dash_doktorlar',
        'SELECT * FROM vw_doktor_is_yuku ORDER BY tamamlanan_muayene DESC LIMIT 8'
      );
      const kritikIlaclar = await safeRoleQuery(
        client,
        'sp_dash_ilaclar',
        'SELECT * FROM vw_kritik_ilac_stogu'
      );
      const aylikTrend = (
        await safeRoleQuery(
          client,
          'sp_dash_mv',
          `SELECT
             to_char(ay, 'YYYY-MM') AS ay,
             SUM(randevu_sayisi)::INT AS randevu_sayisi,
             SUM(tamamlanan_sayisi)::INT AS tamamlanan_sayisi,
             SUM(toplam_ciro)::NUMERIC(12,2) AS toplam_ciro,
             SUM(net_tahsilat)::NUMERIC(12,2) AS net_tahsilat
           FROM mv_aylik_bolum_performans
           GROUP BY ay
           ORDER BY ay DESC
           LIMIT 8`
        )
      ).reverse();

      return { role: activeRole, bolumler, doktorlar, kritikIlaclar, aylikTrend };
    });
    res.json(data);
  } catch (err) {
    res.status(err.code === '42501' ? 403 : 500).json(formatPgError(err));
  }
});

// 3. Aktif Randevular (vw_aktif_randevular)
router.get('/appointments', async (req, res) => {
  const ctx = resolveAuthContext(req);
  const limit = parseLimit(req.query.limit, 40, 100);
  if (limit === null) {
    return res.status(400).json({ error: 'limit parametresi pozitif bir tam sayı olmalıdır.' });
  }
  try {
    const rows = await withRole(ctx, async (client) => {
      const r = await client.query(
        'SELECT * FROM vw_aktif_randevular ORDER BY randevu_tarihi ASC, randevu_saati ASC LIMIT $1',
        [limit]
      );
      return r.rows;
    });
    res.json({ role: ctx.role, rows });
  } catch (err) {
    res.status(err.code === '42501' ? 403 : 500).json(formatPgError(err));
  }
});

// 4. UDF: fn_doktor_musaitlik_getir
router.get('/appointments/availability', async (req, res) => {
  const ctx = resolveAuthContext(req);
  const doktorId = parsePositiveInt(req.query.doktor_id);
  const tarih = String(req.query.tarih || new Date().toISOString().slice(0, 10));
  if (!doktorId) {
    return res.status(400).json({ error: 'doktor_id pozitif bir tam sayı olmalıdır.' });
  }
  if (!isValidDateStr(tarih)) {
    return res.status(400).json({ error: 'tarih parametresi YYYY-MM-DD formatında geçerli bir tarih olmalıdır.' });
  }
  try {
    const slots = await withRole(ctx, async (client) => {
      const r = await client.query(
        "SELECT to_char(saat, 'HH24:MI') AS saat, musait FROM fn_doktor_musaitlik_getir($1, $2)",
        [doktorId, tarih]
      );
      return r.rows;
    });
    if (!slots.length) {
      return res.status(404).json({
        error: `Aktif doktor bulunamadı (doktor_id: ${doktorId}).`,
        role: ctx.role,
        doktor_id: doktorId,
        tarih,
        slots: [],
      });
    }
    res.json({ role: ctx.role, doktor_id: doktorId, tarih, slots });
  } catch (err) {
    res.status(err.code === '42501' ? 403 : 500).json(formatPgError(err));
  }
});

// 5. SP 1: sp_randevu_olustur
router.post('/appointments', async (req, res) => {
  const ctx = resolveAuthContext(req);
  const { hasta_id, doktor_id, randevu_tarihi, randevu_saati, sikayet } = req.body || {};
  const hastaId = parsePositiveInt(hasta_id);
  const doktorId = parsePositiveInt(doktor_id);
  if (!hastaId || !doktorId || !isValidDateStr(String(randevu_tarihi || '')) || !randevu_saati) {
    return res.status(400).json({
      error: 'hasta_id, doktor_id (pozitif tam sayı), randevu_tarihi (YYYY-MM-DD) ve randevu_saati zorunludur.',
    });
  }
  try {
    const out = await withRole(ctx, async (client) => {
      const r = await client.query(
        'CALL sp_randevu_olustur($1::INT, $2::INT, $3::DATE, $4::TIME, $5::TEXT, NULL)',
        [hastaId, doktorId, randevu_tarihi, randevu_saati, sikayet || null]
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
  const ctx = resolveAuthContext(req);
  const randevuId = parsePositiveInt(req.params.id);
  if (!randevuId) {
    return res.status(400).json({ error: 'Geçersiz randevu ID.' });
  }
  const { tani_kodu, tani_aciklama, doktor_notu, ilac_id, dozaj, sure_gun, adet } = req.body || {};
  const ilacId = ilac_id !== undefined && ilac_id !== null && ilac_id !== '' ? parsePositiveInt(ilac_id) : null;
  if (ilac_id !== undefined && ilac_id !== null && ilac_id !== '' && !ilacId) {
    return res.status(400).json({ error: 'ilac_id pozitif bir tam sayı olmalıdır.' });
  }
  const adetVal = adet !== undefined && adet !== null && adet !== '' ? parsePositiveInt(adet) : 1;
  if (!adetVal) {
    return res.status(400).json({ error: 'adet pozitif bir tam sayı olmalıdır.' });
  }
  const sureVal = sure_gun !== undefined && sure_gun !== null && sure_gun !== '' ? parsePositiveInt(sure_gun) : 7;
  if (!sureVal) {
    return res.status(400).json({ error: 'sure_gun pozitif bir tam sayı olmalıdır.' });
  }
  try {
    const out = await withRole(ctx, async (client) => {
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
          ilacId,
          dozaj || 'Günde 2x1 tok karnına',
          sureVal,
          adetVal,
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
  const ctx = resolveAuthContext(req);
  const randevuId = parsePositiveInt(req.params.id);
  if (!randevuId) {
    return res.status(400).json({ error: 'Geçersiz randevu ID.' });
  }
  const { iptal_nedeni } = req.body || {};
  try {
    await withRole(ctx, async (client) => {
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
  const ctx = resolveAuthContext(req);
  try {
    const rows = await withRole(ctx, async (client) => {
      const r = await client.query(`
        SELECT fatura_id, randevu_id, toplam_tutar, sigorta_indirim,
               odenecek_tutar, odeme_durumu, odeme_tarihi, olusturulma_tarihi
        FROM faturalar
        ORDER BY fatura_id DESC
        LIMIT 30
      `);
      return r.rows;
    });
    res.json({ role: ctx.role, rows });
  } catch (err) {
    res.status(err.code === '42501' ? 403 : 500).json(formatPgError(err));
  }
});

router.patch('/invoices/:id/pay', async (req, res) => {
  const ctx = resolveAuthContext(req);
  const faturaId = parsePositiveInt(req.params.id);
  if (!faturaId) {
    return res.status(400).json({ error: 'Geçersiz fatura ID.' });
  }
  try {
    const updated = await withRole(ctx, async (client) => {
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
  const ctx = resolveAuthContext(req);
  const { viewName } = req.params;
  if (!ALLOWED_VIEWS.has(viewName)) {
    return res.status(400).json({ error: 'Geçersiz view adı.' });
  }
  try {
    const rows = await withRole(ctx, async (client) => {
      const r = await client.query(`SELECT * FROM ${viewName} LIMIT 20`);
      return r.rows;
    });
    res.json({ role: ctx.role, viewName, rows });
  } catch (err) {
    res.status(err.code === '42501' ? 403 : 500).json(formatPgError(err));
  }
});

module.exports = router;
