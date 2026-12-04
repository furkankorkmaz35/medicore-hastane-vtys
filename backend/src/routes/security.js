// ============================================================================
// MediCore Backend — Güvenlik Doğrulama Endpoint'i (RBAC / Maskeleme / RLS probe)
// Sorumlu: Ahmet Alperen Aydoğdu (@MoonBorn0 - 242804012) | Issue #7
// ============================================================================

const express = require('express');
const { pool, ALLOWED_ROLES, normalizeRole, formatPgError } = require('../db');

const router = express.Router();

const IZIN = 'IZIN';
const RED = 'RED';

// Beklenen sonuçlar 04_roles_security_masking.sql GRANT matrisinden türetilmiştir.
const PROBES = [
  {
    id: 'ham_hastalar_okuma',
    aciklama: 'hastalar tablosundan ham TC/telefon okuma',
    sql: 'SELECT tc_kimlik_no, telefon FROM hastalar LIMIT 1',
    beklenen: { rol_hastane_admin: IZIN, rol_doktor: IZIN, rol_sekreter: RED, rol_analist: RED },
  },
  {
    id: 'maskeli_gorunum',
    aciklama: 'vw_hasta_dinamik_maske görünümünden okuma (role göre maskeli)',
    sql: 'SELECT * FROM vw_hasta_dinamik_maske ORDER BY hasta_id LIMIT 1',
    beklenen: { rol_hastane_admin: IZIN, rol_doktor: IZIN, rol_sekreter: IZIN, rol_analist: IZIN },
  },
  {
    id: 'muayene_rls',
    aciklama: 'muayeneler satır sayısı (doktor için RLS ile yalnız kendi muayeneleri)',
    sql: 'SELECT COUNT(*)::INT AS adet FROM muayeneler',
    beklenen: { rol_hastane_admin: IZIN, rol_doktor: IZIN, rol_sekreter: RED, rol_analist: RED },
  },
  {
    id: 'randevu_ekleme',
    aciklama: 'randevular tablosuna yeni randevu ekleme',
    sql: `INSERT INTO randevular (hasta_id, doktor_id, randevu_tarihi, randevu_saati, durum)
          VALUES (1, $1, CURRENT_DATE + 30, '09:00', 'PLANLANDI')
          RETURNING randevu_id`,
    usesDoktor: true,
    beklenen: { rol_hastane_admin: IZIN, rol_doktor: RED, rol_sekreter: IZIN, rol_analist: RED },
  },
  {
    id: 'denetim_logu_okuma',
    aciklama: 'denetim_loglari okuma (yalnızca admin)',
    sql: 'SELECT * FROM denetim_loglari LIMIT 1',
    beklenen: { rol_hastane_admin: IZIN, rol_doktor: RED, rol_sekreter: RED, rol_analist: RED },
  },
  {
    id: 'ilac_stok_guncelleme',
    aciklama: 'ilaclar.stok_miktari güncelleme',
    sql: 'UPDATE ilaclar SET stok_miktari = stok_miktari WHERE ilac_id = 1',
    beklenen: { rol_hastane_admin: IZIN, rol_doktor: RED, rol_sekreter: RED, rol_analist: RED },
  },
];

// Tek bir probu SAVEPOINT içinde çalıştırır; hata transaction'ı bozmaz.
async function runProbe(client, rol, probe, doktorId) {
  const out = { id: probe.id, aciklama: probe.aciklama, beklenen: probe.beklenen[rol] };
  await client.query('SAVEPOINT probe_sp');
  try {
    const r = await client.query(probe.sql, probe.usesDoktor ? [doktorId] : []);
    out.sonuc = IZIN;
    out.satir_sayisi = r.rowCount;
    if (r.rows && r.rows.length) out.ornek = r.rows[0];
    await client.query('RELEASE SAVEPOINT probe_sp');
  } catch (err) {
    await client.query('ROLLBACK TO SAVEPOINT probe_sp');
    out.sonuc = err.code === '42501' ? RED : 'HATA';
    out.hata = `${err.code || ''} ${err.message}`.trim();
  }
  out.gecti = out.sonuc === out.beklenen;
  return out;
}

// Bir rol için tüm probları ayrı bir client + transaction içinde çalıştırır, sonunda ROLLBACK.
async function probeRole(rol, doktorId) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const exists = await client.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [rol]);
    if (!exists.rowCount) {
      return { rol, hata: `Rol bulunamadı: ${rol}. Önce 04_roles_security_masking.sql çalıştırılmalı.` };
    }
    await client.query(`SET LOCAL ROLE ${rol}`);
    await client.query("SELECT set_config('app.doktor_id', $1, true)", [String(doktorId)]);

    const problar = [];
    for (const probe of PROBES) {
      problar.push(await runProbe(client, rol, probe, doktorId));
    }
    return {
      rol,
      problar,
      ozet: { gecen: problar.filter((p) => p.gecti).length, toplam: problar.length },
    };
  } finally {
    try {
      await client.query('ROLLBACK'); // yan etki bırakma
    } catch (_) {
      // ignore
    }
    client.release();
  }
}

// GET /api/security/probe?role=rol_sekreter&doktor_id=1
router.get('/probe', async (req, res) => {
  const doktorId = Number.parseInt(req.query.doktor_id, 10) || 1;
  const roller = req.query.role
    ? [req.query.role]
    : Array.from(ALLOWED_ROLES);

  if (req.query.role && !ALLOWED_ROLES.has(String(req.query.role).trim())) {
    return res.status(400).json({ error: `Geçersiz rol: ${req.query.role}`, izinli: Array.from(ALLOWED_ROLES) });
  }

  try {
    const sonuclar = [];
    for (const r of roller) {
      sonuclar.push(await probeRole(normalizeRole(r), doktorId));
    }
    res.json({ doktor_id: doktorId, sonuclar });
  } catch (err) {
    res.status(500).json(formatPgError(err));
  }
});

module.exports = router;
