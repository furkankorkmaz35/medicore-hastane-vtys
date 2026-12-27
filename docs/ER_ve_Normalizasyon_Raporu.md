# MediCore — ER Diyagramı, Normalizasyon ve Veri Bütünlüğü Raporu

**Sorumlu:** Furkan Korkmaz (`2528002008` — `@furkankorkmaz35`)  
**İlgili Issue:** `#1` & `#2`

---

## 1. Varlık-İlişki (ER) Diyagramı (12 Varlık)

Sistemde yönergede istenen minimum 6 varlığın üzerinde olacak şekilde **12 ilişkisel varlık** tasarlanmıştır (`denetim_loglari` trigger tabanlı audit tablosudur):

```mermaid
erDiagram
    bolumler ||--o{ doktorlar : "barindirir"
    doktorlar ||--o{ randevular : "kabul_eder"
    hastalar ||--o{ randevular : "olusturur"
    randevular ||--o| muayeneler : "sonuclanir"
    randevular ||--o| faturalar : "faturalanir"
    muayeneler ||--o| receteler : "duzenler"
    receteler ||--o{ recete_detaylari : "icerir"
    ilaclar ||--o{ recete_detaylari : "yazilir"

    randevular ||--o{ tahliller : "icerir"
    doktorlar |o--o{ kullanicilar : "hesapla_eslesir"

    tahliller {
        int tahlil_id PK
        int randevu_id FK
        varchar tahlil_turu
        jsonb sonuc_json
        boolean kritik_bulgu
        timestamp tahlil_tarihi
    }
    kullanicilar {
        int kullanici_id PK
        varchar ad_soyad
        varchar email UK
        text parola_hash
        varchar pg_rolu
        int doktor_id FK
        boolean aktif
        timestamp olusturma_tarihi
    }
    denetim_loglari {
        bigint log_id PK
        varchar tablo_adi
        varchar islem_tipi
        int kayit_id
        varchar yapan_kullanici
        varchar aktif_rol
        timestamp islem_zamani
        text detay
    }
    bolumler {
        int bolum_id PK
        varchar bolum_adi UK
        smallint kat_no
        varchar telefon
        boolean aktif
    }
    doktorlar {
        int doktor_id PK
        int bolum_id FK
        varchar sicil_no UK
        varchar unvan
        varchar ad
        varchar soyad
        varchar telefon
        varchar email UK
        numeric muayene_ucreti
        boolean aktif
    }
    hastalar {
        int hasta_id PK
        char tc_kimlik_no UK
        varchar ad
        varchar soyad
        date dogum_tarihi
        char cinsiyet
        varchar kan_grubu
        varchar telefon
        varchar email
        text adres
        varchar sigorta_turu
    }
    randevular {
        int randevu_id PK
        int hasta_id FK
        int doktor_id FK
        date randevu_tarihi
        time randevu_saati
        varchar durum
        text sikayet
    }
    muayeneler {
        int muayene_id PK
        int randevu_id FK
        varchar tani_kodu
        text tani_aciklama
        text doktor_notu
        timestamp muayene_tarihi
    }
    ilaclar {
        int ilac_id PK
        varchar barkod UK
        varchar ilac_adi
        varchar etken_madde
        numeric birim_fiyat
        int stok_miktari
        int kritik_esik
        varchar recete_tipi
    }
    receteler {
        int recete_id PK
        int muayene_id FK
        varchar recete_kodu UK
        date tarih
        smallint gecerlilik_gun
    }
    recete_detaylari {
        int recete_id PK
        int ilac_id PK
        varchar dozaj
        smallint kullanim_suresi_gun
        smallint adet
    }
    faturalar {
        int fatura_id PK
        int randevu_id FK
        numeric toplam_tutar
        numeric sigorta_indirim
        numeric odenecek_tutar
        varchar odeme_durumu
        timestamp odeme_tarihi
    }
```

---

## 2. Adım Adım Normalizasyon Analizi (0NF → 1NF → 2NF → 3NF / BCNF)

### 0NF (Ham / Normalleştirilmemiş Hasta-Randevu Kaydı)
Başlangıçta tüm verinin tek bir kayıt yapısında tutulduğu varsayıldığında:
`RandevuKaydi(randevu_id, hasta_tc, hasta_ad, sigorta, doktor_sicil, doktor_ad, bolum_adi, kat_no, tarih, saat, tani, ilaclar_listesi, fatura_tutar)`

Bu yapıda ciddi **ekleme (insert)**, **güncelleme (update)** ve **silme (delete)** anomalileri oluşur (örneğin bir bölümün kat numarası değiştiğinde binlerce randevu satırının güncellenmesi gerekir; bir reçetede birden çok ilaç tek sütunda virgülle tutulur).

### 1NF (Birinci Normal Form — Atomiklik & Tekrarlayan Grupların Ayrılması)
- Her sütun **atomik** (bölünemez) tek bir değer taşır (`ad` ve `soyad` ayrı sütunlardır).
- Bir reçetede birden fazla ilaç olabilmesi durumu (`ilaclar_listesi`), `receteler` ve `recete_detaylari` tablolarına ayrılarak çok değerli nitelikler ortadan kaldırılmıştır.

### 2NF (İkinci Normal Form — Kısmi Bağımlılıkların Kaldırılması)
- Bileşik birincil anahtara sahip `recete_detaylari(recete_id, ilac_id)` tablosunda sadece `ilac_id`'ye bağımlı olan `ilac_adi`, `etken_madde`, `birim_fiyat`, `stok_miktari` alanları **`ilaclar`** tablosuna; sadece `recete_id`'ye bağımlı olan `recete_kodu`, `tarih` alanları **`receteler`** tablosuna taşınmıştır.
- `recete_detaylari` içinde yalnızca bileşik anahtarın tamamına bağlı alanlar (`dozaj`, `kullanim_suresi_gun`, `adet`) kalmıştır.

### 3NF / BCNF (Üçüncü Normal Form — Geçişli Bağımlılıkların Kaldırılması)
- `doktor_id → bolum_id → (bolum_adi, kat_no, telefon)` geçişli bağımlılığı kaldırılarak bölüm bilgileri **`bolumler`** tablosuna ayrılmıştır.
- `randevu_id → hasta_id → (tc_kimlik_no, ad, soyad, kan_grubu, sigorta_turu)` geçişli bağımlılığı **`hastalar`** tablosuna ayrılmıştır.
- `randevu_id` ile 1:1 ilişkili ancak randevu iptal/beklemede iken NULL kalacak olan klinik veriler **`muayeneler`** tablosuna, finansal veriler **`faturalar`** tablosuna ayrılarak gereksiz NULL yoğunluğu ve güncelleme çakışmaları önlenmiştir.
- Tüm tablolarda her belirleyici (determinant) bir aday anahtar olduğu için model **BCNF** şartlarını da karşılar.

---

## 3. Anahtar ve Referans Bütünlüğü Stratejisi

| İlişki | Yabancı Anahtar | Silme / Güncelleme Politikası | Gerekçe |
| :--- | :--- | :--- | :--- |
| `doktorlar.bolum_id → bolumler.bolum_id` | `fk_doktorlar_bolum` | `ON DELETE RESTRICT`, `ON UPDATE CASCADE` | Aktif doktorları olan bir poliklinik yanlışlıkla silinemez. |
| `randevular.hasta_id → hastalar.hasta_id` | `fk_randevular_hasta` | `ON DELETE RESTRICT`, `ON UPDATE CASCADE` | Tıbbi ve finansal geçmişi olan hasta kaydı silinemez. |
| `randevular.doktor_id → doktorlar.doktor_id` | `fk_randevular_doktor` | `ON DELETE RESTRICT`, `ON UPDATE CASCADE` | Geçmiş randevuları olan doktor kaydı silinemez (`aktif = FALSE` yapılır). |
| `muayeneler.randevu_id → randevular.randevu_id` | `fk_muayeneler_randevu` | `ON DELETE RESTRICT`, `UNIQUE` (1:1) | Her randevunun en fazla 1 muayenesi olabilir. |
| `receteler.muayene_id → muayeneler.muayene_id` | `fk_receteler_muayene` | `ON DELETE CASCADE`, `UNIQUE` (1:1) | Muayene silinirse bağlı reçete başlığı da tutarlı biçimde temizlenir. |
| `recete_detaylari.recete_id → receteler.recete_id` | `fk_recete_detay_recete` | `ON DELETE CASCADE` | Reçete iptal edildiğinde kalemleri yetim (orphan) kalmaz. |
| `recete_detaylari.ilac_id → ilaclar.ilac_id` | `fk_recete_detay_ilac` | `ON DELETE RESTRICT` | Reçetelenmiş bir ilaç referans bütünlüğü gereği silinemez. |

**Ek Bütünlük Koruyucuları:**
- **Partial Unique Index (`uq_randevu_doktor_slot_aktif`):** `(doktor_id, randevu_tarihi, randevu_saati) WHERE durum <> 'IPTAL'` — Aynı doktorun aynı tarih-saatte iki aktif randevu almasını veritabanı seviyesinde engellerken, iptal edilen slotların yeniden alınabilmesine olanak tanır.
- **Audit Triggers (`trg_randevular_denetim`, `trg_faturalar_denetim`):** Randevu ve fatura tablolarındaki her `INSERT/UPDATE/DELETE` işlemini kullanıcı ve aktif rol bilgisiyle `denetim_loglari` tablosuna otomatik yazar.

---

## 4. Kullanılan Constraint (Kısıt) Özeti (6 Farklı Türde 20+ Kısıt)

| Kısıt Türü | Örnek Kısıtlar | Amacı |
| :--- | :--- | :--- |
| `PRIMARY KEY` | `pk_bolumler`, `pk_hastalar`, `pk_recete_detaylari` (bileşik PK) | Her satırın tekil kimliği |
| `FOREIGN KEY` | `fk_doktorlar_bolum`, `fk_randevular_hasta`, `fk_faturalar_randevu` | Tablolar arası referans bütünlüğü |
| `UNIQUE` | `uq_hastalar_tc`, `uq_doktorlar_sicil`, `uq_ilaclar_barkod`, `uq_receteler_kod` | Tekrarlı kritik kimlik/kod engeli |
| `NOT NULL` | `tc_kimlik_no`, `ad`, `soyad`, `randevu_tarihi`, `toplam_tutar` | Zorunlu iş alanlarının boş geçilmesini engelleme |
| `CHECK` | `chk_hastalar_tc_format` (`^[1-9][0-9]{10}$`), `chk_ilaclar_stok` (`>= 0`), `chk_faturalar_indirim` (`<= toplam_tutar`), `chk_randevular_saat` (`08:00-17:30`), `chk_hastalar_kan_grubu` | Alan formatı ve iş kuralı doğrulaması |
| `DEFAULT` | `durum DEFAULT 'PLANLANDI'`, `odeme_durumu DEFAULT 'ODENMEDI'`, `aktif DEFAULT TRUE` | Tutarlı başlangıç değerleri |
