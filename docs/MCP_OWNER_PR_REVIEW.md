# Semakan PR untuk pemilik tunggal

Dokumen ini menerangkan calon perubahan pada pemeriksaan sebelum permohonan release. Gunakan polisi yang benar-benar dipasang pada pelayan. Perubahan kepada polisi mesti melalui laluan kelulusan sedia ada dan tidak boleh digunakan untuk meluluskan PR yang memperkenalkannya.

## Keputusan pelayan

Aliran biasa menerima kelulusan GitHub daripada penyemak layak yang berbeza daripada pengarang untuk commit tepat. Identiti penyemak, hubungan dengan repo dan keputusan semasa masih diperiksa. Bukti mencatat `review_mode=independent`.

Laluan `owner_pr_ci` hanya tersedia untuk PR daripada akaun individu pemilik repo. GitHub mesti mengesahkan nama dan ID pengguna, identiti repo sumber dan sasaran yang sama, serta tiada permintaan semakan pengguna atau pasukan dan tiada rekod review. Pemeriksaan membuat bacaan kedua untuk mengesan perubahan sepanjang proses. Jika permintaan semakan masih terbuka, sejarah review wujud, data tidak lengkap atau terdapat bantahan, laluan pemilik tunggal tidak tersedia. Menukar nama branch, label atau input MCP tidak boleh memilih laluan ini.

Kedua-dua aliran masih memerlukan SOP pelayan, PR sedia untuk merge dengan asas production semasa, diff lengkap, preflight GitHub Actions, ujian teknikal yang diiktiraf dan semua semakan berjaya pada commit yang betul. Kerja di branch berasingan boleh berjalan serentak.

## Kawalan selepas pemeriksaan

RPC release mengesahkan hak, lease, bukti ujian, SOP, versi, senarai fail dan keadaan pelepasan sebelum merekodkan permohonan. Keputusan yang dijangka ialah `owner_review_required`, `authorized=false` dan `deployed=false`. Tiada GitHub approval dihasilkan. Penggunaan akaun pemilik oleh beberapa agent tidak membuktikan bahawa pemilik telah menyemak kod atau memberi izin deploy. Keputusan pemilik melalui ledger release berasingan tetap diperlukan. Semak semula HEAD, base, CI, review, provider, artifak dan rollback sejurus sebelum tindakan. Hentikan proses jika bukti berubah.

## Ujian dan pemulihan

Gunakan Node 24 untuk menjalankan `node --test tests/mcp/owner-release-review.test.mjs`. Jalankan juga suite MCP pada PostgreSQL pakai buang. Periksa rekod audit dan pastikan permohonan pemilik tunggal tidak mencipta release. Selepas deploy yang sah, semak lagi fungsi pada pelayan sebenar dalam skop yang dibenarkan.

Jika keputusan tidak sepadan, hentikan permohonan baharu, pulihkan bundle MCP terakhir yang diluluskan dan semak semua permohonan belum selesai mengikut polisi yang dipulihkan. Kekalkan sejarah dan rekod audit. Tiada perubahan skema, credential, tetapan GitHub atau automasi diperlukan oleh patch ini.
