# Desain PCB Smart LED WS2812 Ultra-Compact (`nodemcu_ws2812` — Single-Layer `76 × 65 mm`)

Paket desain PCB **1-Layer (`B.Cu` / Bottom Copper ONLY, `76 mm × 65 mm`, 0 kawat jumper!)** yang menggabungkan **1× NodeMCU V3 LoLin (`30 Pin`)**, **1× Modul Adaptor / Charger Mini 5V 2A (`PSU1`, 4-pin — seukuran modul `EE16-8` 22×36 mm)**, **Terminal Input AC 220V (`J2`) + Sekring Kaca `5×20mm` (`F1`)**, serta **Terminal Output Strip WS2812 3-Pin (`J1`: `+5V, DIN, GND`)** langsung di satu papan PCB mungil seukuran telapak tangan.

---

## 1. File di Folder Ini

- **[nodemcu_v3_wled_easyeda.zip](nodemcu_v3_wled_easyeda.zip)** → File utama untuk di-import ke **EasyEDA**.
- **[nodemcu_v3_wled.kicad_pcb](nodemcu_v3_wled.kicad_pcb)** → Source PCB KiCad v5 (`76 × 65 mm`, **100% Single-Layer `B.Cu`**, `0` jumper wire, `13` modul, `55` pad, `34` jalur), dan copper pour `GND` hanya di sisi kiri DC.
- **[component.md](component.md)** → Daftar belanja komponen (BOM) dan panduan perakitan lengkap.

---

## 2. Alur Wiring & Keunggulan Desain Compact

```
  [PLN AC 220V] ──► J2 (L-IN, N) ──► F1 (Fuse 5x20mm) ──► PSU1 (Modul 5V 2A)
                                                               │
         ┌──────────────────┬──────────────────┬───────────────┘ (+5V & GND)
         ▼                  ▼                  ▼
    C1 (1000µF)        J1 (Strip LED)     D1 (1N5819) ──► U1 (VIN NodeMCU)
    + C2 (100nF)       [+5V | DIN | GND]                   ▲
                              ▲                            │ D4 (GPIO 2)
                              └───────── R1 (330Ω) ────────┘
```

- **Ultra Compact (`76 × 65 mm`, 0 Jumper):** Luas ~26% lebih kecil dari desain awal, muat di casing kecil, namun port Micro-USB bawah NodeMCU dan terminal `J1` tetap lapang serta tidak bertumpuk.
- **Jalur Daya Tebal untuk Strip LED Panjang:** Jalur `+5V` dan `GND` dari `PSU1` ke `C1` dan `J1` dibuat selebar **`2.4 mm`** agar sanggup melayani 60–300 mata LED WS2812 (gunakan adaptor/modul 5V minimal `2A–5A` sesuai panjang strip).
- **Aman Saat Flash Firmware USB (`D1 1N5819`):** Dioda Schottky `D1` pada jalur menuju pin `VIN` NodeMCU mencegah arus USB PC mengalir balik menyalakan ratusan LED strip saat Anda melakukan _flash_ kode lewat kabel Micro-USB.

---

## 3. Cara Import ke EasyEDA & Cetak PCB

1. Buka **[EasyEDA Standard](https://easyeda.com/editor)** lalu pilih **File → Import → KiCad...**
2. Pilih **[nodemcu_v3_wled_easyeda.zip](nodemcu_v3_wled_easyeda.zip)**.
3. Tekan **`Shift + B`** untuk me-_rebuild_ **Copper Pour (`GND`)** pada Bottom layer, lalu cek dengan **Design → Check DRC**.
4. Ekspor **Gerber** untuk cetak pabrik atau cetak/mirror **`BottomLayer`** untuk sablon/setrika DIY rumahan.

---

## 4. Cara Upload Firmware & Setup

1. **Orientasi Pemasangan `U1` (NodeMCU V3 LoLin):** Pastikan **Antena Wi-Fi menghadap ke ATAS** dan **Port Micro-USB menghadap ke BAWAH** (`VIN` di kiri bawah, `D4` di kanan atas).
2. Buka **[nodemcu_ws2812.ino](../../firmware/nodemcu_ws2812/nodemcu_ws2812.ino)** di Arduino IDE, instal library **`Adafruit NeoPixel`**, pilih **NodeMCU 1.0 (ESP-12E Module)**, lalu upload _(cabut listrik AC 220V saat menyambungkan kabel USB)_.
3. Sambungkan Wi-Fi HP ke **`SmartLED-Setup-XXXX`**, buka `http://192.168.4.1`, masukkan SSID, Password Wi-Fi, **Device Token WLED** dari tab **WLED** di Web Dashboard, serta URL `/api/iot/led-sync`.
4. Menekan singkat tombol **FLASH (`D3 / GPIO 0`)** pada board NodeMCU akan menyalakan/mematikan strip LED saat Wi-Fi mati; menahan **5 detik** membuka ulang portal setup Wi-Fi.
