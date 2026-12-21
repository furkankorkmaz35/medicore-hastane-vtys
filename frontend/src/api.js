// ============================================================================
// MediCore Frontend — Ortak API İstemcisi (X-DB-Role Başlık Yönetimi)
// Sorumlu: Oğuz Han Uyar (@theOguz16 - 242802016) | Issue #9
// ============================================================================
// Nginx (5173) veya Vite proxy tüm '/api/*' isteklerini Express'e (4000) iletir.
const API_BASE = '/api';

/**
 * Tüm ön yüz HTTP çağrılarının ortak yardımcısı:
 * - Seçili PostgreSQL rolünü 'X-DB-Role' başlığıyla arka uca gönderir.
 * - PostgreSQL'den gelen hata kodlarını (42501 yetki, 23514 CHECK, 23505 UNIQUE)
 *   Error nesnesine ekleyerek ekranda anlaşılır uyarı gösterilmesini sağlar.
 */
export async function apiRequest(path, { method = 'GET', role = 'rol_hastane_admin', body } = {}) {
  const headers = {
    'X-DB-Role': role,
  };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `HTTP ${res.status} hatası`);
    err.status = res.status;
    err.pgCode = data.pgCode;
    err.constraint = data.constraint;
    err.detail = data.detail;
    throw err;
  }
  return data;
}
