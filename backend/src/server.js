// ============================================================================
// MediCore Backend — Express Sunucu Giriş Noktası
// Sorumlu: Furkan Korkmaz (@furkankorkmaz35 - 2528002008) | Issue #4
// ============================================================================

const express = require('express');
const cors = require('cors');
require('dotenv').config();

const coreRoutes = require('./routes/core');

const app = express();
const PORT = Number(process.env.PORT || 4000);

app.use(cors());
app.use(express.json());

// Furkan (#4): Çekirdek API rotaları
app.use('/api', coreRoutes);

// Ekip üyelerinin ekleyeceği modül bağlantı noktaları:
// Mehmet (#6):        app.use('/api/appointments', require('./routes/appointments'));
// Ahmet Alperen (#7): app.use('/api/security',     require('./routes/security'));
app.use('/api/performance', require('./routes/performance')); // Ahmet Alperen (#8)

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
      'GET  /api/performance/benchmark',
    ],
  });
});

app.listen(PORT, () => {
  console.log(`MediCore API çalışıyor: http://localhost:${PORT}`);
});
