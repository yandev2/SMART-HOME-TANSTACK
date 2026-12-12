# Daftar Komponen (BOM) — PCB Smart LED WS2812 Compact (`nodemcu_ws2812`)

Dokumen ini berisi daftar komponen untuk merakit PCB **[nodemcu_v3_wled.kicad_pcb](nodemcu_v3_wled.kicad_pcb)** (`76 × 65 mm`, **1-Layer `B.Cu`**, `13` modul, `0` jumper).

---

## 1. Ringkasan Belanja Komponen

| No  | Nama Komponen & Spesifikasi                                                    |    Qty     | RefDes  | Fungsi & Keterangan                                                  |
| :-: | :----------------------------------------------------------------------------- | :--------: | :-----: | :------------------------------------------------------------------- |
|  1  | **NodeMCU V3 LoLin (ESP8266, 30 Pin, lebar 27.94 mm / 1.1")**                  | **1 pcs**  |  `U1`   | Kontroler utama Wi-Fi & pembangkit sinyal WS2812                     |
|  2  | **Pin Header Female `1×15 Pin` (`P 2.54 mm`)**                                 | **2 pcs**  |  `U1`   | Soket NodeMCU agar mudah dilepas saat upload/perawatan               |
|  3  | **Modul Adaptor / Charger Mini `5V 2A` (`4 kaki`, e.g. `EE16-8` ~`22×36 mm`)** | **1 unit** | `PSU1`  | 2 pin AC (`AC-L`, `AC-N`) di atas + 2 pin DC (`GND`, `+5V`) di bawah |
|  4  | **Dudukan Sekring Kaca `5×20mm` + Fuse `3A–5A` 250V**                          | **1 set**  |  `F1`   | Pengaman utama jalur input AC 220V (`P 22.5 mm`)                     |
|  5  | **Screw Terminal Block `2-Pin` (`KF301`, `P 5.08 mm`)**                        | **1 pcs**  |  `J2`   | Input PLN AC 220V (`1=L-IN`, `2=N`)                                  |
|  6  | **Screw Terminal Block `3-Pin` (`KF301`, `P 5.08 mm`)**                        | **1 pcs**  |  `J1`   | Output ke Strip LED WS2812 (`1=+5V`, `2=DIN`, `3=GND`)               |
|  7  | **Elco `1000µF / 16V` (`Ø10 mm`, `P 5.0 mm`)**                                 | **1 pcs**  |  `C1`   | Penahan lonjakan arus saat LED putih/terang mendadak                 |
|  8  | **Kapasitor Keramik / MKT `100nF (104)` (`P 5.0 mm`)**                         | **1 pcs**  |  `C2`   | Filter noise frekuensi tinggi di rel `+5V`                           |
|  9  | **Dioda Schottky `1N5819` (`DO-41`, `P 10.16 mm`)**                            | **1 pcs**  |  `D1`   | Proteksi agar tegangan USB tidak berbalik ke strip LED saat flashing |
| 10  | **Resistor `330Ω` (`1/4W` atau `1/2W`, dipasang vertikal)**                    | **1 pcs**  |  `R1`   | Pembatas arus & peredam pantulan sinyal data `D4 → DIN`              |
| 11  | **Baut & Spacer `M3` (`Ø3.0 mm`)**                                             | **4 set**  | `H1–H4` | Penyangga keempat sudut PCB                                          |

---

## 2. Panduan Pemasangan Komponen (`PSU1`, `R1`, `D1`, `C1`)

1. **`R1 (330Ω)` dipasang di bawah area NodeMCU (`U1`):**
   - Pasang `R1` **vertikal (`P 10.16 mm`)** terlebih dahulu sebelum menyolder pin header female NodeMCU (`U1`), agar tingginya (~`9 mm`) tetap muat rapi di bawah badan NodeMCU (tinggi pin header female ~`11 mm`).
2. **Orientasi `PSU1` (Bay mini `22 × 36 mm` di kanan PCB):**
   - **Sisi ATAS:** `AC-L` (kiri) dan `AC-N` (kanan) — terpisah `12 mm`.
   - **Sisi BAWAH:** `GND` (kiri) dan `+5V` (kanan) — tersedia **2 baris lubang (`26.5 mm` & `31.5 mm` dari sisi AC)** berdiameter `1.4 mm` agar pas dengan modul charger mini 5V 2A (`EE16-8`) maupun kaki kawat pendek. _(Bila modul charger memakai port USB-A bawaan, solder 2 pin tepi luar USB-A atau pad `+5V`/`GND` di PCB charger ke lubang DC `PSU1` di bawah.)_
   - Beri lem tembak tipis atau ganjal isolator plastik tipis di bawah bodi modul charger bila modul telanjang agar komponen bawah modul tidak menyentuh papan.
3. **Cek Polaritas Sebelum Menyambungkan Listrik 220V:**
   - **`D1 (1N5819)`**: Gelang putih **Katoda** menghadap ke **ATAS** (pad kotak menuju pin `VIN` NodeMCU).
   - **`C1 (1000µF)`**: Kaki panjang **Positif (`+`)** masuk ke pad **kotak** (`+5V`, sisi bawah); sisi strip putih **Negatif (`-`)** menghadap ke **ATAS** (`GND`).
   - **`J1` (`WS2812_OUT`)**: Pin `1 = +5V` (kiri, pad kotak), Pin `2 = DIN` (tengah), Pin `3 = GND` (kanan).
4. **Keselamatan Flashing Firmware:**
   - Selalu **cabut kabel AC 220V (`J2`)** sebelum mencolokkan kabel USB dari laptop/PC ke NodeMCU untuk upload firmware.

---

## 3. Komponen Alternatif (Jika Stok Utama Kosong)

Tabel berikut berisi pengganti yang aman secara elektrik dan tetap cocok dengan footprint/lubang pada PCB `76 × 65 mm`:

| RefDes       | Komponen Utama                                    | Alternatif yang Kompatibel                                                                                     | Catatan & Batasan Penting                                                                                                                                                                                                                                                                                                     |
| :----------- | :------------------------------------------------ | :------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `U1`         | NodeMCU V3 LoLin (`CH340`, 30 pin)                | **NodeMCU V3 LoLin (`CP2102`, 30 pin)**                                                                        | **Wajib** ukuran V3 LoLin (`lebar 27.94 mm / 1.1"`). **Jangan** pakai NodeMCU V2 Amica (`0.9"`) atau Wemos D1 Mini karena jarak pin berbeda.                                                                                                                                                                                  |
| `U1` (Soket) | Pin Header Female `1×15 Pin` (`P 2.54 mm`)        | **Pin Header Female `1×40 Pin` dipotong 15 pin**                                                               | Bisa juga disolder langsung tanpa soket, tetapi sangat tidak disarankan karena `R1` berada di bawah bodi NodeMCU.                                                                                                                                                                                                             |
| `PSU1`       | Modul Adaptor Mini `5V 2A` (`EE16-8`, `22×36 mm`) | **Modul AC-DC `5V 2A` / `5V 3A` (e.g. `WX-DC1203` / cabutan charger HP 2A)**, atau **Adaptor HP 5V eksternal** | Pastikan ukuran PCB modul `<= 22 × 36 mm` (bila kaki/port USB beda jarak, hubungkan pakai kawat pendek ke pad `AC-L/N` & `GND/+5V`). Jika memakai **adaptor HP 5V eksternal**, kosongkan `PSU1`, `F1`, & `J2`, lalu solder kabel `+5V` dan `GND` langsung ke pad DC `PSU1`. Modul `5V 1A` hanya disarankan untuk `<= 25 LED`. |
| `F1`         | Dudukan Sekring `5×20 mm` + Fuse `3A–5A`          | **Fuse kaca axial berkaki (`2A–5A 250V`)**, atau **Slow-blow Fuse `2A–3.15A 250V`**                            | Jika tidak memakai dudukan, solder langsung fuse axial ke lubang `F1` (`P 22.5 mm`). **Jangan** mengganti dengan PPTC tegangan rendah (`16V/30V`) karena jalur ini bertegangan **220V AC**.                                                                                                                                   |
| `J2` & `J1`  | Screw Terminal `KF301` (`P 5.08 mm`)              | **Terminal Block `DG301` / `WJ301` / `MKDS` (`P 5.08 mm`)**, atau **Terminal Push-in (`P 5.08 mm`)**           | Pastikan rating terminal `J2` minimal `250V AC / 10A`. Untuk `J1` (5V LED), boleh diganti soket `JST` atau kabel disolder langsung jika ruang box sempit.                                                                                                                                                                     |
| `C1`         | Elco `1000µF / 16V` (`Ø10 mm, P 5.0 mm`)          | **`1000µF / 25V`**, **`2200µF / 16V`**, atau **`470µF / 16V–25V`**                                             | Gunakan `470µF` hanya untuk strip pendek (`<= 60 LED`). Tegangan kerja wajib `>= 10V` (`16V` atau `25V` lebih awet).                                                                                                                                                                                                          |
| `C2`         | Keramik / MKT `100nF (104)` (`P 5.0 mm`)          | **MLCC / Mylar / Film `100nF (104)`** atau **`220nF (224)`**                                                   | Rating minimal `16V`; bila jarak kaki `2.54 mm`, tekuk kaki agar masuk rapi ke lubang `5.0 mm`.                                                                                                                                                                                                                               |
| `D1`         | Dioda Schottky `1N5819` (`DO-41`)                 | **`1N5817`**, **`1N5822`** _(lubang perlu dilebarkan sedikit jika kaki tebal)_                                 | **`1N4007`** hanya untuk darurat karena memiliki drop tegangan `~0.7V` (suplai `VIN` NodeMCU turun ke `~4.3V`, lebih panas/kurang stabil saat Wi-Fi aktif).                                                                                                                                                                   |
| `R1`         | Resistor `330Ω` (`1/4W` / `1/2W`)                 | **`220Ω`**, **`270Ω`**, **`390Ω`**, atau **`470Ω`** (`1/4W` metal/carbon film)                                 | Tetap dipasang **vertikal** sebelum header NodeMCU agar muat di bawah bodi `U1`.                                                                                                                                                                                                                                              |
| `H1–H4`      | Spacer Kuningan/Nylon `M3` (`Ø3.0 mm`)            | **Baut/spacer `M2.5`** _(dengan ring)_ atau **dudukan lem/double-tape foam tebal**                             | Pastikan dasar PCB tetap memiliki jarak aman terhadap permukaan konduktif karena sisi bawah terdapat jalur 220V AC.                                                                                                                                                                                                           |
