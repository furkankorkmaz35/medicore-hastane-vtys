// ============================================================================
// MediCore Frontend — Randevu & Muayene Ekranı (UDF Slotlar + 3 Stored Procedure)
// Ön Yüz: Oğuz Han Uyar (@theOguz16 - 242802016) | SQL/SP: Mehmet Uygun (@MehmetUygun0 - 242804009)
// ============================================================================
import React, { useEffect, useState } from 'react';
import { CalendarPlus, CheckCircle2, Receipt, Stethoscope, XCircle } from 'lucide-react';
import { apiRequest } from '../api';

export default function AppointmentsPage({ role }) {
  const [appointments, setAppointments] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [meta, setMeta] = useState({ doktorlar: [], ilaclar: [] });
  const [slots, setSlots] = useState([]);
  const [feedback, setFeedback] = useState(null);

  const today = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    hasta_id: '1',
    doktor_id: '1',
    randevu_tarihi: today,
    randevu_saati: '',
    sikayet: 'Rutin kontrol muayenesi',
  });

  const [completeTarget, setCompleteTarget] = useState(null);
  const [examForm, setExamForm] = useState({
    tani_kodu: 'J06.9',
    tani_aciklama: 'Akut üst solunum yolu enfeksiyonu',
    doktor_notu: 'Bol sıvı tüketimi ve 5 gün istirahat önerildi.',
    ilac_id: '1',
    dozaj: 'Günde 2x1 tok karnına',
    sure_gun: 7,
    adet: 1,
  });

  const loadData = async () => {
    try {
      const m = await apiRequest('/meta', { role });
      setMeta(m);
    } catch (_) {}

    try {
      const a = await apiRequest('/appointments', { role });
      setAppointments(a.rows || []);
    } catch (err) {
      setAppointments([]);
      setFeedback({ type: 'error', text: `Aktif randevular alınamadı (${err.pgCode || err.status}): ${err.message}` });
    }

    try {
      const inv = await apiRequest('/invoices', { role });
      setInvoices(inv.rows || []);
    } catch (_) {
      setInvoices([]);
    }
  };

  useEffect(() => {
    setFeedback(null);
    loadData();
  }, [role]);

  useEffect(() => {
    if (!form.doktor_id || !form.randevu_tarihi) return;
    apiRequest(`/appointments/availability?doktor_id=${form.doktor_id}&tarih=${form.randevu_tarihi}`, { role })
      .then((res) => setSlots(res.slots || []))
      .catch(() => setSlots([]));
  }, [form.doktor_id, form.randevu_tarihi, role]);

  const handleBook = async (e) => {
    e.preventDefault();
    setFeedback(null);
    if (!form.randevu_saati) {
      setFeedback({ type: 'error', text: 'Lütfen müsait bir saat dilimi seçin.' });
      return;
    }
    try {
      const res = await apiRequest('/appointments', {
        method: 'POST',
        role,
        body: {
          hasta_id: Number(form.hasta_id),
          doktor_id: Number(form.doktor_id),
          randevu_tarihi: form.randevu_tarihi,
          randevu_saati: `${form.randevu_saati}:00`,
          sikayet: form.sikayet,
        },
      });
      setFeedback({ type: 'success', text: `${res.message} (Randevu ID: #${res.randevu_id})` });
      setForm((f) => ({ ...f, randevu_saati: '' }));
      loadData();
      const av = await apiRequest(
        `/appointments/availability?doktor_id=${form.doktor_id}&tarih=${form.randevu_tarihi}`,
        { role }
      );
      setSlots(av.slots || []);
    } catch (err) {
      setFeedback({ type: 'error', text: `PostgreSQL Hatası [${err.pgCode || err.status}]: ${err.message}` });
    }
  };

  const handleCancel = async (randevuId) => {
    setFeedback(null);
    try {
      const res = await apiRequest(`/appointments/${randevuId}/cancel`, {
        method: 'POST',
        role,
        body: { iptal_nedeni: 'Ön yüz üzerinden iptal edildi' },
      });
      setFeedback({ type: 'success', text: res.message });
      loadData();
    } catch (err) {
      setFeedback({ type: 'error', text: `Yetki / Kural Hatası [${err.pgCode || err.status}]: ${err.message}` });
    }
  };

  const handleCompleteSubmit = async (e) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const res = await apiRequest(`/appointments/${completeTarget.randevu_id}/complete`, {
        method: 'POST',
        role,
        body: {
          ...examForm,
          ilac_id: examForm.ilac_id ? Number(examForm.ilac_id) : null,
          sure_gun: Number(examForm.sure_gun),
          adet: Number(examForm.adet),
        },
      });
      setFeedback({
        type: 'success',
        text: `${res.message} Fatura #${res.fatura_id} — Ödenecek Tutar: ${res.odenecek_tutar} TL`,
      });
      setCompleteTarget(null);
      loadData();
    } catch (err) {
      setFeedback({ type: 'error', text: `PostgreSQL Hatası [${err.pgCode || err.status}]: ${err.message}` });
    }
  };

  const handlePayInvoice = async (faturaId) => {
    setFeedback(null);
    try {
      await apiRequest(`/invoices/${faturaId}/pay`, { method: 'PATCH', role });
      setFeedback({ type: 'success', text: `Fatura #${faturaId} başarıyla tahsil edildi.` });
      loadData();
    } catch (err) {
      setFeedback({ type: 'error', text: `Tahsilat Hatası [${err.pgCode || err.status}]: ${err.message}` });
    }
  };

  return (
    <div>
      {feedback && (
        <div className={`alert ${feedback.type === 'success' ? 'alert-success' : 'alert-error'}`}>
          {feedback.text}
        </div>
      )}

      <div className="card">
        <div className="card-header">
          <div>
            <h3><CalendarPlus size={18} /> Yeni Randevu Oluştur</h3>
            <p className="card-subtitle">
              Saatler <code className="mono">fn_doktor_musaitlik_getir()</code> UDF&apos;i ile çekilir; kayıt <code className="mono">CALL sp_randevu_olustur()</code> ile yapılır.
            </p>
          </div>
          <span className="badge badge-teal">SP #1 + UDF #6</span>
        </div>

        <form onSubmit={handleBook}>
          <div className="form-grid">
            <div className="field">
              <label>Hasta ID (1 - 10000)</label>
              <input type="number" min="1" value={form.hasta_id} onChange={(e) => setForm({ ...form, hasta_id: e.target.value })} required />
            </div>
            <div className="field">
              <label>Doktor</label>
              <select value={form.doktor_id} onChange={(e) => setForm({ ...form, doktor_id: e.target.value, randevu_saati: '' })}>
                {meta.doktorlar.map((d) => (
                  <option key={d.doktor_id} value={d.doktor_id}>
                    {d.doktor_ad_soyad} ({d.bolum_adi})
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Randevu Tarihi</label>
              <input type="date" value={form.randevu_tarihi} onChange={(e) => setForm({ ...form, randevu_tarihi: e.target.value, randevu_saati: '' })} required />
            </div>
            <div className="field">
              <label>Şikayet</label>
              <input type="text" value={form.sikayet} onChange={(e) => setForm({ ...form, sikayet: e.target.value })} />
            </div>
          </div>

          <div style={{ marginTop: 14 }}>
            <label style={{ fontSize: 12, fontWeight: 600, color: '#64748b' }}>
              Müsait Saat Dilimleri (Seçili: {form.randevu_saati || 'Henüz seçilmedi'})
            </label>
            <div className="slot-grid">
              {slots.length ? (
                slots.map((s) => (
                  <button
                    type="button"
                    key={s.saat}
                    disabled={!s.musait}
                    className={`slot-pill ${!s.musait ? 'busy' : form.randevu_saati === s.saat ? 'selected' : 'free'}`}
                    onClick={() => setForm({ ...form, randevu_saati: s.saat })}
                  >
                    {s.saat}
                  </button>
                ))
              ) : (
                <span style={{ fontSize: 12.5, color: '#64748b' }}>
                  Aktif rol ({role}) müsaitlik fonksiyonuna erişemiyor veya tarih seçilmedi.
                </span>
              )}
            </div>
          </div>

          <div style={{ marginTop: 16 }}>
            <button type="submit" className="btn btn-primary">
              <CalendarPlus size={16} /> Randevuyu Kaydet (sp_randevu_olustur)
            </button>
          </div>
        </form>
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <h3><Stethoscope size={18} /> Aktif Randevular</h3>
            <p className="card-subtitle">Kaynak: <code className="mono">vw_aktif_randevular</code> — Muayene (<code className="mono">sp_muayene_tamamla_ve_faturala</code>) &amp; İptal (<code className="mono">sp_randevu_iptal_et</code>)</p>
          </div>
          <span className="badge badge-green">{appointments.length} aktif kayıt</span>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Tarih / Saat</th>
                <th>Hasta (Maskeli TC)</th>
                <th>Doktor / Bölüm</th>
                <th>Sigorta</th>
                <th>İşlemler</th>
              </tr>
            </thead>
            <tbody>
              {appointments.map((a) => (
                <tr key={a.randevu_id}>
                  <td className="mono">#{a.randevu_id}</td>
                  <td><strong>{String(a.randevu_tarihi).slice(0, 10)}</strong> · {String(a.randevu_saati).slice(0, 5)}</td>
                  <td>
                    <div><strong>{a.hasta_ad_soyad}</strong></div>
                    <div className="mono" style={{ fontSize: 11.5, color: '#64748b' }}>{a.maskeli_tc}</div>
                  </td>
                  <td>
                    <div>{a.doktor_ad_soyad}</div>
                    <div style={{ fontSize: 11.5, color: '#64748b' }}>{a.bolum_adi} (Kat {a.kat_no})</div>
                  </td>
                  <td><span className="badge badge-slate">{a.sigorta_turu}</span></td>
                  <td>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button className="btn btn-primary btn-sm" onClick={() => setCompleteTarget(a)}>
                        <CheckCircle2 size={14} /> Muayene &amp; Fatura
                      </button>
                      <button className="btn btn-danger btn-sm" onClick={() => handleCancel(a.randevu_id)}>
                        <XCircle size={14} /> İptal
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {!appointments.length && (
                <tr>
                  <td colSpan="6" style={{ textAlign: 'center', color: '#64748b' }}>
                    Görüntülenecek aktif randevu bulunamadı (veya aktif rol yetkisiz).
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {invoices.length > 0 && (
        <div className="card">
          <div className="card-header">
            <div>
              <h3><Receipt size={18} /> Son Faturalar &amp; Tahsilat</h3>
              <p className="card-subtitle">Sigorta indirimi <code className="mono">fn_sigorta_indirim_hesapla()</code> ile otomatik hesaplanır.</p>
            </div>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Fatura #</th>
                  <th>Randevu #</th>
                  <th>Brüt Tutar</th>
                  <th>Sigorta İndirimi</th>
                  <th>Ödenecek</th>
                  <th>Durum</th>
                  <th>İşlem</th>
                </tr>
              </thead>
              <tbody>
                {invoices.slice(0, 10).map((f) => (
                  <tr key={f.fatura_id}>
                    <td className="mono">#{f.fatura_id}</td>
                    <td className="mono">#{f.randevu_id}</td>
                    <td>{f.toplam_tutar} ₺</td>
                    <td style={{ color: '#059669' }}>-{f.sigorta_indirim} ₺</td>
                    <td><strong>{f.odenecek_tutar} ₺</strong></td>
                    <td>
                      <span className={`badge ${f.odeme_durumu === 'ODENDI' ? 'badge-green' : f.odeme_durumu === 'IPTAL' ? 'badge-red' : 'badge-amber'}`}>
                        {f.odeme_durumu}
                      </span>
                    </td>
                    <td>
                      {f.odeme_durumu === 'ODENMEDI' && (
                        <button className="btn btn-outline btn-sm" onClick={() => handlePayInvoice(f.fatura_id)}>
                          Tahsil Et
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {completeTarget && (
        <div className="modal-backdrop" onClick={() => setCompleteTarget(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Muayene Tamamla &amp; Reçete / Fatura Oluştur</h3>
            <p style={{ fontSize: 13, color: '#64748b' }}>
              Randevu <strong>#{completeTarget.randevu_id}</strong> ({completeTarget.hasta_ad_soyad}) için tek atomik işlemde{' '}
              <code className="mono">sp_muayene_tamamla_ve_faturala</code> çağrılacaktır.
            </p>
            <form onSubmit={handleCompleteSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="form-grid">
                <div className="field">
                  <label>ICD-10 Tanı Kodu</label>
                  <input value={examForm.tani_kodu} onChange={(e) => setExamForm({ ...examForm, tani_kodu: e.target.value })} required />
                </div>
                <div className="field">
                  <label>Tanı Açıklaması</label>
                  <input value={examForm.tani_aciklama} onChange={(e) => setExamForm({ ...examForm, tani_aciklama: e.target.value })} required />
                </div>
              </div>
              <div className="field">
                <label>Doktor Notu</label>
                <textarea rows="2" value={examForm.doktor_notu} onChange={(e) => setExamForm({ ...examForm, doktor_notu: e.target.value })} />
              </div>
              <div className="form-grid">
                <div className="field">
                  <label>Reçete İlacı (Stoktan Düşer)</label>
                  <select value={examForm.ilac_id} onChange={(e) => setExamForm({ ...examForm, ilac_id: e.target.value })}>
                    <option value="">İlaç yazma (Sadece muayene)</option>
                    {meta.ilaclar.map((i) => (
                      <option key={i.ilac_id} value={i.ilac_id}>
                        {i.ilac_adi} (Stok: {i.stok_miktari} · {i.birim_fiyat} ₺)
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>Kutu Adedi</label>
                  <input type="number" min="1" max="10" value={examForm.adet} onChange={(e) => setExamForm({ ...examForm, adet: e.target.value })} />
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
                <button type="button" className="btn btn-outline" onClick={() => setCompleteTarget(null)}>Vazgeç</button>
                <button type="submit" className="btn btn-primary">Atomik İşlemi Tamamla</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
