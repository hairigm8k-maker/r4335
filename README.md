# R4335.my

## Skydiving MY

Main di [r4335.my/skydivingMY](https://r4335.my/skydivingMY) atau jalankan `npm run dev` dan buka [versi tempatan](http://127.0.0.1:5173/skydivingMY). Game ini menggunakan Three.js dan memerlukan WebGL 2.

Tekan **Terjun**. Gunakan WASD, kekunci anak panah atau seret di sebelah kiri skrin untuk menuju ke gelang. Seret di kanan untuk melihat sekeliling. Ketik dua kali untuk menetapkan semula kamera. Tekan **C** untuk bertukar antara kamera helmet dengan kamera belakang.

Di bawah 600 m, tekan **Space** atau **Buka payung**. Kanopi mengambil masa 1.8 saat untuk mengembang. Halakan penerjun ke tengah sasaran dan tahan **Shift** atau **Tahan brek** semasa menghampiri tanah. **P** menjeda permainan. Skor dan pilihan grafik disimpan dalam pelayar.

Ikon gear membuka pilihan grafik dan bacaan prestasi. Ikon kamera menjeda terjunan untuk foto tanpa HUD. Pilih 8K, 4K atau HD dan tekan **Simpan foto**. Dimensi foto mengikut orientasi skrin. Mod Native 8K memerlukan ujian beban GPU yang berasingan. Lihat [catatan grafik](docs/skydiving.md) untuk sumber aset dan keputusan ujian.

## R4335 Forms

Buka [R4335 Forms](https://r4335.my/forms/) dan log masuk dengan akaun Google untuk mencipta atau mengurus borang. Penerima boleh menjawab melalui pautan tanpa log masuk. Halaman utama kekal berasingan.

1. Pilih **New form** atau sunting contoh **Event registration** dalam **Build**. Susun medan dengan menyeret atau menggunakan anak panah. Tekan **Save draft** untuk menyimpan draf peribadi dalam akaun Google yang sedang digunakan.
2. Dalam **Connect**, pilih destinasi, isi butiran dan tekan **Save connection**. Jika borang masih baharu, draf peribadi akan dicipta. Untuk borang yang telah diterbitkan, sambungan berkuat kuasa bagi respons seterusnya tanpa menerbitkan suntingan medan. Gunakan **Manage** untuk menggantikan sambungan atau **Disconnect** untuk memutuskannya.
   - **Discord webhook** menerima URL yang disalin daripada **Server Settings → Integrations → Webhooks**. URL Discord yang dimasukkan dalam **Webhook** turut disimpan sebagai sambungan Discord. Hanya satu destinasi setiap jenis bagi setiap borang.
   - **Google Sheets** memerlukan pautan helaian serta URL Apps Script. Pasang skrip peribadi yang dijana dalam editor untuk membenarkan penulisan.
   - **Telegram** menggunakan token bot dan ID sembang. **Webhook** turut menerima URL HTTPS daripada Make, Zapier, n8n Cloud, Pipedream dan Webhook.site.
3. Tekan **Publish**, pilih nama pautan dan salin alamat. Pautan produksi menggunakan subdomain `forms.r4335.my` dan laluan unik. Pautan tempatan hanya untuk ujian tempatan.
4. Semak **Responses** untuk melihat jawapan dan status penghantaran, mengeksport CSV, menutup atau memadam borang. Status **Connected** bermaksud tetapan telah disimpan. Penghantaran sebenar berlaku selepas respons diterima dan disimpan. Kegagalan penghantaran tidak dicuba semula secara automatik.

Had semasa ialah 20 borang termasuk draf bagi setiap akaun, 24 medan dan 200 respons setiap borang. Memadam borang turut memadam respons dan sambungan dalam D1. Urus salinan yang telah dihantar ke pihak ketiga di platform berkenaan.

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

[Logo R4335.my](https://aaaaaaa.hairiamri.buzz/1798444607216-zdqnyl.png) disimpan sebagai `public/r4335.png`. SVG untuk [Apple](https://thesvg.org/icons/apple/mono.svg), [ikon GitHub](https://thesvg.org/icons/github/mono.svg) dan [tulisan GitHub](https://thesvg.org/icons/github/wordmark.svg) diperoleh daripada [theSVG](https://thesvg.org/). Logo Next.js dan Google disimpan sebagai `public/brands/nextjs.svg` dan `public/brands/google.svg`.
