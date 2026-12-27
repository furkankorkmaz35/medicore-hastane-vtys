# MediCore — Hastane Yönetim & Randevu Sistemi (PostgreSQL VTYS Projesi)

**Manisa Celal Bayar Üniversitesi — Hasan Ferdi Turgutlu Teknoloji Fakültesi**  
Veritabanı Yönetim Sistemleri (VTYS) Dönem Projesi

MediCore, **PostgreSQL 18 (RDBMS)** üzerine inşa edilmiş; **12 normalize varlık** (3NF/BCNF), 6 farklı türde **136 veri bütünlüğü kısıtı**, **7 View**, **1 Materialized View**, **4 atomik Stored Procedure**, **7 Kullanıcı Tanımlı Fonksiyon (UDF)**, 4 gerçek PostgreSQL rolüyle yetkilendirme/maskeleme (**RBAC + RLS + pgcrypto + HMAC Bearer Token**), yarı yapısal **JSONB + GIN** laboratuvar tahlilleri, 51.648 randevuluk veri seti üzerinde `EXPLAIN (ANALYZE, BUFFERS)` performans optimizasyonu, **34/34 otomatik test paketi** ve modern **React + Vite + Docker** web arayüzü barındıran bir hastane yönetim platformudur.

- **GitHub Deposu (Public):** https://github.com/furkankorkmaz35/medicore-hastane-vtys
- **Trello Görev Panosu (Public):** https://trello.com/b/SLX8Nx1U/medicore-hastane-vtys-projesi
- **Sunum Dosyası:** [docs/MediCore_Sunum_MCBU.pptx](docs/MediCore_Sunum_MCBU.pptx)

---

## Ekip Üyeleri

| Üye | Öğrenci No | GitHub | Sorumluluk Alanı |
| :--- | :---: | :--- | :--- |
| **Furkan Korkmaz** | `2528002008` | [@furkankorkmaz35](https://github.com/furkankorkmaz35) | Proje Lideri, ER/Normalizasyon Raporu & 12 Varlıklı Veritabanı Şeması / Kısıtlar |
| **Ali Polatzada** | `242802084` | [@elipoladzade-coder](https://github.com/elipoladzade-coder) | 51.600+ Seed Veri Seti, Otomatik Kurulum Scripti & Express Çekirdek Backend API |
| **Mehmet Uygun** | `242804009` | [@MehmetUygun0](https://github.com/MehmetUygun0) | Kullanıcı Tanımlı Fonksiyonlar (UDF), View/Materialized View & Stored Procedure Katmanı |
| **Ahmet Alperen Aydoğdu** | `242804012` | [@MoonBorn0](https://github.com/MoonBorn0) | RBAC Yetkilendirme, Dinamik Veri Maskeleme, RLS & Sorgu Performans İndekslemesi |
| **Oğuz Han Uyar** | `242802016` | [@theOguz16](https://github.com/theOguz16) | React + Vite Web Ön Yüzü, Trello Takibi & MCBÜ HFTTF Proje Sunumu |

---

## Görev Dağılımı & GitHub Issue Takibi

Detaylı görev kartları, kabul kriterleri ve branch kuralları için [docs/Gorev_Dagilimi.md](docs/Gorev_Dagilimi.md) dosyasına bakabilirsiniz.

| Issue | Görev | Sorumlu | Durum |
| :---: | :--- | :--- | :---: |
| `#1` | Proje İskeleti, Görev Dağılımı, ER Diyagramı ve 1NF-3NF Normalizasyon Raporu | `@furkankorkmaz35` | Tamamlandı |
| `#2` | 12 Normalize Varlık (10 Çekirdek + 2 İleri), Anahtarlar, 136 Constraint ve Denetim Trigger Şeması | `@furkankorkmaz35` | Tamamlandı |
| `#3` | 10.000 Hasta + 51.600+ Randevuluk Gerçekçi Seed Veri Seti ve Kurulum Scripti | `@elipoladzade-coder` | Tamamlandı |
| `#4` | Node.js + Express + PostgreSQL Temel Backend API ve Rol Bağlantı Katmanı | `@elipoladzade-coder` | Tamamlandı |
| `#5` | 7 UDF, 7 View ve 1 Materialized View Geliştirilmesi | `@MehmetUygun0` / `@furkankorkmaz35` | Tamamlandı |
| `#6` | 4 Atomik Stored Procedure ve Randevu/Muayene API Endpointleri | `@MehmetUygun0` / `@furkankorkmaz35` | Tamamlandı |
| `#7` | 4 PostgreSQL Rolü (RBAC), Dinamik Veri Maskeleme ve RLS | `@MoonBorn0` / `@furkankorkmaz35` | Tamamlandı |
| `#8` | 5 İndeksleme Stratejisi ve `EXPLAIN (ANALYZE, BUFFERS)` Benchmarkı | `@MoonBorn0` / `@furkankorkmaz35` | Tamamlandı |
| `#9` | React + Vite Web Ön Yüz Uygulaması | `@theOguz16` / `@furkankorkmaz35` | Tamamlandı |
| `#10` | MCBÜ HFTTF Sunum Şablonu, Trello Panosu ve Final Demo Hazırlığı | `@theOguz16` / `@furkankorkmaz35` | Tamamlandı |

---

## İster – Çözüm Özeti (100 Puanlık RDBMS - PostgreSQL Kriterleri)

- **Veritabanı Tasarımı (50 Puan):**
  - **12 Varlık:** `bolumler`, `doktorlar`, `hastalar`, `randevular`, `muayeneler`, `ilaclar`, `receteler`, `recete_detaylari`, `faturalar`, `denetim_loglari`, `tahliller` (`JSONB`), `kullanicilar` (`pgcrypto`)
  - **Normalizasyon:** 1NF → 2NF → 3NF/BCNF ([docs/ER_ve_Normalizasyon_Raporu.md](docs/ER_ve_Normalizasyon_Raporu.md))
  - **Anahtar & Bütünlük:** Identity PK, `ON DELETE RESTRICT / CASCADE` FK, çifte randevu engelleyen partial unique index ve audit log trigger'ları
  - **6 Türde 136 Constraint:** `PRIMARY KEY`, `FOREIGN KEY`, `UNIQUE`, `NOT NULL`, `CHECK`, `DEFAULT`
  - **Performans Stratejileri:** B-Tree Composite, Partial Index, Covering Index (`INCLUDE`), GIN Trigram (`pg_trgm`), JSONB GIN ve Materialized View
- **Programlanabilir Nesneler (30 Puan):** 4 Stored Procedure, 7 View (+1 Materialized View), 7 UDF
- **Güvenlik & Maskeleme (10 Puan):** 4 PostgreSQL rolü (`rol_hastane_admin`, `rol_doktor`, `rol_sekreter`, `rol_analist`), fail-closed varsayılan rol (`rol_analist`), maskeli görünümler, `app.current_doktor_id` destekli RLS ve `pgcrypto` bcrypt + imzalı Bearer token
- **Ön Yüz & Testler (10 Puan):** 6 ekranlı React + Vite + Nginx yönetim paneli ve `npm test` (34/34 otomatik test)

---

## Kurulum

### 1. Veritabanı Kurulumu (PostgreSQL 16/18)
```powershell
# backend/.env.example dosyasını backend/.env olarak kopyalayıp PostgreSQL şifrenizi girin
Copy-Item backend\.env.example backend\.env

# Tek komutla veritabanı, şema ve 51.600+ satırlık veri setini kurun
.\database\setup_db.ps1
```

### 2. Backend API'yi Başlatma
```powershell
cd backend
npm.cmd install
npm.cmd run dev
# Sağlık kontrolü: http://localhost:4000/api/health
```

### 3. React + Vite Ön Yüzünü Başlatma
```powershell
cd frontend
npm.cmd install
npm.cmd run dev
# Uygulama: http://localhost:5173
```

### Alternatif: Docker ile Tek Komutta Kurulum
Yukarıdaki 3 adım yerine PostgreSQL 18, backend ve ön yüz birlikte başlatılabilir:
```powershell
docker compose up -d --build
# Uygulama: http://localhost:5173 | API: http://localhost:4000/api/health
# PostgreSQL dış portu 5433'tür (yerel 5432 ile çakışmaması için)
```
Veritabanı şifresi `PGPASSWORD` ortam değişkeninden alınır; verilmezse `docker-compose.yml` içindeki varsayılan kullanılır. SQL dosyaları yalnızca ilk açılışta (boş volume) çalışır.

---

## Klasör Yapısı

```text
medicore-hastane-vtys/
├── database/
│   ├── 01_schema_and_constraints.sql   # [Furkan] 10 çekirdek tablo, anahtarlar, constraint'ler, audit trigger
│   ├── 02_functions_and_views.sql      # [Mehmet] 6 UDF + 6 View + 1 Materialized View (+08'de +1 UDF, +1 View -> 7 UDF, 7 View)
│   ├── 03_stored_procedures.sql        # [Mehmet] 3 atomik Stored Procedure (+08'de +1 SP -> 4 SP)
│   ├── 04_roles_security_masking.sql   # [Ahmet Alperen] 4 rol, RBAC, maskeleme, RLS
│   ├── 05_seed_realistic_data.sql      # [Ali Polatzada] 10.000 hasta + 51.600+ randevu seed verisi
│   ├── 06_indexes_and_performance.sql  # [Ahmet Alperen] 5 indeks stratejisi
│   ├── 07_benchmark_queries.sql        # [Ahmet Alperen] EXPLAIN ANALYZE kıyaslamaları
│   ├── 08_lab_jsonb_and_auth.sql       # [Ahmet Alperen & Mehmet] +2 tablo (12 varlık), JSONB+GIN, pgcrypto, SP #4, View #7, UDF #7-8
│   └── setup_db.ps1                    # [Ali Polatzada] Otomatik kurulum scripti
├── backend/                            # [Ali Polatzada & Ekip] Node.js + Express + pg REST API
├── frontend/                           # [Oğuz Han] React + Vite Web Ön Yüzü
├── docs/
│   ├── ER_ve_Normalizasyon_Raporu.md   # [Furkan] ER diyagramı & 1NF-3NF analizi
│   ├── Gorev_Dagilimi.md               # [Furkan] Ekip görev dağılımı & Trello planı
│   ├── MediCore_Sunum_MCBU.pptx        # MCBÜ HFTTF sunum slaytları
│   └── Sunum_Icerigi_MCBU.md           # [Oğuz Han] MCBÜ HFTTF sunum içeriği
├── docker-compose.yml                  # [Oğuz Han] PostgreSQL + Backend + Ön Yüz
└── README.md
```
