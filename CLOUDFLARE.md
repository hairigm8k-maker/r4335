# Cara terbitkan R4335.my di Cloudflare

**Cadangan untuk projek ini ialah Workers Static Assets.** Cloudflare mengesyorkan [Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/) untuk projek baharu yang disambung ke Git. Fail [wrangler.jsonc](wrangler.jsonc) sudah menetapkan nama `r4335` dan folder `dist`.

Pilih **A** atau **B**, uji alamat sementara, kemudian sambungkan domain dalam bahagian **C**. Jika mahu mencuba kedua-duanya, gunakan alamat sementara masing-masing. Sambungkan `r4335.my` kepada satu projek sahaja.

| Tetapan | A · Workers | B · Pages |
| --- | --- | --- |
| GitHub | `hairigm8k-maker/r4335` | `hairigm8k-maker/r4335` |
| Production branch | `main` | `main` |
| Nama projek | `r4335` | `r4335` jika tersedia |
| Root directory | Biarkan lalai | Biarkan lalai |
| Build command | `npm run build` | `npm run build` |
| Deploy command | `npx wrangler deploy` | Tiada |
| Build output directory | Sudah ditetapkan dalam Wrangler | `dist` |

Halaman utama menggunakan `POST /api/notify` melalui Resend untuk menghantar pendaftaran e-mel ke `hq@r4335.my`. Tetapkan rahsia `RESEND_API_KEY` menggunakan `npx wrangler secret put RESEND_API_KEY` (dan pastikan domain `r4335.my` disahkan dalam Resend, atau tetapkan `NOTIFY_FROM` jika menggunakan alamat penghantar lain). Untuk pembangunan tempatan, masukkan `RESEND_API_KEY=...` dalam `.dev.vars`. Untuk pembina borang dan integrasi, gunakan kaedah A dan ikuti [persediaan Forms](#r4335-forms). Fail `.node-version` memilih Node.js 24. Gunakan akaun Cloudflare yang sama untuk projek dan domain.

Setiap pendaftaran **Notify me** menghantar notifikasi berasingan ke `hq@r4335.my` dan alamat pemilik, serta ucapan terima kasih kepada pendaftar. Untuk menetapkan atau membetulkan alamat pemilik, gunakan `npx wrangler secret put NOTIFY_BCC`. Nama rahsia lama dikekalkan. Setiap mesej kini mempunyai satu penerima dan status penghantaran sendiri di Resend. Tanpa rahsia ini, hanya HQ dan pendaftar menerima mesej. Jangan simpan alamat pemilik dalam Git.

Untuk menukar e-mel terima kasih di produksi, buka [Templates di Resend](https://resend.com/templates), sunting `r4335-launch-welcome` dan terbitkan perubahan. Tetapan Worker `NOTIFY_TEMPLATE` merujuk kepada alias templat ini. Pastikan templat kekal diterbitkan semasa tetapan itu aktif. Tanpa `NOTIFY_TEMPLATE`, Worker menggunakan versi HTML dan teks biasa dalam `worker/notify-email.ts`. Logo dan grafik dimuatkan melalui HTTPS dari laman utama. Resend menggunakan kunci idempotensi untuk mengelakkan penghantaran berganda bagi permintaan yang sama dalam tempoh 24 jam.

## A. Cloudflare Workers

1. Log masuk ke [Cloudflare](https://dash.cloudflare.com/). Buka **Workers & Pages** → **Create application** → **GitHub**.
2. Jika diminta, benarkan Cloudflare mengakses repo `hairigm8k-maker/r4335`. Pilih repo itu.
3. Isi tetapan lajur **A**. Nama Worker mesti sepadan dengan `r4335` dalam Wrangler. Jika diminta memilih subdomain `workers.dev` untuk akaun, ikut arahan dalam papan pemuka.
4. Klik **Save and Deploy**. Setelah berjaya, buka pautan `workers.dev` yang diberikan. Semak logo tandatangan, model 3D dan empat jenama.
5. Teruskan ke **C**. Rujuk [tetapan binaan Workers](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/) jika proses binaan gagal.

## B. Cloudflare Pages

1. Buka **Workers & Pages** → **Create application**. Cari pautan **Get started** atau **Continue to Pages** di bahagian bawah.
2. Pilih **Import an existing Git repository** → **GitHub**. Benarkan akses kepada `hairigm8k-maker/r4335`, pilih repo itu dan klik **Begin setup**.
3. Pilih **None** untuk **Framework preset** dan gunakan tetapan lajur **B**. Folder yang diterbitkan ialah `dist`.
4. Klik **Save and Deploy**. Buka pautan `pages.dev` yang diberikan dan periksa halaman.

Gunakan [integrasi Git Pages](https://developers.cloudflare.com/pages/get-started/git-integration/) untuk penerbitan automatik. Projek yang dimulakan dengan [Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/) memerlukan projek baharu untuk beralih ke integrasi Git.

## C. Sambungkan domain r4335.my

### 1. Aktifkan domain dalam Cloudflare

Jika `r4335.my` sudah berstatus **Active** dalam akaun Cloudflare yang sama, teruskan ke langkah 2.

1. Dalam [papan pemuka Cloudflare](https://dash.cloudflare.com/), pergi ke **Domains** → **Onboard a domain**. Masukkan `r4335.my`, pilih imbasan DNS dan pelan yang sesuai.
2. Bandingkan rekod DNS yang ditemui dengan rekod di tempat asal. Pastikan rekod e-mel seperti **MX** dan **TXT** serta subdomain yang digunakan kekal lengkap.
3. Salin **dua nameserver** yang Cloudflare berikan untuk domain ini. Jika DNSSEC aktif di penyedia lama, matikan di pendaftar dahulu mengikut [panduan pertukaran nameserver Cloudflare](https://developers.cloudflare.com/dns/zone-setups/full-setup/setup/).
4. Log masuk ke laman tempat anda membeli domain. Cari **Nameservers** atau **Change nameservers**, gantikan nameserver lama dengan dua nilai tadi dan simpan. Gunakan ruang nameserver di pendaftar domain.
5. Semak status di Cloudflare sehingga **Active**. Jika anda mematikan DNSSEC tadi, aktifkan semula melalui Cloudflare dan ikut arahan untuk rekod DS di pendaftar.

### 2. Tambah domain pada projek pilihan

| Projek | Langkah dalam Workers & Pages |
| --- | --- |
| [Workers](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/) | Pilih Worker **r4335** → **Settings** → **Domains & Routes** → **Add** → **Custom Domain**. Masukkan `r4335.my` dan klik **Add Custom Domain**. |
| [Pages](https://developers.cloudflare.com/pages/configuration/custom-domains/) | Pilih projek Pages → **Custom domains** → **Set up a custom domain**. Masukkan `r4335.my`, tekan **Continue** dan sahkan rekod DNS yang dicadangkan. |

Cloudflare akan mengurus rekod untuk domain yang disambungkan melalui papan pemuka. Jika ada konflik dengan rekod laman parkir, semak dahulu kegunaan rekod itu. Kekalkan rekod perkhidmatan lain.

Dalam konfigurasi semasa, Worker `r4335` menggunakan **Custom Domain** untuk `r4335.my` dan [Worker Route](https://developers.cloudflare.com/workers/configuration/routing/routes/) `www.r4335.my/*` untuk rekod DNS `www` yang sudah berstatus **Proxied**. Kedua-dua tetapan ini diurus di Cloudflare. Untuk memulihkan laluan `www`, pilih Worker **r4335** → **Settings** → **Domains & Routes** → **Add** → **Route**, pilih zon `r4335.my` dan masukkan `www.r4335.my/*`.

### 3. Uji dan kemas kini

- Buka [r4335.my](https://r4335.my/) dan [www.r4335.my](https://www.r4335.my/) di telefon dan komputer. Kedua-duanya memaparkan halaman yang sama.
- Alamat utama untuk carian ialah `https://r4335.my/`. Pastikan URL kanonik dalam `index.html` sepadan dengan [peta laman](https://r4335.my/sitemap.xml) yang dirujuk oleh [robots.txt](https://r4335.my/robots.txt).
- Jika alamat sementara berfungsi tetapi domain gagal, semak status **Active**, nameserver di pendaftar dan domain pada projek. Di PowerShell, gunakan `Resolve-DnsName r4335.my -Type NS` untuk membandingkan hasil dengan dua nameserver yang ditetapkan.
- Jika DNS terus memulangkan `SERVFAIL`, semak delegasi nameserver dan rekod DS lama bersama pendaftar domain.
- Selepas sambungan Git aktif, setiap push ke `main` akan mencetuskan binaan baharu. Semak **Deployments** untuk melihat hasilnya.

## Ujian lokal tanpa menerbitkan laman

Selepas `npm ci`, jalankan `npm run check:worker` untuk membina laman dan menyemak konfigurasi Workers secara simulasi. Untuk melihat hasil di pelayar, pilih `npx wrangler dev --local` bagi Workers atau `npx wrangler pages dev dist` bagi Pages. Tekan **Ctrl+C** untuk berhenti.

## R4335 Forms

Forms menggunakan Worker dalam `worker/index.ts`. Hosting fail statik sahaja memaparkan halaman utama tetapi tidak menyediakan API borang. Fail migrasi D1 berada dalam `migrations/`.

- Buat klien OAuth jenis **Web application** dalam [Google Auth Platform](https://console.cloud.google.com/auth/clients). Dalam **Authorized JavaScript origins** masukkan `https://r4335.my` tanpa laluan. Untuk pembangunan, tambah `http://localhost` dan `http://localhost:5173` pada klien pembangunan. Ikuti [panduan Google](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid) dan semak tetapan pengguna yang dibenarkan.
- Tetapkan ID klien produksi melalui `npx wrangler secret put GOOGLE_CLIENT_ID`. ID ini dihantar kepada pelayar untuk butang Google. Jangan masukkan Client Secret. Untuk pembangunan, masukkan `GOOGLE_CLIENT_ID=ID_KLIEN_WEB` dalam `.dev.vars` dan mulakan semula Vite. Tanpa ID, log masuk pencipta tidak tersedia.
- `npm run dev` menyediakan D1 tempatan, kemudian menjalankan Vite. Kunci pembangunan dihasilkan dalam folder `.wrangler` yang diabaikan Git. Jalankan `npm run db:local` sebelum menggunakan `npm run preview` kali pertama.
- Projek ini telah dipautkan kepada D1 `r4335-forms` melalui binding `DB`. Jalankan `npx wrangler d1 migrations apply r4335-forms --remote` untuk migrasi baharu sebelum penerbitan yang memerlukannya.
- Kunci `FORMS_KEY` disimpan sebagai rahsia Worker. Pada pemasangan baharu, tetapkan nilai rawak 32 bait yang dikodkan dalam Base64 melalui `npx wrangler secret put FORMS_KEY`. Jangan gantikan kunci aktif tanpa membuat migrasi data sambungan yang disulitkan. Jangan masukkan token sebenar dalam Git.
- `forms.r4335.my` ialah Custom Domain Worker yang sama. Pautan utama berbentuk `https://forms.r4335.my/nama-borang`. Untuk alias khusus bagi borang yang telah diterbitkan, pemilik zon boleh menambah Custom Domain `f-nama-borang.r4335.my` pada Worker ini. Alias itu menghala ke pautan utama. Tiada DNS wildcard atau peruntukan subdomain automatik setiap borang. Tanggalkan alias sebelum nama borang dilepaskan.
- Migrasi `0002_google_forms.sql` mengekalkan borang lama sebagai borang diterbitkan. Pemilik boleh mengaitkannya dengan akaun Google ketika log masuk menggunakan pelayar asal yang masih menyimpan kuki pemilik. Sesi tamat selepas tujuh hari. Gunakan menu akaun untuk log keluar lebih awal.
- Uji penerbitan dengan dua profil pelayar. Pastikan profil penerima hanya dapat mengisi borang, kemudian semak respons dalam profil pencipta dan padam borang ujian.
