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

  // 9. Sınır Testi: İptal edilen slotun yeniden alınabilmesi (Partial Unique Index)
  await test('Edge-case: İptal edilen randevu slotu aynı doktor-saatte yeniden alınabilir', async () => {
    const id1 = await withRole('rol_sekreter', async (c) => {
      const r = await c.query(
        "CALL sp_randevu_olustur(1, 1, DATE '2027-03-20', TIME '15:00:00', 'Slot iptal testi', NULL)"
      );
      return r.rows[0].p_randevu_id;
    });
    await withRole('rol_sekreter', async (c) => {
      await c.query('CALL sp_randevu_iptal_et($1::INT, $2::TEXT)', [id1, 'Slot boşaltma testi']);
    });
    const id2 = await withRole('rol_sekreter', async (c) => {
      const r = await c.query(
        "CALL sp_randevu_olustur(2, 1, DATE '2027-03-20', TIME '15:00:00', 'Yeniden alım testi', NULL)"
      );
      return r.rows[0].p_randevu_id;
    });
    assert(id2 > id1, 'İptal sonrası aynı slot yeniden alınamadı');
    await pool.query('DELETE FROM randevular WHERE randevu_id IN ($1, $2)', [id1, id2]);
  });

  // 10. Sınır Testi: Yetersiz ilaç stoğunda SP atomik rollback kontrolü
  await test('Edge-case: Yetersiz ilaç stoğunda sp_muayene_tamamla_ve_faturala tam rollback yapar', async () => {
    const lowMed = await pool.query('SELECT ilac_id, stok_miktari FROM ilaclar ORDER BY stok_miktari ASC LIMIT 1');
    const ilacId = lowMed.rows[0].ilac_id;
    const tooMany = lowMed.rows[0].stok_miktari + 100;

    const rId = await withRole('rol_sekreter', async (c) => {
      const r = await c.query(
        "CALL sp_randevu_olustur(3, 1, DATE '2027-03-21', TIME '15:30:00', 'Rollback testi', NULL)"
      );
      return r.rows[0].p_randevu_id;
    });

    let errCode = null;
    try {
      await withRole('rol_doktor', async (c) => {
        await c.query(
          "CALL sp_muayene_tamamla_ve_faturala($1::INT, 'J06.9', 'Rollback', NULL, $2::INT, '2x1', 5::SMALLINT, $3::SMALLINT, NULL, NULL)",
          [rId, ilacId, tooMany]
        );
      });
    } catch (e) {
      errCode = e.code;
    }
    assert.strictEqual(errCode, 'P0001', `Beklenen yetersiz stok kodu P0001, gelen: ${errCode}`);

    const afterState = await pool.query(
      'SELECT durum, (SELECT COUNT(*)::INT FROM muayeneler WHERE randevu_id = $1) AS m_cnt, (SELECT COUNT(*)::INT FROM faturalar WHERE randevu_id = $1) AS f_cnt FROM randevular WHERE randevu_id = $1',
      [rId]
    );
    assert.strictEqual(afterState.rows[0].durum, 'PLANLANDI', 'Rollback sonrası durum PLANLANDI kalmalıydı');
    assert.strictEqual(afterState.rows[0].m_cnt, 0, 'Rollback sonrası yetim muayene oluşmamalıydı');
    assert.strictEqual(afterState.rows[0].f_cnt, 0, 'Rollback sonrası yetim fatura oluşmamalıydı');

    await pool.query('DELETE FROM randevular WHERE randevu_id = $1', [rId]);
  });

  // 11. Sınır Testi: Tamamlanmış randevunun iptali engellenmeli
  await test('Edge-case: sp_randevu_iptal_et TAMAMLANDI durumundaki randevuyu iptal edemez (P0001)', async () => {
    const comp = await pool.query("SELECT randevu_id FROM randevular WHERE durum = 'TAMAMLANDI' LIMIT 1");
    let errCode = null;
    try {
      await withRole('rol_sekreter', async (c) => {
        await c.query('CALL sp_randevu_iptal_et($1::INT, $2::TEXT)', [comp.rows[0].randevu_id, 'Geçersiz iptal']);
      });
    } catch (e) {
      errCode = e.code;
    }
    assert.strictEqual(errCode, 'P0001', `Beklenen P0001, gelen: ${errCode}`);
  });

  // 12. Sınır Testi: RLS satır bazlı izolasyon (app.current_doktor_id = 1)
  await test('Edge-case: muayeneler RLS politikası doktoru yalnızca kendi muayeneleriyle sınırlar', async () => {
    const otherDoctorCount = await withRole('rol_doktor', async (c) => {
      await c.query("SELECT set_config('app.current_doktor_id', '1', true)");
      const r = await c.query(`
        SELECT COUNT(*)::INT AS foreign_rows
        FROM muayeneler m
        JOIN randevular r ON r.randevu_id = m.randevu_id
        WHERE r.doktor_id <> 1
      `);
      return r.rows[0].foreign_rows;
    });
    assert.strictEqual(otherDoctorCount, 0, `RLS ihlali: başka doktora ait ${otherDoctorCount} satır görüldü`);
  });

  // 13. Sınır Testi: sp_ilac_stok_ekle 0/negatif miktar (22023) ve sekreter yetki reddi (42501)
  await test('Edge-case: sp_ilac_stok_ekle 0/negatif miktarı (22023) ve sekreter erişimini (42501) reddeder', async () => {
    let zeroCode = null;
    try {
      await withRole('rol_hastane_admin', async (c) => {
        await c.query("CALL sp_ilac_stok_ekle(1, 0, 'Sıfır test', NULL)");
      });
    } catch (e) {
      zeroCode = e.code;
    }
    assert.strictEqual(zeroCode, '22023', `Beklenen 22023, gelen: ${zeroCode}`);

    let rbacCode = null;
    try {
      await withRole('rol_sekreter', async (c) => {
        await c.query("CALL sp_ilac_stok_ekle(1, 10, 'Yetkisiz test', NULL)");
      });
    } catch (e) {
      rbacCode = e.code;
    }
    assert.strictEqual(rbacCode, '42501', `Beklenen 42501, gelen: ${rbacCode}`);
  });

  // 14. Regresyon Testi (Bug #5): Geçmiş tarihe randevu alınamamalı
  await test('Regresyon: sp_randevu_olustur geçmiş tarihli randevuyu reddeder (22023)', async () => {
    let errCode = null;
    try {
      await withRole('rol_sekreter', async (c) => {
        await c.query(
          "CALL sp_randevu_olustur(1, 1, DATE '2020-01-15', TIME '10:00:00', 'Geçmiş tarih testi', NULL)"
        );
      });
    } catch (e) {
      errCode = e.code;
    }
    assert.strictEqual(errCode, '22023', `Beklenen 22023, gelen: ${errCode}`);
  });

  // 15. Regresyon Testi (Bug #6): Olmayan doktor müsaitlik döndürmemeli
  await test('Regresyon: fn_doktor_musaitlik_getir olmayan doktor (999) için 0 slot döner', async () => {
    const ghost = await pool.query(
      "SELECT * FROM fn_doktor_musaitlik_getir(999, DATE '2027-01-15')"
    );
    assert.strictEqual(ghost.rows.length, 0, `Olmayan doktor için 0 slot bekleniyordu, gelen: ${ghost.rows.length}`);

    const real = await pool.query(
      "SELECT * FROM fn_doktor_musaitlik_getir(1, DATE '2027-01-15')"
    );
    assert.strictEqual(real.rows.length, 14, `Aktif doktor için 14 slot bekleniyordu, gelen: ${real.rows.length}`);
  });

  // 16. Regresyon Testi (Bug #2 & #3): Doktor RLS izolasyonu (tahliller pozitif+negatif + view'lar)
  await test('Regresyon: rol_doktor (doktorId=1) kendi tahlilini okuyup ekleyebilir, başka doktorunkini göremez/ekleyemez', async () => {
    const policies = (
      await pool.query("SELECT policyname FROM pg_policies WHERE schemaname = 'public'")
    ).rows.map((r) => r.policyname);
    for (const p of ['pol_muayeneler_admin', 'pol_muayeneler_doktor', 'pol_tahliller_admin', 'pol_tahliller_doktor']) {
      assert(policies.includes(p), `Eksik RLS politikası: ${p}`);
    }

    const stats = await withRole({ role: 'rol_doktor', doktorId: 1 }, async (c) => {
      const ownLabsTbl = (
        await c.query(`
          SELECT COUNT(*)::INT AS c
          FROM tahliller t
          JOIN randevular r ON r.randevu_id = t.randevu_id
          WHERE r.doktor_id = 1
        `)
      ).rows[0].c;

      const foreignLabsTbl = (
        await c.query(`
          SELECT COUNT(*)::INT AS c
          FROM tahliller t
          JOIN randevular r ON r.randevu_id = t.randevu_id
          WHERE r.doktor_id <> 1
        `)
      ).rows[0].c;

      const foreignLabsView = (
        await c.query('SELECT COUNT(*)::INT AS c FROM vw_kritik_tahlil_sonuclari WHERE doktor_id <> 1')
      ).rows[0].c;

      const foreignActiveAppt = (
        await c.query('SELECT COUNT(*)::INT AS c FROM vw_aktif_randevular WHERE doktor_id <> 1')
      ).rows[0].c;

      const ozetCount = (
        await c.query('SELECT COUNT(*)::INT AS c FROM vw_hasta_tibbi_ozet')
      ).rows[0].c;

      const foreignOzet = (
        await c.query(`
          SELECT COUNT(*)::INT AS c
          FROM vw_hasta_tibbi_ozet o
          WHERE NOT EXISTS (
            SELECT 1 FROM randevular r
            WHERE r.hasta_id = o.hasta_id AND r.doktor_id = 1
          )
        `)
      ).rows[0].c;

      return { ownLabsTbl, foreignLabsTbl, foreignLabsView, foreignActiveAppt, ozetCount, foreignOzet };
    });

    const totalPatients = (await pool.query('SELECT COUNT(*)::INT AS c FROM hastalar')).rows[0].c;
    assert(stats.ownLabsTbl > 0, `Doktor #1 kendi tahlillerini görebilmeli (bulunan: ${stats.ownLabsTbl})`);
    assert.strictEqual(stats.foreignLabsTbl, 0, `tahliller RLS ihlali: ${stats.foreignLabsTbl} yabancı kayıt`);
    assert.strictEqual(stats.foreignLabsView, 0, `vw_kritik_tahlil_sonuclari ihlali: ${stats.foreignLabsView} yabancı kayıt`);
    assert.strictEqual(stats.foreignActiveAppt, 0, `vw_aktif_randevular ihlali: ${stats.foreignActiveAppt} yabancı kayıt`);
    assert.strictEqual(stats.foreignOzet, 0, `vw_hasta_tibbi_ozet ihlali: ${stats.foreignOzet} yabancı hasta`);
    assert(stats.ozetCount > 0 && stats.ozetCount < totalPatients, `Doktor #1 tüm ${totalPatients} hastayı görmemeli (${stats.ozetCount})`);

    // Pozitif INSERT testi: Doktor #1 kendi randevusuna tahlil ekleyebilmeli
    const doc1ApptId = (await pool.query('SELECT randevu_id FROM randevular WHERE doktor_id = 1 LIMIT 1')).rows[0].randevu_id;
    const insertedId = await withRole({ role: 'rol_doktor', doktorId: 1 }, async (c) => {
      const ins = await c.query(
        `INSERT INTO tahliller (randevu_id, tahlil_turu, sonuc_json, kritik_bulgu)
         VALUES ($1, 'RLS Pozitif Test', '{"glukoz":95}'::jsonb, FALSE)
         RETURNING tahlil_id`,
        [doc1ApptId]
      );
      return ins.rows[0].tahlil_id;
    });
    assert(insertedId > 0, 'Doktor #1 kendi randevusuna tahlil ekleyemedi');
    await pool.query('DELETE FROM tahliller WHERE tahlil_id = $1', [insertedId]);

    // Negatif INSERT testi: Doktor #1 başka doktorun (#2) randevusuna tahlil ekleyememeli (42501)
    const doc2ApptId = (await pool.query('SELECT randevu_id FROM randevular WHERE doktor_id = 2 LIMIT 1')).rows[0].randevu_id;
    let insertErrCode = null;
    try {
      await withRole({ role: 'rol_doktor', doktorId: 1 }, async (c) => {
        await c.query(
          `INSERT INTO tahliller (randevu_id, tahlil_turu, sonuc_json, kritik_bulgu)
           VALUES ($1, 'RLS Negatif Test', '{"glukoz":95}'::jsonb, FALSE)`,
          [doc2ApptId]
        );
      });
    } catch (e) {
      insertErrCode = e.code;
    }
    assert.strictEqual(insertErrCode, '42501', `Doktor #1 yabancı randevuya tahlil ekleyememeli (beklenen 42501, gelen: ${insertErrCode})`);
  });

  // 17. Regresyon Testi (Bug #3c): Doktor #1 başka doktorun (#2) randevusunu tamamlayamaz
  await test('Regresyon: rol_doktor (doktorId=1) başka doktorun (#2) randevusunu tamamlayamaz (42501)', async () => {
    const doc2Appt = await withRole('rol_sekreter', async (c) => {
      const r = await c.query(
        "CALL sp_randevu_olustur(4, 2, DATE '2027-04-10', TIME '11:00:00', 'RLS tamamlama testi', NULL)"
      );
      return r.rows[0].p_randevu_id;
    });

    let errCode = null;
    try {
      await withRole({ role: 'rol_doktor', doktorId: 1 }, async (c) => {
        await c.query(
          "CALL sp_muayene_tamamla_ve_faturala($1::INT, 'Z00.0', 'Yetkisiz', NULL, NULL, NULL, 1::SMALLINT, 1::SMALLINT, NULL, NULL)",
          [doc2Appt]
        );
      });
    } catch (e) {
      errCode = e.code;
    }

    await pool.query('DELETE FROM randevular WHERE randevu_id = $1', [doc2Appt]);
    assert.strictEqual(errCode, '42501', `Beklenen 42501, gelen: ${errCode}`);
  });

  // 18. Regresyon: Bugünün geçmiş saatine randevu engeli + müsaitlik işaretlemesi
  await test('Regresyon: sp_randevu_olustur bugünün geçmiş saatini reddeder (22023)', async () => {
    let errCode = null;
    try {
      await withRole('rol_sekreter', async (c) => {
        await c.query(
          "CALL sp_randevu_olustur(1, 1, CURRENT_DATE, (CASE WHEN LOCALTIME > TIME '00:02:00' THEN (LOCALTIME - INTERVAL '1 minute')::TIME ELSE TIME '00:00:00' END), 'Geçmiş saat testi', NULL)"
        );
      });
    } catch (e) {
      errCode = e.code;
    }
    assert.strictEqual(errCode, '22023', `Beklenen 22023, gelen: ${errCode}`);

    const pastAvailable = await pool.query(`
      SELECT COUNT(*)::INT AS c
      FROM fn_doktor_musaitlik_getir(1, CURRENT_DATE)
      WHERE saat < LOCALTIME AND musait = TRUE
    `);
    assert.strictEqual(pastAvailable.rows[0].c, 0, 'Bugünün geçmiş saatleri müsait görünmemeli');
  });

  console.log(`\nSonuç: ${passed} başarılı, ${failed} başarısız.\n`);
  await pool.end();
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
