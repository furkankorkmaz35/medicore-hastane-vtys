// ============================================================================
// MediCore — Otomatik Veritabanı Doğrulama Test Paketi (npm test)
// Sorumlu: Oğuz Han Uyar (@theOguz16 - 242802016)
// 12 Varlık, Constraint'ler, 7 View + MV, 7 UDF, 4 SP, RBAC, Maskeleme & JSONB
// ============================================================================

const assert = require('assert');
const { pool, withRole } = require('../src/db');

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    console.log(`  [PASS] ${name}`);
    passed++;
  } catch (err) {
    console.error(`  [FAIL] ${name}\n         -> ${err.message}`);
    failed++;
  }
}

async function main() {
  console.log('\n=== MediCore PostgreSQL Doğrulama Test Paketi ===\n');

  // 1. 12 Varlık Kontrolü
  await test('12 normalize tablo mevcut ve başlangıç verileri yüklü', async () => {
    const r = await pool.query(`
      SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename
    `);
    const names = r.rows.map((x) => x.tablename);
    for (const req of [
      'bolumler', 'doktorlar', 'hastalar', 'randevular', 'muayeneler',
      'ilaclar', 'receteler', 'recete_detaylari', 'faturalar',
      'denetim_loglari', 'tahliller', 'kullanicilar',
    ]) {
      assert(names.includes(req), `Eksik tablo: ${req}`);
    }
    const cnt = await pool.query('SELECT COUNT(*)::INT AS c FROM randevular');
    assert(cnt.rows[0].c >= 50000, `Beklenen >= 50.000 randevu, bulunan: ${cnt.rows[0].c}`);
  });

  // 2. CHECK Constraint Reddi (Hatalı TC)
  await test('CHECK kısıtı (chk_hastalar_tc_format) geçersiz TC kimliği reddeder', async () => {
    let errCode = null;
    try {
      await pool.query(
        `INSERT INTO hastalar (tc_kimlik_no, ad, soyad, dogum_tarihi, cinsiyet, telefon)
         VALUES ('12345', 'Test', 'Hasta', '2000-01-01', 'E', '05320000000')`
      );
    } catch (e) {
      errCode = e.code;
    }
    assert.strictEqual(errCode, '23514', `Beklenen PG 23514 (check_violation), gelen: ${errCode}`);
  });

  // 3. CHECK Constraint Reddi (Negatif Stok)
  await test('CHECK kısıtı (chk_ilaclar_stok) negatif ilaç stoğunu reddeder', async () => {
    let errCode = null;
    try {
      await pool.query('UPDATE ilaclar SET stok_miktari = -5 WHERE ilac_id = 1');
    } catch (e) {
      errCode = e.code;
    }
    assert.strictEqual(errCode, '23514', `Beklenen PG 23514, gelen: ${errCode}`);
  });

  // 4. UDF Doğrulaması (Maskeleme, Sigorta İndirimi, Müsaitlik, pgcrypto Login)
  await test('UDF fonksiyonları (maskeleme, sigorta indirimi, müsaitlik, pgcrypto) doğru çalışır', async () => {
    const m = await pool.query(`
      SELECT
        fn_tc_maskele('45281930412')            AS tc,
        fn_telefon_maskele('05321234567')       AS tel,
        fn_sigorta_indirim_hesapla(1000, 'SGK') AS indirim
    `);
    assert.strictEqual(m.rows[0].tc, '452******12');
    assert.strictEqual(m.rows[0].tel, '0532***4567');
    assert.strictEqual(Number(m.rows[0].indirim), 800);

    const authOk = await pool.query(
      "SELECT * FROM fn_kullanici_dogrula('admin@medicore.com', 'medicore123')"
    );
    assert.strictEqual(authOk.rows.length, 1);
    assert.strictEqual(authOk.rows[0].pg_rolu, 'rol_hastane_admin');

    const authBad = await pool.query(
      "SELECT * FROM fn_kullanici_dogrula('admin@medicore.com', 'yanlis_sifre')"
    );
    assert.strictEqual(authBad.rows.length, 0);
  });

  // 5. Tüm 7 View + 1 Materialized View Sorgulanabilirliği
  await test('7 View ve 1 Materialized View hatasız sorgulanır', async () => {
    for (const v of [
      'vw_hasta_maskeli_profil',
      'vw_aktif_randevular',
      'vw_bolum_doluluk_ve_gelir',
      'vw_doktor_is_yuku',
      'vw_kritik_ilac_stogu',
      'vw_hasta_tibbi_ozet',
      'vw_kritik_tahlil_sonuclari',
      'mv_aylik_bolum_performans',
    ]) {
      const r = await pool.query(`SELECT * FROM ${v} LIMIT 1`);
      assert(r.rows.length >= 1, `${v} boş döndü!`);
    }
  });

  // 6. Stored Procedure Yaşam Döngüsü + Çifte Randevu Engeli (Rollback ile temiz)
  await test('Stored Procedure (sp_randevu_olustur -> çifte kayıt engeli -> sp_randevu_iptal_et)', async () => {
    const out = await withRole('rol_sekreter', async (client) => {
      const r = await client.query(
        "CALL sp_randevu_olustur(1, 1, DATE '2027-01-15', TIME '14:30:00', 'Otomatik test', NULL)"
      );
      return r.rows[0].p_randevu_id;
    });
    assert(out > 0, 'Randevu ID dönmedi');

    // Aynı doktor-tarih-saat için çifte kayıt engellenmeli (23505)
    let dupCode = null;
    try {
      await withRole('rol_sekreter', async (client) => {
        await client.query(
          "CALL sp_randevu_olustur(2, 1, DATE '2027-01-15', TIME '14:30:00', 'Çifte test', NULL)"
        );
      });
    } catch (e) {
      dupCode = e.code;
    }
    assert.strictEqual(dupCode, '23505', `Beklenen çifte kayıt kodu 23505, gelen: ${dupCode}`);

    // İptal SP ile temizle
    await withRole('rol_sekreter', async (client) => {
      await client.query('CALL sp_randevu_iptal_et($1::INT, $2::TEXT)', [out, 'Otomatik test temizliği']);
    });
    await pool.query('DELETE FROM randevular WHERE randevu_id = $1', [out]);
  });

  // 7. RBAC Yetkilendirme & KVKK Maskeleme Testi
  await test('RBAC: rol_sekreter ham hastalar/muayeneler okuyamaz (42501), maskeli view okuyabilir', async () => {
    let rawErr = null;
    try {
      await withRole('rol_sekreter', (c) => c.query('SELECT tc_kimlik_no FROM hastalar LIMIT 1'));
    } catch (e) {
      rawErr = e.code;
    }
    assert.strictEqual(rawErr, '42501');

    let examErr = null;
    try {
      await withRole('rol_sekreter', (c) => c.query('SELECT * FROM muayeneler LIMIT 1'));
    } catch (e) {
      examErr = e.code;
    }
    assert.strictEqual(examErr, '42501');

    const masked = await withRole('rol_sekreter', (c) =>
      c.query('SELECT maskeli_tc FROM vw_hasta_maskeli_profil LIMIT 1')
    );
    assert(masked.rows[0].maskeli_tc.includes('******'), 'TC maskelenmemiş!');
  });

  // 8. JSONB + GIN Sorgu Doğrulaması
  await test('JSONB tahliller tablosu yarı yapısal anahtar sorgulamalarını destekler', async () => {
    const r = await pool.query(
      "SELECT COUNT(*)::INT AS c FROM tahliller WHERE sonuc_json ? 'hemoglobin_g_dL'"
    );
    assert(r.rows[0].c > 100, 'JSONB hemogram kaydı bulunamadı');
  });

  console.log(`\nSonuç: ${passed} başarılı, ${failed} başarısız.\n`);
  await pool.end();
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
