// ============================================================================
// MediCore Frontend — Ortak API İstemcisi (HMAC Bearer Token + X-DB-Role)
// Sorumlu: Oğuz Han Uyar (@theOguz16 - 242802016) | Issue #9
// ============================================================================
// Nginx (5173) veya Vite proxy tüm '/api/*' isteklerini Express'e (4000) iletir.
const API_BASE = '/api';

let currentAuthToken = null;

export function setAuthToken(token) {
  currentAuthToken = token || null;
}

export function getAuthToken() {
  return currentAuthToken;
}

/**
 * Tüm ön yüz HTTP çağrılarının ortak yardımcısı:
 * - Oturum açıldıysa imzalı Authorization: Bearer <token> gönderir.
 * - Demo rol seçici kullanılıyorsa X-DB-Role başlığını iletir (varsayılan: rol_analist).
 * - PostgreSQL'den gelen hata kodlarını (42501 yetki, 23514 CHECK, 23505 UNIQUE)
 *   Error nesnesine ekleyerek ekranda anlaşılır uyarı gösterilmesini sağlar.
 */
export async function apiRequest(path, { method = 'GET', role = 'rol_analist', body } = {}) {
  const headers = {
    'X-DB-Role': role,
  };
  if (currentAuthToken) {
    headers.Authorization = `Bearer ${currentAuthToken}`;
  }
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
