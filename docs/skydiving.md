# Skydiving MY

Game web 3D baru di [r4335.my/skydivingMY](https://r4335.my/skydivingMY). Fail yang dibekalkan hanya mengandungi spesifikasi grafik. Tiada scene skydiving terdahulu untuk perbandingan sebelum dan selepas. Pecut KL telah dibuang. Pulau Seri ialah lokasi rekaan dan model terjunan ini direka untuk permainan arked.

## Permainan

- Halaman `skydivingMY/index.html` didaftarkan melalui `vite.config.ts`. Sumber dalam `src/skydiving/` menggunakan Three.js r188 dan WebGL 2.
- `flight.ts` mengira kedudukan, angin, geseran, skor dan perkembangan kanopi pada 120 langkah sesaat. Render membaca keadaan ini. Data rekod dan tetapan menggunakan kunci `skyMY.record.1` dan `skyMY.graphics.1` dalam localStorage.
- `main.ts`, `style.css` dan `sound.ts` mengurus input, HUD, jeda dan bunyi. Tekan **Terjun**, gunakan WASD atau seret di bahagian kiri, kemudian **Space** atau **Buka payung** di bawah 600 m. Tahan brek semasa menghampiri tanah. Setiap gelang memberi 250 mata, dengan bonus untuk jarak pendaratan dan kelajuan rendah.
- `models.ts` membina pesawat, sut, harness, helmet dan anggota bersendi. `terrain.ts` membina pulau, air, tumbuhan, bangunan dan sasaran. `view.ts` mengurus kamera, cahaya linear, exposure, bloom, oklusi setempat, penapisan pinggir dan tone mapping ACES. HUD kekal pada resolusi CSS.
- Buka ikon gear untuk menukar kualiti, masa, had paparan, skala render, had tekstur, peta bayang, bloom, FOV, gegaran atau motion blur. **Diagnostik** memaparkan resolusi sebenar, format tekstur, anggaran kos buffer dan masa bingkai. `quality.ts` bermula dengan Balanced pada Android dalam mod Auto. P95 melebihi 110% bajet selama 3 saat mencetuskan penurunan. Peningkatan memerlukan 10 saat di bawah 85% bajet dan ruang memori. Pertukaran ditahan ketika kanopi mengembang.
- Ikon kamera membekukan masa. Laras pandangan, pilih resolusi, kemudian tekan **Simpan foto**. `photo.ts` menulis PNG RGB tanpa HUD mengikut baris menggunakan CompressionStream. Jubin berkongsi frustum penuh, masa, lighting dan exposure dengan lebihan 12 piksel setiap tepi. Semua jubin dikira pada resolusi keluaran. Motion blur dimatikan untuk foto. Gunakan **Batal** untuk kembali ke pratonton.
- **Native 8K** hanya tersedia selepas semakan had tekstur, viewport, memori dan ujian beban landskap. Ia tidak disimpan sebagai pilihan kekal. Mod ini boleh kembali ke resolusi lebih rendah jika kadar bingkai merosot.

## Grafik semasa terjunan

- **Geometri prosedur** dalam `canopy.ts` membentuk 10 sel berongga. Lengkung yang sama menentukan permukaan atas, bawah, rusuk dan titik ikatan tali. Banjaran luar menggunakan empat skala hingar pada grid 112 dan 224 segmen. Kawasan gerakan pemain kekal rata.
- **Tekstur PBR** dalam `materials.ts` membina jubin untuk anyaman sut, nilon ripstop, cat dan lantai antiegelincir. Warna menggunakan sRGB. Normal dan peta ORM menggunakan data linear. Saluran merah menyimpan oklusi, hijau menyimpan kekasaran dan biru menyimpan sifat logam. Semua peta menggunakan mipmap.
- **Atmosfera** dalam `weather.ts` menganggar serakan tunggal Rayleigh dan Mie sepanjang arah pandangan. Ketinggian mengubah ketumpatan udara dan aerosol. Cakera matahari, lampu, pantulan persekitaran dan awan berkongsi arah cahaya.
- **Awan volumetrik** menggunakan ray marching melalui hingar 3D, penyerapan cahaya dan sampel bayang ke arah matahari. Bayang tanah mengikut kedudukan dan angin setiap kelompok. Awan jauh masih menggunakan sprite. Bayang awan di tanah ialah anggaran.
- **Zarah GPU** dalam `particles.ts` menggunakan satu set benih tetap. Vertex shader mengira kedudukan titisan mengikut masa dan angin. Debu hanya aktif selepas sentuhan di luar radius 15 m.
- **Motion blur** dalam `motion.ts` dan `view.ts` mengira gerakan kamera daripada kedalaman dan unjuran bingkai dahulu. Objek berdekatan, HUD dan foto kekal tajam. Kesan ini tidak mengira halaju setiap anggota badan. Pilihan lama dikekalkan. Bagi pengguna baharu, tetapan kurang gerakan sistem mematikan kesan ini secara lalai.

| Preset | Sampel maksimum awan utama | Kelompok 3D | Had zarah |
| --- | ---: | ---: | ---: |
| Performance | Sprite dan kabus | 0 | 80 |
| Balanced | 8 | 1 | 160 |
| High | 15 | 3 | 320 |
| Ultra | 24 | 3 | 512 |
| Foto | 32 | 3 | 512 |

## Aset

Sumber master disimpan dalam `assets/skydiving/`. Gantikan fail di bawah dengan sumber berlesen resolusi lebih tinggi dan jana semula WebP serta KTX2 dengan nama sama dalam `src/skydiving/`. Semua fail warna menggunakan sRGB. Peta data fabrik linear. KTX2 menggunakan UASTC dengan mipmap dan pilihan transkod mengikut GPU. WebP digunakan jika format mudah alih atau transkoder tidak tersedia.

| Aset | Sumber asal | Runtime WebP / KTX2 | Sasaran sumber |
| --- | --- | --- | --- |
| island.png | 1254 × 1254 | 1254 × 1254 / 1024 × 1024 | Jubin tanah hingga 8192 × 8192 |
| cloud.png | 2149 × 732 | 2149 × 732 / 2048 × 704 | Awan jauh hingga 8192 px |
| tree.png | 1254 × 1254 | 1254 × 1254 / 1024 × 1024 | Dedaun beresolusi tinggi |
| Sut, helmet, payung dan kabin | Geometri prosedur, empat set PBR 256², tampalan 512 × 152 | `models.ts`, `canopy.ts` dan `materials.ts` | Model artis dan bahan PBR sehingga 8192² |
| Sasaran dan persekitaran | Kanvas 1024², probe 128² setiap muka | `terrain.ts` dan `weather.ts` | Tekstur tanah 8K dan HDRI 8192 × 4096 |

Tekstur sumber masih di bawah 8K. Pulau dimuatkan sebagai satu kawasan dengan dua tahap perincian mesh, instancing dan peralihan jarak. Tiada penstriman jubin jauh. Bayang setempat menggunakan satu peta matahari berpusat pada penerjun.

## Ujian

| Status | Ujian | Keputusan |
| --- | --- | --- |
| Lulus | Binaan dan unit | `npm run build`, `npm test` (27 ujian) dan `wrangler deploy --dry-run`. Vite memberi amaran tentang saiz modul Three.js melebihi 500 kB. |
| Lulus | Geometri, PBR dan gerakan | `test/skydiving.test.mjs` menyemak sambungan sel dan tali, ruang warna, normal, saluran ORM, unjuran kamera dan pemulihan selepas pertukaran kamera. Ujian terdahulu menyemak gelang, skor, pembukaan, kegagalan dan perbandingan fizik 30/60 FPS. |
| Lulus | Kesan GPU | Perbandingan bingkai tetap dalam Edge semasa putaran kamera dengan dan tanpa blur. Semakan debu ketika menyentuh rumput, selepas kesan reda dan ketika mendarat di pad. |
| Lulus | Satu terjunan dalam Edge | Terjun, buka payung, mendarat, ulang, jeda semasa hilang fokus. Pendaratan 10 m dari pusat dalam ujian masa sebenar. |
| Lulus | Performance, Balanced, Ultra | Terjunan lengkap dengan masa bingkai terkawal dalam Edge. Tetapan pagi, tengah hari dan petang diperiksa dari pintu pesawat. Paparan telefon 390 × 844 diemulasikan. |
| Lulus | Kamera dan input | Papan kekunci, emulasi sentuhan, seretan kamera hampir satu pusingan, kamera helmet dan belakang, jeda, rekod dan tetapan selepas muat semula. |
| Lulus | Kehilangan WebGL | Paksa kehilangan dan pemulihan melalui WEBGL_lose_context. Sambung dari menu jeda. |
| Lulus | Foto dan pembatalan | Fail PNG sebenar 7680 × 4320 dan 4320 × 7680 dibuka semula. Perbezaan piksel di sempadan jubin dibandingkan dengan baris dan lajur empat piksel di sebelahnya. Pembatalan mengembalikan kawalan kamera. |
| Lulus | Perlindungan Native 8K (ujian versi asal) | Intel UHD Graphics melebihi had beban. Game memulihkan Balanced 1216 × 684. Native 8K tidak diaktifkan. |
| Lulus | Transkod KTX2 desktop (ujian versi asal) | Muat KTX2 melalui KTX2Loader, 12 mip awan, 2048 × 704 dikurangkan kepada mip 1024 px. Laluan biasa Edge menggunakan WebP. |
| Belum diuji | Android sebenar | Tiada peranti dibenarkan melalui ADB. Ujian haba 10 minit, memori puncak GPU, ASTC dan ETC2 pada telefon masih diperlukan. |
| Belum diuji | Native 8K berterusan dan atlas bayang 8192² | Perlukan GPU dengan sumber yang mencukupi. Tiada ukuran prestasi 8K berterusan. |

**Prestasi yang diukur** dalam Edge headless pada Windows, Intel UHD Graphics dan WebGL 2. Ujian Balanced pada viewport 960 × 540 menggunakan render 912 × 513, HDR dan bayang 2048². Terjunan asal dengan awan 2D dan blur dimatikan mencatat 59.5 FPS dan p95 16.9 ms. Ujian akhir dengan awan volumetrik dan blur dihidupkan mencatat 45.2 FPS dan p95 35 ms bagi 2,210 sela animasi. Penggunaan maksimum heap JavaScript yang diperhatikan ialah 40.2 MiB. Anggaran penimbal dan aset pada paparan diagnostik ialah 113 MiB.

Kedua-dua bacaan merangkumi tangkapan skrin automatik. Sela animasi dikira selepas pemanasan tiga saat, tanpa jeda dialog atau sela 500 ms ke atas. Kadar panggilan animasi boleh melebihi kadar bingkai yang dilukis. Bacaan ini belum mengesahkan 30 FPS stabil pada telefon. Dalam ujian pendek berasingan sekitar 1,060 m, bacaan GPU berkurang selepas bentuk asas awan disimpan dalam tekstur 3D 64³. Nilai ini bergantung pada beban sistem.

Untuk ujian peranti, buka halaman dalam Chrome Android. Catat model, GPU, preset, resolusi dan masa bingkai pada awal, minit kelima dan minit kesepuluh. Ulang dari kabin hingga pendaratan, tukar aplikasi, uji kedua-dua orientasi, ubah preset dan eksport foto. Semak memori melalui profiler peranti. Bandingkan siluet, tali dan sasaran ketika bergerak serta perubahan prestasi selepas panas.

### Enam bingkai rujukan

[Di pintu pesawat](skydiving/door.jpg) · [Terjunan](skydiving/jump.jpg) · [Dalam awan](skydiving/cloud.jpg) · [Kanopi mengembang](skydiving/deploy.jpg) · [Payung terbuka](skydiving/canopy.jpg) · [Menghampiri sasaran](skydiving/approach.jpg)

### Sumber penjanaan

Tiga tekstur master dihasilkan dengan alat ImageGen terbina dalam. Teks arahan asal disenaraikan untuk rujukan artis. Fon Anton diedarkan dengan lesen OFL dalam `public/anton-license.txt`.

**island.png**

> Use case: photorealistic-natural. Asset type: high-resolution square orthographic albedo map for a 3D game terrain. Create an ultra-detailed real satellite orthophotograph of a fictional tropical Malaysian archipelago seen STRAIGHT DOWN, perfectly vertical perspective, NO HORIZON. A large irregular green island fills the central 72% with a rugged complex coastline, sandy beaches, small turquoise coral shelves. A few smaller lush limestone islets offshore. The entire outer 5% rim on all four sides must be only deep blue ocean. In the exact middle of the image is a broad green grassy agricultural lowland valley with rice paddies, a winding river and a small Malaysian village with tiny houses and winding country roads. The centre point is grass. Surround the valley with rugged densely forested green mountain ridges, especially towards the upper right and left. Photorealistic detailed geography. Warm early daylight from upper right, moderate contrast, beautifully natural rich dark emerald greens, rich cyan teal seawater, dark ocean blue. Land and coral very distinct in color. 8 kilometres across. Sharp and clear satellite imagery from straight above. No clouds, no haze, no typography, labels, map pins, overlays, interface, people, aircraft or text. Full bleed 2048x2048 square.

**cloud.png**

> Use case: transparent-background cutout. Asset type: game asset, distant atmospheric element. A single wide airy cottony three-dimensional group of cumulus clouds illuminated by golden midmorning sunlight from upper right, viewed from an airplane slightly above the clouds. A natural organic cumulus formation of larger and smaller puffs with irregular, wispy, semi-transparent edges. White cream highlights, luminous soft billowing rounded cotton-like tops, shaded diffuse pale blue-grey bases. Real aerial photograph with ultra-realistic cloud details. Very wide landscape framing. Isolated on a fully TRANSPARENT background, the complete group floats on its own with empty transparent margin on all 4 sides. No other elements, no sky, no land, no airplane, no horizon, no text, no sun disk, no outline, no cast shadow, no frame.

**tree.png**

> Transparent cutout, game foliage asset for photorealistic tropical island. Exactly one entire mature lush Southeast Asian tropical rainforest tree, large broad umbrella crown of rich mid and deep green foliage with individual small tufts and uneven fluffy branching edges, detailed textured slim branching grey-brown trunk. Camera on a hill looking down slightly at the whole tree. Direct natural late morning sun high on the upper right, natural contrast and deep self shadowing. Ultra photoreal 4K outdoor botanical photograph. Tree from base of trunk to very top, centered, occupies the frame, square composition. Completely transparent background and no ground, no shadow on ground. Isolated vegetation cutout only. No sky, no extra trees, no props, no text, no outline.
