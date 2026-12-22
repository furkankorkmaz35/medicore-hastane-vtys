// ============================================================================
// MediCore Backend — Ortak Girdi Doğrulama & SAVEPOINT Sorgu Yardımcıları
// ============================================================================

/**
 * Sayfalama / limit parametresini güvenli pozitif tam sayıya çevirir.
 * Geçersiz, negatif veya 0 değerlerde defaultValue yerine 1..max aralığına sabitler
 * ya da strict modda null döner.
 */
function parseLimit(raw, defaultValue = 25, max = 100) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return defaultValue;
  }
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) {
    return null;
  }
  return Math.min(n, max);
}

/**
 * Pozitif tam sayı ID doğrulayıcı (örn. doktor_id, randevu_id, fatura_id, ilac_id).
 */
function parsePositiveInt(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return null;
  }
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) {
    return null;
  }
  return n;
}

/**
 * YYYY-MM-DD formatında gerçek takvim tarihi doğrulaması.
 */
function isValidDateStr(str) {
  if (typeof str !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return false;
  }
  const [y, m, d] = str.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

/**
 * PostgreSQL transaction içinde yetkiye bağlı opsiyonel bir sorguyu SAVEPOINT ile yürütür.
 * SAVEPOINT olmadan 42501 (permission denied) hatası tüm transaction'ı ABORTED (25P02)
 * durumuna sokarak sonraki yetkili sorguların da sessizce boşa düşmesine yol açar.
 */
async function safeRoleQuery(client, savepointName, sql, params = []) {
  await client.query(`SAVEPOINT ${savepointName}`);
  try {
    const res = await client.query(sql, params);
    await client.query(`RELEASE SAVEPOINT ${savepointName}`);
    return res.rows;
  } catch (err) {
    await client.query(`ROLLBACK TO SAVEPOINT ${savepointName}`);
    await client.query(`RELEASE SAVEPOINT ${savepointName}`);
    if (err.code === '42501') {
      return [];
    }
    throw err;
  }
}

module.exports = {
  parseLimit,
  parsePositiveInt,
  isValidDateStr,
  safeRoleQuery,
};
