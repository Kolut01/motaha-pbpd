/*
 * MOTAHA PB/PD Kolut — aplikasi HP (PWA) petugas / vendor pelaksana pemasangan PB/PD.
 * - WO = agenda yang materialnya sudah diambil petugas & belum terpasang (data dari Web App MOTAHA, aksi dataPbpd).
 * - Lapor Terpasang disimpan dulu di HP (IndexedDB), dikirim saat ada sinyal; ID buatan HP (idKlien) mencegah dobel.
 * - Masuk hanya pukul 06.00–18.00 WITA (role Petugas PB/PD); di luar jam aplikasi keluar otomatis.
 * - Sebelum bekerja tiap hari: kesiapan (kondisi sehat + foto memakai APD lengkap).
 * - Menu BPBL: form Pemasangan APP per KK (foto kWh/MCB/sambungan, no. meter, no. seri MCB + scan QR / barcode, tanda tangan pelanggan).
 */
'use strict';

var VERSI_PWA = '2026-10-18.7';
var VERSI_SERVER_MIN = '2026-10-18.188';
var KUNCI = { api: 'pbpd-api', sesi: 'pbpd-sesi', data: 'pbpd-data', tema: 'pbpd-tema', user: 'pbpd-user-terakhir', simpanSandi: 'pbpd-simpan-sandi', terkirim: 'pbpd-terkirim', bpbl: 'pbpd-bpbl' };
var ZONA = 'Asia/Makassar';
// Berjalan sebagai APK (Capacitor)? Berkas aplikasi ada di dalam APK -> tanpa service worker;
// pembaruan dicek ke rilis GitHub (window.MOTAHA_REPO diisi saat APK dibangun).
var DI_APK = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
var AKURASI_MAKS = 15;

var S = {
  api: '', sesi: null, data: null, antrean: [], tab: 'dash', tabSebelum: 'dash', jenis: null, agenda: null, form: null, mengirim: false, memuatData: false,
  pesan: null, lembar: false, istirahat: null, pembaruan: null, perluSiap: false, siap: null, saringPeta: '', periode: 'bulan', terkirim: {}, pasang: null,
  bp: { data: null, saring: '', q: '', form: null, memuat: false },
  cari: {}, wa: null, rute: false, ruteJenis: '', ruteQ: '', ruteUtama: false, lokRute: null
};

var IKON = {
  wo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>',
  peta: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
  lap: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  antre: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5"/><path d="M5 21h14"/></svg>',
  bpbl: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2L4 14h7l-1 8 9-12h-7z"/></svg>',
  menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>',
  kamera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  arah: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11l18-8-8 18-2-8z"/></svg>',
  telp: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>'
};

/* ---------- Waktu WITA & jam kerja ---------- */
function jamWita() {
  try { return +new Intl.DateTimeFormat('en-GB', { timeZone: ZONA, hour: 'numeric', hourCycle: 'h23' }).format(new Date()); }
  catch (e) { return new Date().getHours(); }
}
function tanggalWita() {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
  catch (e) { var d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); }
}
/** Role murni Petugas PB/PD (admin / pegawai tidak dibatasi jam & kesiapan). */
function dibatasi() {
  var p = String(((S.sesi || {}).pengguna || {}).peran || '');
  return /(^|,)pbpd(,|$)/.test(p) && !/(^|,)(admin|pegawai)(,|$)/.test(p);
}
function jamKerja() { var j = (S.data && S.data.jam) || { mulai: 6, selesai: 18 }; return j; }
function diLuarJam() { if (!dibatasi()) return null; var h = jamWita(), j = jamKerja(); return h >= j.mulai && h < j.selesai ? null : (h >= j.selesai ? 'malam' : 'pagi'); }
function pesanIstirahat(jenis) {
  return jenis === 'pagi' ? 'Silakan beristirahat. Aplikasi bisa dipakai mulai pukul 0' + jamKerja().mulai + '.00 WITA.' : 'Silakan beristirahat dan lanjutkan pekerjaan besok.';
}
/** Keluar otomatis (di luar jam / tidak sehat). Antrean kiriman tetap tersimpan di HP dan dikirim saat masuk lagi. */
function paksaKeluar(pesan) {
  if (S.sesi && navigator.onLine) panggil('logout', { token: S.sesi.token, kunciPerangkat: S.sesi.kunci }).catch(function () {});
  S.sesi = null; tulisLokal(KUNCI.sesi, null); S.data = null; tulisLokal(KUNCI.data, null);
  S.form = null; S.agenda = null; S.jenis = null; S.lembar = false; S.perluSiap = false; S.siap = null; S.bp.form = null;
  S.istirahat = pesan; gambar();
}
function periksaJam() {
  if (!S.sesi || S.sesi.habis) return;
  var luar = diLuarJam(); if (luar) paksaKeluar(pesanIstirahat(luar));
}

/* ---------- Server ---------- */
async function api(aksi, muatan) {
  if (!S.sesi || S.sesi.habis) throw galat('Silakan masuk lagi.', 'MASUK');
  var j = await panggil(aksi, Object.assign({}, muatan, { token: S.sesi.token }));
  if (!j.ok && j.kode === 'SESI_HABIS') {
    await perbaruiSesi();
    j = await panggil(aksi, Object.assign({}, muatan, { token: S.sesi.token }));
  }
  if (!j.ok) {
    if (/^Unknown action/.test(j.error || '')) throw galat('Script MOTAHA di server belum diperbarui ke versi ' + VERSI_SERVER_MIN + '. Hubungi admin.', 'VERSI');
    if (j.kode === 'DI_LUAR_JAM' || j.kode === 'TIDAK_SEHAT') { paksaKeluar(j.error); throw galat(j.error, j.kode); }
    if (j.kode === 'PERLU_KESIAPAN') { S.perluSiap = true; gambar(); }
    throw galat(j.error || 'Permintaan ditolak server.', j.kode || 'DITOLAK');
  }
  return j;
}
async function perbaruiSesi() {
  var j = await panggil('masukPerangkat', { kunciPerangkat: S.sesi.kunci });
  if (!j.ok) {
    if (j.kode === 'DI_LUAR_JAM') { paksaKeluar(j.error); throw galat(j.error, j.kode); }
    S.sesi.habis = true; tulisLokal(KUNCI.sesi, S.sesi);
    throw galat(j.error || 'Silakan masuk lagi.', 'MASUK');
  }
  S.sesi.token = j.token; S.sesi.pengguna = j.pengguna; tulisLokal(KUNCI.sesi, S.sesi);
}
async function muatData(diam) {
  if (S.memuatData || !navigator.onLine || !S.sesi || S.sesi.habis) return;
  S.memuatData = true; if (!diam) gambar();
  try {
    var d = await api('dataPbpd');
    S.data = d; S.perluSiap = false; tulisLokal(KUNCI.data, d);
    // Agenda yang sudah dikirim & kini tercatat di server tidak perlu ditandai lagi.
    Object.keys(S.terkirim).forEach(function (a) { if (!d.wo.some(function (w) { return w.agenda === a; })) delete S.terkirim[a]; });
    tulisLokal(KUNCI.terkirim, S.terkirim);
  } catch (e) {
    if (e.kode !== 'PERLU_KESIAPAN' && e.kode !== 'DI_LUAR_JAM' && e.kode !== 'TIDAK_SEHAT' && (!diam || e.kode === 'VERSI' || e.kode === 'MASUK')) S.pesan = { jenis: 'galat', teks: e.message };
  } finally { S.memuatData = false; gambar(); }
}

/* ---------- Antrean kiriman ---------- */
async function muatAntrean() {
  try { S.antrean = (await DB.semua()).sort(function (a, b) { return a.dibuat < b.dibuat ? -1 : 1; }); }
  catch (e) { S.antrean = []; S.pesan = { jenis: 'galat', teks: 'Penyimpanan HP tidak bisa dibuka: ' + e.message }; }
}
async function kirimAntrean() {
  if (S.mengirim || !navigator.onLine || !S.sesi || S.sesi.habis || S.perluSiap) return;
  var tunggu = S.antrean.filter(function (x) { return x.status !== 'ditolak'; });
  if (!tunggu.length) return;
  S.mengirim = true; gambar();
  var terkirim = 0;
  try {
    for (var i = 0; i < tunggu.length; i++) {
      var item = tunggu[i];
      try {
        await api(item.aksi, item.muatan);
        await DB.hapus(item.idAntre); terkirim++;
      } catch (e) {
        if (e.kode === 'SUDAH_EKSEKUSI') { await DB.hapus(item.idAntre); terkirim++; continue; }
        if (['JARINGAN', 'SERVER', 'MASUK', 'VERSI', 'DI_LUAR_JAM', 'TIDAK_SEHAT', 'PERLU_KESIAPAN'].indexOf(e.kode) !== -1) {
          item.pesan = e.message; item.percobaan = (item.percobaan || 0) + 1; await DB.simpan(item); break;
        }
        item.status = 'ditolak'; item.pesan = e.message; await DB.simpan(item);
        delete S.terkirim[item.muatan.agenda]; tulisLokal(KUNCI.terkirim, S.terkirim);
      }
    }
  } finally {
    S.mengirim = false;
    await muatAntrean();
    if (terkirim) { toast(terkirim + ' laporan terkirim ke MOTAHA.'); muatData(true); if (S.bp.data) muatBpbl(true); }
    gambar();
  }
}

/* ---------- Foto (cap waktu & koordinat) ---------- */
async function siapkanFoto(berkas, label) {
  if (!berkas || !/^image\//.test(berkas.type)) throw new Error('Berkas harus berupa gambar.');
  var dipilih = new Date(), mintaLokasi = lokasiHp(12000);
  var buf = await bacaBerkas(berkas);
  var koorExif = koordinatDariExif(buf), waktuExif = waktuDariExif(buf), akurasiExif = koorExif ? akurasiDariExif(buf) : null;
  var waktu = waktuExif ? new Date(waktuExif) : dipilih; if (isNaN(waktu)) waktu = dipilih;
  var baru = !waktuExif || Math.abs(dipilih - waktu) <= 10 * 60000;
  if (!baru) throw new Error('Foto harus baru diambil (bukan foto lama dari galeri).');
  var koordinat = koorExif, akurasi = koorExif ? akurasiExif : null;
  if (!koordinat) { var l = await mintaLokasi; if (l) { koordinat = l.koordinat; akurasi = l.akurasi; } }
  var img = await muatGambar(berkas);
  var maks = 1280, s = Math.min(1, maks / Math.max(img.naturalWidth, img.naturalHeight));
  var c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  gambarCap(c, [
    { teks: teksCapWaktu(waktu), tebal: true },
    { teks: koordinat ? koordinat + (akurasi !== null ? '  ±' + akurasi + ' m' : '') : 'Koordinat tidak tersedia', warna: koordinat ? '#FFFFFF' : '#F2C76A' },
    { teks: label, tebal: true },
    { teks: 'MOTAHA PB/PD Kolut · ULP Kolaka Utara', warna: '#B9CCDD' }
  ]);
  var data = c.toDataURL('image/jpeg', 0.78);
  return { mime: 'image/jpeg', data: data, koordinat: koordinat, akurasi: akurasi, waktu: waktu.toISOString(), kb: Math.round(data.length * 0.75 / 1024) };
}
function htmlSlotFoto(id, label, foto, wajib, depan) {
  return '<label class="slot-foto' + (foto ? ' ada' : '') + '" for="' + id + '"><input id="' + id + '" type="file" accept="image/*" capture="' + (depan ? 'user' : 'environment') + '">' +
    (foto ? '<img src="' + foto.data + '" alt="' + esc(label) + '">' : IKON.kamera) + '<small>' + esc(label) + (wajib ? ' *' : '') + '</small></label>';
}
function pasangSlotFoto(id, label, saatSiap) {
  var inp = document.getElementById(id); if (!inp) return;
  inp.onchange = function () {
    var berkas = inp.files && inp.files[0]; if (!berkas) return;
    toast('Memproses foto…');
    siapkanFoto(berkas, label).then(saatSiap).catch(function (e) { toast(e.message); }).then(function () { inp.value = ''; });
  };
}

/* ---------- GPS: akurasi wajib ≤ AKURASI_MAKS meter ---------- */
function cariLokasiAkurat(batasMs, saatProses) {
  return new Promise(function (ok, gagal) {
    if (!navigator.geolocation) { gagal(new Error('HP ini tidak mendukung lokasi.')); return; }
    var terbaik = null, selesai = false, id = null, jam = null;
    var akhiri = function (g) { if (selesai) return; selesai = true; clearTimeout(jam); if (id !== null) navigator.geolocation.clearWatch(id); if (g) gagal(g); else ok(terbaik); };
    jam = setTimeout(function () {
      akhiri(new Error(terbaik ? 'Akurasi GPS terbaik ±' + terbaik.akurasi + ' m, belum ≤ ' + AKURASI_MAKS + ' m. Pindah ke tempat terbuka lalu coba lagi.' : 'Lokasi belum didapat. Pastikan GPS aktif.'));
    }, batasMs);
    id = navigator.geolocation.watchPosition(function (p) {
      var a = Math.round(p.coords.accuracy);
      if (!terbaik || a < terbaik.akurasi) terbaik = { koordinat: p.coords.latitude.toFixed(6) + ', ' + p.coords.longitude.toFixed(6), akurasi: a };
      if (saatProses) saatProses(a, terbaik.akurasi);
      if (terbaik.akurasi <= AKURASI_MAKS) akhiri(null);
    }, function (e) { if (e.code === 1) akhiri(new Error('Izin lokasi ditolak. Aktifkan di pengaturan HP.')); }, { enableHighAccuracy: true, timeout: batasMs, maximumAge: 0 });
  });
}
function jarakMeter(a, b) {
  if (!koordinatSah(a) || !koordinatSah(b)) return null;
  var p = a.split(',').map(parseFloat), q = b.split(',').map(parseFloat), R = 6371000, r = Math.PI / 180;
  var dLat = (q[0] - p[0]) * r, dLon = (q[1] - p[1]) * r;
  var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(p[0] * r) * Math.cos(q[0] * r) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}
function teksJarak(m) { return m === null ? '' : m < 1000 ? m + ' m' : (m / 1000).toFixed(1).replace('.', ',') + ' km'; }
function urlArah(koor) { return 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(koor.replace(/\s+/g, '')) + '&travelmode=driving'; }

/* ---------- Tampilan umum ---------- */
function angka(n) { return (+n || 0).toLocaleString('id-ID'); }
function kelasDurasi(h) { var b = (S.data && S.data.batas) || { merah: 14, oranye: 7 }; return h > b.merah ? 'd-merah' : h >= b.oranye ? 'd-oranye' : 'd-biru'; }
function htmlDurasi(h) { return '<span class="durasi ' + kelasDurasi(h) + '"><b>' + angka(h) + '</b><small>hari</small></span>'; }
function woAktif() { return ((S.data && S.data.wo) || []).filter(function (w) { return !S.terkirim[w.agenda]; }); }
function cariWo(a) { return ((S.data && S.data.wo) || []).filter(function (w) { return w.agenda === a; })[0] || null; }

function gambar() {
  var akar = $('#aplikasi');
  if (!S.api) { akar.innerHTML = htmlAturApi(); pasangAturApi(); return; }
  if (S.istirahat && !S.sesi) { akar.innerHTML = htmlIstirahat(); pasangIstirahat(); return; }
  if (!S.sesi || S.sesi.habis) { akar.innerHTML = htmlMasuk(); pasangMasuk(); return; }
  if (S.perluSiap) { akar.innerHTML = htmlKepala() + '<main id="isi">' + htmlKesiapan() + '</main>'; pasangKepala(); pasangKesiapan(); return; }
  akar.innerHTML = htmlKepala() + '<main id="isi"></main>' +
    '<nav class="nav" aria-label="Menu utama"><div class="nav-isi">' + tombolNav('dash', 'Dashboard', IKON.lap, 0) + tombolNav('wo', 'WO PB/PD', IKON.wo, 0) +
    tombolNav('bpbl', 'BPBL', IKON.bpbl, 0) + '</div></nav>' + (S.lembar ? htmlMenu() : '');
  pasangKepala();
  Array.prototype.forEach.call(document.querySelectorAll('[data-tab]'), function (b) {
    b.onclick = function () { S.pesan = null; var t = b.getAttribute('data-tab'); if (S.tab === t) { S.jenis = null; S.agenda = null; S.form = null; S.rute = false; S.wa = null; if (t === 'bpbl' && S.bp.form) { simpanDrafBpbl(); S.bp.form = null; } } S.tab = t; gambar(); window.scrollTo(0, 0);
      if (t === 'bpbl') { var umur = S.bp.data && S.bp.data.diambil ? Date.now() - new Date(S.bp.data.diambil).getTime() : Infinity; if (!(umur < 300000)) muatBpbl(!!S.bp.data); } };
  });
  if (S.lembar) pasangMenu();
  var isi = $('#isi');
  if (S.tab === 'bpbl') { gambarBpbl(isi); return; }
  if (S.tab === 'antre') { gambarAntrean(isi); return; }
  if (!S.data) {
    isi.innerHTML = htmlPesan() + '<div class="panel"><p class="catatan">' + (S.memuatData ? '<span class="putar"></span> Memuat WO…' : navigator.onLine ? 'Data WO belum dimuat.' : 'Sedang offline — WO dimuat setelah ada sinyal.') + '</p></div>';
    return;
  }
  if (S.tab === 'wo') { if (S.form) gambarForm(isi); else if (S.wa) gambarWa(isi); else if (S.agenda) gambarDetail(isi); else if (S.rute) gambarRute(isi); else if (S.jenis) gambarDaftar(isi); else gambarWo(isi); }
  else gambarDashboard(isi);
}
/** Dashboard = laporan WO (periode, rekap per jenis) + peta WO dalam satu halaman. */
function gambarDashboard(isi) {
  isi.innerHTML = htmlPesan() + '<div id="dash-lap"></div><div id="dash-peta"></div>';
  gambarLaporan($('#dash-lap')); gambarPeta($('#dash-peta'));
}
function htmlPembaruan() {
  return S.pembaruan ? '<div class="pembaruan" role="status"><span>Versi baru <b>' + esc(S.pembaruan.versi) + '</b> tersedia.</span>' +
    '<a class="tombol tombol-kecil" href="' + esc(S.pembaruan.url) + '">Unduh</a></div>' : '';
}
function htmlKepala() {
  var py = (S.sesi && S.sesi.pengguna) || {}, v = S.data && S.data.pengguna ? S.data.pengguna.vendor : '';
  var info = S.mengirim ? 'Mengirim…' : S.memuatData ? 'Memperbarui data…' : esc((py.nama || py.username || '') + (v && v !== py.nama ? ' · ' + v : ''));
  return '<header class="kepala"><div class="kepala-isi"><img src="ikon-192.png" alt=""><div class="kepala-judul"><b>PB/PD Kolut</b><small>' + info + '</small></div>' +
    '<span class="jaringan' + (navigator.onLine ? '' : ' mati') + '">' + (navigator.onLine ? 'Online' : 'Offline') + '</span>' +
    (S.sesi && !S.sesi.habis && !S.perluSiap ? '<button class="tombol-ikon kepala-antre" id="buka-antre"' + (S.tab === 'antre' ? ' aria-current="page"' : '') + ' aria-label="Antrean kiriman' + (S.antrean.length ? ', ' + S.antrean.length + ' belum terkirim' : '') + '">' + IKON.antre +
      (S.antrean.length ? '<span class="lencana">' + S.antrean.length + '</span>' : '') + '</button>' : '') +
    '<button class="tombol-ikon" id="buka-menu" aria-label="Menu akun">' + IKON.menu + '</button></div></header>' + htmlPembaruan();
}
function pasangKepala() {
  var b = $('#buka-menu'); if (b) b.onclick = function () { S.lembar = true; gambar(); };
  var a = $('#buka-antre'); if (a) a.onclick = function () { S.pesan = null; if (S.tab !== 'antre') { S.tabSebelum = S.tab; S.tab = 'antre'; } else S.tab = S.tabSebelum || 'dash'; gambar(); window.scrollTo(0, 0); };
}
function tombolNav(kunci, label, ikon, lencana) {
  return '<button data-tab="' + kunci + '"' + (S.tab === kunci ? ' aria-current="page"' : '') + '>' + ikon + label +
    (lencana ? '<span class="lencana" aria-label="' + lencana + ' belum terkirim">' + lencana + '</span>' : '') + '</button>';
}
function htmlMenu() {
  var py = S.sesi.pengguna || {};
  return '<div class="lembar-latar" id="latar"><div class="lembar" role="dialog" aria-label="Menu akun">' +
    '<b>' + esc(py.nama || py.username) + '</b><p class="catatan">' + esc(py.username) + (S.data ? ' · data ' + esc(jamTampil(S.data.diambil)) : '') + ' · versi ' + VERSI_PWA + (DI_APK ? ' (APK)' : '') +
    (dibatasi() ? ' · jam kerja 0' + jamKerja().mulai + '.00–' + jamKerja().selesai + '.00 WITA' : '') + '</p>' +
    '<button class="tombol" id="m-data">Perbarui data WO' + (S.tab === 'bpbl' ? ' &amp; BPBL' : '') + '</button>' +
    (DI_APK ? '<button class="tombol" id="m-cek">Cek pembaruan aplikasi</button>' : '') +
    (S.pasang ? '<button class="tombol" id="m-pasang">Pasang aplikasi di layar utama</button>' : '') +
    '<button class="tombol" id="m-tema">Tema: ' + ({ light: 'Terang', dark: 'Gelap' }[bacaLokal(KUNCI.tema)] || 'Ikuti HP') + '</button>' +
    '<button class="tombol tombol-bahaya" id="m-keluar">Keluar</button><button class="tombol" id="m-tutup">Tutup</button></div></div>';
}
function pasangMenu() {
  var tutup = function () { S.lembar = false; gambar(); };
  $('#latar').onclick = function (e) { if (e.target.id === 'latar') tutup(); };
  $('#m-tutup').onclick = tutup;
  if ($('#m-cek')) $('#m-cek').onclick = function () { S.lembar = false; gambar(); cekPembaruan(true); };
  $('#m-data').onclick = function () { S.lembar = false; if (!navigator.onLine) { toast('Sedang offline.'); gambar(); return; } muatData(); if (S.tab === 'bpbl') muatBpbl(); };
  if ($('#m-pasang')) $('#m-pasang').onclick = function () { S.pasang.prompt(); S.pasang = null; tutup(); };
  $('#m-tema').onclick = function () { var u = [null, 'light', 'dark'], k = bacaLokal(KUNCI.tema); tulisLokal(KUNCI.tema, u[(u.indexOf(k) + 1) % 3]); terapkanTema(); gambar(); };
  $('#m-keluar').onclick = function () {
    var n = S.antrean.length;
    if (!confirm(n ? 'Masih ada ' + n + ' laporan belum terkirim. Laporan tetap tersimpan di HP dan dikirim setelah masuk lagi. Keluar?' : 'Keluar dari aplikasi?')) return;
    if (navigator.onLine) panggil('logout', { token: S.sesi.token, kunciPerangkat: S.sesi.kunci }).catch(function () {});
    S.sesi = null; tulisLokal(KUNCI.sesi, null); S.lembar = false; gambar();
  };
}
function terapkanTema() { var t = bacaLokal(KUNCI.tema); if (t) document.documentElement.setAttribute('data-theme', t); else document.documentElement.removeAttribute('data-theme'); }
function jamTampil(iso) { var d = new Date(iso); return isNaN(d) ? '' : tglTampil(iso.slice(0, 10)) + ' ' + ('0' + d.getHours()).slice(-2) + '.' + ('0' + d.getMinutes()).slice(-2); }

/* ---------- Alamat server, masuk, istirahat ---------- */
function htmlLogo() { return '<div class="masuk-logo"><img src="ikon-192.png" alt=""><div><b>PB/PD Kolut</b><small>Pemasangan PB/PD · PLN ULP Kolaka Utara</small></div></div>'; }
function htmlAturApi() {
  return '<div class="masuk">' + htmlLogo() + '<div class="panel"><h1>Hubungkan ke MOTAHA</h1><p class="sub">Tempel alamat Web App MOTAHA (dari admin), berakhiran <b>/exec</b>.</p>' + htmlPesan() +
    '<form id="f-api"><div class="medan"><label for="api">Alamat Web App</label><input id="api" type="url" inputmode="url" autocomplete="off" placeholder="https://script.google.com/macros/s/…/exec" required></div>' +
    '<button class="tombol-utama" type="submit">Simpan</button></form></div></div>';
}
function pasangAturApi() {
  $('#f-api').onsubmit = function (e) {
    e.preventDefault(); var v = $('#api').value.trim();
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(v)) { S.pesan = { jenis: 'galat', teks: 'Alamat harus berbentuk https://script.google.com/macros/s/…/exec' }; gambar(); return; }
    S.api = v; tulisLokal(KUNCI.api, v); S.pesan = null; gambar();
  };
}
function htmlIstirahat() {
  return '<div class="masuk">' + htmlLogo() + '<div class="panel istirahat"><div class="istirahat-ikon" aria-hidden="true">☾</div><h1>Waktu istirahat</h1>' +
    '<p>' + esc(S.istirahat) + '</p><p class="catatan">Aplikasi PB/PD Kolut bisa dipakai pukul 06.00–18.00 WITA.' +
    (S.antrean.length ? ' <b>' + S.antrean.length + ' laporan</b> tersimpan di HP dan dikirim setelah masuk lagi.' : '') + '</p>' +
    '<button class="tombol" id="t-ke-masuk" style="width:100%;margin-top:12px">Ke halaman masuk</button></div></div>';
}
function pasangIstirahat() { $('#t-ke-masuk').onclick = function () { S.istirahat = null; gambar(); }; }
function htmlMasuk() {
  var habis = S.sesi && S.sesi.habis, userAwal = habis && S.sesi.pengguna ? S.sesi.pengguna.username : (bacaLokal(KUNCI.user) || ''), simpan = bacaLokal(KUNCI.simpanSandi) !== false;
  return '<div class="masuk">' + htmlLogo() + '<div class="panel"><h1>Masuk</h1><p class="sub">Akun petugas PB/PD dari admin MOTAHA. Jam kerja aplikasi 06.00–18.00 WITA.</p>' +
    (habis ? '<div class="pesan pesan-info">Masa masuk di HP ini sudah habis. Masuk lagi untuk melanjutkan.</div>' : '') + htmlPesan() +
    '<form id="f-masuk"><div class="medan"><label for="u">Username</label><input id="u" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" value="' + esc(userAwal) + '" required></div>' +
    '<div class="medan"><label for="p">Password</label><div class="isian-sandi"><input id="p" type="password" autocomplete="current-password" required>' +
    '<button type="button" class="lihat-sandi" id="lihat-sandi" aria-label="Tampilkan password" aria-pressed="false">' + IKON_MATA + '</button></div></div>' +
    '<label class="simpan-sandi"><input type="checkbox" id="simpan-sandi"' + (simpan ? ' checked' : '') + '><span>Simpan password di HP ini</span></label>' +
    '<button class="tombol-utama" type="submit" id="t-masuk">Masuk</button></form></div>' +
    (navigator.onLine ? '' : '<p class="catatan">Sedang offline — masuk butuh sinyal.</p>') +
    '<p class="catatan" style="margin-top:14px">Versi ' + VERSI_PWA + ' · <a href="#" id="ganti-api">Ganti alamat server</a></p></div>';
}
function pasangMasuk() {
  $('#ganti-api').onclick = function (e) { e.preventDefault(); if (S.antrean.length && !confirm('Masih ada laporan belum terkirim. Tetap ganti alamat server?')) return; S.api = ''; tulisLokal(KUNCI.api, null); gambar(); };
  $('#lihat-sandi').onclick = function () { var p = $('#p'), l = p.type === 'password'; p.type = l ? 'text' : 'password'; this.setAttribute('aria-pressed', l ? 'true' : 'false'); p.focus(); };
  if (bisaSimpanSandi() && $('#simpan-sandi').checked && !$('#p').value && navigator.credentials.get) {
    navigator.credentials.get({ password: true, mediation: 'optional' }).then(function (c) { if (c && c.password && $('#p') && !$('#p').value) { $('#u').value = c.id; $('#p').value = c.password; } }).catch(function () {});
  }
  if ($('#u').value) $('#p').focus();
  $('#f-masuk').onsubmit = async function (e) {
    e.preventDefault();
    var t = $('#t-masuk'); t.disabled = true; t.innerHTML = '<span class="putar"></span> Masuk…';
    var user = $('#u').value.trim(), sandi = $('#p').value, simpan = $('#simpan-sandi').checked;
    try {
      var j = await panggil('login', { username: user, password: sandi, perangkat: true, aplikasi: 'pbpd' });
      if (!j.ok && j.kode === 'DI_LUAR_JAM') { S.istirahat = j.error; S.pesan = null; gambar(); return; }
      if (!j.ok) throw galat(j.error || 'Gagal masuk.');
      if (j.pengguna && j.pengguna.wajibGanti) throw galat('Akun ini wajib mengganti password dulu. Hubungi admin MOTAHA.');
      if (!j.kunciPerangkat) throw galat('Script MOTAHA di server belum diperbarui ke versi ' + VERSI_SERVER_MIN + '. Hubungi admin.');
      S.sesi = { token: j.token, kunci: j.kunciPerangkat, pengguna: j.pengguna }; tulisLokal(KUNCI.sesi, S.sesi); S.pesan = null; S.istirahat = null;
      tulisLokal(KUNCI.user, user.toLowerCase()); tulisLokal(KUNCI.simpanSandi, simpan);
      if (simpan && bisaSimpanSandi()) { try { navigator.credentials.store(new PasswordCredential({ id: user, password: sandi, name: (j.pengguna && j.pengguna.nama) || user })).catch(function () {}); } catch (e2) { /* abaikan */ } }
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
      S.tab = 'wo'; gambar(); await muatData(); kirimAntrean();
    } catch (err) { var u = $('#u').value; S.pesan = { jenis: 'galat', teks: err.message }; gambar(); $('#u').value = u; $('#p').focus(); }
  };
}

/* ---------- Kesiapan kerja harian ---------- */
function htmlKesiapan() {
  var k = S.siap || (S.siap = { sehat: null, foto: null, mengirim: false });
  return '<h1>Kesiapan kerja hari ini</h1><p class="sub">' + esc(tglTampil(tanggalWita())) + ' · wajib diisi sebelum membuka WO</p>' + htmlPesan() +
    '<div class="panel"><div class="medan"><span class="label">Kondisi hari ini sehat? <span class="wajib">*</span></span>' +
    '<div class="pilih-dua"><button type="button" class="pilihan' + (k.sehat === true ? ' aktif-ya' : '') + '" data-sehat="1">✓ Sehat</button>' +
    '<button type="button" class="pilihan' + (k.sehat === false ? ' aktif-tidak' : '') + '" data-sehat="0">✕ Tidak sehat</button></div></div>' +
    (k.sehat === true ? '<div class="medan"><span class="label">Foto memakai APD lengkap <span class="wajib">*</span></span>' +
      '<p class="catatan">Helm, rompi, sarung tangan, sepatu safety, dan body harness bila memanjat. Foto seluruh badan.</p>' +
      htmlSlotFoto('f-apd', 'Foto APD lengkap', k.foto, true, false).replace('slot-foto', 'slot-foto slot-besar') + '</div>' : '') +
    (k.sehat === false ? '<div class="pesan pesan-info">Bila tidak sehat, jangan bekerja hari ini. Kondisi dicatat dan aplikasi keluar otomatis — silakan beristirahat dan lapor ke atasan.</div>' : '') +
    '<button class="tombol-utama" id="t-siap"' + (k.sehat === null || (k.sehat && !k.foto) || k.mengirim ? ' disabled' : '') + '>' + (k.mengirim ? '<span class="putar"></span> Mengirim…' : k.sehat === false ? 'Kirim & istirahat' : 'Kirim & mulai bekerja') + '</button></div>';
}
function pasangKesiapan() {
  Array.prototype.forEach.call(document.querySelectorAll('[data-sehat]'), function (b) { b.onclick = function () { S.siap.sehat = b.getAttribute('data-sehat') === '1'; gambar(); }; });
  pasangSlotFoto('f-apd', 'Kesiapan · APD lengkap', function (f) { S.siap.foto = f; gambar(); });
  var t = $('#t-siap');
  if (t) t.onclick = async function () {
    var k = S.siap; if (!navigator.onLine) { toast('Kesiapan perlu sinyal untuk dikirim.'); return; }
    k.mengirim = true; gambar();
    try {
      var h = await api('simpanKesiapanPbpd', { sehat: k.sehat, fotoApd: k.sehat ? k.foto : null, koordinat: k.foto ? k.foto.koordinat : '', akurasi: k.foto ? k.foto.akurasi : '' });
      S.siap = null;
      if (!k.sehat) { paksaKeluar(h.pesan); return; }
      S.perluSiap = false; S.pesan = { jenis: 'ok', teks: h.pesan }; await muatData(); kirimAntrean();
    } catch (e) { k.mengirim = false; if (S.sesi) { S.pesan = { jenis: 'galat', teks: e.message }; gambar(); } }
  };
}

/* ---------- WO PB/PD ---------- */
function kelompokJenis() {
  var o = {};
  woAktif().forEach(function (w) { var j = w.jenis || 'Lainnya'; (o[j] = o[j] || []).push(w); });
  return Object.keys(o).map(function (j) { return { jenis: j, wo: o[j], maks: Math.max.apply(null, o[j].map(function (w) { return w.durasi || 0; })) }; })
    .sort(function (a, b) { return b.maks - a.maks; });
}
function gambarWo(isi) {
  var wo = woAktif(), b = S.data.batas, lewat = wo.filter(function (w) { return w.durasi > b.merah; }).length;
  var awalBulan = tanggalWita().slice(0, 8) + '01', pasangBulan = (S.data.selesai || []).filter(function (x) { return x.p >= awalBulan; }).length;
  isi.innerHTML = htmlPesan() + '<h1>WO PB/PD</h1><p class="sub">Material sudah diterima · belum lapor terpasang</p>' +
    '<div class="ringkas"><div><small>Total WO</small><b>' + angka(wo.length) + '</b></div><div class="merah"><small>&gt; ' + b.merah + ' hari</small><b>' + angka(lewat) + '</b></div>' +
    '<div class="hijau"><small>Terpasang bln ini</small><b>' + angka(pasangBulan) + '</b></div></div>' +
    (S.antrean.length ? '<div class="pesan pesan-info"><b>' + S.antrean.length + ' laporan</b> menunggu terkirim — ketuk ikon antrean di kanan atas.</div>' : '') +
    (wo.length ? '<button class="tombol tombol-lebar tombol-rute" id="t-rute">' + IKON.arah + ' Rekomendasi Rute Pemasangan</button>' : '') +
    '<h2 class="judul-bagian">Per jenis transaksi <small>· diurutkan dari durasi terlama</small></h2>' +
    (wo.length ? kelompokJenis().map(function (g) {
      var t = g.wo[0];
      return '<button class="baris" data-jenis="' + esc(g.jenis) + '">' + htmlDurasi(g.maks) + '<span class="teks"><b>' + esc(g.jenis) + '</b><small>terlama: ' + esc(t.nama) + '</small></span>' +
        '<span class="jml"><b>' + angka(g.wo.length) + '</b>WO ›</span></button>';
    }).join('') : '<div class="kosong-daftar">Tidak ada WO yang menunggu. 👍</div>') +
    '<p class="catatan">Durasi = hari sejak material keluar dari gudang. Merah &gt; ' + b.merah + ' hari, oranye ' + b.oranye + '–' + b.merah + ' hari.' +
    (S.data.semuaVendor ? ' Akun ini melihat semua vendor.' : '') + '</p>';
  Array.prototype.forEach.call(isi.querySelectorAll('[data-jenis]'), function (el) { el.onclick = function () { S.pesan = null; S.jenis = el.getAttribute('data-jenis'); gambar(); window.scrollTo(0, 0); }; });
  var tr = $('#t-rute'); if (tr) tr.onclick = function () { bukaRute(''); };
}
/** Pencarian WO: semua kata harus cocok dengan nama, no. agenda/registrasi, IDPEL, alamat, no. HP, status atau sekolah. */
function teksCariWo(w) { return [w.nama, w.agenda, w.reg, w.idpel, w.alamat, w.hp, w.status, w.jenis, w.ds ? 'digitalisasi sekolah ' + (w.ds.s || '') + ' ' + (w.ds.n || '') : '', w.bpbl ? 'bpbl bantuan pasang baru listrik' : ''].join(' ').toLowerCase(); }
function saringCari(wo, q) {
  var k = String(q || '').toLowerCase().split(/\s+/).filter(Boolean); if (!k.length) return wo;
  return wo.filter(function (w) { var t = teksCariWo(w); return k.every(function (x) { return t.indexOf(x) !== -1; }); });
}
function htmlBarisWo(w, ekstra) {
  return '<button class="baris" data-agenda="' + esc(w.agenda) + '">' + htmlDurasi(w.durasi) + '<span class="teks"><b>' + esc(w.nama || '—') + '</b>' + (w.ds || w.bpbl ? '<span class="baris-ds">' + tagDs(w) + tagBpbl(w) + '</span>' : '') + '<small>' + esc(w.agenda) + ' · ' + esc(w.alamat) + '</small>' + (ekstra || '') + '</span>' +
    '<span class="tag">' + esc(w.status) + '</span></button>';
}
function pasangBukaAgenda(el) { Array.prototype.forEach.call(el.querySelectorAll('[data-agenda]'), function (b) { b.onclick = function () { S.pesan = null; S.agenda = b.getAttribute('data-agenda'); gambar(); window.scrollTo(0, 0); }; }); }
/** Kotak cari yang tidak kehilangan fokus: hanya daftar di bawahnya yang digambar ulang. */
function htmlKotakCari(id, nilai, contoh) {
  return '<div class="kotak-cari"><input type="search" id="' + id + '" value="' + esc(nilai || '') + '" placeholder="' + esc(contoh) + '" autocomplete="off" enterkeyhint="search" aria-label="Cari WO">' +
    '<button class="hapus-cari" id="' + id + '-x" aria-label="Hapus pencarian"' + (nilai ? '' : ' hidden') + '>✕</button></div>';
}
function pasangKotakCari(id, simpan, isiUlang) {
  var inp = $('#' + id), x = $('#' + id + '-x'), jam = null; if (!inp) return;
  inp.oninput = function () { x.hidden = !inp.value; clearTimeout(jam); jam = setTimeout(function () { simpan(inp.value); isiUlang(); }, 200); };
  inp.onkeydown = function (e) { if (e.key === 'Enter') inp.blur(); };
  x.onclick = function () { inp.value = ''; x.hidden = true; simpan(''); isiUlang(); inp.focus(); };
}
function gambarDaftar(isi) {
  var g = kelompokJenis().filter(function (x) { return x.jenis === S.jenis; })[0];
  if (!g) { S.jenis = null; gambarWo(isi); return; }
  var bertitik = g.wo.filter(function (w) { return koordinatSah(w.koordinat); }).length;
  isi.innerHTML = '<button class="kembali" id="kembali">‹ WO PB/PD</button><h1>' + esc(g.jenis) + '</h1><p class="sub">' + angka(g.wo.length) + ' WO · urut durasi terlama</p>' +
    htmlKotakCari('cari-wo', S.cari[g.jenis], 'Cari nama, no. agenda, IDPEL, alamat, no. HP…') +
    (bertitik ? '<button class="tombol tombol-lebar tombol-rute" id="t-rute">' + IKON.arah + ' Rute terdekat kategori ini <small>(' + angka(bertitik) + ' titik)</small></button>' : '') +
    '<div id="daftar-wo"></div>';
  var isiDaftar = function () {
    var h = saringCari(g.wo, S.cari[g.jenis]), el = $('#daftar-wo'); if (!el) return;
    el.innerHTML = (S.cari[g.jenis] ? '<p class="catatan hasil-cari">' + angka(h.length) + ' dari ' + angka(g.wo.length) + ' WO cocok</p>' : '') +
      (h.length ? h.map(function (w) { return htmlBarisWo(w); }).join('') : '<div class="kosong-daftar">Tidak ada WO yang cocok dengan pencarian.</div>');
    pasangBukaAgenda(el);
  };
  isiDaftar();
  pasangKotakCari('cari-wo', function (v) { S.cari[g.jenis] = v; }, isiDaftar);
  $('#kembali').onclick = function () { S.pesan = null; S.jenis = null; gambar(); };
  var tr = $('#t-rute'); if (tr) tr.onclick = function () { bukaRute(g.jenis, S.cari[g.jenis]); };
}

/* ---------- Rekomendasi rute pemasangan ---------- */
// Urutan kunjungan = tetangga terdekat dari posisi petugas, lalu diperhalus 2-opt (jarak garis lurus).
// Opsi "utamakan" mendahulukan WO melewati batas merah, lalu sisanya dilanjutkan dari titik terakhir.
function titikKoor(t) { var m = String(t || '').replace(/;/g, ',').split(',').map(function (x) { return parseFloat(String(x).trim()); }); return [m[0], m[1]]; }
function jarakTitik(a, b) {
  var r = Math.PI / 180, dLat = (b[0] - a[0]) * r, dLon = (b[1] - a[1]) * r;
  var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
}
function urutTerdekat(asal, titik) {
  var sisa = titik.slice(), hasil = [], kini = asal;
  if (!kini && sisa.length) { sisa.sort(function (a, b) { return (b.w.durasi || 0) - (a.w.durasi || 0); }); kini = sisa[0].p; }
  while (sisa.length) {
    var iMin = 0, dMin = Infinity;
    for (var i = 0; i < sisa.length; i++) { var d = jarakTitik(kini, sisa[i].p); if (d < dMin) { dMin = d; iMin = i; } }
    var t = sisa.splice(iMin, 1)[0]; hasil.push(t); kini = t.p;
  }
  // 2-opt untuk lintasan terbuka (awal tetap = asal / titik pertama)
  var p = asal ? [{ p: asal }].concat(hasil) : hasil, n = p.length, lagi = true, putaran = 0;
  var d = function (i, j) { return j >= n ? 0 : jarakTitik(p[i].p, p[j].p); };
  while (lagi && putaran++ < 40) {
    lagi = false;
    for (var a = 1; a < n - 1; a++) for (var b = a + 1; b < n; b++) {
      var lama = d(a - 1, a) + d(b, b + 1), baru = d(a - 1, b) + d(a, b + 1);
      if (baru < lama - 0.5) { var bal = p.slice(a, b + 1).reverse(); for (var k = 0; k < bal.length; k++) p[a + k] = bal[k]; lagi = true; }
    }
  }
  return asal ? p.slice(1) : p;
}
function susunRute(asal, wo, utamakan) {
  var titik = [], tanpa = [], batas = (S.data && S.data.batas && S.data.batas.merah) || 14;
  wo.forEach(function (w) { if (koordinatSah(w.koordinat)) titik.push({ w: w, p: titikKoor(w.koordinat) }); else tanpa.push(w); });
  var urut;
  if (utamakan) {
    var dulu = titik.filter(function (t) { return t.w.durasi > batas; }), nanti = titik.filter(function (t) { return !(t.w.durasi > batas); });
    var a = urutTerdekat(asal, dulu); urut = a.concat(urutTerdekat(a.length ? a[a.length - 1].p : asal, nanti));
  } else urut = urutTerdekat(asal, titik);
  var total = 0, sebelum = asal;
  urut.forEach(function (t) { t.jarak = sebelum ? jarakTitik(sebelum, t.p) : 0; total += t.jarak; t.kumul = total; sebelum = t.p; });
  return { urut: urut, tanpa: tanpa, total: total };
}
var RUTE_PER_BAGIAN = 10;   // Google Maps: 1 tujuan + maks. 9 titik singgah per rute
function urlRute(asal, bagian) {
  var k = function (t) { return t.p[0].toFixed(6) + ',' + t.p[1].toFixed(6); };
  var u = 'https://www.google.com/maps/dir/?api=1' + (asal ? '&origin=' + encodeURIComponent(asal[0].toFixed(6) + ',' + asal[1].toFixed(6)) : '') +
    '&destination=' + encodeURIComponent(k(bagian[bagian.length - 1]));
  if (bagian.length > 1) u += '&waypoints=' + encodeURIComponent(bagian.slice(0, -1).map(k).join('|'));
  return u + '&travelmode=driving';
}
function bukaRute(jenis, q) {
  S.pesan = null; S.rute = true; S.ruteJenis = jenis || ''; S.ruteQ = q || ''; S.agenda = null;
  if (!S.lokRute || S.lokRute.status === 'gagal' || Date.now() - (S.lokRute.pada || 0) > 300000) cariLokasiRute();
  gambar(); window.scrollTo(0, 0);
}
function cariLokasiRute() {
  if (!navigator.geolocation) { S.lokRute = { status: 'gagal', pesan: 'HP tidak mendukung lokasi.', pada: Date.now() }; return; }
  S.lokRute = { status: 'cari', pada: Date.now() };
  navigator.geolocation.getCurrentPosition(function (p) {
    S.lokRute = { status: 'ok', p: [p.coords.latitude, p.coords.longitude], akurasi: Math.round(p.coords.accuracy || 0), pada: Date.now() };
    S.posisi = p.coords.latitude.toFixed(6) + ', ' + p.coords.longitude.toFixed(6);
    if (S.tab === 'wo' && S.rute && !S.agenda && !S.form) gambar();
  }, function (e) {
    S.lokRute = { status: 'gagal', pesan: e.code === 1 ? 'Izin lokasi ditolak — aktifkan lokasi untuk aplikasi ini.' : 'Lokasi belum didapat — pastikan GPS aktif.', pada: Date.now() };
    if (S.tab === 'wo' && S.rute && !S.agenda && !S.form) gambar();
  }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 });
}
function gambarRute(isi) {
  var semua = woAktif(), jenis = [];
  semua.forEach(function (w) { if (jenis.indexOf(w.jenis) === -1) jenis.push(w.jenis); });
  if (S.ruteJenis && jenis.indexOf(S.ruteJenis) === -1) S.ruteJenis = '';
  var L0 = S.lokRute || {}, b = S.data.batas;
  var lok = L0.status === 'ok' ? '📍 Dari lokasi Anda (±' + angka(L0.akurasi) + ' m)' : L0.status === 'cari' ? '<span class="putar"></span> Mencari lokasi Anda…' : '⚠️ ' + esc(L0.pesan || 'Lokasi belum didapat') + ' — rute dimulai dari WO terlama.';
  isi.innerHTML = '<button class="kembali" id="kembali">‹ ' + esc(S.jenis || 'WO PB/PD') + '</button><h1>Rekomendasi Rute</h1>' +
    '<p class="sub lok-rute">' + lok + ' <button class="tautan" id="t-lok">Perbarui</button></p>' +
    '<div class="cip-baris"><button class="cip' + (!S.ruteJenis ? ' aktif' : '') + '" data-rj="">Semua</button>' + jenis.map(function (j) { return '<button class="cip' + (S.ruteJenis === j ? ' aktif' : '') + '" data-rj="' + esc(j) + '">' + esc(j) + '</button>'; }).join('') + '</div>' +
    htmlKotakCari('cari-rute', S.ruteQ, 'Cari WO dalam rute…') +
    '<label class="cek-utama"><input type="checkbox" id="c-utama"' + (S.ruteUtama ? ' checked' : '') + '> Dahulukan WO &gt; ' + b.merah + ' hari</label>' +
    '<div id="rute-hasil"></div>';
  var isiHasil = function () {
    var el = $('#rute-hasil'); if (!el) return;
    var wo = saringCari(semua.filter(function (w) { return !S.ruteJenis || w.jenis === S.ruteJenis; }), S.ruteQ);
    var asal = (S.lokRute && S.lokRute.status === 'ok') ? S.lokRute.p : null, r = susunRute(asal, wo, S.ruteUtama), bagian = [];
    for (var i = 0; i < r.urut.length; i += RUTE_PER_BAGIAN) bagian.push(r.urut.slice(i, i + RUTE_PER_BAGIAN));
    el.innerHTML = (r.urut.length ?
      '<div class="ringkas"><div><small>Titik dikunjungi</small><b>' + angka(r.urut.length) + '</b></div><div><small>Total jarak*</small><b>' + teksJarak(Math.round(r.total)) + '</b></div>' +
      '<div><small>Tanpa koordinat</small><b>' + angka(r.tanpa.length) + '</b></div></div>' +
      '<div class="peta-wo peta-rute"><div id="peta"></div></div>' +
      '<div class="tombol-bagian">' + bagian.map(function (g, k) {
        var a = k * RUTE_PER_BAGIAN + 1, z = a + g.length - 1;
        return '<button class="tombol-utama" data-url="' + esc(urlRute(k ? bagian[k - 1][bagian[k - 1].length - 1].p : asal, g)) + '">' + IKON.arah + ' Buka rute ' + (bagian.length > 1 ? a + '–' + z + ' ' : '') + 'di Google Maps</button>';
      }).join('') + '</div>' +
      '<h2 class="judul-bagian">Urutan kunjungan</h2>' +
      r.urut.map(function (t, i) {
        return '<div class="baris-rute"><span class="no-urut' + (t.w.durasi > b.merah ? ' merah' : '') + '">' + (i + 1) + '</span>' +
          htmlBarisWo(t.w, '<small class="jarak-rute">' + (i || asal ? '+' + teksJarak(Math.round(t.jarak)) + (i ? '' : ' dari lokasi Anda') + (i ? ' · total ' + teksJarak(Math.round(t.kumul)) : '') : 'titik awal (WO terlama)') + '</small>') + '</div>';
      }).join('') :
      '<div class="kosong-daftar">' + (wo.length ? 'WO terpilih belum punya titik koordinat terkonfirmasi.' : 'Tidak ada WO yang cocok.') + '</div>') +
      (r.tanpa.length ? '<h2 class="judul-bagian">Tanpa titik koordinat <small>· ' + angka(r.tanpa.length) + ' WO, konfirmasi lokasi dulu</small></h2>' + r.tanpa.map(function (w) { return htmlBarisWo(w); }).join('') : '') +
      '<p class="catatan">* Jarak garis lurus antar titik; jarak jalan sebenarnya bisa lebih jauh. Google Maps menampung maks. ' + RUTE_PER_BAGIAN + ' titik per rute, jadi rute panjang dibagi beberapa bagian.</p>';
    pasangBukaAgenda(el);
    Array.prototype.forEach.call(el.querySelectorAll('[data-url]'), function (t) { t.onclick = function () { window.open(t.getAttribute('data-url'), '_blank', 'noopener'); }; });
    if (r.urut.length) petaRute(el.querySelector('#peta'), asal, r.urut);
  };
  isiHasil();
  pasangKotakCari('cari-rute', function (v) { S.ruteQ = v; }, isiHasil);
  $('#kembali').onclick = function () { S.pesan = null; S.rute = false; gambar(); window.scrollTo(0, 0); };
  $('#t-lok').onclick = function () { cariLokasiRute(); gambar(); };
  $('#c-utama').onchange = function () { S.ruteUtama = this.checked; isiHasil(); };
  Array.prototype.forEach.call(isi.querySelectorAll('[data-rj]'), function (c) { c.onclick = function () { S.ruteJenis = c.getAttribute('data-rj'); gambar(); }; });
}
function petaRute(elPeta, asal, urut) {
  muatLeafletHp().then(function (L) {
    var el = elPeta; if (!el || !el.isConnected || el._leaflet_id) return;
    var peta = L.map(el, { zoomControl: true });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(peta);
    var garis = (asal ? [asal] : []).concat(urut.map(function (t) { return t.p; })), merah = (S.data.batas || {}).merah || 14;
    L.polyline(garis, { color: '#1667B0', weight: 3, opacity: .75, dashArray: '6 6' }).addTo(peta);
    urut.forEach(function (t, i) {
      L.marker(t.p, { icon: L.divIcon({ className: '', html: '<span class="pin-rute' + (t.w.durasi > merah ? ' merah' : '') + '">' + (i + 1) + '</span>', iconSize: [26, 26], iconAnchor: [13, 13] }) })
        .addTo(peta).bindPopup('<b>' + (i + 1) + '. ' + esc(t.w.nama || '—') + '</b><br>' + esc(t.w.jenis) + ' · ' + esc(t.w.alamat || ''));
    });
    if (asal) L.circleMarker(asal, { radius: 7, weight: 3, color: '#fff', fillColor: '#12B76A', fillOpacity: 1 }).addTo(peta).bindPopup('Lokasi Anda');
    peta.fitBounds(garis.length > 1 ? garis : [garis[0], garis[0]], { padding: [28, 28], maxZoom: 16 });
    setTimeout(function () { peta.invalidateSize(); }, 60);
  }).catch(function (e) { if (elPeta && elPeta.isConnected) elPeta.innerHTML = '<p class="catatan" style="padding:16px">' + esc(e.message) + '</p>'; });
}
/** Tanda permohonan program Digitalisasi Sekolah (w.ds = {s: sekolah, n: NPSN}) — sama dengan sub menu Daftar Tunggu MOTAHA. */
/** Tanda permohonan program BPBL (ASALMOHON BPBL di Daftar Tunggu) — sama dengan MOTAHA. */
function tagBpbl(w) { return w && w.bpbl ? ' <span class="tag-bpbl" title="Program Bantuan Pasang Baru Listrik">⚡ BPBL</span>' : ''; }
function tagDs(w) { return w && w.ds ? ' <span class="tag-ds" title="' + esc('Program Digitalisasi Sekolah' + (w.ds.s ? ' — ' + w.ds.s : '') + (w.ds.n ? ' (NPSN ' + w.ds.n + ')' : '')) + '">🏫 Digitalisasi Sekolah</span>' : ''; }
function htmlInfoAgenda(w) {
  var baris = function (l, v) { return v ? '<dt>' + l + '</dt><dd>' + v + '</dd>' : ''; };
  return '<div class="panel"><dl class="rinci">' + baris('Jenis', esc(w.jenis) + (w.daya ? ' · ' + angka(w.daya) + ' VA' : '') + (w.tarif ? ' ' + esc(w.tarif) : '')) +
    baris('Daya lama', w.dayaLama ? angka(w.dayaLama) + ' VA ' + esc(w.tarifLama || '') : '') + baris('No. agenda', esc(w.agenda)) + baris('IDPEL', esc(w.idpel)) +
    baris('Alamat', esc(w.alamat)) + baris('No. HP', w.hp ? '<a href="tel:' + esc(w.hp.replace(/[^0-9+]/g, '')) + '">' + esc(w.hp) + '</a>' : '') +
    baris('Koordinat', w.koordinat ? esc(w.koordinat) + (w.ketKonf || w.konfPada ? '<small class="catatan" style="display:block">' + (w.konfPada ? 'dikonfirmasi ' + esc(tglTampil(w.konfPada)) : '') + (w.ketKonf ? ' · "' + esc(w.ketKonf) + '"' : '') + '</small>' : '') : '<span class="catatan">belum dikonfirmasi</span>') +
    baris('Status AP2T', esc(w.status)) + (w.bpbl ? baris('Program', 'BPBL (Bantuan Pasang Baru Listrik)') : '') + (w.ds ? baris('Program', 'Digitalisasi Sekolah' + (w.ds.s ? ' · ' + esc(w.ds.s) : '') + (w.ds.n ? ' (NPSN ' + esc(w.ds.n) + ')' : '')) : '') + '</dl></div>' +
    '<div class="panel"><b>Material diterima · ' + esc(tglTampil(w.keluar)) + ' (' + angka(w.durasi) + ' hari)</b><dl class="rinci" style="margin-top:8px">' +
    (w.material.length ? w.material.map(function (m) { return '<dt>' + esc(m.nama) + '</dt><dd>' + angka(m.jumlah) + ' ' + esc(m.satuan || '') + (m.sr ? ' · SR' : '') + '</dd>'; }).join('') : '<dt>Rincian</dt><dd>—</dd>') +
    baris('Penerima', esc(w.penerima)) + '</dl></div>';
}
function gambarDetail(isi) {
  var w = cariWo(S.agenda);
  if (!w || S.terkirim[w.agenda]) { S.agenda = null; gambar(); return; }
  isi.innerHTML = '<button class="kembali" id="kembali">‹ ' + esc(S.rute ? 'Rekomendasi Rute' : S.jenis || 'WO PB/PD') + '</button><h1>' + esc(w.nama || '—') + '</h1><p class="sub">' + esc(w.agenda) + tagDs(w) + tagBpbl(w) + '</p>' + htmlInfoAgenda(w) +
    '<button class="tombol tombol-lebar" id="t-arah"' + (w.koordinat ? '' : ' disabled') + '>' + IKON.arah + ' Go to lokasi (Google Maps)</button>' +
    (w.koordinat ? '' : '<p class="catatan" style="margin:-4px 0 10px">Titik koordinat belum dikonfirmasi — Go to tidak tersedia.</p>') +
    '<button class="tombol tombol-lebar tombol-wa" id="t-wa"' + (nomorWa(w.hp) ? '' : ' disabled') + '>' + IKON.telp + ' Konfirmasi kedatangan via WhatsApp</button>' +
    (nomorWa(w.hp) ? '' : '<p class="catatan" style="margin:-4px 0 10px">No. HP pelanggan belum ada — konfirmasi WA tidak tersedia.</p>') +
    '<button class="tombol-utama" id="t-lapor">✓ Lapor Terpasang</button>';
  $('#kembali').onclick = function () { S.pesan = null; S.agenda = null; gambar(); };
  if (nomorWa(w.hp)) $('#t-wa').onclick = function () { S.pesan = null; S.wa = { agenda: w.agenda, hari: 'ini', jam: '', teks: null }; gambar(); window.scrollTo(0, 0); };
  if (w.koordinat) $('#t-arah').onclick = function () { window.open(urlArah(w.koordinat), '_blank', 'noopener'); };
  $('#t-lapor').onclick = async function () { S.pesan = null; await bukaForm(w.agenda); };
}

/* ---------- Konfirmasi kedatangan ke pelanggan (draf WhatsApp) ---------- */
/** 08xx / +62xx / 62xx -> 62xx (format wa.me); null bila bukan nomor HP. */
function nomorWa(hp) {
  var n = String(hp || '').split(/[\/,;]/)[0].replace(/\D/g, '');
  if (/^0/.test(n)) n = '62' + n.slice(1); else if (/^8/.test(n)) n = '62' + n;
  return /^628\d{7,12}$/.test(n) ? n : null;
}
function salamWaktu() { var h = jamWita(); return h < 11 ? 'Selamat pagi' : h < 15 ? 'Selamat siang' : h < 18 ? 'Selamat sore' : 'Selamat malam'; }
function jenisKategori(w) { var j = String(w.jenis || '').toLowerCase(); return /ubah|perubahan|tambah daya/.test(j) ? 'pd' : /baru|pasang/.test(j) ? 'pb' : 'lain'; }
function draftKonfirmasiWa(w, k) {
  var py = (S.sesi && S.sesi.pengguna) || {}, vendor = S.data && S.data.pengguna && !S.data.semuaVendor ? S.data.pengguna.vendor : '';
  var kat = jenisKategori(w), daya = w.daya ? angka(w.daya) + ' VA' : '', lama = w.dayaLama ? angka(w.dayaLama) + ' VA' : '';
  var sapa = w.ds && w.ds.s ? 'Bapak/Ibu Kepala Sekolah ' + w.ds.s : 'Bapak/Ibu ' + (w.nama || 'Pelanggan');
  var kerja = kat === 'pd' ? '*Perubahan Daya*' + (lama && daya ? ' dari ' + lama + ' menjadi ' + daya : daya ? ' menjadi ' + daya : '') :
    kat === 'pb' ? '*Pasang Baru* listrik' + (daya ? ' daya ' + daya : '') : '*' + (w.jenis || 'penyambungan') + '*' + (daya ? ' daya ' + daya : '');
  var tgl = new Date(Date.now() + (k.hari === 'besok' ? 86400000 : 0)).toLocaleDateString('id-ID', { timeZone: ZONA, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  var L = [salamWaktu() + ' ' + sapa + ',', '',
    'Kami dari *PLN ULP Kolaka Utara* ingin menginformasikan bahwa petugas PLN akan datang ke lokasi Bapak/Ibu untuk melakukan penyambungan ' + kerja + '.', '',
    '• No. Agenda: ' + w.agenda];
  if (w.idpel) L.push('• IDPEL: ' + w.idpel);
  if (w.ds && w.ds.s) L.push('• Program: Digitalisasi Sekolah' + (w.ds.n ? ' (NPSN ' + w.ds.n + ')' : ''));
  if (w.alamat) L.push('• Alamat: ' + w.alamat);
  L.push('• Jadwal: ' + (k.hari === 'besok' ? 'besok, ' : 'hari ini, ') + tgl + (k.jam ? ', sekitar pukul ' + k.jam.replace(':', '.') + ' WITA' : ''));
  L.push('• Petugas: ' + (py.nama || py.username || 'Petugas PLN') + (vendor ? ' (' + vendor + ')' : ''));
  L.push('', 'Mohon Bapak/Ibu atau perwakilan dapat berada di lokasi saat petugas datang.');
  if (kat === 'pd') L.push('Selama pekerjaan, aliran listrik di lokasi akan dipadamkan sementara. Mohon matikan peralatan elektronik terlebih dahulu.');
  else L.push('Pastikan juga instalasi listrik di dalam bangunan sudah siap dan aman untuk disambung.');
  L.push('', 'Mohon konfirmasi dengan membalas pesan ini dan mengirimkan *Share Location* lokasi pemasangan.',
    '', '_Petugas PLN tidak memungut biaya apa pun di lokasi. Pembayaran resmi hanya melalui kanal pembayaran PLN._', '', 'Terima kasih.', 'PLN ULP Kolaka Utara');
  return L.join('\n');
}
function gambarWa(isi) {
  var w = cariWo(S.wa.agenda), k = S.wa;
  if (!w || !nomorWa(w.hp)) { S.wa = null; gambar(); return; }
  if (k.teks === null) k.teks = draftKonfirmasiWa(w, k);
  var kat = jenisKategori(w), cip = function (v, l) { return '<button class="cip' + (k.hari === v ? ' aktif' : '') + '" data-hari="' + v + '">' + l + '</button>'; };
  isi.innerHTML = '<button class="kembali" id="kembali">‹ ' + esc(w.nama || 'Detail WO') + '</button><h1>Konfirmasi Kedatangan</h1>' +
    '<p class="sub">' + esc(w.jenis) + tagDs(w) + tagBpbl(w) + ' · WA ke ' + esc(w.hp) + '</p>' +
    '<div class="panel"><div class="label">Jadwal kedatangan</div><div class="cip-baris" style="margin-top:6px">' + cip('ini', 'Hari ini') + cip('besok', 'Besok') + '</div>' +
    '<label class="label" for="i-jam">Perkiraan jam (opsional)</label><input type="time" id="i-jam" value="' + esc(k.jam) + '" step="900">' +
    '<div class="label" style="margin-top:12px">Draf pesan <small class="catatan">· ' + (kat === 'pd' ? 'Perubahan Daya' : kat === 'pb' ? 'Pasang Baru' : esc(w.jenis)) + ' · bisa diubah sebelum dikirim</small></div>' +
    '<textarea id="i-teks" rows="16" class="draf-wa">' + esc(k.teks) + '</textarea>' +
    '<button class="tautan" id="t-ulang">↺ Kembalikan ke draf awal</button></div>' +
    '<button class="tombol-utama tombol-wa-kirim" id="t-kirim-wa">' + IKON.telp + ' Buka WhatsApp</button>' +
    '<p class="catatan">Pesan dibuka di WhatsApp untuk ' + esc(w.hp) + '; petugas tetap menekan Kirim sendiri di WhatsApp.</p>';
  var segar = function () { k.teks = draftKonfirmasiWa(w, k); var t = $('#i-teks'); if (t) t.value = k.teks; };
  $('#kembali').onclick = function () { S.wa = null; gambar(); window.scrollTo(0, 0); };
  Array.prototype.forEach.call(isi.querySelectorAll('[data-hari]'), function (b) { b.onclick = function () { k.hari = b.getAttribute('data-hari'); k.teks = draftKonfirmasiWa(w, k); gambar(); }; });
  $('#i-jam').onchange = function () { k.jam = this.value; segar(); };
  $('#i-teks').oninput = function () { k.teks = this.value; };
  $('#t-ulang').onclick = segar;
  $('#t-kirim-wa').onclick = function () { window.open('https://wa.me/' + nomorWa(w.hp) + '?text=' + encodeURIComponent(k.teks), '_blank', 'noopener'); };
}

/* ---------- Lapor Terpasang ---------- */
async function bukaForm(a) {
  var d = null; try { d = await DB.ambil('form-' + a); } catch (e) { d = null; }
  S.form = d || { agenda: a, koordinat: '', akurasi: null, foto: {}, sr: '', ttd: null };
  S.agenda = a; gambar(); window.scrollTo(0, 0);
}
function simpanFormNanti() { if (S.form) DB.taruh('form-' + S.form.agenda, S.form).catch(function () {}); }
function gambarForm(isi) {
  var f = S.form, w = cariWo(f.agenda);
  if (!w) { S.form = null; gambar(); return; }
  var jarak = f.koordinat && w.koordinat ? jarakMeter(f.koordinat, w.koordinat) : null;
  var slot = [['rumah', 'Rumah tampak depan', true], ['kwh', 'kWh terpasang', true], ['sambungan', 'Sambungan', true], ['ba', 'BA Pemasangan', true]];
  if (w.wajibBongkar) slot.push(['bongkar', 'kWh lama dibongkar', true]);
  isi.innerHTML = '<button class="kembali" id="kembali">‹ Detail agenda</button><h1>Lapor Terpasang</h1><p class="sub">' + esc(w.nama) + ' · ' + esc(w.jenis) + ' · ' + esc(w.agenda) + '</p>' + htmlPesan() +
    '<div class="panel"><div class="medan"><span class="label">Titik koordinat terpasang <span class="wajib">*</span> <small class="catatan">akurasi wajib ≤ ' + AKURASI_MAKS + ' m</small></span>' +
    (f.koordinat ? '<div class="gps-ok"><b>' + esc(f.koordinat) + '</b><span>±' + f.akurasi + ' m ✓' + (jarak !== null ? ' · ' + teksJarak(jarak) + ' dari titik konfirmasi' : '') + '</span></div>' : '') +
    '<button class="tombol" id="t-gps" style="width:100%">' + IKON.peta + (f.koordinat ? ' Ambil ulang titik' : ' Ambil titik koordinat') + '</button>' +
    (jarak !== null && jarak > 100 ? '<p class="pesan pesan-info" style="margin:8px 0 0">Titik terpasang ' + teksJarak(jarak) + ' dari titik konfirmasi pelanggan. Pastikan Anda berada di rumah pelanggan yang benar.</p>' : '') + '</div>' +
    '<div class="medan"><span class="label">Foto <span class="wajib">*</span> <small class="catatan">kamera langsung, bercap waktu &amp; koordinat</small></span>' +
    '<div class="grid-foto">' + slot.map(function (s) { return htmlSlotFoto('f-' + s[0], s[1], f.foto[s[0]], s[2]); }).join('') + '</div></div>' +
    (w.adaSr ? '<div class="medan"><label for="i-sr">Panjang SR terpasang (meter) <span class="wajib">*</span></label><input id="i-sr" type="number" inputmode="decimal" min="0" step="any" value="' + esc(f.sr) + '">' +
      '<p class="catatan">Kabel SR yang keluar dari gudang: ' + angka(w.srKeluar) + ' m.</p></div>' : '') +
    '<div class="medan"><span class="label">Tanda tangan pelanggan <span class="wajib">*</span></span><div class="ttd"><canvas id="ttd" aria-label="Kotak tanda tangan pelanggan"></canvas>' +
    '<button type="button" class="tombol-teks ttd-hapus" id="ttd-hapus">Hapus</button><small>' + esc(w.nama) + '</small></div>' +
    '<p class="catatan">Minta pelanggan tanda tangan dengan jari di kotak ini.</p></div>' +
    '<button class="tombol-utama tombol-hijau" id="t-kirim">Kirim — Terpasang</button></div>';
  $('#kembali').onclick = function () { S.pesan = null; simpanFormNanti(); S.form = null; gambar(); };
  $('#t-gps').onclick = function () {
    var t = this; if (t.disabled) return; t.disabled = true; t.innerHTML = '<span class="putar"></span> Mencari lokasi…';
    cariLokasiAkurat(60000, function (a) { t.innerHTML = '<span class="putar"></span> GPS ±' + a + ' m (target ≤ ' + AKURASI_MAKS + ' m)…'; })
      .then(function (l) { f.koordinat = l.koordinat; f.akurasi = l.akurasi; simpanFormNanti(); gambar(); })
      .catch(function (e) { toast(e.message); gambar(); });
  };
  slot.forEach(function (s) { pasangSlotFoto('f-' + s[0], s[1] + ' · ' + w.agenda, function (x) { f.foto[s[0]] = x; simpanFormNanti(); gambar(); }); });
  var sr = $('#i-sr'); if (sr) sr.oninput = function () { f.sr = sr.value; simpanFormNanti(); };
  pasangTtd(f);
  $('#t-kirim').onclick = function () { kirimForm(w); };
}
function pasangTtd(f) {
  var c = $('#ttd'), r = c.getBoundingClientRect(), skala = window.devicePixelRatio || 1;
  c.width = Math.round(r.width * skala); c.height = Math.round(r.height * skala);
  var ctx = c.getContext('2d'); ctx.scale(skala, skala); ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#101820';
  if (f.ttd) { var img = new Image(); img.onload = function () { ctx.drawImage(img, 0, 0, r.width, r.height); }; img.src = f.ttd.data; }
  var gores = false, ada = !!f.ttd, titik = function (e) { var b = c.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  c.onpointerdown = function (e) { e.preventDefault(); c.setPointerCapture(e.pointerId); gores = true; var p = titik(e); ctx.beginPath(); ctx.moveTo(p[0], p[1]); };
  c.onpointermove = function (e) { if (!gores) return; var p = titik(e); ctx.lineTo(p[0], p[1]); ctx.stroke(); ada = true; };
  c.onpointerup = c.onpointercancel = function () {
    if (!gores) return; gores = false;
    if (ada) {   // simpan sebagai PNG berlatar putih (terbaca di tema gelap & di Drive)
      var o = document.createElement('canvas'); o.width = c.width; o.height = c.height; var x = o.getContext('2d');
      x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, o.width, o.height); x.drawImage(c, 0, 0);
      f.ttd = { mime: 'image/png', data: o.toDataURL('image/png') }; simpanFormNanti();
    }
  };
  $('#ttd-hapus').onclick = function () { ctx.clearRect(0, 0, c.width, c.height); f.ttd = null; ada = false; simpanFormNanti(); };
}
async function kirimForm(w) {
  var f = S.form, sr = $('#i-sr') ? $('#i-sr').value.trim() : '';
  f.sr = sr;
  var kurang = !f.koordinat ? 'Ambil titik koordinat terpasang (akurasi ≤ ' + AKURASI_MAKS + ' m).' : !f.foto.rumah ? 'Foto rumah tampak depan belum ada.' : !f.foto.kwh ? 'Foto kWh terpasang belum ada.' :
    !f.foto.sambungan ? 'Foto sambungan belum ada.' : !f.foto.ba ? 'Foto BA pemasangan belum ada.' : w.wajibBongkar && !f.foto.bongkar ? 'Foto kWh lama yang dibongkar belum ada.' :
    w.adaSr && !(parseFloat(sr.replace(',', '.')) > 0) ? 'Isi panjang SR terpasang.' : !f.ttd ? 'Tanda tangan pelanggan belum ada.' : '';
  if (kurang) { S.pesan = { jenis: 'galat', teks: kurang }; gambar(); window.scrollTo(0, 0); return; }
  if (!confirm('Kirim laporan terpasang untuk ' + w.nama + '?')) return;
  var item = { idAntre: 'P' + Date.now().toString(36) + hex(3), aksi: 'simpanPasangPbpd', dibuat: new Date().toISOString(), judul: w.nama + ' · ' + w.jenis,
    muatan: { idKlien: hex(8), agenda: w.agenda, koordinat: f.koordinat, akurasi: f.akurasi, sr: w.adaSr ? parseFloat(sr.replace(',', '.')) : '', waktu: new Date().toISOString(), foto: f.foto, ttd: f.ttd } };
  try { await DB.simpan(item); } catch (e) { S.pesan = { jenis: 'galat', teks: 'Gagal menyimpan di HP: ' + e.message }; gambar(); return; }
  DB.taruh('form-' + w.agenda, null).catch(function () {});
  S.terkirim[w.agenda] = 1; tulisLokal(KUNCI.terkirim, S.terkirim);
  S.form = null; S.agenda = null; S.pesan = { jenis: 'ok', teks: 'Laporan ' + w.nama + ' disimpan' + (navigator.onLine ? ' dan sedang dikirim.' : ' di HP — dikirim saat ada sinyal.') };
  await muatAntrean(); gambar(); window.scrollTo(0, 0); kirimAntrean();
}

/* ---------- Peta ---------- */
function gambarPeta(isi) {
  var wo = woAktif(), jenis = [];
  wo.forEach(function (w) { if (jenis.indexOf(w.jenis) === -1) jenis.push(w.jenis); });
  var tampil = wo.filter(function (w) { return !S.saringPeta || w.jenis === S.saringPeta; }), bertitik = tampil.filter(function (w) { return w.koordinat; });
  isi.innerHTML = '<h2 class="judul-bagian">Peta WO</h2><p class="sub">' + angka(bertitik.length) + ' titik terkonfirmasi' + (tampil.length - bertitik.length ? ' · ' + angka(tampil.length - bertitik.length) + ' tanpa koordinat' : '') + '</p>' +
    '<div class="cip-baris"><button class="cip' + (!S.saringPeta ? ' aktif' : '') + '" data-saring="">Semua</button>' + jenis.map(function (j) { return '<button class="cip' + (S.saringPeta === j ? ' aktif' : '') + '" data-saring="' + esc(j) + '">' + esc(j) + '</button>'; }).join('') + '</div>' +
    '<div class="peta-wo"><div id="peta"></div><div id="peta-kartu" class="peta-kartu" hidden></div></div>' +
    '<p class="catatan"><span class="titik d-merah"></span>&gt; ' + S.data.batas.merah + ' hari · <span class="titik d-oranye"></span>' + S.data.batas.oranye + '–' + S.data.batas.merah + ' hari · <span class="titik d-biru"></span>&lt; ' + S.data.batas.oranye + ' hari · titik biru berlingkar = posisi Anda</p>';
  Array.prototype.forEach.call(isi.querySelectorAll('[data-saring]'), function (b) { b.onclick = function () { S.saringPeta = b.getAttribute('data-saring'); gambar(); }; });
  var elPeta = isi.querySelector('#peta');   // elemen milik gambar ini; gambar ulang sebelum Leaflet termuat membuat elemen baru
  muatLeafletHp().then(function (L) {
    var el = elPeta; if (!el || !el.isConnected || el._leaflet_id) return;
    var peta = L.map(el, { zoomControl: true }).setView([-3.35, 121.0], 10);
    var lapisan = { 'Peta': L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }),
      'Satelit': L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Citra © Esri' }) };
    lapisan.Peta.addTo(peta); L.control.layers(lapisan, null, { position: 'topright' }).addTo(peta);
    var warna = { 'd-merah': '#D92D20', 'd-oranye': '#F79009', 'd-biru': '#1667B0' }, batas = [];
    bertitik.forEach(function (w) {
      var p = w.koordinat.split(',').map(parseFloat); batas.push(p);
      L.circleMarker(p, { radius: 9, weight: 2, color: '#fff', fillColor: warna[kelasDurasi(w.durasi)], fillOpacity: 1 }).addTo(peta).on('click', function () { kartuPeta(w); });
    });
    if (batas.length) peta.fitBounds(batas, { padding: [30, 30], maxZoom: 15 });
    if (navigator.geolocation) navigator.geolocation.getCurrentPosition(function (p) {
      if (!$('#peta')) return; S.posisi = p.coords.latitude.toFixed(6) + ', ' + p.coords.longitude.toFixed(6);
      L.circle([p.coords.latitude, p.coords.longitude], { radius: Math.max(15, p.coords.accuracy), weight: 1, color: '#1667B0', fillOpacity: 0.12, interactive: false }).addTo(peta);
      L.circleMarker([p.coords.latitude, p.coords.longitude], { radius: 6, weight: 3, color: '#fff', fillColor: '#1667B0', fillOpacity: 1, interactive: false }).addTo(peta);
    }, function () {}, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
    setTimeout(function () { peta.invalidateSize(); }, 60);
  }).catch(function (e) { var el = $('#peta'); if (el) el.innerHTML = '<p class="catatan" style="padding:16px">' + esc(e.message) + '</p>'; });
}
function kartuPeta(w) {
  var k = $('#peta-kartu'); if (!k) return;
  var j = S.posisi ? jarakMeter(S.posisi, w.koordinat) : null;
  k.hidden = false;
  k.innerHTML = '<div class="baris-kartu">' + htmlDurasi(w.durasi) + '<span class="teks"><b>' + esc(w.nama) + '</b>' + (w.ds || w.bpbl ? '<span class="baris-ds">' + tagDs(w) + tagBpbl(w) + '</span>' : '') + '<small>' + esc(w.jenis) + ' · ' + esc(w.alamat) + (j !== null ? ' · ' + teksJarak(j) : '') + '</small></span>' +
    '<button class="tombol-ikon-kecil" id="pk-tutup" aria-label="Tutup">✕</button></div>' +
    '<div class="dua-tombol"><button class="tombol" id="pk-detail">Detail</button><button class="tombol-utama" id="pk-arah">' + IKON.arah + ' Go to</button></div>';
  $('#pk-tutup').onclick = function () { k.hidden = true; };
  $('#pk-arah').onclick = function () { window.open(urlArah(w.koordinat), '_blank', 'noopener'); };
  $('#pk-detail').onclick = function () { S.tab = 'wo'; S.rute = false; S.jenis = w.jenis; S.agenda = w.agenda; gambar(); window.scrollTo(0, 0); };
}

/* ---------- Laporan ---------- */
function awalPeriode(p) {
  var t = tanggalWita();
  if (p === 'tahun') return t.slice(0, 4) + '-01-01';
  if (p === 'bulan') return t.slice(0, 8) + '01';
  var d = new Date(t + 'T00:00:00Z'), w = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - w); return d.toISOString().slice(0, 10);
}
function rekapLaporan() {
  var awal = awalPeriode(S.periode), per = {}, isi = function (j) { return per[j] = per[j] || { jenis: j, pasang: 0, belum: 0 }; };
  var pasang = (S.data.selesai || []).filter(function (x) { return x.p >= awal || x.k >= awal; });
  pasang.forEach(function (x) { isi(x.j || 'Lainnya').pasang++; });
  var belum = woAktif().filter(function (w) { return w.keluar >= awal; });
  belum.forEach(function (w) { isi(w.jenis || 'Lainnya').belum++; });
  var lama = pasang.filter(function (x) { return x.h !== null && x.h !== undefined; });
  return { awal: awal, baris: Object.keys(per).map(function (k) { return per[k]; }).sort(function (a, b) { return (b.pasang + b.belum) - (a.pasang + a.belum); }),
    pasang: pasang.length, belum: belum.length, rata: lama.length ? lama.reduce(function (s, x) { return s + x.h; }, 0) / lama.length : null,
    terakhir: pasang.filter(function (x) { return x.p; }).sort(function (a, b) { return a.p < b.p ? 1 : -1; }).slice(0, 5), sisa: woAktif().length };
}
function gambarLaporan(isi) {
  var r = rekapLaporan(), tot = r.pasang + r.belum, pct = tot ? Math.round(r.pasang / tot * 100) : 0;
  var cip = function (k, l) { return '<button class="cip' + (S.periode === k ? ' aktif' : '') + '" data-periode="' + k + '">' + l + '</button>'; };
  isi.innerHTML = '<h1>Dashboard</h1><p class="sub">Material keluar sejak ' + esc(tglTampil(r.awal)) + (S.data.semuaVendor ? ' · semua vendor' : ' · ' + esc(S.data.pengguna.vendor)) + '</p>' +
    '<div class="cip-baris">' + cip('minggu', 'Minggu ini') + cip('bulan', 'Bulan ini') + cip('tahun', 'Tahun ini') + '</div>' +
    '<div class="ringkas"><div><small>WO diterima</small><b>' + angka(tot) + '</b></div><div class="hijau"><small>Terpasang</small><b>' + angka(r.pasang) + '</b></div><div class="merah"><small>Belum</small><b>' + angka(r.belum) + '</b></div></div>' +
    '<div class="panel"><table class="tabel"><thead><tr><th>Jenis transaksi</th><th>Terpasang</th><th>Belum</th><th>Total</th></tr></thead><tbody>' +
    (r.baris.length ? r.baris.map(function (b) { return '<tr><td>' + esc(b.jenis) + '</td><td class="hijau">' + angka(b.pasang) + '</td><td class="merah">' + angka(b.belum) + '</td><td>' + angka(b.pasang + b.belum) + '</td></tr>'; }).join('') :
      '<tr><td colspan="4" class="catatan">Belum ada WO pada periode ini.</td></tr>') + '</tbody>' +
    (r.baris.length ? '<tfoot><tr><td>Total</td><td class="hijau">' + angka(r.pasang) + '</td><td class="merah">' + angka(r.belum) + '</td><td>' + angka(tot) + '</td></tr></tfoot>' : '') + '</table>' +
    '<div class="bilah" role="img" aria-label="' + pct + '% terpasang"><i style="width:' + pct + '%"></i></div>' +
    '<p class="catatan">' + pct + '% terpasang' + (r.rata !== null ? ' · rata-rata ' + r.rata.toFixed(1).replace('.', ',') + ' hari dari terima material sampai terpasang' : '') + '</p></div>' +
    (r.terakhir.length ? '<div class="panel"><b>Terpasang terakhir</b>' + r.terakhir.map(function (x) {
      return '<div class="rr-baris"><span>' + esc(x.n || x.a) + ' <small class="catatan">(' + esc(x.j) + ')</small></span><span>' + esc(tglTampil(x.p)) + (x.h !== null && x.h !== undefined ? ' · ' + x.h + ' hari' : '') + '</span></div>';
    }).join('') + '</div>' : '') +
    '<button class="tombol tombol-lebar" id="t-bagi">Bagikan ringkasan ke WhatsApp</button>';
  Array.prototype.forEach.call(isi.querySelectorAll('[data-periode]'), function (b) { b.onclick = function () { S.periode = b.getAttribute('data-periode'); gambar(); }; });
  $('#t-bagi').onclick = function () {
    var L = ['*Laporan WO PB/PD*', (S.data.semuaVendor ? 'Semua vendor' : S.data.pengguna.vendor) + ' · sejak ' + tglTampil(r.awal), ''];
    r.baris.forEach(function (b) { L.push('• ' + b.jenis + ': terpasang ' + b.pasang + ', belum ' + b.belum); });
    L.push('', '*Total: terpasang ' + r.pasang + ' / ' + tot + ' (' + pct + '%)*', 'Sisa WO belum terpasang: ' + r.sisa, '_MOTAHA PB/PD Kolut_');
    window.open('https://wa.me/?text=' + encodeURIComponent(L.join('\n')), '_blank', 'noopener');
  };
}

/* ---------- Antrean ---------- */
function gambarAntrean(isi) {
  isi.innerHTML = '<button class="kembali" id="kembali">‹ Kembali</button><h1>Antrean kiriman</h1><p class="sub">Laporan tersimpan di HP sampai berhasil terkirim ke MOTAHA</p>' + htmlPesan() +
    (S.antrean.length ? '<button class="tombol tombol-lebar" id="t-kirim-semua"' + (S.mengirim || !navigator.onLine ? ' disabled' : '') + '>' + (S.mengirim ? '<span class="putar"></span> Mengirim…' : 'Kirim sekarang') + '</button>' +
      S.antrean.map(function (x) {
        return '<div class="kartu"><div class="kartu-atas"><span>' + esc(jamTampil(x.dibuat)) + '</span><span class="tag ' + (x.status === 'ditolak' ? 'tag-tolak' : 'tag-tunggu') + '">' + (x.status === 'ditolak' ? 'Ditolak' : 'Menunggu') + '</span></div>' +
          '<div class="kartu-judul">' + esc(x.judul) + '</div><div class="kartu-ket">' + esc(x.muatan.agenda) + (x.pesan ? ' · ' + esc(x.pesan) : '') + '</div>' +
          (x.status === 'ditolak' ? '<button class="tombol tombol-kecil" data-hapus="' + esc(x.idAntre) + '" style="margin-top:8px">Hapus &amp; isi ulang</button>' : '') + '</div>';
      }).join('') : '<div class="kosong-daftar">Semua laporan sudah terkirim.</div>');
  $('#kembali').onclick = function () { S.pesan = null; S.tab = S.tabSebelum || 'dash'; gambar(); window.scrollTo(0, 0); };
  var t = $('#t-kirim-semua'); if (t) t.onclick = kirimAntrean;
  Array.prototype.forEach.call(isi.querySelectorAll('[data-hapus]'), function (b) {
    b.onclick = async function () {
      var x = S.antrean.filter(function (y) { return y.idAntre === b.getAttribute('data-hapus'); })[0]; if (!x) return;
      await DB.hapus(x.idAntre); delete S.terkirim[x.muatan.agenda]; tulisLokal(KUNCI.terkirim, S.terkirim);
      if (x.aksi === 'simpanAppBpbl') {
        var m = x.muatan;
        DB.taruh('bpbl-' + m.id, { id: m.id, tab: 2, noMeter: m.noMeter, noSeriMcb: m.noSeriMcb, catatan: m.catatan, namaTtd: m.namaTtd, koordinat: m.koordinat, akurasi: null, foto: m.foto || {}, ttd: m.ttd, petugas: m.petugas, tanggal: m.tanggal }).catch(function () {});
        await muatAntrean(); toast('Isian BPBL dikembalikan ke form — perbaiki lalu simpan ulang.'); gambar(); return;
      }
      DB.taruh('form-' + x.muatan.agenda, { agenda: x.muatan.agenda, koordinat: x.muatan.koordinat, akurasi: x.muatan.akurasi, foto: x.muatan.foto, sr: x.muatan.sr, ttd: x.muatan.ttd }).catch(function () {});
      await muatAntrean(); toast('Laporan dikembalikan ke WO — perbaiki lalu kirim ulang.'); gambar();
    };
  });
}

/* ---------- BPBL › Pemasangan APP (Program Prioritas MOTAHA) ---------- */
var BP_TAHAP = { wo: 'WO diterima', jalan: 'Dalam perjalanan', iml: 'IML', nidi: 'NIDI', slo: 'SLO', nyala: 'Nyala', remaja: 'Remaja' };
var BP_ST = { lengkap: ['APP lengkap', 'tag-sudah'], draft: ['Belum lengkap', 'tag-tunggu'], belum: ['Belum diisi', 'tag-belum'], kirim: ['Menunggu kirim', 'tag-jalan'] };

function bpAntre(id) { return S.antrean.filter(function (x) { return x.aksi === 'simpanAppBpbl' && x.muatan.id === id && x.status !== 'ditolak'; })[0] || null; }
function bpStatus(k) { return bpAntre(k.id) ? 'kirim' : !k.app ? 'belum' : k.app.status === 'Lengkap' ? 'lengkap' : 'draft'; }
function bpCari(id) { return ((S.bp.data && S.bp.data.kk) || []).filter(function (k) { return k.id === id; })[0] || null; }
function bpKurang(a, f) {
  var ada = function (lama, baru) { return !!(baru || String(lama || '').trim()); };
  f = f || { foto: {} };
  return [[ada(a.fotoKwh, f.foto.kwh), 'foto kWh meter'], [ada(a.noMeter, f.noMeter), 'no. meter'], [ada(a.fotoMcb, f.foto.mcb), 'foto MCB'], [ada(a.noSeriMcb, f.noSeriMcb), 'no. seri MCB'],
    [ada(a.fotoSambungan, f.foto.sambungan), 'foto sambungan'], [ada(a.ttd, f.ttd), 'tanda tangan pelanggan']].filter(function (p) { return !p[0]; }).map(function (p) { return p[1]; });
}

async function muatBpbl(diam) {
  if (S.bp.memuat || !navigator.onLine || !S.sesi || S.sesi.habis) return;
  S.bp.memuat = true; if (!diam) gambar();
  try { var d = await api('dataBpblHp'); S.bp.data = d; tulisLokal(KUNCI.bpbl, d); }
  catch (e) { if (!diam || e.kode === 'VERSI') S.pesan = { jenis: 'galat', teks: e.message }; }
  finally { S.bp.memuat = false; gambar(); }
}

function gambarBpbl(isi) {
  if (S.bp.form) { gambarFormBpbl(isi); return; }
  var d = S.bp.data;
  if (!d) {
    isi.innerHTML = htmlPesan() + '<h1>BPBL</h1><div class="panel"><p class="catatan">' + (S.bp.memuat ? '<span class="putar"></span> Memuat data BPBL…' : navigator.onLine ? 'Data BPBL belum dimuat.' : 'Sedang offline — data BPBL dimuat setelah ada sinyal.') + '</p></div>';
    return;
  }
  var kk = d.kk.map(function (k) { k._st = bpStatus(k); return k; });
  var n = function (st) { return kk.filter(function (k) { return k._st === st; }).length; };
  var q = String(S.bp.q || '').toUpperCase().trim();
  var tampil = kk.filter(function (k) {
    if (S.bp.saring && k._st !== S.bp.saring) return false;
    return !q || [k.nama, k.idDjk, k.nik, k.desa, k.kec, k.alamat].join(' ').toUpperCase().indexOf(q) !== -1;
  });
  var cip = function (k, l, j) { return '<button class="cip' + (S.bp.saring === k ? ' aktif' : '') + '" data-bp-s="' + k + '">' + l + (j !== undefined ? ' · ' + j : '') + '</button>'; };
  isi.innerHTML = htmlPesan() + '<h1>BPBL</h1><p class="sub">Program Prioritas · form Pemasangan APP per KK' + (S.bp.memuat ? ' · <span class="putar"></span> memperbarui…' : '') + '</p>' +
    '<div class="ringkas"><div><small>Total KK</small><b>' + angka(kk.length) + '</b></div><div class="hijau"><small>APP lengkap</small><b>' + angka(n('lengkap')) + '</b></div>' +
    '<div class="merah"><small>Belum diisi</small><b>' + angka(n('belum')) + '</b></div></div>' +
    '<div class="cip-baris">' + cip('', 'Semua') + cip('belum', 'Belum diisi', n('belum')) + cip('draft', 'Belum lengkap', n('draft')) + cip('lengkap', 'Lengkap', n('lengkap')) +
    (n('kirim') ? cip('kirim', 'Menunggu kirim', n('kirim')) : '') + '</div>' +
    '<div class="medan"><input id="bp-cari" type="search" placeholder="Cari nama, ID DJK, NIK, desa" value="' + esc(S.bp.q || '') + '" aria-label="Cari KK"></div>' +
    (tampil.length ? tampil.map(function (k) {
      var st = BP_ST[k._st];
      return '<button class="baris" data-bp-id="' + esc(k.id) + '"><span class="teks"><b>' + esc(k.nama) + '</b><small>' + esc([[k.desa, k.kec].filter(Boolean).join(', ') || k.alamat, BP_TAHAP[k.tahap] || k.tahap].filter(Boolean).join(' · ')) + '</small>' +
        '<small>' + esc(k.idDjk || 'NIK ' + k.nik) + (k.app && k.app.noMeter ? ' · meter ' + esc(k.app.noMeter) : '') + '</small></span><span class="tag ' + st[1] + '">' + st[0] + '</span></button>';
    }).join('') : '<div class="kosong-daftar">Tidak ada KK yang cocok.</div>') +
    '<p class="catatan">Sumber: ' + esc(d.file.nama) + ' (diperbarui ' + esc(d.file.diubah) + ') · data diambil ' + esc(jamTampil(d.diambil)) + '</p>' +
    '<button class="tombol tombol-lebar" id="bp-muat"' + (S.bp.memuat || !navigator.onLine ? ' disabled' : '') + '>Perbarui data BPBL</button>';
  Array.prototype.forEach.call(isi.querySelectorAll('[data-bp-s]'), function (b) { b.onclick = function () { S.bp.saring = b.getAttribute('data-bp-s'); gambar(); }; });
  var c = $('#bp-cari'); c.oninput = function () { S.bp.q = c.value; var pos = c.selectionStart; gambar(); var c2 = $('#bp-cari'); c2.focus(); try { c2.setSelectionRange(pos, pos); } catch (e) {} };
  $('#bp-muat').onclick = function () { muatBpbl(); };
  Array.prototype.forEach.call(isi.querySelectorAll('[data-bp-id]'), function (b) { b.onclick = function () { bukaFormBpbl(b.getAttribute('data-bp-id')); }; });
}

async function bukaFormBpbl(id) {
  var k = bpCari(id); if (!k) return;
  var draf = null; try { draf = await DB.ambil('bpbl-' + id); } catch (e) { draf = null; }
  var a = k.app || {}, py = (S.sesi && S.sesi.pengguna) || {};
  S.bp.form = draf || { id: id, tab: 1, noMeter: a.noMeter || '', noSeriMcb: a.noSeriMcb || '', catatan: a.catatan || '', namaTtd: a.namaTtd || k.nama,
    koordinat: a.koordinat || '', akurasi: null, foto: {}, ttd: null, petugas: a.petugas || py.nama || py.username || '', tanggal: a.tanggal || tanggalWita() };
  S.pesan = null; gambar(); window.scrollTo(0, 0);
}
function simpanDrafBpbl() { var f = S.bp.form; if (f) DB.taruh('bpbl-' + f.id, f).catch(function () {}); }

function gambarFormBpbl(isi) {
  var f = S.bp.form, k = bpCari(f.id);
  if (!k) { S.bp.form = null; gambar(); return; }
  var a = k.app || {}, boleh = S.bp.data.bolehApp, antre = bpAntre(k.id);
  var baris = function (l, v) { return v ? '<dt>' + esc(l) + '</dt><dd>' + v + '</dd>' : ''; };
  var tab = '<div class="cip-baris" role="tablist"><button class="cip' + (f.tab === 1 ? ' aktif' : '') + '" role="tab" aria-selected="' + (f.tab === 1) + '" data-bp-tab="1">1 · Informasi Pelanggan</button>' +
    '<button class="cip' + (f.tab === 2 ? ' aktif' : '') + '" role="tab" aria-selected="' + (f.tab === 2) + '" data-bp-tab="2">2 · APP</button></div>';
  var lama = function (kol) { return a[kol] ? '<small class="bp-lama">✓ tersimpan</small>' : ''; };
  var slot = function (key, label, kol) {
    return '<div>' + htmlSlotFoto('bp-f-' + key, label, f.foto[key], true) + (f.foto[key] ? '' : lama(kol)) + '</div>';
  };
  var isiTab = f.tab === 1 ?
    '<div class="panel"><b>Informasi pelanggan</b> <small class="catatan">(hanya lihat — data Dashboard Niaga)</small><dl class="rinci" style="margin-top:8px">' +
      baris('Nama', esc(k.nama)) + baris('ID DJK', esc(k.idDjk || 'tidak tampil')) + baris('NIK', esc(k.nik)) + baris('Alamat', esc(k.alamat)) +
      baris('Desa / kec.', esc([k.desa, k.kec].filter(Boolean).join(', '))) + baris('Sumber', esc(k.sumber)) + baris('Instalatir', esc(k.instalatir)) +
      baris('Tahap', esc((BP_TAHAP[k.tahap] || k.tahap) + (k.tahapAsli && k.tahapAsli !== BP_TAHAP[k.tahap] ? ' (' + k.tahapAsli + ')' : ''))) +
      baris('Titik Niaga', k.koord ? esc(k.koord) : '<span class="catatan">belum ada</span>') + '</dl></div>' +
    '<button class="tombol tombol-lebar" id="bp-arah"' + (k.koord ? '' : ' disabled') + '>' + IKON.arah + ' Go to lokasi (Google Maps)</button>' +
    (boleh ? '<button class="tombol-utama" id="bp-lanjut">Lanjut ke APP ›</button>' : '<p class="pesan pesan-info">Akun ini tidak bisa mengisi form Pemasangan APP.</p>') :
    '<div class="panel">' +
      '<div class="medan"><span class="label">kWh meter</span><div class="grid-foto">' + slot('kwh', 'Foto kWh meter', 'fotoKwh') + '</div></div>' +
      '<div class="medan"><label for="bp-noMeter">No. meter <span class="wajib">*</span></label><input id="bp-noMeter" type="text" inputmode="numeric" autocomplete="off" value="' + esc(f.noMeter) + '"></div>' +
      '<div class="medan"><span class="label">MCB</span><div class="grid-foto">' + slot('mcb', 'Foto MCB', 'fotoMcb') + '</div></div>' +
      '<div class="medan"><label for="bp-noSeriMcb">No. seri MCB <span class="wajib">*</span></label><div class="bp-scan-baris"><input id="bp-noSeriMcb" type="text" autocomplete="off" value="' + esc(f.noSeriMcb) + '">' +
        '<button type="button" class="tombol" id="bp-scan">▥ Scan QR Barcode</button></div><p class="catatan">Arahkan kamera ke QR code / barcode pada MCB, atau ketik manual.</p></div>' +
      '<div class="medan"><span class="label">Sambungan</span><div class="grid-foto">' + slot('sambungan', 'Foto sambungan', 'fotoSambungan') + '</div></div>' +
      '<div class="medan"><label for="bp-catatan">Catatan</label><textarea id="bp-catatan" rows="2">' + esc(f.catatan) + '</textarea></div>' +
      '<div class="medan"><span class="label">Titik pemasangan</span>' +
        (f.koordinat ? '<div class="gps-ok"><b>' + esc(f.koordinat) + '</b><span>' + (f.akurasi !== null && f.akurasi !== undefined ? '±' + f.akurasi + ' m ✓' : 'tersimpan') + '</span></div>' : '') +
        '<button type="button" class="tombol" id="bp-gps" style="width:100%">' + IKON.peta + (f.koordinat ? ' Ambil ulang titik' : ' Ambil titik pemasangan') + '</button></div>' +
      '<div class="medan"><label for="bp-namaTtd">Nama penanda tangan</label><input id="bp-namaTtd" type="text" value="' + esc(f.namaTtd) + '"></div>' +
      '<div class="medan"><span class="label">Tanda tangan pelanggan <span class="wajib">*</span>' + (a.ttd && !f.ttd ? ' <small class="bp-lama">✓ tersimpan — tanda tangani ulang untuk mengganti</small>' : '') + '</span>' +
        '<div class="ttd"><canvas id="ttd" aria-label="Kotak tanda tangan pelanggan"></canvas><button type="button" class="tombol-teks ttd-hapus" id="ttd-hapus">Hapus</button><small>' + esc(f.namaTtd || k.nama) + '</small></div></div>' +
      '<button class="tombol-utama tombol-hijau" id="bp-simpan">Simpan Pemasangan APP</button>' +
      '<p class="catatan" style="margin-top:8px">Boleh disimpan walau belum lengkap; status menjadi "APP lengkap" bila semua isian bertanda * terisi.</p></div>';
  isi.innerHTML = '<button class="kembali" id="kembali">‹ Daftar KK BPBL</button><h1>Pemasangan APP</h1><p class="sub">' + esc(k.nama) + ' · ' + esc(k.idDjk || 'NIK ' + k.nik) + ' · ' +
    '<span class="tag ' + BP_ST[bpStatus(k)][1] + '">' + BP_ST[bpStatus(k)][0] + '</span></p>' + htmlPesan() +
    (antre ? '<div class="pesan pesan-info">Isian KK ini sedang menunggu terkirim (ikon antrean di kanan atas). Simpan lagi akan menambah kiriman baru.</div>' : '') + tab + isiTab;
  var baca = function () { ['noMeter', 'noSeriMcb', 'catatan', 'namaTtd'].forEach(function (x) { var el = $('#bp-' + x); if (el) f[x] = el.value; }); };
  $('#kembali').onclick = function () { baca(); simpanDrafBpbl(); S.bp.form = null; S.pesan = null; gambar(); };
  Array.prototype.forEach.call(isi.querySelectorAll('[data-bp-tab]'), function (b) { b.onclick = function () { baca(); f.tab = +b.getAttribute('data-bp-tab'); simpanDrafBpbl(); gambar(); window.scrollTo(0, 0); }; });
  if (f.tab === 1) {
    if (k.koord) $('#bp-arah').onclick = function () { window.open(urlArah(k.koord), '_blank', 'noopener'); };
    if ($('#bp-lanjut')) $('#bp-lanjut').onclick = function () { f.tab = 2; simpanDrafBpbl(); gambar(); window.scrollTo(0, 0); };
    return;
  }
  ['noMeter', 'noSeriMcb', 'catatan', 'namaTtd'].forEach(function (x) { var el = $('#bp-' + x); el.oninput = function () { f[x] = el.value; simpanDrafBpbl(); }; });
  [['kwh', 'Foto kWh meter'], ['mcb', 'Foto MCB'], ['sambungan', 'Foto sambungan']].forEach(function (s) {
    pasangSlotFoto('bp-f-' + s[0], s[1] + ' · BPBL ' + k.nama, function (x) { baca(); f.foto[s[0]] = x; simpanDrafBpbl(); gambar(); });
  });
  $('#bp-scan').onclick = function () {
    baca(); scanBarcode('Scan QR Barcode No. seri MCB').then(function (kode) { if (!kode) return; f.noSeriMcb = kode; simpanDrafBpbl(); var el = $('#bp-noSeriMcb'); if (el) el.value = kode; toast('No. seri MCB terbaca: ' + kode); });
  };
  $('#bp-gps').onclick = function () {
    var t = this; if (t.disabled) return; baca(); t.disabled = true; t.innerHTML = '<span class="putar"></span> Mencari lokasi…';
    cariLokasiAkurat(60000, function (x) { t.innerHTML = '<span class="putar"></span> GPS ±' + x + ' m (target ≤ ' + AKURASI_MAKS + ' m)…'; })
      .then(function (l) { f.koordinat = l.koordinat; f.akurasi = l.akurasi; simpanDrafBpbl(); gambar(); })
      .catch(function (e) { toast(e.message); gambar(); });
  };
  pasangTtd(f);
  $('#bp-simpan').onclick = function () { baca(); kirimFormBpbl(k); };
}

async function kirimFormBpbl(k) {
  var f = S.bp.form, a = k.app || {}, kurang = bpKurang(a, f);
  var ada = f.noMeter || f.noSeriMcb || f.catatan || f.ttd || Object.keys(f.foto).length || f.koordinat;
  if (!ada && !k.app) { S.pesan = { jenis: 'galat', teks: 'Isi minimal satu foto atau nomor sebelum menyimpan.' }; gambar(); window.scrollTo(0, 0); return; }
  if (!confirm('Simpan Pemasangan APP untuk ' + k.nama + '?' + (kurang.length ? '\n\nBelum lengkap: ' + kurang.join(', ') + '.' : ''))) return;
  var foto = {}; Object.keys(f.foto).forEach(function (x) { foto[x] = { mime: f.foto[x].mime, data: f.foto[x].data }; });
  var item = { idAntre: 'B' + Date.now().toString(36) + hex(3), aksi: 'simpanAppBpbl', dibuat: new Date().toISOString(), judul: 'BPBL · ' + k.nama,
    muatan: { agenda: 'BPBL ' + (k.idDjk || 'NIK ' + k.nik), id: k.id, idDjk: k.idDjk, nama: k.nama, nik: k.nik, alamat: k.alamat, noHp: a.noHp || '', tanggal: f.tanggal || tanggalWita(),
      petugas: f.petugas, koordinat: f.koordinat || a.koordinat || '', noMeter: f.noMeter, noSeriMcb: f.noSeriMcb, catatan: f.catatan, namaTtd: f.namaTtd, foto: foto, ttd: f.ttd } };
  try { await DB.simpan(item); } catch (e) { S.pesan = { jenis: 'galat', teks: 'Gagal menyimpan di HP: ' + e.message }; gambar(); return; }
  DB.taruh('bpbl-' + k.id, null).catch(function () {});
  S.bp.form = null;
  S.pesan = { jenis: 'ok', teks: 'Pemasangan APP ' + k.nama + ' disimpan' + (navigator.onLine ? ' dan sedang dikirim.' : ' di HP — dikirim saat ada sinyal.') + (kurang.length ? ' Belum lengkap: ' + kurang.join(', ') + '.' : '') };
  await muatAntrean(); gambar(); window.scrollTo(0, 0); kirimAntrean();
}

/* ---------- Pindai barcode (No. seri MCB) ---------- */
/** BarcodeDetector bawaan HP bila ada; selain itu pustaka ZXing (zxing.min.js, ikut di aplikasi). Hasil Promise<string|null>. */
function muatZxing() {
  if (window.ZXing && window.ZXing.BrowserMultiFormatReader) return Promise.resolve(window.ZXing);
  if (S._zx) return S._zx;
  S._zx = new Promise(function (ok, gagal) {
    var js = document.createElement('script'); js.src = 'zxing.min.js';
    js.onload = function () { window.ZXing ? ok(window.ZXing) : gagal(new Error('Pemindai barcode tidak termuat.')); };
    js.onerror = function () { S._zx = null; gagal(new Error('Pemindai barcode tidak bisa dimuat.')); };
    document.head.appendChild(js);
  });
  return S._zx;
}
function scanBarcode(judul) {
  return new Promise(function (selesai) {
    var t = document.createElement('div'), aliran = null, pembaca = null, berhenti = false, raf = 0;
    t.className = 'pindai'; t.setAttribute('role', 'dialog'); t.setAttribute('aria-modal', 'true'); t.setAttribute('aria-label', judul);
    t.innerHTML = '<div class="pindai-kepala"><b>' + esc(judul) + '</b><button type="button" class="tombol-ikon" aria-label="Tutup">✕</button></div>' +
      '<div class="pindai-bidik"><video playsinline muted></video></div><p class="pindai-status">Menyalakan kamera…</p>' +
      '<div class="pindai-aksi"><label class="tombol">' + IKON.kamera + ' Baca dari foto<input type="file" accept="image/*" capture="environment" hidden></label></div>';
    document.body.appendChild(t);
    var video = t.querySelector('video'), status = t.querySelector('.pindai-status');
    var tutup = function (kode) {
      if (berhenti) return; berhenti = true; cancelAnimationFrame(raf);
      try { if (pembaca) pembaca.reset(); } catch (e) {}
      if (aliran) aliran.getTracks().forEach(function (x) { x.stop(); });
      t.remove(); window.removeEventListener('popstate', balik); selesai(kode || null);
    };
    var balik = function () { tutup(null); };
    window.addEventListener('popstate', balik);
    t.querySelector('.tombol-ikon').onclick = function () { tutup(null); };
    var dapat = function (kode) { kode = String(kode || '').trim(); if (!kode || berhenti) return; if (navigator.vibrate) navigator.vibrate(80); tutup(kode); };
    var adaDetektor = 'BarcodeDetector' in window;
    var detektor = function () {
      return window.BarcodeDetector.getSupportedFormats ? window.BarcodeDetector.getSupportedFormats().then(function (f) { return new window.BarcodeDetector({ formats: f }); }) : Promise.resolve(new window.BarcodeDetector());
    };
    t.querySelector('input[type=file]').onchange = function () {
      var b = this.files && this.files[0]; if (!b) return;
      status.textContent = 'Membaca foto…';
      var url = URL.createObjectURL(b);
      (adaDetektor ? detektor().then(function (d) { return createImageBitmap(b).then(function (img) { return d.detect(img); }).then(function (h) { if (!h.length) throw new Error('kosong'); return h[0].rawValue; }); }) :
        muatZxing().then(function (Z) { return new Z.BrowserMultiFormatReader().decodeFromImageUrl(url).then(function (h) { return h.getText(); }); }))
        .then(function (kode) { URL.revokeObjectURL(url); dapat(kode); })
        .catch(function () { URL.revokeObjectURL(url); status.textContent = 'QR / barcode tidak terbaca dari foto — foto lebih dekat & terang, atau ketik manual.'; });
    };
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { status.textContent = 'Kamera langsung tidak tersedia — gunakan "Baca dari foto".'; return; }
    var batasan = { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false };
    var galatKamera = function (e) { if (!berhenti) status.textContent = (e && e.name === 'NotAllowedError' ? 'Izin kamera ditolak' : 'Kamera tidak bisa dibuka') + ' — gunakan "Baca dari foto" atau ketik manual.'; };
    var siap = function () { if (!berhenti) status.textContent = 'Arahkan kotak hijau ke QR code / barcode No. seri MCB…'; };
    if (adaDetektor) {
      navigator.mediaDevices.getUserMedia(batasan).then(function (s) {
        if (berhenti) { s.getTracks().forEach(function (x) { x.stop(); }); return; }
        aliran = s; video.srcObject = s; return video.play();
      }).then(function () {
        if (berhenti) return; siap();
        return detektor().then(function (d) {
          var putar = function () { if (berhenti) return; d.detect(video).then(function (h) { if (h.length) dapat(h[0].rawValue); else raf = requestAnimationFrame(putar); }).catch(function () { raf = requestAnimationFrame(putar); }); };
          putar();
        });
      }).catch(galatKamera);
    } else {
      muatZxing().then(function (Z) {
        if (berhenti) return;
        pembaca = new Z.BrowserMultiFormatReader();
        video.addEventListener('playing', siap, { once: true });
        return pembaca.decodeFromConstraints(batasan, video, function (h) { if (h) dapat(h.getText()); });
      }).catch(function (e) { if (e && /dimuat|termuat/.test(e.message || '')) { if (!berhenti) status.textContent = e.message + ' Gunakan "Baca dari foto" atau ketik manual.'; } else galatKamera(e); });
    }
  });
}

/* ---------- Mulai ---------- */
async function mulai() {
  terapkanTema();
  var dariKonfig = String(window.MOTAHA_API || '');
  S.api = /^https?:\/\//.test(dariKonfig) ? dariKonfig : (bacaLokal(KUNCI.api) || '');
  S.sesi = bacaLokal(KUNCI.sesi); S.data = bacaLokal(KUNCI.data); S.bp.data = bacaLokal(KUNCI.bpbl); S.terkirim = bacaLokal(KUNCI.terkirim) || {};
  await muatAntrean();
  periksaJam();
  gambar();
  if (S.sesi && !S.sesi.habis && navigator.onLine) { muatData(!!S.data); kirimAntrean(); }
  window.addEventListener('online', function () { gambar(); muatData(true); kirimAntrean(); });
  window.addEventListener('offline', function () { gambar(); });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'visible') { simpanFormNanti(); simpanDrafBpbl(); return; }
    periksaJam(); kirimAntrean();
    var umur = S.data && S.data.diambil ? Date.now() - new Date(S.data.diambil).getTime() : Infinity;
    if (navigator.onLine && S.sesi && !S.sesi.habis && !(umur < 120000)) muatData(true);
  });
  setInterval(function () { periksaJam(); if (document.visibilityState === 'visible') kirimAntrean(); }, 30000);
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); S.pasang = e; });
  cekPembaruan(false);
  if (DI_APK && 'serviceWorker' in navigator) {
    navigator.serviceWorker.getRegistrations().then(function (r) { r.forEach(function (x) { x.unregister(); }); }).catch(function () {});
  } else if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () {});
}

/* ---------- Pembaruan APK (rilis GitHub) ---------- */
/** '2026-10-18.1' -> 2026101801 (sama dengan versionCode APK). */
function kodeVersi(v) { var m = /^v?(\d{4})-(\d{2})-(\d{2})\.(\d+)$/.exec(String(v || '')); return m ? (+(m[1] + m[2] + m[3])) * 100 + (+m[4]) : 0; }
async function cekPembaruan(manual) {
  var repo = String(window.MOTAHA_REPO || '');
  if (!DI_APK || !/^[\w.-]+\/[\w.-]+$/.test(repo) || !navigator.onLine) { if (manual) toast(navigator.onLine ? 'Pemeriksaan pembaruan tidak tersedia.' : 'Sedang offline.'); return; }
  var simpan = bacaLokal('pbpd-rilis');
  if (!manual && simpan && Date.now() - simpan.waktu < 6 * 3600000) { terapkanRilis(simpan.tag, repo); return; }
  try {
    var r = await fetch('https://api.github.com/repos/' + repo + '/releases/latest', { headers: { Accept: 'application/vnd.github+json' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    var j = await r.json();
    tulisLokal('pbpd-rilis', { tag: j.tag_name, waktu: Date.now() });
    terapkanRilis(j.tag_name, repo);
    if (manual) toast(S.pembaruan ? 'Versi baru ' + S.pembaruan.versi + ' tersedia.' : 'Aplikasi sudah versi terbaru (' + VERSI_PWA + ').');
  } catch (e) { if (manual) toast('Gagal memeriksa pembaruan.'); }
}
function terapkanRilis(tag, repo) {
  var baru = kodeVersi(tag) > kodeVersi(VERSI_PWA), b = repo.split('/');
  S.pembaruan = baru ? { versi: String(tag).replace(/^v/, ''), url: 'https://' + b[0].toLowerCase() + '.github.io/' + b[1] + '/unduh/' } : null;
  gambar();
}

/* ---------- Pembantu (sama dengan aplikasi MOTAHA Inspeksi) ---------- */
function $(s) { return document.querySelector(s); }
function esc(s) {
  return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function bacaLokal(k) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch (e) { return null; } }
function tulisLokal(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* penuh/diblokir */ } }
function hex(n) { var a = new Uint8Array(n); crypto.getRandomValues(a); return Array.prototype.map.call(a, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('').toUpperCase(); }
function tglTampil(iso) {
  if (!iso) return '';
  var b = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso); if (!m) return iso;
  return +m[3] + ' ' + b[+m[2] - 1] + ' ' + m[1];
}
function galat(pesan, kode) { var e = new Error(pesan); e.kode = kode; return e; }
function koordinatSah(t) {
  var m = /^\s*(-?\d{1,2}(?:[.,]\d+)?)\s*[,; ]\s*(-?\d{1,3}(?:[.,]\d+)?)\s*$/.exec(String(t || ''));
  if (!m) return false;
  var a = parseFloat(m[1].replace(',', '.')), b = parseFloat(m[2].replace(',', '.'));
  return a >= -90 && a <= 90 && b >= -180 && b <= 180;
}
function zonaWaktu(d) {
  var m = -d.getTimezoneOffset();
  return { 420: 'WIB', 480: 'WITA', 540: 'WIT' }[m] || ('GMT' + (m >= 0 ? '+' : '-') + Math.floor(Math.abs(m) / 60));
}
function teksCapWaktu(d) {
  var dua = function (n) { return (n < 10 ? '0' : '') + n; };
  return dua(d.getDate()) + ' ' + NAMA_BULAN[d.getMonth()] + ' ' + d.getFullYear() + '  ' +
    dua(d.getHours()) + '.' + dua(d.getMinutes()) + '.' + dua(d.getSeconds()) + ' ' + zonaWaktu(d);
}
function lokasiHp(batasMs) {
  return new Promise(function (ok) {
    if (!navigator.geolocation) { ok(null); return; }
    var selesai = false, akhiri = function (x) { if (!selesai) { selesai = true; ok(x); } };
    setTimeout(function () { akhiri(null); }, batasMs);
    navigator.geolocation.getCurrentPosition(function (p) {
      akhiri({ koordinat: p.coords.latitude.toFixed(6) + ', ' + p.coords.longitude.toFixed(6), akurasi: Math.round(p.coords.accuracy) });
    }, function () { akhiri(null); }, { enableHighAccuracy: true, timeout: batasMs, maximumAge: 60000 });
  });
}
function bacaBerkas(berkas) {
  return new Promise(function (ok, gagal) {
    var r = new FileReader();
    r.onload = function () { ok(r.result); };
    r.onerror = function () { gagal(new Error('Berkas tidak bisa dibaca.')); };
    r.readAsArrayBuffer(berkas);
  });
}
function muatGambar(berkas) {
  return new Promise(function (ok, gagal) {
    var url = URL.createObjectURL(berkas), img = new Image();
    img.onload = function () { URL.revokeObjectURL(url); ok(img); };
    img.onerror = function () { URL.revokeObjectURL(url); gagal(new Error('Gambar tidak bisa dibaca.')); };
    img.src = url;
  });
}
function gambarCap(c, baris) {
  var ctx = c.getContext('2d');
  var uk = Math.max(15, Math.round(Math.min(c.width, c.height) * 0.032));
  var pad = Math.round(uk * 0.7), jarak = Math.round(uk * 1.32);
  ctx.font = '600 ' + uk + 'px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  ctx.textBaseline = 'top';
  var lebar = 0; baris.forEach(function (b) { lebar = Math.max(lebar, ctx.measureText(b.teks).width); });
  var w = Math.ceil(lebar + pad * 2 + uk * 0.4), h = jarak * baris.length + pad * 2 - (jarak - uk);
  var x = pad, y = c.height - h - pad;
  ctx.fillStyle = 'rgba(11, 46, 74, 0.72)';
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, Math.round(uk * 0.45)); else ctx.rect(x, y, w, h);
  ctx.fill();
  ctx.fillStyle = '#F5C518'; ctx.fillRect(x, y, Math.max(3, Math.round(uk * 0.22)), h); // garis kuning khas MOTAHA
  baris.forEach(function (b, i) {
    ctx.font = (b.tebal ? '700 ' : '500 ') + uk + 'px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    ctx.fillStyle = b.warna || '#FFFFFF';
    ctx.fillText(b.teks, x + pad + uk * 0.2, y + pad + i * jarak);
  });
}
function akurasiDariExif(buffer) {
  try {
    var v = new DataView(buffer);
    if (v.getUint16(0) !== 0xFFD8) return null;
    var p = 2;
    while (p + 4 < v.byteLength) {
      var penanda = v.getUint16(p), panjang = v.getUint16(p + 2);
      if (penanda === 0xFFE1 && v.getUint32(p + 4) === 0x45786966) {
        var t = p + 10, le = v.getUint16(t) === 0x4949;
        var u16 = function (o) { return v.getUint16(t + o, le); }, u32 = function (o) { return v.getUint32(t + o, le); };
        var cariTag = function (ifd, tag) { var n = u16(ifd); for (var i = 0; i < n; i++) { var e = ifd + 2 + i * 12; if (u16(e) === tag) return e; } return -1; };
        var eGps = cariTag(u32(4), 0x8825); if (eGps < 0) return null;
        var e = cariTag(u32(eGps + 8), 0x1F); if (e < 0) return null;
        var o = u32(e + 8), b = u32(o + 4);
        return b ? Math.round(u32(o) / b) : null;
      }
      if ((penanda & 0xFF00) !== 0xFF00) return null;
      p += 2 + panjang;
    }
  } catch (err) { /* abaikan */ }
  return null;
}
function muatLeafletHp() {
  if (window.L && window.L.map) return Promise.resolve(window.L);
  if (S._janjiLeaflet) return S._janjiLeaflet;
  S._janjiLeaflet = new Promise(function (ok, gagal) {
    var css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css'; document.head.appendChild(css);
    var js = document.createElement('script'); js.src = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js';
    js.onload = function () { window.L ? ok(window.L) : gagal(new Error('Peta tidak termuat.')); };
    js.onerror = function () { S._janjiLeaflet = null; js.remove(); gagal(new Error('Peta butuh internet. Coba lagi saat ada sinyal, atau pakai Lokasi saya.')); };
    document.head.appendChild(js);
  });
  return S._janjiLeaflet;
}
function toast(teks) {
  var t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = teks; t.hidden = false;
  clearTimeout(waktuToast); waktuToast = setTimeout(function () { t.hidden = true; }, 3200);
}
function htmlPesan() {
  if (!S.pesan) return '';
  return '<div class="pesan pesan-' + S.pesan.jenis + '" role="' + (S.pesan.jenis === 'galat' ? 'alert' : 'status') + '">' + esc(S.pesan.teks) + '</div>';
}
function bisaSimpanSandi() { return !!(window.PasswordCredential && navigator.credentials && navigator.credentials.store); }
async function panggil(aksi, muatan) {
  var r;
  try {
    r = await fetch(S.api, {
      method: 'POST', redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // tanpa preflight CORS
      body: JSON.stringify({ action: aksi, payload: muatan || {} })
    });
  } catch (e) { throw galat('Tidak ada koneksi ke server.', 'JARINGAN'); }
  if (!r.ok) throw galat('Server tidak menjawab (HTTP ' + r.status + ').', 'JARINGAN');
  var teks = await r.text();
  try { return JSON.parse(teks); } catch (e) {
    throw galat('Jawaban server tidak dikenali. Periksa alamat Web App (berakhiran /exec, akses "Anyone").', 'SERVER');
  }
}
var DB = (function () {
  var janji = null;
  function buka() {
    if (!janji) janji = new Promise(function (ok, gagal) {
      var r = indexedDB.open('motaha-pbpd', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('antrean', { keyPath: 'idAntre' }); r.result.createObjectStore('kv'); };
      r.onsuccess = function () { ok(r.result); };
      r.onerror = function () { gagal(r.error); };
    });
    return janji;
  }
  function tx(nama, mode, kerja) {
    return buka().then(function (db) {
      return new Promise(function (ok, gagal) {
        var t = db.transaction(nama, mode), q = kerja(t.objectStore(nama)), hasil;
        if (q) q.onsuccess = function () { hasil = q.result; };
        t.oncomplete = function () { ok(hasil); };
        t.onerror = t.onabort = function () { gagal(t.error || new Error('Penyimpanan HP gagal.')); };
      });
    });
  }
  return {
    semua: function () { return tx('antrean', 'readonly', function (s) { return s.getAll(); }); },
    simpan: function (x) { return tx('antrean', 'readwrite', function (s) { return s.put(x); }); },
    hapus: function (id) { return tx('antrean', 'readwrite', function (s) { return s.delete(id); }); },
    ambil: function (k) { return tx('kv', 'readonly', function (s) { return s.get(k); }); },
    taruh: function (k, v) { return tx('kv', 'readwrite', function (s) { return s.put(v, k); }); }
  };
})();
var NAMA_BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
var IKON_MATA = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
var waktuToast = null;

if (typeof window !== 'undefined' && typeof document !== 'undefined') mulai();
