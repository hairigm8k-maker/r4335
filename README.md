# R4335.my

Halaman “Coming soon” dalam bahasa Inggeris, dibina dengan TypeScript dan Vite mengikut [design.md](design.md). Semua imej disimpan dalam projek. Pilih **Pause motion** untuk menjeda animasi atau buka laman dengan `?motion=off`. Laman turut menghormati tetapan kurang gerakan pada peranti.

**[Panduan hosting Cloudflare Workers dan Pages](CLOUDFLARE.md)** · [Paparan telefon](docs/mobile.png)

![Pratonton desktop R4335.my](docs/desktop.png)

## Jalankan di komputer

Gunakan Node.js 24 dan npm dari direktori utama projek.

```sh
npm ci
npm run dev
```

Buka alamat tempatan yang dipaparkan dalam terminal. Gunakan `npm run build` untuk menyemak TypeScript dan menghasilkan folder `dist`. Jalankan `npm run preview` untuk melihat hasil binaan.

## Fail utama

| Fail | Kandungan |
| --- | --- |
| [index.html](index.html) | Teks, pautan GitHub, logo dan susunan jenama |
| [src/main.ts](src/main.ts) | Kawalan animasi, pengulangan marquee dan tahun Malaysia |
| [src/style.css](src/style.css) | Reka letak responsif, warna dan gerakan |
| [public/](public/) | Logo, ilustrasi, ikon tab dan fail SVG |
| [wrangler.jsonc](wrangler.jsonc) | Tetapan Cloudflare Workers untuk fail statik dalam `dist` |

## Sumber logo

[Logo R4335.my](https://aaaaaaa.hairiamri.buzz/1798444607216-zdqnyl.png) disimpan sebagai `public/r4335.png`. SVG untuk [Apple](https://thesvg.org/icons/apple/mono.svg), [Samsung](https://thesvg.org/icons/samsung/mono.svg), [vivo](https://thesvg.org/icons/vivo/mono.svg), [ikon GitHub](https://thesvg.org/icons/github/mono.svg) dan [tulisan GitHub](https://thesvg.org/icons/github/wordmark.svg) diperoleh daripada [theSVG](https://thesvg.org/).
