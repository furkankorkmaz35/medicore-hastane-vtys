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

async function req(path, { method = 'GET', role = 'rol_hastane_admin', body, rawBody } = {}) {
  const headers = { 'X-DB-Role': role };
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
  await test('Sınır: POST /api/auth/login eksik alan -> 400, hatalı şifre -> 401, geçerli -> 200', async () => {
    const rMissing = await req('/api/auth/login', { method: 'POST', body: { email: 'admin@medicore.com' } });
    assert.strictEqual(rMissing.status, 400);
    const rWrong = await req('/api/auth/login', { method: 'POST', body: { email: 'admin@medicore.com', password: 'wrong' } });
    assert.strictEqual(rWrong.status, 401);
    const rOk = await req('/api/auth/login', { method: 'POST', body: { email: 'sekreter@medicore.com', password: 'medicore123' } });
    assert.strictEqual(rOk.status, 200);
    assert.strictEqual(rOk.data.user.pg_rolu, 'rol_sekreter');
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
