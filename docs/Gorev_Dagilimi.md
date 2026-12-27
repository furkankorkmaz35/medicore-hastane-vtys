# MediCore — 5 Kişilik Ekip Görev Dağılımı & İş Akışı

Bu belge, **MediCore Hastane Yönetim & Randevu Sistemi** projesinde 5 ekip üyesi arasındaki görev paylaşımını, GitHub Issue eşleştirmelerini, branch/PR kurallarını ve Trello pano yapısını tanımlar.

---

## 1. Ekip ve Rol Dağılımı

| Üye | Öğrenci No | GitHub | Atanan Issue'lar | Ana Sorumluluk |
| :--- | :---: | :--- | :---: | :--- |
| **Furkan Korkmaz** | `2528002008` | `@furkankorkmaz35` | `#1`, `#2` | Proje Lideri, ER/Normalizasyon Raporu ve Veritabanı Şeması / Kısıtlar / Audit Trigger |
| **Ali Polatzada** | `242802084` | `@elipoladzade-coder` | `#3`, `#4` | 10.000 Hasta + 51.600+ Seed Veri Seti, `setup_db.ps1` & Node.js + Express Çekirdek API |
| **Mehmet Uygun** | `242804009` | `@MehmetUygun0` | `#5`, `#6` | UDF'ler, View/Materialized View, Atomik Stored Procedure'ler & Randevu/Muayene API |
| **Ahmet Alperen Aydoğdu** | `242804012` | `@MoonBorn0` | `#7`, `#8` | 4 PostgreSQL Rolü (RBAC), Veri Maskeleme, RLS, JSONB/pgcrypto & `EXPLAIN ANALYZE` Benchmark |
| **Oğuz Han Uyar** | `242802016` | `@theOguz16` | `#9`, `#10` | React + Vite Web Ön Yüz Uygulaması, 34/34 Test, Docker, Trello Panosu & MCBÜ Sunumu |

---

## 2. Detaylı Görev Kartları (GitHub Issues #1 – #10)

### Furkan Korkmaz (`@furkankorkmaz35` — `2528002008`)
1. **Issue #1 — Proje İskeleti, Görev Dağılımı, ER Diyagramı ve 1NF–3NF Normalizasyon Raporu**
   - Çıktılar: `README.md`, `.gitignore`, `docs/Gorev_Dagilimi.md`, `docs/ER_ve_Normalizasyon_Raporu.md`
2. **Issue #2 — 10 Çekirdek Normalize Varlık, Anahtarlar, Constraint'ler ve Audit Trigger Şeması**
   - Çıktılar: `database/01_schema_and_constraints.sql`

### Ali Polatzada (`@elipoladzade-coder` — `242802084`)
3. **Issue #3 — 10.000 Hasta + 51.600+ Randevuluk Seed Veri Seti ve Otomatik Kurulum Scripti**
   - Çıktılar: `database/05_seed_realistic_data.sql`, `database/setup_db.ps1`
4. **Issue #4 — Node.js + Express + PostgreSQL Temel Backend API ve Rol Katmanı**
   - Çıktılar: `backend/package.json`, `backend/.env.example`, `backend/src/db.js`, `backend/src/routes/core.js`, `backend/src/server.js`

### Mehmet Uygun (`@MehmetUygun0`)
5. **Issue #5 — 6 Kullanıcı Tanımlı Fonksiyon (UDF), 6 View ve 1 Materialized View**
   - Çıktı: `database/02_functions_and_views.sql`
   - Beklenen UDF'ler: `fn_tc_maskele`, `fn_telefon_maskele`, `fn_email_maskele`, `fn_sigorta_indirim_hesapla`, `fn_hasta_yas_hesapla`, `fn_doktor_musaitlik_getir`
   - Beklenen View'lar: `vw_hasta_maskeli_profil`, `vw_aktif_randevular`, `vw_bolum_doluluk_ve_gelir`, `vw_doktor_is_yuku`, `vw_kritik_ilac_stogu`, `vw_hasta_tibbi_ozet`, `mv_aylik_bolum_performans`
6. **Issue #6 — 3 Atomik Stored Procedure ve Randevu/Muayene API Endpointleri**
   - Çıktılar: `database/03_stored_procedures.sql`, `backend/src/routes/appointments.js`
   - Beklenen SP'ler: `sp_randevu_olustur`, `sp_muayene_tamamla_ve_faturala`, `sp_randevu_iptal_et`

### Ahmet Alperen Aydoğdu (`@MoonBorn0`)
7. **Issue #7 — Rol Bazlı Yetkilendirme (RBAC), Dinamik Veri Maskeleme ve RLS**
   - Çıktılar: `database/04_roles_security_masking.sql`, `backend/src/routes/security.js`
   - Beklenen Roller: `rol_hastane_admin`, `rol_doktor`, `rol_sekreter`, `rol_analist`
   - Beklenen Özellikler: `GRANT/REVOKE` matrisi, maskeli görünüm erişimi, `muayeneler` RLS politikası ve `/api/security/probe` endpointi
8. **Issue #8 — 5 İndeksleme Stratejisi ve `EXPLAIN (ANALYZE, BUFFERS)` Benchmarkı**
   - Çıktılar: `database/06_indexes_and_performance.sql`, `database/07_benchmark_queries.sql`, `backend/src/routes/performance.js`
   - Beklenen Stratejiler: B-Tree Composite, Partial Index, Covering Index (`INCLUDE`), GIN Trigram (`pg_trgm`), Materialized View

### Oğuz Han Uyar (`@theOguz16`)
9. **Issue #9 — React + Vite Web Ön Yüz Uygulaması**
   - Çıktı: `frontend/`
   - Ekranlar: Dashboard, Randevu & Muayene/Fatura, Hasta Listesi & Canlı Maskeleme/RBAC Testi, View/Denetim İnceleyici, Performans Laboratuvarı
10. **Issue #10 — MCBÜ HFTTF Sunum Şablonu, Trello Panosu ve Final Demo**
    - Çıktılar: `docs/Sunum_Icerigi_MCBU.md`, herkese açık Trello panosu, sunum slaytları (`.pptx`)

---

## 3. Git Branch ve Pull Request Kuralları

Her ekip üyesi kendi issue'su için ayrı branch açıp PR oluşturmalıdır:

```bash
# Örnek (Mehmet - Issue #5)
git checkout main
git pull origin main
git checkout -b feat/issue-5-views-udfs
# ... geliştirme & commit ...
git commit -m "feat(db): 6 UDF, 6 View ve 1 Materialized View eklendi (Closes #5)"
git push -u origin feat/issue-5-views-udfs
```

- Commit mesajı formatı: `feat(scope): kısa açıklama (Closes #<issue_no>)`
- Her PR, en az 1 ekip üyesinin incelemesi (Code Review) sonrası `main` dalına birleştirilir.

---

## 4. Trello Pano Yapısı (Herkese Açık Pano)

- **Canlı Public Trello Panosu:** https://trello.com/b/SLX8Nx1U/medicore-hastane-vtys-projesi

Trello panosunda 4 sütun (`Backlog`, `In Progress`, `In Review`, `Done`), 5 renkli ekip etiketi ve 10 görev kartı (`#1–#10`) aktif olarak yer almaktadır:
1. **Backlog (Planlanan)**
2. **In Progress (Geliştiriliyor)**
3. **In Review (PR / Test Aşamasında)**
4. **Done (Tamamlandı)** — Issue `#1` – `#10` (Tüm proje bileşenleri tamamlandı)
