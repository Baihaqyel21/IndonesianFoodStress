# Indonesian Food Stress

Indonesian Food Stress adalah aplikasi analitis untuk membaca tekanan pangan di 38 provinsi Indonesia. Aplikasi tidak menggantikan Indeks Ketahanan Pangan. IKP, SKPG, PoU, dan PPH digunakan sebagai pembanding eksternal, sedangkan skor utama dibentuk dari empat pilar yang tidak saling menghitung ulang.

## Ringkasan produk

- Dashboard React interaktif untuk 38 provinsi.
- Pipeline Python untuk harmonisasi data, validasi, clustering, PCA, dan forecast.
- Quality gates eksplisit agar hasil yang tidak memenuhi ambang tidak dipublikasikan.
- Benchmark eksternal untuk menguji arah hubungan indeks.

## Arsitektur

```mermaid
flowchart LR
    R[Official raw datasets] --> P[Python data pipeline]
    P --> Q[Quality gates]
    Q --> J[Versioned JSON/CSV outputs]
    J --> V[React + ECharts dashboard]
```

## Menjalankan aplikasi

```bash
npm install
npm run data
npm run dev
```

Aplikasi tersedia di `http://localhost:4173/`.

## Struktur direktori

```text
data/raw/
  core/          sumber pembentuk indeks dan forecast
  diagnostics/   harga produsen, SKPG, distribusi, PPH, pola konsumsi
  benchmarks/    PoU dan jumlah penduduk undernourished
  spatial/       batas administrasi resmi BIG
public/data/     keluaran siap pakai untuk website
assets/reference/brief dan referensi visual
scripts/         pipeline data dan pemeriksaan kualitas
src/             antarmuka React
```

## Formula indeks

```text
Indonesian Food Stress =
25% Ketersediaan
+ 25% Akses dan Keterjangkauan
+ 25% Pemanfaatan
+ 25% Stabilitas Harga
```

- Ketersediaan: produksi padi per kapita.
- Akses dan keterjangkauan: kemiskinan dan proporsi pengeluaran makanan.
- Pemanfaatan: konsumsi energi dan protein.
- Stabilitas harga: tingkat harga relatif dan volatilitas harga konsumen.

## Peran dataset eksternal

- IKP: benchmark kondisi ketahanan pangan resmi.
- SKPG: pembanding peringatan dini bulanan.
- PoU: validasi outcome ketidakcukupan konsumsi.
- PPH: validasi kualitas dan keragaman konsumsi.
- Penduduk undernourished: komunikasi jumlah manusia terdampak, bukan indikator independen.
- Harga produsen: diagnosis rantai harga, tidak masuk indeks.
- Distribusi pangan: catatan intervensi distribusi, bukan sensus perdagangan.
- Risiko sosial ekonomi: konteks struktural; kemiskinan tidak digunakan kembali.
- Konsumsi menurut kelompok pangan: visualisasi pola konsumsi, tidak masuk indeks.

## Quality gates

- KNN harga konsumen dipublikasikan jika `100 - MAPE >= 90%`.
- KNN harga produsen hanya dipublikasikan per komoditas jika `100 - MAPE >= 90%`.
- Provinsi yang tidak tercakup pada sumber harga produsen tidak diestimasi.
- PCA dipublikasikan jika KMO minimal 0,60, Bartlett signifikan, dan tiga komponen menjelaskan minimal 60% variasi.
- Clustering dipublikasikan jika memiliki 3 cluster, minimal 10 anggota per cluster, silhouette minimal 0,70, rasio keseimbangan minimal 0,80, dan selisih ukuran maksimal 4 provinsi.
- Forecast dipublikasikan per komoditas jika akurasi validasi minimal 90%.
- Benchmark eksternal harus lengkap untuk seluruh 38 provinsi.

Hasil pipeline terakhir:

- Clustering: silhouette 0,7269 dengan ukuran cluster 12, 13, dan 13 serta rasio keseimbangan 0,9231.
- PCA: KMO 0,6809 dan explained variance 88,49%.
- Forecast: 7 komoditas dengan akurasi minimum 93,10%.
- Harga produsen: 5 komoditas lolos KNN minimal 90%.
- PoU: korelasi Pearson 0,8254 dengan Food Stress.
- PPH: korelasi Pearson -0,8447 dengan Food Stress.
- Seluruh profil benchmark provinsi lengkap.

## Keluaran data

- `province_master_2025.csv`
- `prices_provincial_2025_clean.csv`
- `forecast_2026.csv`
- `producer_consumer_transmission_2025.csv`
- `data_registry.csv`
- `quality.json`
- `signals.json`

Indonesian Food Stress merupakan indeks analitis akademik dan bukan indeks resmi pemerintah.

## Keterbatasan

- Kualitas hasil mengikuti kelengkapan dan keterbandingan sumber resmi.
- Korelasi benchmark tidak membuktikan hubungan sebab-akibat.
- Forecast hanya ditampilkan untuk seri yang melewati quality gate proyek.
- Skor ini adalah alat eksplorasi, bukan penetapan status resmi suatu provinsi.

## Nilai portfolio

Proyek ini memperlihatkan kemampuan membangun data product dari ingestion dan quality assurance hingga pemodelan, geospatial analytics, serta komunikasi insight melalui antarmuka web.

## Lisensi dan sumber data

Kode belum diterbitkan dengan lisensi open-source. Data tetap tunduk pada ketentuan masing-masing penyedia resmi.
