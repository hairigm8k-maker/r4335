# R4335.my

## R4335 Forms

Buka [pembina borang](https://r4335.my/forms) atau `http://localhost:5173/forms` ketika menjalankan `npm run dev`. Halaman utama kekal berasingan. Prototaip ini menggunakan Preact, TypeScript, Cloudflare Workers dan D1. Gunakan data ujian sahaja.

1. Pilih **New form** atau sunting contoh **Event registration** dalam tab **Build**. Klik setiap medan untuk menukar label, jenis, pilihan dan status wajib. Seret untuk menyusun atau gunakan butang anak panah.
2. Dalam **Connect**, pilih destinasi tambahan jika perlu. Untuk Google Sheets, gunakan pautan helaian sendiri dan pasang skrip persendirian yang dijana dalam editor. Untuk Telegram, masukkan token bot dan ID sembang. Webhook menerima pautan HTTPS daripada Make, Zapier, n8n Cloud, Pipedream dan Webhook.site.
3. Klik **Publish**, pilih nama pautan dan salin alamat. Borang dalam talian berkongsi subdomain `forms.r4335.my` dan mempunyai laluan unik. Pautan pembangunan tempatan hanya untuk ujian tempatan.
4. Semak **Responses** untuk melihat jawapan, status penghantaran, mengeksport CSV atau menutup borang. Respons disimpan sebelum penghantaran ke destinasi lain. Penghantaran yang gagal tidak dicuba semula secara automatik.

**Had prototaip.** Satu draf disimpan dalam pelayar. Akses mengurus borang bergantung pada kuki pemilik dalam pelayar asal. Tiada pemulihan akaun jika kuki dibuang. Had semasa ialah 20 borang setiap pemilik, 24 medan dan 200 respons setiap borang. Memadam borang turut memadam respons dalam D1. Salinan yang telah dihantar ke pihak ketiga perlu diurus di platform berkenaan.

Jalankan `npm test` untuk ujian tanpa penghantaran ke perkhidmatan luar. Rujuk [persediaan Forms](CLOUDFLARE.md#r4335-forms) untuk hos dan pangkalan data.

## Halaman utama

Halaman “Coming soon” dalam bahasa Inggeris, dibina dengan TypeScript dan Vite mengikut [design.md](design.md). Semua imej disimpan dalam projek. Laman menghormati tetapan kurang gerakan pada peranti. Anda juga boleh membuka [versi tanpa animasi automatik](https://r4335.my/?motion=off).

**[Panduan hosting Cloudflare Workers dan Pages](CLOUDFLARE.md)** · [Paparan telefon](docs/mobile.png)

![Pratonton desktop R4335.my](docs/desktop.png)

## Model 3D

Seret model **Interlock** ke kiri atau kanan untuk memutarkannya. Anda juga boleh tekan **Tab** sehingga model mendapat fokus, kemudian gunakan kekunci anak panah kiri atau kanan.

Three.js memainkan animasi 25 saat dalam [R4335-Animated.glb](assets/R4335-Animated.glb) dengan pemetaan tona ACES Filmic. Pantulan menggunakan [Footprint Court 2K](https://github.com/donmccurdy/three-gltf-viewer/blob/main/src/environments.js) oleh Christian Bloch, HDR Labs ([CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)). Fail EXR disimpan tanpa perubahan. [Kredit aset](public/credits.txt).

Logo krom [R4335.MY](assets/R4335-MY.glb) terletak di bawah barisan jenama. Dalam animasi Flip, setiap aksara berputar 360° pada paksi mendatar, bermula dari R hingga Y. Kitaran ini berulang setiap 5.4 saat. Kedua-dua model menggunakan pemetaan tona ACES Filmic dan berkongsi satu persekitaran Footprint Court.

Semasa model dimuatkan, halaman memaparkan imej statik [Interlock](public/interlock.webp) dan [logo krom](public/wordmark.webp) daripada sudut kamera yang sama. Imej ini kekal jika WebGL 2 tidak tersedia atau fail 3D gagal dimuatkan.

## Jalankan di komputer

Gunakan Node.js 24 dan npm dari direktori utama projek.

```sh
npm ci
npm run dev
```

Buka alamat tempatan yang dipaparkan dalam terminal. Gunakan `npm run build` untuk menyemak TypeScript dan menghasilkan folder `dist`. Jalankan `npm run preview` untuk melihat hasil binaan.

## Hantar perubahan ke GitHub

Dari folder projek, jalankan `git status` untuk menyemak fail yang berubah. Contoh ini menghantar perubahan pada halaman dan gaya laman.

```sh
git add -- index.html src/style.css
git diff --cached --stat
git commit -m "Update the homepage"
git push origin main
```

Gantikan nama fail dan mesej commit mengikut perubahan anda. Cloudflare Workers akan membina dan menerbitkan laman selepas push ke `main`. Semak status **Workers Builds** pada commit di [GitHub](https://github.com/hairigm8k-maker/r4335/commits/main/).

## Fail utama

| Fail | Kandungan |
| --- | --- |
| [index.html](index.html) | Teks, pautan e-mel, logo dan susunan jenama |
| [src/main.ts](src/main.ts) | Kawalan animasi, pengulangan marquee dan tahun Malaysia |
| [src/hero.ts](src/hero.ts) | Paparan kedua-dua model, pencahayaan dan interaksi 3D |
| [src/wordmark.ts](src/wordmark.ts) | Kamera dan animasi setiap aksara dalam logo krom |
| [assets/](assets/) | Model GLB dan persekitaran EXR yang dibundel oleh Vite |
| [src/style.css](src/style.css) | Reka letak responsif, warna dan gerakan |
| [public/](public/) | Logo, render statik, ikon tab dan fail SVG |
| [wrangler.jsonc](wrangler.jsonc) | Tetapan Cloudflare Workers untuk fail statik dalam `dist` |

## Sumber logo

[Logo R4335.my](https://aaaaaaa.hairiamri.buzz/1798444607216-zdqnyl.png) disimpan sebagai `public/r4335.png`. SVG untuk [Apple](https://thesvg.org/icons/apple/mono.svg), [Samsung](https://thesvg.org/icons/samsung/mono.svg), [vivo](https://thesvg.org/icons/vivo/mono.svg), [ikon GitHub](https://thesvg.org/icons/github/mono.svg) dan [tulisan GitHub](https://thesvg.org/icons/github/wordmark.svg) diperoleh daripada [theSVG](https://thesvg.org/).
