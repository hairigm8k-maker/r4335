# Skydiving MY

Game web 3D baru di [r4335.my/skydivingMY](https://r4335.my/skydivingMY). Fail yang dibekalkan hanya mengandungi spesifikasi grafik. Tiada scene skydiving terdahulu untuk perbandingan sebelum dan selepas. Pecut KL telah dibuang. Pulau Seri ialah lokasi rekaan dan model terjunan ini direka untuk permainan arked.

## Permainan

- Halaman `skydivingMY/index.html` didaftarkan melalui `vite.config.ts`. Sumber dalam `src/skydiving/` menggunakan Three.js r188 dan WebGL 2.
- `flight.ts` mengira kedudukan, angin, geseran, skor dan perkembangan kanopi pada 120 langkah sesaat. Render membaca keadaan ini. Data rekod dan tetapan menggunakan kunci `skyMY.record.1` dan `skyMY.graphics.1` dalam localStorage.
- `main.ts`, `style.css` dan `sound.ts` mengurus input, HUD, jeda dan bunyi. Tekan **Terjun**, gunakan WASD atau seret di bahagian kiri, kemudian **Space** atau **Buka payung** di bawah 600 m. Tahan brek semasa menghampiri tanah. Setiap gelang memberi 250 mata, dengan bonus untuk jarak pendaratan dan kelajuan rendah.
- `models.ts` membina pesawat, sut, harness, helmet, anggota bersendi dan kanopi bersel. `weather.ts` mengawal kedudukan matahari, probe persekitaran, angin, awan, kabus serta bayang. `terrain.ts` membina pulau, air, tumbuhan, bangunan, debu dan sasaran. `view.ts` mengurus kamera, cahaya linear, exposure, bloom, oklusi setempat, penapisan pinggir dan tone mapping ACES. HUD kekal pada resolusi CSS.
- Buka ikon gear untuk menukar kualiti, masa, had paparan, skala render, had tekstur, peta bayang, bloom, FOV, gegaran atau motion blur. **Diagnostik** memaparkan resolusi sebenar, format tekstur, anggaran kos buffer dan masa bingkai. `quality.ts` bermula dengan Balanced pada Android dalam mod Auto. P95 melebihi 110% bajet selama 3 saat mencetuskan penurunan. Peningkatan memerlukan 10 saat di bawah 85% bajet dan ruang memori. Pertukaran ditahan ketika kanopi mengembang.
- Ikon kamera membekukan masa. Laras pandangan, pilih resolusi, kemudian tekan **Simpan foto**. `photo.ts` menulis PNG RGB tanpa HUD mengikut baris menggunakan CompressionStream. Jubin berkongsi frustum penuh, masa, lighting dan exposure dengan lebihan 12 piksel setiap tepi. Semua jubin dikira pada resolusi keluaran. Motion blur dimatikan untuk foto. Gunakan **Batal** untuk kembali ke pratonton.
- **Native 8K** hanya tersedia selepas semakan had tekstur, viewport, memori dan ujian beban landskap. Ia tidak disimpan sebagai pilihan kekal. Mod ini boleh kembali ke resolusi lebih rendah jika kadar bingkai merosot.

## Aset

Sumber master disimpan dalam `assets/skydiving/`. Gantikan fail di bawah dengan sumber berlesen resolusi lebih tinggi dan jana semula WebP serta KTX2 dengan nama sama dalam `src/skydiving/`. Semua fail warna menggunakan sRGB. Peta data fabrik linear. KTX2 menggunakan UASTC dengan mipmap dan pilihan transkod mengikut GPU. WebP digunakan jika format mudah alih atau transkoder tidak tersedia.

| Aset | Sumber asal | Runtime WebP / KTX2 | Sasaran sumber |
| --- | --- | --- | --- |
| island.png | 1254 × 1254 | 1254 × 1254 / 1024 × 1024 | Jubin tanah hingga 8192 × 8192 |
| cloud.png | 2149 × 732 | 2149 × 732 / 2048 × 704 | Awan jauh hingga 8192 px |
| tree.png | 1254 × 1254 | 1254 × 1254 / 1024 × 1024 | Dedaun beresolusi tinggi |
| Sut, visor, payung dan kabin | Geometri prosedur, anyaman 128², tampalan 512 × 152 | `models.ts` | Model artis dan bahan PBR sehingga 8192² |
| Sasaran dan persekitaran | Kanvas 1024², probe 128² setiap muka | `terrain.ts` dan `weather.ts` | Tekstur tanah 8K dan HDRI 8192 × 4096 |

Tiada dakwaan sumber asli 8K. Peta ini dimuatkan sebagai satu kawasan dengan dua tahap perincian mesh, instancing dan peralihan jarak. Tiada penstriman jubin jauh. Bayang setempat menggunakan satu peta matahari berpusat pada penerjun. Awan jauh menggunakan sprite dan bayang anggaran. High dan Ultra menggunakan ray marching pada isipadu awan tempatan. Awan, tumbuhan, permukaan, kain dan kanopi menggunakan penghampiran yang lebih ringan daripada simulasi sinematik penuh.

## Ujian

| Status | Ujian | Keputusan |
| --- | --- | --- |
| Lulus | Binaan dan unit | `npm run build`, `npm test` (24 ujian) dan `wrangler deploy --dry-run`. Ujian automatik di `test/skydiving.test.mjs` meliputi gelang, skor, pembukaan, kegagalan dan perbandingan 30/60 FPS. |
| Lulus | Satu terjunan dalam Edge | Terjun, buka payung, mendarat, ulang, jeda semasa hilang fokus. Pendaratan 10 m dari pusat dalam ujian masa sebenar. |
| Lulus | Performance, Balanced, Ultra | Terjunan lengkap dengan masa bingkai terkawal dalam Edge. Tetapan pagi, tengah hari dan petang diperiksa dari pintu pesawat. Paparan telefon 390 × 844 diemulasikan. |
| Lulus | Kamera dan input | Papan kekunci, emulasi sentuhan, seretan kamera hampir satu pusingan, kamera helmet dan belakang, jeda, rekod dan tetapan selepas muat semula. |
| Lulus | Kehilangan WebGL | Paksa kehilangan dan pemulihan melalui WEBGL_lose_context. Sambung dari menu jeda. |
| Lulus | Foto dan pembatalan | Fail PNG sebenar 7680 × 4320 dan 4320 × 7680 dibuka semula. Semakan visual sampel pada skala 100%. Pembatalan mengembalikan kawalan kamera. |
| Lulus | Perlindungan Native 8K | Intel UHD Graphics melebihi had beban. Game memulihkan Balanced 1216 × 684. Native 8K tidak diaktifkan. |
| Lulus | Transkod KTX2 desktop | Muat KTX2 melalui KTX2Loader, 12 mip awan, 2048 × 704 dikurangkan kepada mip 1024 px. Laluan biasa Edge menggunakan WebP. |
| Belum diuji | Android sebenar | Tiada peranti dibenarkan melalui ADB. Ujian haba 10 minit, memori puncak GPU, ASTC dan ETC2 pada telefon masih diperlukan. |
| Belum diuji | Native 8K berterusan dan atlas bayang 8192² | Perlukan GPU dengan sumber yang mencukupi. Tiada ukuran prestasi 8K berterusan. |

**Prestasi yang diukur** pada Windows, Edge headless, Intel UHD Graphics, WebGL 2. Satu terjunan masa sebenar preset Balanced, viewport 960 × 540, render 912 × 513, HDR, peta bayang 2048². Sampel 1549 sela animasi semasa bermain selepas pemanasan, tanpa jeda dialog atau sela 500 ms ke atas. Purata 32.2 FPS dengan p95 66.7 ms. Ini kadar callback animasi yang diukur semasa sesi automasi termasuk tangkapan skrin. Ia tidak menjamin 30 FPS stabil. Pada satu sampel diagnostik, CPU 6.4 ms dan GPU 10.4 ms. Anggaran peruntukan 113 MiB berdasarkan penimbal serta aset. Prestasi telefon tidak boleh disimpulkan daripada bacaan desktop.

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
