// ============================================================================
// MediCore — HTTP API Girdi Doğrulama & SAVEPOINT Regresyon Test Paketi
// ============================================================================

const assert = require('assert');
const http = require('http');
const app = require('../src/server');
const { pool } = require('../src/db');

let passed = 0;
let failed = 0;
let baseUrl = '';

async function req(path, { method = 'GET', role = 'rol_hastane_admin', headers: extraHeaders = {}, body, rawBody } = {}) {
  const headers = { ...extraHeaders };
  if (role !== null && role !== undefined) {
    headers['X-DB-Role'] = role;
  }
  let payload;
  if (rawBody !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = rawBody;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${baseUrl}${path}`, { method, headers, body: payload });
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('application/json') ? await res.json() : await res.text();
  return { status: res.status, data };
}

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
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;

  console.log('\n=== MediCore HTTP API & Sınır Durumu (Edge-Case) Testleri ===\n');

  // 1. SAVEPOINT Regresyon Testi: rol_doktor -> GET /api/dashboard & /api/meta
  await test('Regresyon (SAVEPOINT): rol_doktor /api/dashboard üzerinde doktorlar ve kritikIlaclar verisini alır', async () => {
    const r = await req('/api/dashboard', { role: 'rol_doktor' });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.bolumler.length, 0, 'rol_doktor vw_bolum_doluluk_ve_gelir görmemeli');
    assert(r.data.doktorlar.length > 0, 'SAVEPOINT hatası: doktorlar boş döndü (25P02 aborted transaction)');
    assert(r.data.kritikIlaclar.length > 0, 'SAVEPOINT hatası: kritikIlaclar boş döndü');
  });

  await test('Regresyon (SAVEPOINT): rol_doktor /api/meta üzerinde doktorlar ve ilaclar listesini alır', async () => {
    const r = await req('/api/meta', { role: 'rol_doktor' });
    assert.strictEqual(r.status, 200);
    assert(r.data.doktorlar.length > 0, 'SAVEPOINT hatası: /api/meta doktorlar boş döndü');
    assert(r.data.ilaclar.length > 0, 'SAVEPOINT hatası: /api/meta ilaclar boş döndü');
  });

  // 2. Geçersiz limit parametreleri (500 yerine 400 dönmeli)
  await test('Sınır: Negatif, sıfır veya metin limit parametreleri HTTP 400 döner', async () => {
    for (const url of [
      '/api/patients?limit=-5',
      '/api/patients?limit=abc',
      '/api/appointments?limit=0',
      '/api/audit-logs?limit=-1',
      '/api/labs?limit=xyz',
    ]) {
      const r = await req(url);
      assert.strictEqual(r.status, 400, `${url} için beklenen 400, gelen: ${r.status}`);
    }
  });

  // 3. Geçersiz ID ve tarih parametreleri
  await test('Sınır: Sayısal olmayan ID ve geçersiz takvim tarihi HTTP 400 döner', async () => {
    const checks = [
      await req('/api/doctors?bolum_id=abc'),
      await req('/api/appointments/availability?doktor_id=abc&tarih=2027-01-10'),
      await req('/api/appointments/availability?doktor_id=1&tarih=2026-02-31'),
      await req('/api/appointments/abc/cancel', { method: 'POST', body: {} }),
      await req('/api/appointments/abc/complete', { method: 'POST', body: {} }),
      await req('/api/invoices/abc/pay', { method: 'PATCH' }),
    ];
    for (const r of checks) {
      assert.strictEqual(r.status, 400, `Beklenen 400, gelen: ${r.status} (${JSON.stringify(r.data)})`);
    }
  });

  // 4. Restock miktar: 0 ve negatif bug regresyon testi
  await test('Regresyon: POST /api/medications/1/restock miktar=0 veya -5 için 50 yerine HTTP 400 döner', async () => {
    const r0 = await req('/api/medications/1/restock', { method: 'POST', body: { miktar: 0 } });
    assert.strictEqual(r0.status, 400, `miktar=0 için beklenen 400, gelen: ${r0.status}`);
    const rNeg = await req('/api/medications/1/restock', { method: 'POST', body: { miktar: -5 } });
    assert.strictEqual(rNeg.status, 400, `miktar=-5 için beklenen 400, gelen: ${rNeg.status}`);
    const rBadId = await req('/api/medications/abc/restock', { method: 'POST', body: { miktar: 5 } });
    assert.strictEqual(rBadId.status, 400, `id=abc için beklenen 400, gelen: ${rBadId.status}`);
  });

  // 5. POST /api/labs JSONB doğrulama sınırları
  await test('Sınır: POST /api/labs dizi/bozuk JSON veya geçersiz randevu_id için HTTP 400 döner', async () => {
    const rArr = await req('/api/labs', {
      method: 'POST',
      role: 'rol_doktor',
      body: { randevu_id: 1, tahlil_turu: 'Test', sonuc_json: [1, 2, 3] },
    });
    assert.strictEqual(rArr.status, 400, `JSON array için beklenen 400, gelen: ${rArr.status}`);

    const rBadStr = await req('/api/labs', {
      method: 'POST',
      role: 'rol_doktor',
      body: { randevu_id: 1, tahlil_turu: 'Test', sonuc_json: '{bozuk-json' },
    });
    assert.strictEqual(rBadStr.status, 400, `Bozuk JSON metni için beklenen 400, gelen: ${rBadStr.status}`);

    const rBadId = await req('/api/labs', {
      method: 'POST',
      role: 'rol_doktor',
      body: { randevu_id: 'abc', tahlil_turu: 'Test', sonuc_json: { a: 1 } },
    });
    assert.strictEqual(rBadId.status, 400, `randevu_id=abc için beklenen 400, gelen: ${rBadId.status}`);
  });

  // 6. Bozuk ham JSON gövdesi (500 yerine 400 JSON dönmeli)
  await test('Sınır: Bozuk ham JSON istek gövdesi temiz HTTP 400 JSON hatası döner', async () => {
    const r = await req('/api/patients', { method: 'POST', rawBody: '{not-valid-json' });
    assert.strictEqual(r.status, 400);
    assert(r.data && typeof r.data.error === 'string');
  });

  // 7. Boş hasta kayıt gövdesi ve izin verilmeyen view adı
  await test('Sınır: Boş POST /api/patients gövdesi ve geçersiz /api/views/:name HTTP 400 döner', async () => {
    const rEmpty = await req('/api/patients', { method: 'POST', body: {} });
    assert.strictEqual(rEmpty.status, 400, `Boş hasta gövdesi için beklenen 400, gelen: ${rEmpty.status}`);

    const rView = await req('/api/views/hastalar');
    assert.strictEqual(rView.status, 400, `Ham tablo view erişimi için beklenen 400, gelen: ${rView.status}`);
  });

  // 8. pgcrypto Login sınır durumları
  await test('Sınır: POST /api/auth/login eksik alan -> 400, hatalı şifre -> 401, geçerli -> 200 + token', async () => {
    const rMissing = await req('/api/auth/login', { method: 'POST', body: { email: 'admin@medicore.com' } });
    assert.strictEqual(rMissing.status, 400);
    const rWrong = await req('/api/auth/login', { method: 'POST', body: { email: 'admin@medicore.com', password: 'wrong' } });
    assert.strictEqual(rWrong.status, 401);
    const rOk = await req('/api/auth/login', { method: 'POST', body: { email: 'sekreter@medicore.com', password: 'medicore123' } });
    assert.strictEqual(rOk.status, 200);
    assert.strictEqual(rOk.data.user.pg_rolu, 'rol_sekreter');
    assert(typeof rOk.data.token === 'string' && rOk.data.token.includes('.'), 'İmzalı token dönmeli');
  });

  // 9. Regresyon (Bug #1): Fail-closed varsayılan rol — başlık yoksa veya geçersizse admin olmaz
  await test('Regresyon (Fail-Closed): Eksik veya geçersiz X-DB-Role başlığı rol_analist (maskeli) döner', async () => {
    const rNoHeader = await req('/api/patients?limit=3', { role: null });
    assert.strictEqual(rNoHeader.status, 200);
    assert.strictEqual(rNoHeader.data.role, 'rol_analist');
    assert.strictEqual(rNoHeader.data.masked, true);
    assert(rNoHeader.data.rows[0].tc_gosterim.includes('******'), 'Başlıksız istekte TC maskelenmeli');

    const rInvalid = await req('/api/patients?limit=3', { role: 'uydurma_admin' });
    assert.strictEqual(rInvalid.status, 200);
    assert.strictEqual(rInvalid.data.role, 'rol_analist');
    assert.strictEqual(rInvalid.data.masked, true);

    const rWrite = await req('/api/patients', {
      method: 'POST',
      role: null,
      body: {
        tc_kimlik_no: '98765432109',
        ad: 'Yetkisiz',
        soyad: 'Deneme',
        dogum_tarihi: '1995-05-05',
        cinsiyet: 'E',
        telefon: '05321112233',
      },
    });
    assert.strictEqual(rWrite.status, 403, `Başlıksız yazma isteği 403 dönmeli, gelen: ${rWrite.status}`);
  });

  // 10. Regresyon (Bug #2 & #3): Doktor login token'ı ile app.current_doktor_id RLS otomatik uygulanır
  await test('Regresyon (Bearer Token + RLS): doktor@medicore.com girişi sadece Doktor #1 verilerini döner', async () => {
    const login = await req('/api/auth/login', {
      method: 'POST',
      role: null,
      body: { email: 'doktor@medicore.com', password: 'medicore123' },
    });
    assert.strictEqual(login.status, 200);
    assert.strictEqual(login.data.user.pg_rolu, 'rol_doktor');
    assert.strictEqual(login.data.user.doktor_id, 1);

    const labs = await req('/api/labs?limit=50', {
      role: null,
      headers: { Authorization: `Bearer ${login.data.token}` },
    });
    assert.strictEqual(labs.status, 200);
    assert.strictEqual(labs.data.role, 'rol_doktor');
    assert(labs.data.rows.length > 0, 'Doktor #1 kendi tahlillerini görebilmeli');
    assert(
      labs.data.rows.every((row) => Number(row.doktor_id) === 1),
      'Doktor #1 başka doktorun tahlilini görmemeli'
    );
  });

  // 11. Regresyon (Bug #4): Tarih GMT+3 saat diliminde 1 gün geri kaymamalı
  await test('Regresyon (DATE UTC Kayması): 2027-01-01 randevusu API çıktısında tam 2027-01-01 döner', async () => {
    const createRes = await req('/api/appointments', {
      method: 'POST',
      role: 'rol_sekreter',
      body: {
        hasta_id: 1,
        doktor_id: 1,
        randevu_tarihi: '2027-01-01',
        randevu_saati: '10:30:00',
        sikayet: 'UTC tarih kayması regresyon testi',
      },
    });
    assert.strictEqual(createRes.status, 201, `Randevu oluşturulamadı: ${JSON.stringify(createRes.data)}`);
    const createdId = createRes.data.randevu_id;

    try {
      const listRes = await req('/api/appointments?limit=100', {
        role: 'rol_doktor',
        headers: { 'X-Doktor-Id': '1' },
      });
      assert.strictEqual(listRes.status, 200);
      const found = listRes.data.rows.find((r) => r.randevu_id === createdId);
      assert(found, `Oluşturulan randevu #${createdId} listede bulunamadı`);
      assert.strictEqual(
        found.randevu_tarihi,
        '2027-01-01',
        `Tarih 1 gün kaydı! Beklenen 2027-01-01, gelen: ${found.randevu_tarihi}`
      );
    } finally {
      await pool.query('DELETE FROM randevular WHERE randevu_id = $1', [createdId]);
    }
  });

  // 12. Regresyon (Bug #5): Geçmiş tarihe randevu HTTP 400 (22023) dönmeli
  await test('Regresyon: POST /api/appointments geçmiş tarih (2020-05-01) için HTTP 400 (22023) döner', async () => {
    const r = await req('/api/appointments', {
      method: 'POST',
      role: 'rol_sekreter',
      body: {
        hasta_id: 1,
        doktor_id: 1,
        randevu_tarihi: '2020-05-01',
        randevu_saati: '10:00:00',
        sikayet: 'Geçmiş tarih API testi',
      },
    });
    assert.strictEqual(r.status, 400, `Beklenen 400, gelen: ${r.status}`);
    assert.strictEqual(r.data.pgCode, '22023', `Beklenen PG 22023, gelen: ${r.data.pgCode}`);
  });

  // 13. Regresyon (Bug #6): Olmayan doktor (999) müsaitlik sorgusu HTTP 404 dönmeli
  await test('Regresyon: GET /api/appointments/availability olmayan doktor (999) için HTTP 404 döner', async () => {
    const r = await req('/api/appointments/availability?doktor_id=999&tarih=2027-01-10', {
      role: 'rol_sekreter',
    });
    assert.strictEqual(r.status, 404, `Beklenen 404, gelen: ${r.status}`);
    assert.strictEqual(r.data.slots.length, 0);
  });

  // 14. Regresyon (Strict Mode): ALLOW_DEMO_ROLE_HEADER=false iken X-DB-Role yoksayılır, sadece Bearer token çalışır
  await test('Regresyon (Strict Mode): ALLOW_DEMO_ROLE_HEADER=false iken X-DB-Role admin olamaz, Bearer token olur', async () => {
    const prev = process.env.ALLOW_DEMO_ROLE_HEADER;
    process.env.ALLOW_DEMO_ROLE_HEADER = 'false';
    try {
      const rSpoof = await req('/api/patients?limit=2', { role: 'rol_hastane_admin' });
      assert.strictEqual(rSpoof.status, 200);
      assert.strictEqual(rSpoof.data.role, 'rol_analist', 'Strict modda X-DB-Role admin olamamalı');
      assert.strictEqual(rSpoof.data.masked, true);

      const login = await req('/api/auth/login', {
        method: 'POST',
        role: null,
        body: { email: 'admin@medicore.com', password: 'medicore123' },
      });
      assert.strictEqual(login.status, 200);

      const rAuth = await req('/api/patients?limit=2', {
        role: null,
        headers: { Authorization: `Bearer ${login.data.token}` },
      });
      assert.strictEqual(rAuth.status, 200);
      assert.strictEqual(rAuth.data.role, 'rol_hastane_admin');
      assert.strictEqual(rAuth.data.masked, false);
    } finally {
      if (prev === undefined) delete process.env.ALLOW_DEMO_ROLE_HEADER;
      else process.env.ALLOW_DEMO_ROLE_HEADER = prev;
    }
  });

  // 15. Yeni Kullanıcı Kaydı (POST /api/auth/register + GET /api/auth/me + Login)
  await test('Kayıt & Oturum: POST /api/auth/register admin engeller (403), yeni hesabı DB ye kaydeder, çifte e-posta 409 döner', async () => {
    const testEmail = `test_kayit_${Date.now()}@medicore.com`;

    // Admin olarak kayıt engellenmeli
    const rAdmin = await req('/api/auth/register', {
      method: 'POST',
      role: null,
      body: { ad_soyad: 'Sahte Admin', email: testEmail, password: 'password123', pg_rolu: 'rol_hastane_admin' },
    });
    assert.strictEqual(rAdmin.status, 403, `Admin kaydı 403 dönmeli, gelen: ${rAdmin.status}`);

    // Geçerli kayıt (kullanicilar tablosuna bcrypt ile yazılır)
    const rCreate = await req('/api/auth/register', {
      method: 'POST',
      role: null,
      body: { ad_soyad: 'Test Kullanici', email: testEmail, password: 'password123', pg_rolu: 'rol_sekreter' },
    });
    assert.strictEqual(rCreate.status, 201, `Beklenen 201, gelen: ${rCreate.status} (${JSON.stringify(rCreate.data)})`);
    assert.strictEqual(rCreate.data.user.email, testEmail);
    assert.strictEqual(rCreate.data.user.pg_rolu, 'rol_sekreter');
    assert(typeof rCreate.data.token === 'string' && rCreate.data.token.includes('.'));

    try {
      // Aynı e-posta ile ikinci kayıt 409 dönmeli
      const rDup = await req('/api/auth/register', {
        method: 'POST',
        role: null,
        body: { ad_soyad: 'Test Kullanici 2', email: testEmail, password: 'password123', pg_rolu: 'rol_sekreter' },
      });
      assert.strictEqual(rDup.status, 409, `Çifte e-posta 409 dönmeli, gelen: ${rDup.status}`);

      // /api/auth/me token doğrulaması
      const rMe = await req('/api/auth/me', {
        role: null,
        headers: { Authorization: `Bearer ${rCreate.data.token}` },
      });
      assert.strictEqual(rMe.status, 200);
      assert.strictEqual(rMe.data.user.email, testEmail);

      // Yeni hesapla /api/auth/login doğrulaması
      const rLogin = await req('/api/auth/login', {
        method: 'POST',
        role: null,
        body: { email: testEmail, password: 'password123' },
      });
      assert.strictEqual(rLogin.status, 200);
      assert.strictEqual(rLogin.data.user.pg_rolu, 'rol_sekreter');
    } finally {
      await pool.query('DELETE FROM kullanicilar WHERE email = $1', [testEmail]);
    }
  });

  console.log(`\nAPI Sınır Testi Sonuç: ${passed} başarılı, ${failed} başarısız.\n`);
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(async (err) => {
  console.error(err);
  await pool.end();
  process.exit(1);
});
