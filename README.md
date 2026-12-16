# 🚀 9Router Mod - AI Gateway & Router dengan Patch Lokal

<p align="center">
  <img src="https://img.shields.io/badge/Node.js-%3E%3D20.18.1-339933?style=for-the-badge&logo=node.js&logoColor=white" alt="Node">
  <img src="https://img.shields.io/badge/Next.js-16-black?style=for-the-badge&logo=next.js&logoColor=white" alt="Next.js">
  <img src="https://img.shields.io/badge/Platform-Termux%20%7C%20Android%20%7C%20Linux-3fb950?style=for-the-badge" alt="Platform">
  <img src="https://img.shields.io/badge/Lisensi-MIT-8b949e?style=for-the-badge" alt="License">
</p>

Build sumber **9router v0.6.3** ([decolua/9router](https://github.com/decolua/9router)) yang dipakai sehari-hari di Termux/Android, dengan beberapa patch lokal: menu **System Prompt** sendiri berisi preset prompt multi-model yang bisa dipanggil lewat nama model custom `sp/<alias>`, perbaikan layout header di mobile, dan tombol **Test/Copy** pada tiap preset.

Semua data (database SQLite, kredensial provider, API key) disimpan di `~/.9router` dan **tidak** masuk ke repo ini.

---

## 🌟 Fitur Utama

- 🧠 **Prompt preset multi-model** - satu preset mengikat beberapa model sekaligus; panggil dengan `sp/<alias>` dan preset memilih model sesuai strategi.
- 🔁 **Strategi per preset** - `fallback` (coba model berikutnya kalau gagal) atau `round-robin` (bergiliran), bisa diubah kapan saja langsung dari baris preset.
- 🏷️ **Nama model custom** - alias tampil di pemilih model sebagai `sp/<alias>`, jadi preset terasa seperti model tersendiri.
- 🎛️ **Toggle on/off per preset** - nonaktifkan preset tanpa menghapus konfigurasinya.
- 🔬 **Test & Copy** - uji alias lewat jalur chat asli (`/api/models/test`) dan salin `sp/<alias>` sekali klik.
- 📥 **Import JSON/TXT** - preset bisa diimpor dari file.
- 📱 **Perbaikan mobile** - header dashboard membungkus (`flex-wrap`) sehingga tidak bergeser/tertenggelam ke kanan di layar sempit.

---

## 🧩 Apa yang Berubah

Basis: upstream `44e0aa4f` (v0.6.3). Total **9 file diubah** (+257 / -236 baris) dan **2 file baru**.

| Area | File | Perubahan |
|---|---|---|
| Menu System Prompt | `src/app/(dashboard)/dashboard/system-prompt/*` (baru), `Sidebar.js`, `Header.js` | Halaman & menu sendiri, dipisah dari Token Saver |
| Rename menu | `token-saver/TokenSaverClient.js`, `Sidebar.js`, `Header.js` | "Token Saver" → **Skills**; katalog skill lama → "Agent Skills" |
| Routing alias | `src/sse/handlers/chat.js` | `sp/<alias>` (atau alias polos) di-resolve sebelum combo/bypass; 1 model → langsung, >1 model → engine combo dengan strategi preset; alias kosong → 400, alias nonaktif → 400 |
| Pengecualian prompt | `src/sse/handlers/chat.js` | Model yang di-bind preset tetap dapat prompt-nya; preset aktif menang bila beberapa preset memakai model yang sama |
| Validasi API | `src/app/api/settings/route.js` | Validasi `models[]`, `strategy`, `enabled`, alias unik (setelah `sp/` dibuang), alias wajib punya model; normalisasi saat simpan |
| Normalisasi DB | `src/lib/db/repos/settingsRepo.js` | Preset lama (`model` tunggal) dibaca sebagai `models[]`, default `strategy`/`alias`/`enabled` |
| Pemilih model | `src/shared/components/ModelSelectModal.js` | Alias preset muncul sebagai model `sp/<alias>` + pencariannya |
| UI preset | `SystemPromptClient.js` (baru) | Daftar preset ala Combo: baris bisa minimize, toggle, edit inline (model dulu lalu strategi), Test/Copy, import |
| Provider compatible | `providers/components/AddCompatibleModal.js`, `providers/page.js` | API key yang dipakai "Check" langsung disimpan sebagai koneksi pertama saat Create |
| Mobile header | `Header.js` | Layout header membungkus di layar sempit |

---

## 🏗️ Arsitektur Singkat

```
[CLI / App / SDK] ──► http://localhost:20128/v1
                          │
                          ▼
                   ┌─────────────┐
                   │   9router   │──► provider/connection (OpenAI, Anthropic,
                   │             │      DeepSeek Web, Qwen Web, ...)
                   │  preset     │──► sp/<alias> ──► [model A, model B]
                   │             │                   (fallback / round-robin)
                   └─────────────┘
                          ▲
                          │
                  :20128/dashboard
```

---

## 🚀 Instalasi

Prasyarat: **Node.js >= 20.18.1**, npm, dan Termux/Linux/Android (di HP ini: Termux).

```bash
git clone https://github.com/Cxslin/9router-mod.git
cd 9router-mod

npm install

# Build produksi - di HP butuh heap ekstra
NODE_OPTIONS="--max-old-space-size=3072" npm run build

cd .next/standalone
PORT=20128 NODE_ENV=production node custom-server.js
```

Buka `http://localhost:20128`. Password awal login dashboard: `123456` (bisa diganti dengan env `INITIAL_PASSWORD` saat pertama kali dijalankan).

Mode development:

```bash
npm run dev        # http://localhost:20127
```

---

## 📖 Penggunaan

### 1. Tambah provider

Buka dashboard → **Providers** → tambah koneksi (API key, OAuth, atau cookie untuk provider web seperti DeepSeek Web / Qwen Web).

### 2. Buat API key 9router

Menu **Endpoint** → buat API key. Arahkan tool/klien ke:

```
Base URL : http://localhost:20128/v1
API Key  : <api key 9router>
Model    : <nama model, combo, atau sp/<alias>>
```

### 3. Buat prompt preset

1. Buka menu **System Prompt**.
2. Klik **New preset**, beri nama.
3. Klik **Add model** dan pilih satu atau beberapa model (ini sekaligus "Apply to"-nya - scope model per preset, bukan global).
4. Pilih **Strategy** (muncul setelah ada model): `Fallback` atau `Round Robin`.
5. Isi **Custom model name** (opsional) - misal `deepseek-v4.1-flash-uncensored`.
6. Isi **System prompt** dan contoh pesan **Pairs** jika perlu.
7. Simpan. Preset bisa dinyalakan/dimatikan lewat toggle, diuji lewat ikon 🔬, dan aliasnya disalin lewat ikon 📋.

### 4. Panggil preset

```bash
curl http://localhost:20128/v1/chat/completions \
  -H "Authorization: Bearer <api key>" \
  -H "Content-Type: application/json" \
  -d '{"model":"sp/deepseek-v4.1-flash-uncensored","messages":[{"role":"user","content":"halo"}]}'
```

Alias polos (`deepseek-v4.1-flash-uncensored`) juga diterima; `sp/` hanya namespace-nya.

---

## 🔄 Update dari Upstream

```bash
cd 9router-mod
git fetch origin
git rebase origin/main
# konflik? perbaiki, lalu: git add <file> && git rebase --continue
npm install                  # kalau package.json berubah
NODE_OPTIONS="--max-old-space-size=3072" npm run build
```

Patch lokal ada di atas upstream, jadi selalu commit/simpan pekerjaan dulu sebelum rebase (`git stash` atau commit).

---

## ⚠️ Catatan

- Data runtime (`~/.9router`: SQLite, kredensial, API key, log) tidak ikut repo.
- Folder `.github/workflows` tidak disertakan di repo ini (upstream punya CI docker/gitbook/tray yang tidak dibutuhkan untuk build Termux).
- Ini bukan fork resmi 9router; nama dan logo milik penulis aslinya.

---

## 🙏 Kredit & Lisensi

- Upstream: [decolua/9router](https://github.com/decolua/9router) - MIT.
- Patch lokal: [Cxslin](https://github.com/Cxslin).

Dirilis di bawah [MIT License](./LICENSE).
