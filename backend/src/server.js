// ============================================================================
// MediCore Backend — Express Sunucu Giriş Noktası
// Sorumlu: Ali Polatzada (@elipoladzade-coder - 242802084) | Issue #4
// ============================================================================

const express = require('express');
const cors = require('cors');
require('dotenv').config();

const coreRoutes = require('./routes/core');
const appointmentsRoutes = require('./routes/appointments');
const securityRoutes = require('./routes/security');
const performanceRoutes = require('./routes/performance');
const extrasRoutes = require('./routes/extras');

const app = express();
const PORT = Number(process.env.PORT || 4000);

app.use(cors());
app.use(express.json());

// Tüm API modülleri:
// ÖNEMLİ SIRA: securityRoutes önce bağlanır; böylece GET /api/patients isteği
// önce rol bazlı maskeleme kontrolünden geçer (Admin ham tablo, diğerleri maskeli View).
app.use('/api', securityRoutes);      // Maskeli hasta listesi + 4'lü RBAC security probe
app.use('/api', coreRoutes);          // Sağlık kontrolü, bölümler, doktorlar, POST /patients, audit log
app.use('/api', appointmentsRoutes);  // Dashboard, UDF müsaitlik, 3 SP, faturalar, 8 View inceleyici
app.use('/api', performanceRoutes);   // 5 stratejili canlı EXPLAIN (ANALYZE, BUFFERS) benchmark
app.use('/api', extrasRoutes);        // pgcrypto giriş, canlı pg_catalog, JSONB tahlil, stok SP, CSV

app.get('/', (req, res) => {
  res.json({
    service: 'MediCore Hastane Yönetim & Randevu Sistemi API',
    endpoints: [
      'GET  /api/health',
      'GET  /api/departments',
      'GET  /api/doctors',
      'GET  /api/medications',
      'GET  /api/patients',
      'POST /api/patients',
      'GET  /api/audit-logs',
    ],
  });
});

// Bozuk JSON gövdesi gönderildiğinde 500 stack trace yerine temiz HTTP 400 dön
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Geçersiz JSON gövdesi.' });
  }
  next(err);
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`MediCore API çalışıyor: http://localhost:${PORT}`);
  });
}

module.exports = app;
