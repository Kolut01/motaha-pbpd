# PB/PD Kolut (MOTAHA)

Aplikasi HP petugas / vendor pelaksana pemasangan PB/PD — PLN ULP Kolaka Utara. Server: Web App MOTAHA (Apps Script, versi 2026-10-18.138 atau lebih baru).

- **Versi web (PWA):** https://kolut01.github.io/motaha-pbpd/
- **Unduh APK:** https://kolut01.github.io/motaha-pbpd/unduh/

## Rilis APK baru
1. Ubah `VERSI_PWA` di `app.js` (dan `VERSI` di `sw.js`), mis. `2026-10-18.2`.
2. Buat tag `v2026-10-18.2` (GitHub › Releases › Draft a new release › Choose a tag › buat tag baru › Publish), atau Actions › **Bangun APK** › Run workflow.
3. GitHub Actions membangun APK dan menempelkannya ke rilis. Aplikasi di HP menawarkan pembaruan otomatis.

Secret tanda tangan (Settings › Secrets and variables › Actions): `KEYSTORE_B64`, `KEYSTORE_PASS`.
