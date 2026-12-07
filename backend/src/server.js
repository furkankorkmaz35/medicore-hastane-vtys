// ============================================================================
// MediCore Backend — Express Sunucu Giriş Noktası
// Sorumlu: Furkan Korkmaz (@furkankorkmaz35 - 2528002008) | Issue #4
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

// Tüm API modülleri: Güvenlik/Maskeleme, Çekirdek, Randevu/Muayene/View, Performans, Katalog/JSONB/Auth
app.use('/api', securityRoutes);
app.use('/api', coreRoutes);
app.use('/api', appointmentsRoutes);
app.use('/api', performanceRoutes);
app.use('/api', extrasRoutes);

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

app.listen(PORT, () => {
  console.log(`MediCore API çalışıyor: http://localhost:${PORT}`);
});
