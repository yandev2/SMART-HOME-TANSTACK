# Daftar Komponen (BOM) — `nodemcu_4ch_relay` (4× Relay + Onboard PSU 5V + 4× Output Colokan AC 2-Pin)

Dokumen ini berisi daftar komponen lengkap untuk merakit papan PCB **[nodemcu_v3_4ch_relay.kicad_pcb](nodemcu_v3_4ch_relay.kicad_pcb)** (**66 modul** total di PCB, **100% Single-Layer `B.Cu`**, mendukung **1 input AC 220V**, **onboard modul charger HP 5V (`PSU1`)**, **4× output colokan 2-pin `N + OUT`**, dan **4× Push Button Manual Offline**).

---

## 1. Ringkasan Belanja Cepat (Shopping List)

Gunakan daftar ini saat membeli komponen di toko elektronika atau marketplace:

| No  | Nama Komponen & Spesifikasi                                                               |  Total Qty  | RefDes di PCB                     | Keterangan                                                                                                        |
| :-: | :---------------------------------------------------------------------------------------- | :---------: | :-------------------------------- | :---------------------------------------------------------------------------------------------------------------- |
|  1  | **NodeMCU V3 LoLin (ESP8266 CH340, 30 Pin, lebar 1.1" / 27.94mm)**                        |  **1 pcs**  | `U1`                              | Modul mikrokontroler Wi-Fi utama                                                                                  |
|  2  | **Pin Header Female `1×15 Pin` (`P 2.54mm`)**                                             |  **2 pcs**  | `U1`                              | Soket agar NodeMCU mudah dicabut saat upload kode                                                                 |
|  3  | **Kepingan Modul Charger HP / PSU AC→DC `5V min. 2A` (`4 kaki`)**                         |  **1 pcs**  | `PSU1`                            | 2 kaki/kawat AC (`AC-N`, `AC-L`) di kanan + 2 kaki DC (`GND`, `+5V`) di kiri                                      |
|  4  | **Dudukan Sekring Kaca `5×20mm` + Fuse `5A–10A` 250V**                                    |  **1 set**  | `F2`                              | Pengaman input AC 220V (`P 22.5mm`)                                                                               |
|  5  | **Relay 5V 10A SPDT (`SRD-05VDC-SL-C`, 5-pin)**                                           |  **4 pcs**  | `K1–K4`                           | Saklar pemutus beban listrik AC 220V                                                                              |
|  6  | **Optocoupler `PC817` (`DIP-4` Through-Hole)**                                            |  **4 pcs**  | `U2–U5`                           | Isolasi optik 3.3V NodeMCU ↔ 5V koil relay                                                                        |
|  7  | **Transistor NPN `S8050` (`TO-92`)** _(atau `BC547`)_                                     |  **4 pcs**  | `Q1–Q4`                           | Driver arus koil relay _(cek posisi E-B-C jika bukan S8050)_                                                      |
|  8  | **Resettable Fuse `PTC 1A` (`P 7.62mm`)**                                                 |  **1 pcs**  | `F1`                              | Sekring pengaman otomatis arus lebih rel `+5V`                                                                    |
|  9  | **Dioda Schottky `1N5819` (`DO-41`)** _(alt: `1N4007`)_                                   |  **1 pcs**  | `D1`                              | Proteksi polaritas terbalik rel `5V`                                                                              |
| 10  | **Dioda Rectifier `1N4007` (`DO-41`)**                                                    |  **4 pcs**  | `D2–D5`                           | Dioda flyback pengaman lonjakan balik koil relay                                                                  |
| 11  | **Elco `1000µF / 16V` (`Ø10mm, P 5.0mm`)**                                                |  **1 pcs**  | `C1`                              | Buffer penyetabil tegangan saat 4 relay menyala serentak                                                          |
| 12  | **Kapasitor Keramik / MKT `100nF` kode `104` (`P 5.0mm`)**                                |  **5 pcs**  | `C2–C6`                           | `C2` filter rel 5V; `C3–C6` filter anti-bounce/noise Push Button                                                  |
| 13  | **Resistor `330Ω` (`1/4W` atau `1/2W` axial)**                                            |  **4 pcs**  | `R1, R4, R7, R10`                 | Pembatas arus LED internal optocoupler `PC817`                                                                    |
| 14  | **Resistor `1kΩ` (`1/4W` atau `1/2W` axial)**                                             |  **8 pcs**  | `R2, R5, R8, R11`, `R13–R16`      | 4× basis transistor (`Q1–Q4`) + 4× proteksi ESD & jembatan jalur Push Button                                      |
| 15  | **Resistor `4.7kΩ` (`1/4W` atau `1/2W` axial)**                                           |  **4 pcs**  | `R17–R20`                         | Pull-up eksternal `3V3` untuk `BTN1–BTN4` (`D7, D4, D3, D0`)                                                      |
| 16  | **Resistor `10kΩ` (`1/4W` atau `1/2W` axial)**                                            |  **4 pcs**  | `R3, R6, R9, R12`                 | Pull-down basis transistor `Q1–Q4`                                                                                |
| 17  | **Screw Terminal Block `2-Pin` (`KF301`, `P 5.08mm`)**                                    | **5–6 pcs** | `J7`, `J2–J5` _(+ opsional `J1`)_ | `J7`=Input AC 220V (`L-IN`, `N`); `J2–J5`=Output Colokan AC (`1=N`, `2=OUT`); `J1`=DC 5V alt/monitor _(opsional)_ |
| 18  | **Screw Terminal Block `5-Pin` (`KF301/MKDS`, `P 5.08mm`)** _(atau `2P + 3P` dirapatkan)_ |  **1 pcs**  | `J6`                              | Terminal saklar manual Push Button (`1=GND`, `2–5=BTN1–BTN4`)                                                     |
| 19  | **Kawat Jumper / Resistor `0Ω` (`JMP1–JMP8`)**                                            |  **8 pcs**  | `JMP1–JMP8`                       | Bisa pakai potongan kaki resistor / dioda sisa                                                                    |

### Komponen Tambahan di Luar PCB

| No  | Komponen                                                                |    Qty     | Keterangan                                                                            |
| :-: | :---------------------------------------------------------------------- | :--------: | :------------------------------------------------------------------------------------ |
|  1  | **Saklar Push Button / Momentary (Bell Switch)**                        | **4 pcs**  | Wajib tipe **Momentary (membal kembali / NO)** — `1× tekan ON, 1× tekan OFF`          |
|  2  | **Stopkontak / Steker Kabel AC 4-Channel**                              | **4 pcs**  | Kedua kabel masing-masing colokan disambung langsung ke `J2–J5` (`1=Netral`, `2=OUT`) |
|  3  | **Kabel Sinyal Saklar (`5 urat`, e.g. kabel UTP/serabut `0.3–0.5mm²`)** | Secukupnya | `1× Common GND` + `4× BTN1..BTN4` (pisahkan jalurnya dari kabel 220V AC)              |

---

## 2. Daftar Rinci Berdasarkan Kelompok Rangkaian PCB

### A. Input AC 220V, Onboard PSU 5V & Catu Daya DC

| Ref    | Komponen                                    | Nilai / Tipe        | Pitch / Footprint               | Fungsi                                                                       |
| :----- | :------------------------------------------ | :------------------ | :------------------------------ | :--------------------------------------------------------------------------- |
| `J7`   | Screw Terminal `2-Pin` (`AC_IN_220V`)       | KF301               | `5.08 mm`                       | Input utama AC 220V (`Pin 1 = L-IN`, `Pin 2 = N`)                            |
| `F2`   | Fuse Holder `5×20mm` + Fuse `5A–10A`        | Tabung kaca         | `22.5 mm`                       | Pengaman total jalur Fasa AC (`AC_L_IN → AC_L_FUSED` untuk PSU + 4× Relay)   |
| `PSU1` | Slot Kepingan Modul Charger HP 5V           | `4-Pin` (`AC→DC`)   | Bay `56 × 20 mm`, pad `Ø1.5 mm` | Konversi 220V AC menjadi `5V DC` (kanan: `AC-N`, `AC-L`; kiri: `GND`, `+5V`) |
| `J1`   | Screw Terminal `2-Pin` _(opsional)_         | KF301               | `5.08 mm`                       | Header cek tegangan `5V` atau input cadangan 5V DC eksternal                 |
| `JMP8` | Kawat Jumper / `0Ω`                         | Bridge              | `7.62 mm` vertikal              | Menjembatani jalur `+5V_RAW` dari `PSU1` ke `F1/J1` melompati rel `GND`      |
| `F1`   | Resettable Fuse                             | `PTC 1A`            | `7.62 mm`                       | Pengaman arus lebih pada rel `+5V`                                           |
| `D1`   | Dioda Pengaman Polaritas                    | `1N5819` / `1N4007` | `10.16 mm` (`DO-41`)            | Pengaman polaritas terbalik menuju rel `5V_SYS`                              |
| `C1`   | Elco Filter Utama                           | `1000µF / 16V`      | `5.0 mm` (`Ø10 mm`)             | Menahan drop tegangan saat 4 koil relay aktif bersamaan                      |
| `C2`   | Kapasitor Bypass                            | `100nF (104)`       | `5.0 mm`                        | Menyaring noise frekuensi tinggi di jalur `5V_SYS`                           |
| `U1`   | NodeMCU V3 LoLin (`2×15 Pin Header Female`) | ESP8266 30-Pin      | `2.54 mm`, lebar `27.94 mm`     | Otak Wi-Fi, sinkronisasi Web/AI, pembaca 4× Push Button                      |

### B. Driver Relay & Output Colokan AC 4-Channel (CH 1 – CH 4)

| Channel  | Relay | Optocoupler | Transistor | Dioda Flyback | R LED (`330Ω`) | R Basis (`1kΩ`) | R Pull-down (`10kΩ`) | Terminal Output (`2-Pin: 1=N, 2=OUT`) | Pin GPIO       |
| :------: | :---: | :---------: | :--------: | :-----------: | :------------: | :-------------: | :------------------: | :-----------------------------------: | :------------- |
| **CH 1** | `K1`  |    `U2`     |    `Q1`    |     `D2`      |      `R1`      |      `R2`       |         `R3`         |         `J2` (`OUT_CH1_220V`)         | `D1 (GPIO 5)`  |
| **CH 2** | `K2`  |    `U3`     |    `Q2`    |     `D3`      |      `R4`      |      `R5`       |         `R6`         |         `J3` (`OUT_CH2_220V`)         | `D2 (GPIO 4)`  |
| **CH 3** | `K3`  |    `U4`     |    `Q3`    |     `D4`      |      `R7`      |      `R8`       |         `R9`         |         `J4` (`OUT_CH3_220V`)         | `D5 (GPIO 14)` |
| **CH 4** | `K4`  |    `U5`     |    `Q4`    |     `D5`      |     `R10`      |      `R11`      |        `R12`         |         `J5` (`OUT_CH4_220V`)         | `D6 (GPIO 12)` |

### C. Antarmuka 4× Push Button Manual (`J6`)

|     Channel     | Pin Terminal `J6`       |    Pin GPIO    |    Resistor Seri ESD (`1kΩ`)     |        Resistor Pull-up `3V3` (`4.7kΩ`)        | Kapasitor Filter (`100nF`) |
| :-------------: | :---------------------- | :------------: | :------------------------------: | :--------------------------------------------: | :------------------------: |
|   **Common**    | `J6 Pin 1` (`GND`)      |       —        |                —                 |                       —                        |             —              |
| **BTN 1 (CH1)** | `J6 Pin 2` (`BTN1_EXT`) | `D7 (GPIO 13)` | `R13` _(pasang vertikal bridge)_ | `R17` _(berdiri tegak di lingkaran, `3.2 mm`)_ |            `C3`            |
| **BTN 2 (CH2)** | `J6 Pin 3` (`BTN2_EXT`) | `D4 (GPIO 2)`  | `R14` _(pasang vertikal bridge)_ | `R18` _(berdiri tegak di lingkaran, `3.8 mm`)_ |            `C4`            |
| **BTN 3 (CH3)** | `J6 Pin 4` (`BTN3_EXT`) | `D3 (GPIO 0)`  | `R15` _(pasang vertikal bridge)_ |      `R19` _(tidur horizontal, `7.4 mm`)_      |            `C5`            |
| **BTN 4 (CH4)** | `J6 Pin 5` (`BTN4_EXT`) | `D0 (GPIO 16)` | `R16` _(pasang vertikal bridge)_ |     `R20` _(tidur horizontal, `10.16 mm`)_     |            `C6`            |

### D. Kawat Jumper Sisi Atas (`JMP1–JMP8`)

| Ref    |   Pitch    | Jalur yang Dijembatani                                       |
| :----- | :--------: | :----------------------------------------------------------- |
| `JMP1` | `17.78 mm` | Sinyal `D2 (GPIO 4)` ke `CH 2`                               |
| `JMP2` | `15.24 mm` | Sinyal `D1 (GPIO 5)` ke `CH 1`                               |
| `JMP3` | `10.16 mm` | Sinyal `D6 (GPIO 12)` ke `CH 4`                              |
| `JMP4` | `16.51 mm` | Sinyal `D5 (GPIO 14)` ke `CH 3`                              |
| `JMP5` | `10.16 mm` | Suplai `+5V` ke koil `K2` & `D3`                             |
| `JMP6` | `10.16 mm` | Suplai `+5V` ke koil `K3` & `D4`                             |
| `JMP7` | `10.16 mm` | Suplai `+5V` ke koil `K4` & `D5`                             |
| `JMP8` | `7.62 mm`  | Suplai `+5V_RAW` (`PSU1` → `F1/J1`) melompati rel atas `GND` |

---

## 3. Catatan Perakitan Penting Agar Tidak Error

1. **Pasang komponen di bawah `U1` lebih dulu (`JMP1–JMP4` & `R17–R20`)** sebelum menyolder pin header female NodeMCU (`U1`):
   - `R19` & `R20` dipasang tidur horizontal biasa.
   - `R17` & `R18` dipasang **berdiri tegak** pada tanda lingkaran silkscreen (kaki satunya ditekuk ke pad sebelah, tinggi ~7 mm — tetap muat longgar di bawah NodeMCU yang terpasang di pin header female ~11 mm).
2. **Resistor `R13–R16` (`1kΩ`) dipasang berdiri tegak** (_vertical bridge_) menjembatani jalur `D6` & `D5` yang berada tepat di bawahnya menuju terminal `J6`. Gunakan resistor `1/4W` dengan selongsong isolasi pada kaki yang panjang agar tidak bersentuhan dengan kaki sebelahnya.
3. **Pemasangan Modul Charger HP 5V (`PSU1`)**:
   - Pastikan sisi primer **220V (`AC-N` di pad atas kanan, `AC-L` di pad bawah kanan)** berada di **sebelah KANAN**, dan sisi sekunder **5V (`GND` di pad atas kiri, `+5V` di pad bawah kiri)** berada di **sebelah KIRI**.
   - Tersedia 2 pasang pad DC (`40.5 mm` & `50.5 mm` dari sisi AC) berdiameter lubang `1.5 mm` agar kaki kaku atau kawat pendek dari berbagai merek kepingan charger HP dapat disolder rapi.
4. **Cek Polaritas Komponen Sebelum Dialiri Listrik**:
   - **`Q1–Q4` (`S8050`)**: Pin 1 = Emitter (`GND`), Pin 2 = Basis, Pin 3 = Kolektor (`Koil-`). Jika memakai `BC547` / `BC337` / `2N2222`, perhatikan pinout E-B-C-nya karena arahnya bisa terbalik!
   - **`U2–U5` (`PC817`)**: Titik/lekukan `Pin 1` menghadap sisi kiri atas (pad kotak).
   - **`D1–D5`**: Pita/gelang putih (Katoda) mengarah ke pad **kotak** (`5V`).
   - **`C1` (`1000µF`)**: Kaki positif `+` ke pad **kotak**, sisi garis strip `-` ke `GND`.
5. **Cek Jumper Pull-up `R17–R20` (`4.7kΩ`)**: Pastikan `R17–R20` tersolder baik (terutama `R20` pada `D0 / GPIO 16`), karena `GPIO 16` tidak memiliki pull-up internal pada chip ESP8266.

---

## 4. Komponen Alternatif (Jika Stok Utama Kosong)

Tabel berikut berisi pengganti yang kompatibel secara kelistrikan serta tetap cocok dengan footprint/lubang PCB `nodemcu_v3_4ch_relay`:

| RefDes               | Komponen Utama                                    | Alternatif yang Kompatibel                                                                                                                                    | Catatan & Peringatan Pinout                                                                                                                                                                                                                                         |
| :------------------- | :------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `U1`                 | NodeMCU V3 LoLin (`CH340`, 30 pin)                | **NodeMCU V3 LoLin (`CP2102`, 30 pin)**                                                                                                                       | **Wajib** tipe V3 LoLin (`lebar 27.94 mm / 1.1"`). NodeMCU V2 Amica (`0.9"`) **tidak** muat di soket PCB.                                                                                                                                                           |
| `U1` (Soket)         | Pin Header Female `1×15 Pin` (`P 2.54 mm`)        | **Pin Header Female `1×40 Pin` dipotong 15 pin**                                                                                                              | Jangan disolder langsung tanpa header karena di bawah `U1` ada `JMP1–JMP4` dan `R17–R20`.                                                                                                                                                                           |
| `PSU1`               | Kepingan Modul Charger HP 5V `min. 2A` (`4 kaki`) | **Modul AC-DC `5V 1A`–`3A` (`WX-DC1203` / cabutan charger HP)**, **`HLK-PM01` / `HLK-5M05`** _(pakai kabel pendek)_, atau **Adaptor 5V DC eksternal ke `J1`** | Kebutuhan puncak 4× koil relay + NodeMCU sekitar `400–600 mA`, sehingga modul `5V 1A`–`2A` sudah mencukupi. Jika memakai adaptor 5V DC eksternal via `J1`, kosongkan `PSU1` & `JMP8` agar sumber daya tidak bertabrakan.                                            |
| `F2`                 | Dudukan Sekring `5×20 mm` + Fuse `5A–10A`         | **Fuse kaca axial berkaki (`5A–10A 250V`)**, atau sesuaikan **`3.15A–5A`** bila total beban kecil                                                             | Sesuaikan arus fuse dengan total watt 4 beban (`5A` ≈ maks `1.100W`, `10A` ≈ maks `2.200W`). **Jangan** ganti `F2` dengan PTC tegangan rendah DC.                                                                                                                   |
| `K1–K4`              | Relay 5V 10A SPDT (`SRD-05VDC-SL-C`)              | **`SRD-05VDC-SL-A`**, **`JQC-3FF-S-Z (5V)`**, **`HK4100F-DC5V-SHG`**, **`HRS4H-S-DC5V`**, atau **`T73-5V`**                                                   | Wajib **koil `5V DC`**, 5-pin footprint standar _sugar cube_, dan rating kontak minimal **`10A 250VAC`**.                                                                                                                                                           |
| `U2–U5`              | Optocoupler `PC817` (`DIP-4`)                     | **`EL817`**, **`LTV-817`**, **`PC817C`**, **`TLP521-1`**, atau **`SFH617A`**                                                                                  | Semua bertipe `DIP-4` pin-to-pin kompatibel.                                                                                                                                                                                                                        |
| `Q1–Q4`              | Transistor NPN `S8050` (`TO-92`)                  | **`SS8050`** _(drop-in)_; **`2N2222A` / `PN2222A` / `2N3904` / `2N4401`** _(pinout `E-B-C` umumnya sama, cek dulu)_; **`BC337` / `BC547`** _(**putar 180°**)_ | **`BC337`** (`800 mA`) jauh lebih aman daripada `BC547` (`100 mA` mepet untuk koil relay ~80 mA). Karena `BC337`/`BC547` berpinout **`C-B-E`** (kebalikan `S8050`), **WAJIB dipasang berbalik arah 180°** agar `Emitter` tetap ke `GND` dan `Collector` ke `Koil-`. |
| `F1`                 | Resettable Fuse `PTC 1A` (`P 7.62 mm`)            | **`PTC 750mA` – `1.5A`** (`16V–60V`), **Axial Fuse `1A–1.5A`**, atau **kawat jumper `0Ω`** _(darurat tanpa proteksi)_                                         | Pastikan rating arus `>= 750 mA` agar tidak putus saat 4 relay + Wi-Fi menyala bersamaan.                                                                                                                                                                           |
| `D1`                 | Dioda Schottky `1N5819` (`DO-41`)                 | **`1N5817`**, **`1N5822`**, atau **`1N4007` / `1N4001`**                                                                                                      | Pada `1N4007`/`1N4001`, tegangan `5V_SYS` turun ~`0.7V` (menjadi `~4.3V`) sehingga pastikan PSU 5V stabil agar koil relay menarik mantap.                                                                                                                           |
| `D2–D5`              | Dioda Rectifier `1N4007` (`DO-41`)                | **`1N4001`**, **`1N4002`**, **`1N4004`**, **`FR107`**, atau **`UF4007`**                                                                                      | `1N4148` tidak disarankan sebagai pengganti tetap untuk induktansi koil relay.                                                                                                                                                                                      |
| `C1`                 | Elco `1000µF / 16V` (`Ø10 mm, P 5.0 mm`)          | **`1000µF / 25V`**, **`2200µF / 16V`**, atau **`470µF / 16V–25V`**                                                                                            | Tegangan kerja wajib `>= 10V`.                                                                                                                                                                                                                                      |
| `C2–C6`              | Keramik / MKT `100nF (104)` (`P 5.0 mm`)          | **MLCC / Mylar `100nF (104)`**; untuk `C3–C6` boleh **`47nF (473)` – `220nF (224)`**                                                                          | Rating minimal `16V`. Jika kaki `2.54 mm`, tekuk rapi agar masuk ke lubang `5.0 mm`.                                                                                                                                                                                |
| `R1, R4, R7, R10`    | Resistor `330Ω` (`1/4W` / `1/2W`)                 | **`220Ω` – `470Ω`** (`1/4W` / `1/2W`)                                                                                                                         | Mengatur arus LED optocoupler `PC817` dari pin GPIO `3.3V`.                                                                                                                                                                                                         |
| `R2, R5, R8, R11`    | Resistor `1kΩ` (`1/4W` / `1/2W`)                  | **`680Ω` – `1.5kΩ`** (`1/4W`)                                                                                                                                 | Bias basis transistor `Q1–Q4`.                                                                                                                                                                                                                                      |
| `R13–R16`            | Resistor `1kΩ` (`1/4W` vertikal bridge)           | **`470Ω` – `2.2kΩ`** (`1/4W` axial kecil)                                                                                                                     | Gunakan `1/4W` + selongsong isolasi di kaki panjang agar tidak konslet ke jalur bawahnya.                                                                                                                                                                           |
| `R17–R20`            | Resistor `4.7kΩ` (`1/4W` pull-up)                 | **`3.3kΩ` – `10kΩ`** (`1/4W`)                                                                                                                                 | Wajib terpasang baik terutama `R20` (`GPIO 16`).                                                                                                                                                                                                                    |
| `R3, R6, R9, R12`    | Resistor `10kΩ` (`1/4W` pull-down)                | **`4.7kΩ` – `22kΩ`** (`1/4W`)                                                                                                                                 | Menjaga basis transistor tidak mengambang saat boot/idle.                                                                                                                                                                                                           |
| `J7, J2–J5, J1`      | Screw Terminal `2-Pin KF301` (`P 5.08 mm`)        | **`DG301` / `WJ301` / `MKDS` `2-Pin` (`P 5.08 mm`)** atau **terminal push-in `5.08 mm`**                                                                      | Wajib rating minimal `250V AC / 10A` untuk `J7` dan `J2–J5`.                                                                                                                                                                                                        |
| `J6`                 | Screw Terminal `5-Pin` (`P 5.08 mm`)              | **Gabungan `2-Pin + 3-Pin` KF301** _(disambung samping)_, atau **kabel disolder langsung**                                                                    | Terminal `2P+3P` bermodul interlocking paling mudah ditemukan jika stok `5-Pin` kosong.                                                                                                                                                                             |
| `JMP1–JMP8`          | Kawat Jumper / `0Ω`                               | **Potongan kaki resistor/dioda sisa** atau **kawat tembaga tunggal `0.6–0.8 mm`**                                                                             | Khusus `JMP1–JMP4` & `JMP8`, usahakan kencang dan rata agar tidak menyentuh komponen di atasnya.                                                                                                                                                                    |
| Eksternal (`BTN1–4`) | Saklar Push Button Momentary                      | **Saklar bell rumah**, **push button panel `PBS-110`**, atau **tactile switch `12×12 mm`**                                                                    | Wajib bertipe **Momentary (membal kembali / NO)**. Saklar lampu rumah biasa (_toggle/latching_) akan membuat perilaku pencet berbeda dengan mode 1× klik = toggle.                                                                                                  |
