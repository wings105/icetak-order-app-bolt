# Pelanggan tetap dalam Customers CRM

## 19 Disember 2026

- [VERIFIED] Ujian terkawal untuk paparan status pickup, penapis seluruh senarai sebelum pembahagian halaman dan kemas kini senarai selepas simpan polisi profil. Semakan produksi direkod berasingan dalam rekod pelepasan.

Kelulusan manual satu profil dibenarkan sebelum tiga pickup berbayar. Cadangan dan kelulusan pukal masih memerlukan tiga pickup dalam 90 hari. Profil dipercayai tidak hilang kelayakan hanya kerana kekerapan turun. Sekatan identiti, arahan jangan hubungi dan tunggakan selepas pengambilan masih terpakai.

## Cara semak

Buka Customers CRM dan pilih kumpulan di bawah carian. Kiraan ikut carian, status, peringkat dan tag semasa. Kumpulan boleh bertindih. Eksport CSV ikut kumpulan yang dipilih. Buka nama pelanggan dan pilih Overview untuk semak sejarah serta polisi WhatsApp. Pengurus yang mempunyai akses boleh ubah polisi melalui kawalan sedia ada dan sahkan pilihan. Panel di Automation masih menggunakan profil yang sama.

| Penapis | Maksud |
| --- | --- |
| Pelanggan berulang | Sekurang-kurangnya dua order dalaman yang siap dan dibayar dalam 90 hari, termasuk pos. Label untuk carian sahaja. |
| Ada pickup | Sekurang-kurangnya satu pickup yang dibayar dan diambil dalam 90 hari. |
| Pickup dipercayai | Profil dengan kelulusan sedia ada. Label perlu semakan muncul jika syarat semasa tidak dipenuhi. |
| Layak diluluskan | Polisi biasa dan layak mengikut sejarah ejen, tanpa sekatan. Senarai ini tidak memberi kelulusan automatik. |
| Tunggakan pickup | Barang sudah diambil dan belum dibayar, termasuk rekod lama. Order masih disiapkan atau sedia untuk diambil dikecualikan. Semak tab Orders. |

Tempoh diukur daripada tarikh order dibuat. Pesanan batal, ditolak dan dipulangkan wang dikecualikan daripada kiraan ini. Angka sepanjang masa di sebelah nama pelanggan turut mengambil kira pesanan marketplace tanpa pautan order dalaman.

## Semakan teknikal

- RPC bacaan `icetak_admin_crm_pickup_customers` menyemak akses CRM. Kiraan kelompok mengikut takrif `icetak_agent_history`. Semak semula kesetaraan jika definisi sejarah berubah. Kelayakan calon dan profil yang telah dipercayai dibaca daripada fungsi sejarah tersebut.
- Jalankan `node scripts/check-crm-pickup.mjs` dari root dengan `playwright-core` dan Chromium tersedia melalui `CHROMIUM_PATH`. Ujian guna pelanggan rekaan dan sambungan simulasi. Semak desktop, telefon, hak baca, perubahan polisi, carian bertindih, eksport dan pautan `crm_group=trusted`.
- Ujian pangkalan data terpencil membandingkan senarai lama dan baharu, termasuk lebih 100 calon, profil disekat, polisi khas dan tunggakan lama. Ujian skrin ini tidak membuktikan akses sesi staf sebenar.
- Semasa pelepasan, semak kebenaran RPC, kiraan kumpulan dan aset Admin. Jika perlu undur, pulihkan versi paparan terdahulu. RPC tambahan boleh dibiarkan semasa klien bertukar versi. Tiada data profil atau tetapan saluran yang perlu dipulihkan.
