# Asumsi Dompetku

Pratinjau ini aplikasi web, bukan proyek Flutter. Alasan: lingkungan yang menayangkan aplikasi hanya bisa menjalankan antarmuka web. Rumus, model, dan alur mengikuti spesifikasi. Yang berubah hanya wadahnya.

## Yang dipakai

- React + penyimpanan lokal di peramban (offline-first). Tidak ada akun wajib.
- Angka IDR disimpan sebagai rupiah utuh (integer).
- Transfer membuat dua baris dengan `transferGroupId` yang sama. Keduanya tidak masuk pemasukan, pengeluaran, net, anggaran, atau top spending. Saldo dompet sumber turun, tujuan naik. Total dompet yang sama-sama `include_in_total` tidak berubah.
- `excludeFromReport` keluar dari laporan, anggaran, net, tren, dan top spending, tetapi tetap mengubah saldo dompet.
- Induk anggaran ikut menghitung transaksi anak.
- Total anggaran: anak tidak dijumlah lagi jika induknya punya anggaran; kalau ada anggaran semua kategori, total = angka itu saja.
- “Kategori lainnya” = anggaran semua kategori dikurangi total anggaran spesifik yang ditampilkan.
- Anjuran harian = `max(0, floor((anggaran - terpakai) / sisa hari termasuk hari ini))`.
- Proyeksi = terpakai + laju harian aktual × sisa hari.
- Grafik kumulatif menghormati hari pertama bulan (1–28). Bulan historis yang tidak punya tanggal itu (misalnya 31) tidak ikut pembagi rata-rata. Titik sebelum transaksi pertama siklus dikosongkan. Setelah ada transaksi, hari kosong tetap membawa kumulatif.
- Saldo awal/akhir laporan memakai saldo pembukaan plus arus yang masuk laporan (termasuk transfer). Arus yang dikecualikan tidak masuk saldo laporan, tetapi masuk saldo dompet.
- Piutang = transaksi kategori Piutang. Utang baru = transaksi kategori Utang.
- Pecahan: baris induk tidak dijumlah; anak yang membawa nominal.
- Gabung kategori tidak bisa dibatalkan.
- PIN di-hash SHA-256 di perangkat. Biometrik tidak dipaksa karena pratinjau web tidak stabil untuk WebAuthn.
- Cadangan `.dompetku.json` dienkripsi AES-GCM dengan kata sandi pengguna.
- Notifikasi adalah pengingat di dalam aplikasi (ambang 75%, 100%, tagihan, jatuh tempo kartu H-5), sekali per ambang per periode.
- Data contoh “Alya” dibuat relatif terhadap hari ini supaya grafik dan anggaran langsung kelihatan.
