# Panduan Lengkap Deploy Smart Home SaaS dari VPS Kosong (Ubuntu 22.04 / 24.04 LTS)

Panduan ini disusun **step-by-step dari nol** untuk VPS Ubuntu yang masih kosong menggunakan:

- **GitHub Actions** (seluruh proses `build`, `typecheck`, `lint`, & `test` dijalankan di GitHub Runner)
- **Struktur Atomic Release:** `current/`, `releases/`, `shared/`
- **Process Manager:** **PM2** (`smart-home-api`, `smart-home-web`, `smart-home-worker`)
- **Database & Cache:** PostgreSQL 16 + Redis 7 (wajib untuk cache sesi/jadwal & antrean BullMQ worker di production)
- **Reverse Proxy & SSL:** Nginx (termasuk konfigurasi SSE `/api/realtime`) + Certbot (Let's Encrypt HTTPS)

> **Catatan:** Ganti `smarthome.domainanda.com` dan `<IP_VPS_ANDA>` sesuai domain serta IP server Anda.

---

## Tahap 1 — Persiapan Awal & Keamanan Dasar VPS

Login ke VPS sebagai `root` (atau user dengan akses `sudo`):

```bash
ssh root@<IP_VPS_ANDA>
```

### 1.1 Update Sistem & Install Paket Dasar

```bash
apt update && apt upgrade -y
apt install -y curl git unzip ufw build-essential ca-certificates gnupg lsb-release
```

### 1.2 Buat User Khusus `deploy` (Hindari Menjalankan App sebagai `root`)

```bash
adduser --disabled-password --gecos "" deploy
usermod -aG sudo deploy
```

### 1.3 Setup Firewall (UFW)

```bash
ufw allow OpenSSH
ufw allow 'Nginx Full'
ufw --force enable
ufw status
```

---

## Tahap 2 — Install Runtime & Infrastructure (Node.js 22, pnpm, PM2, PostgreSQL, Redis, Nginx)

Jalankan sebagai `root` (atau dengan `sudo`):

### 2.1 Install Node.js 22 LTS, pnpm & PM2

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt install -y nodejs

# Verifikasi versi Node (wajib >= 22.x)
node -v

# Aktifkan Corepack & pnpm sesuai packageManager monorepo
corepack enable
corepack prepare pnpm@12.26.0 --activate
pnpm -v

# Install PM2 secara global
npm install -g pm2
pm2 -v
```

### 2.2 Install PostgreSQL 16 & Buat Database Production

```bash
apt install -y postgresql postgresql-contrib
systemctl enable --now postgresql
```

Buat user & database PostgreSQL (ganti `<PASSWORD_DB_KUAT>` dengan password acak yang kuat):

```bash
sudo -u postgres psql <<'SQL'
CREATE USER smarthome_user WITH PASSWORD '<PASSWORD_DB_KUAT>';
CREATE DATABASE smart_home_prod OWNER smarthome_user;
GRANT ALL PRIVILEGES ON DATABASE smart_home_prod TO smarthome_user;
SQL
```

### 2.3 Install Redis 7 & Amankan ke Localhost

Di production, Redis digunakan oleh `@repo/api` (cache sesi, kuota Gemini, jadwal aktif) dan `@repo/worker` (BullMQ scheduler & distributed lock).

```bash
apt install -y redis-server
systemctl enable --now redis-server

# Verifikasi Redis berjalan
redis-cli ping
# Output yang diharapkan: PONG
```

### 2.4 Install Nginx & Certbot (SSL HTTPS Gratis)

```bash
apt install -y nginx certbot python3-certbot-nginx
systemctl enable --now nginx
```

---

## Tahap 3 — Buat Struktur Direktori `current` / `releases` / `shared` & `.env` Production

### 3.1 Buat Folder Aplikasi & Set Kepemilikan ke User `deploy`

```bash
mkdir -p /var/www/smart-home-ai/{releases,shared/storage,shared/logs}
chown -R deploy:deploy /var/www/smart-home-ai
```

Struktur akhir pada server nanti akan berbentuk:

```text
/var/www/smart-home-ai/
├── current -> /var/www/smart-home-ai/releases/20261213_001000_a1b2c3d
├── releases/
│   └── ... (maksimal 5 release terakhir disimpan otomatis)
└── shared/
    ├── .env          # Environment production (chmod 600)
    ├── storage/      # Shared local storage (avatar, bukti transfer, dll)
    └── logs/         # Log PM2 (api, web, worker)
```

### 3.2 Generate 2 Cryptographic Keys Unik

Jalankan perintah berikut 2 kali untuk menghasilkan 2 secret terpisah (masing-masing 64 karakter hex):

```bash
openssl rand -hex 32   # -> untuk AUTH_SECRET
openssl rand -hex 32   # -> untuk APP_ENCRYPTION_KEY (enkripsi token Gemini AES-256-GCM)
```

### 3.3 Buat File `/var/www/smart-home-ai/shared/.env`

Pindah ke user `deploy` lalu buat file `.env`:

```bash
su - deploy
nano /var/www/smart-home-ai/shared/.env
```

Isi dengan konfigurasi production berikut (sesuaikan domain, password DB, dan 2 secret yang baru Anda generate):

```env
# 1. Core Runtime
NODE_ENV=production
APP_NAME="Smart Home"
LOG_LEVEL=info

# 2. Ports & CORS (Wajib domain HTTPS asli, dilarang "*")
API_PORT=4100
API_HOST=127.0.0.1
WEB_PORT=3200
CORS_ALLOWED_ORIGINS=https://smarthome.domainanda.com

# 3. Public Client Variables (Kosongkan VITE_API_BASE_URL jika Web & API satu domain via Nginx)
VITE_APP_NAME="Smart Home"
VITE_API_BASE_URL=
VITE_APP_URL=https://smarthome.domainanda.com

# 4. PostgreSQL
DATABASE_URL=postgresql://smarthome_user:<PASSWORD_DB_KUAT>@127.0.0.1:5432/smart_home_prod?schema=public
DB_POOL_MAX_API=20
DB_POOL_MAX_WORKER=5
DB_IDLE_TIMEOUT_MS=30000
DB_CONNECTION_TIMEOUT_MS=5000
SCHEDULE_POLL_INTERVAL_MS=15000

# 5. Redis (Wajib aktif di production untuk Cache, Rate Limit, & BullMQ Worker)
REDIS_URL=redis://127.0.0.1:6379

# 6. Cryptographic Keys (Wajib >= 32 karakter & berbeda satu sama lain)
AUTH_SECRET=<ISI_SECRET_1_DARI_OPENSSL>
APP_ENCRYPTION_KEY=<ISI_SECRET_2_DARI_OPENSSL>

# 7. Session & Cookie Security (Wajib COOKIE_SECURE=true di production)
SESSION_TTL_SECONDS=604800
COOKIE_SECURE=true
RATE_LIMIT_MAX=120
RATE_LIMIT_WINDOW_MS=60000

# 8. Shared Local Storage (Dipakai bersama lintas release)
STORAGE_DRIVER=local
STORAGE_LOCAL_ROOT=/var/www/smart-home-ai/shared/storage
STORAGE_MAX_FILE_SIZE_MB=5
```

Amankan permission file `.env`:

```bash
chmod 600 /var/www/smart-home-ai/shared/.env
```

### 3.4 Aktifkan PM2 Auto-Start Saat VPS Reboot

Sebagai user `deploy`:

```bash
pm2 startup systemd -u deploy --hp /home/deploy
```

Salin dan jalankan perintah `sudo env PATH=...` yang ditampilkan oleh output PM2 tersebut agar seluruh service (`smart-home-api`, `smart-home-web`, `smart-home-worker`) otomatis menyala ulang setelah VPS reboot.

---

## Tahap 4 — Setup SSH Key untuk GitHub Actions

Masih sebagai user `deploy` di VPS, buat SSH key khusus untuk deployment:

```bash
mkdir -p ~/.ssh && chmod 700 ~/.ssh
ssh-keygen -t ed25519 -C "github-actions-smart-home" -f ~/.ssh/github_deploy -N ""

# Daftarkan public key agar GitHub Actions diizinkan login sebagai user deploy
cat ~/.ssh/github_deploy.pub >> ~/.ssh/authorized_keys
chmod 600 ~/.ssh/authorized_keys

# Tampilkan PRIVATE KEY untuk disalin ke GitHub Secret VPS_SSH_KEY
cat ~/.ssh/github_deploy
```

> Salin seluruh blok `-----BEGIN OPENSSH PRIVATE KEY----- ... -----END OPENSSH PRIVATE KEY-----`, lalu setelah disimpan ke GitHub Secret Anda boleh menghapus file private key lokal di VPS (`rm ~/.ssh/github_deploy`).

---

## Tahap 5 — Konfigurasi GitHub Secrets & Variables

Buka repository GitHub Anda → **Settings → Secrets and variables → Actions**.

### 5.1 Tab **Secrets** → _New repository secret_

| Name          | Value                                   |
| :------------ | :-------------------------------------- |
| `VPS_HOST`    | IP publik VPS Anda (atau domain server) |
| `VPS_PORT`    | `22` (ubah jika port SSH Anda custom)   |
| `VPS_USER`    | `deploy`                                |
| `VPS_SSH_KEY` | Isi private key OpenSSH dari Tahap 4    |

### 5.2 Tab **Variables** → _New repository variable_

| Name                | Value                                                                                      |
| :------------------ | :----------------------------------------------------------------------------------------- |
| `DEPLOY_PATH`       | `/var/www/smart-home-ai`                                                                   |
| `PROCESS_MANAGER`   | `pm2`                                                                                      |
| `VITE_API_BASE_URL` | _(kosongkan jika Web & API satu domain via Nginx)_ atau `https://smarthome.domainanda.com` |
| `VITE_APP_NAME`     | `Smart Home`                                                                            |

> **Penting:** Jangan pernah mengisi `VITE_API_BASE_URL` dengan `http://localhost:...`. Kosongkan saja agar frontend otomatis memakai origin domain HTTPS (`https://smarthome.domainanda.com/api/...`) lewat Nginx.

---

## Tahap 6 — Konfigurasi Nginx Reverse Proxy & SSL HTTPS

Kembali ke user `root` (atau pakai `sudo`):

### 6.1 Arahkan DNS Domain ke IP VPS

Di panel DNS domain Anda (Cloudflare / Niagahoster / DomaiNesia / dll.), tambahkan:

- **Type:** `A` | **Name:** `smarthome` (untuk `smarthome.domainanda.com`) | **Value:** `<IP_VPS_ANDA>`

### 6.2 Buat Konfigurasi Nginx Awal (HTTP untuk Verifikasi Certbot)

Anda bisa menyalin template dari `deploy/nginx/smart-home-ai.conf.example`:

```bash
sudo nano /etc/nginx/sites-available/smart-home-ai.conf
```

Tempel konfigurasi berikut (ganti `smarthome.domainanda.com` dengan domain Anda):

```nginx
upstream smart_home_web {
    server 127.0.0.1:3200;
    keepalive 32;
}

upstream smart_home_api {
    server 127.0.0.1:4100;
    keepalive 32;
}

server {
    listen 80;
    listen [::]:80;
    server_name smarthome.domainanda.com;

    client_max_body_size 10m;
    server_tokens off;

    gzip on;
    gzip_comp_level 5;
    gzip_min_length 1024;
    gzip_types text/plain text/css application/json application/javascript application/xml image/svg+xml;

    # SSE Realtime Event Stream (buffering wajib dimatikan agar event perangkat realtime tidak tertahan)
    location /api/realtime {
        proxy_pass http://smart_home_api;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 3600s;
    }

    # Backend API (Hono)
    location /api/ {
        proxy_pass http://smart_home_api;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 90s;
        proxy_send_timeout 90s;
    }

    location = /health/ready {
        proxy_pass http://smart_home_api;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # Frontend TanStack Start SSR
    location / {
        proxy_pass http://smart_home_web;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 60s;
    }
}
```

Aktifkan site & reload Nginx:

```bash
sudo ln -sfn /etc/nginx/sites-available/smart-home-ai.conf /etc/nginx/sites-enabled/smart-home-ai.conf
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

### 6.3 Pasang SSL HTTPS Otomatis dengan Certbot

```bash
sudo certbot --nginx -d smarthome.domainanda.com --redirect --agree-tos -m emailanda@domainanda.com
```

Certbot otomatis menambahkan sertifikat TLS, mengaktifkan redirect HTTP → HTTPS, dan menjadwalkan perpanjangan otomatis.

---

## Tahap 7 — Jalankan Deploy Pertama via GitHub Actions

1. Push kode ke branch `main` (atau buka tab **Actions → Deploy Production (Atomic Release) → Run workflow → `deploy`**).
2. GitHub Actions (`.github/workflows/deploy.yml`) akan otomatis:
   - Menjalankan `format:check`, `turbo build`, `turbo typecheck`, `turbo lint`, dan seluruh `turbo test` di runner GitHub.
   - Mengemas tarball rilis terkompilasi (`smart-home-release.tar.gz`) dan mengunggah ke VPS.
   - Mengekstrak ke `/var/www/smart-home-ai/releases/<timestamp>_<sha>`.
   - Menghubungkan symlink `.env -> shared/.env` dan `storage -> shared/storage`.
   - Menginstall production dependencies (`pnpm install --prod --frozen-lockfile`).
   - Menjalankan migrasi tabel PostgreSQL (`node packages/db/dist/migrate.js`) **sebelum** pindah symlink.
   - Mengganti symlink `/var/www/smart-home-ai/current` secara **atomik**.
   - Menyalakan / me-reload 3 service PM2: `smart-home-api`, `smart-home-web`, `smart-home-worker`.
   - Melakukan health check ke `/health/ready` (`:4100`) & `/health/live` (`:3200`) dengan rollback otomatis jika gagal.

---

## Tahap 8 — Inisialisasi Data Awal (Akun Superadmin & Konfigurasi Billing)

Jalankan seeder idempoten 1x di VPS setelah deploy pertama selesai (membuat akun `superadmin` utama, konfigurasi rekening billing default, dan data awal):

```bash
su - deploy
cd /var/www/smart-home-ai/current
node packages/db/dist/seed.js
```

> **PENTING:** Segera login ke `https://smarthome.domainanda.com/login` menggunakan akun Superadmin seed (`owner@smarthome.test` / `owner123`), lalu **ganti password** dan atur **Rekening Bank Vendor** di menu **Manajemen User → Pengaturan Bank** sebelum mendaftarkan tenant pelanggan baru.

---

## Tahap 9 — Verifikasi Pasca-Deploy

Jalankan pengecekan berikut di VPS sebagai user `deploy`:

```bash
# 1. Pastikan ke-3 service PM2 berstatus online
pm2 status

# 2. Cek kesiapan API, PostgreSQL, dan Redis (redis harus bernilai true)
curl -sS https://smarthome.domainanda.com/health/ready
# Output yang diharapkan: {"ok":true,"db":"connected","redis":true}

# 3. Pantau log realtime bila diperlukan
pm2 logs --lines 50
```

---

## Tahap 10 — Rollback Instan & Perintah Harian Berguna

- **Rollback 1-Klik via GitHub Actions:** Buka **Actions → Deploy Production (Atomic Release) → Run workflow → pilih `action: rollback`** (kosongkan `rollback_release` untuk mundur ke release tepat sebelumnya).
- **Rollback manual via SSH di VPS:**
  ```bash
  bash /var/www/smart-home-ai/current/deploy/scripts/rollback.sh /var/www/smart-home-ai
  ```
- **Lihat daftar release yang tersimpan:**
  ```bash
  ls -la /var/www/smart-home-ai/releases
  readlink -f /var/www/smart-home-ai/current
  ```
- **Pantau log error:**
  ```bash
  tail -f /var/www/smart-home-ai/shared/logs/api-error.log
  tail -f /var/www/smart-home-ai/shared/logs/web-error.log
  tail -f /var/www/smart-home-ai/shared/logs/worker-error.log
  ```

7e1edc46cbf2ee209c2c91eaf8d46aa37880b043d1b312dd654d44d879dfd698
55c4c67d05aebf60c5415bfd9eb35e4fcd23548e38dd94dc1857d9d4e7e32582

smarthome.ryandev.cloud

prot 3300
api 4300

sudo -u postgres psql <<'SQL'
CREATE USER smarthome_user WITH PASSWORD 'jsyfgweuifbwaeifg23523asfd';
CREATE DATABASE smart_home_prod OWNER smarthome_user;
GRANT ALL PRIVILEGES ON DATABASE smart_home_prod TO smarthome_user;
SQL