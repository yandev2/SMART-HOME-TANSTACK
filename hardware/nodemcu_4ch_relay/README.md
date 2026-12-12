# Desain PCB Smart Switch — NodeMCU V3 LoLin + 4-Channel Relay + Onboard PSU 5V (Single-Layer / Komponen Besar)

Paket desain PCB **1-Layer (`B.Cu` / Bottom Copper ONLY, `158 mm × 144 mm`)** dengan ukuran komponen **through-hole standar besar** siap cetak rumahan (sablon/setrika FeCl3, CNC) maupun pabrik, dan siap di-import langsung ke **EasyEDA** untuk **NodeMCU V3 LoLin (`30 pin`, lebar baris `27.94 mm / 1.1"`)**, **4× Relay 5V (`SRD-05VDC-SL-C`)**, **Terminal 4× Push Button Manual (`J6`)**, **Input 1-Pintu AC 220V (`J7`) + Sekring AC (`F2`)**, **Slot Modul Charger HP 5V 4-Kaki (`PSU1`)**, serta **4× Terminal Colokan Output 2-Pin (`J2–J5`: Netral + Switched Live)** sehingga colokan/perangkat AC 4-channel tinggal dicolok langsung tanpa perlu jumper kabel AC di luar PCB.

---

## 1. File di Folder Ini

- **[nodemcu_v3_4ch_relay_easyeda.zip](nodemcu_v3_4ch_relay_easyeda.zip)** → File utama untuk di-import ke EasyEDA.
- **[nodemcu_v3_4ch_relay.kicad_pcb](nodemcu_v3_4ch_relay.kicad_pcb)** → Source PCB format KiCad v5 (`version 20171130`), **100% Single-Layer (`0` jalur di `F.Cu`, `205` jalur di `B.Cu`)**, `66` modul, `187` pad, plus copper pour `GND` di sisi kiri DC _(area di bawah `PSU1` sisi AC dibebaskan dari copper pour `GND` untuk menjaga isolasi AC–DC)_.

---

## 2. Keunggulan Desain Single-Layer & Komponen Standar Besar

- **100% Jalur di Bottom (`B.Cu` ONLY)**: Nol jalur tembaga di Top layer (`F.Cu`), cocok untuk etsa PCB polos 1-sisi maupun cetak single-layer di vendor PCB.
- **Alur Kabel Praktis (1 Input AC + 4 Output 2-Pin)**:
  - Cukup pasang **1 pasang kabel PLN 220V AC** ke terminal **`J7` (`AC_IN_220V`: `L-IN` & `N`)**.
  - Jalur AC otomatis masuk melalui **Fuse AC `F2` (`5×20mm`)** lalu terbagi internal di PCB ke **kaki AC modul charger 5V (`PSU1`)** dan ke semua **COM relay (`K1–K4`)**, sekaligus menyediakan **jalur Netral (`N`)** langsung ke setiap terminal output **`J2–J5` (`1=N, 2=OUT`)**.
  - Output **`+5V` & `GND`** dari `PSU1` langsung melewati proteksi **`F1` (`PTC 1A`) → `D1` → `C1` (`1000µF`) → `C2` (`100nF`)** sebelum menyuplai NodeMCU & 4 relay.
- **Kaki Komponen Besar (Non-Micro)**:
  - **Resistor `1/4W` – `1/2W`**: jarak kaki **`10.16 mm` (`0.4"`)**, pad `2.2 × 2.2 mm` (lubang `0.9 mm`).
  - **Dioda `1N4007` / `1N5819` (`DO-41`)**: jarak kaki **`10.16 mm`**, pad `2.4 × 2.4 mm` (lubang `1.0 mm`).
  - **Elco `1000µF / 16V`**: diameter `10 mm`, jarak kaki **`5.0 mm`**, pad `2.6 × 2.6 mm`.
  - **Kapasitor MKT / Keramik `100nF`**: jarak kaki **`5.0 mm`**, pad `2.2 × 2.2 mm`.
  - **Transistor `S8050` / `BC547` (`TO-92`)**: kaki diluruskan melebar ke pitch **`2.54 mm`**, pad `2.0 × 1.8 mm`.
  - **Fuse DC `PTC 1A`**: jarak kaki **`7.62 mm`**, pad `2.4 × 2.4 mm`; **Fuse AC `5×20mm`**: pitch **`22.5 mm`**, pad `3.2 × 3.2 mm`.
- **Jalur Lebar & Aman**: Sinyal `0.6–0.8 mm`, Power DC `1.0–1.5 mm`, Jalur AC 220V **`2.0–2.6 mm`**, celah isolasi AC–DC minimal **`>= 3.20 mm`**, dan bebas copper pour di zona AC maupun di bawah sisi primer `PSU1`.

---

## 3. Cara Import ke EasyEDA & Generate File Cetak (Gerber)

1. Buka **[EasyEDA Standard](https://easyeda.com/editor)** di browser dan login.
2. Klik menu **File → Import → KiCad...**
3. Pilih file **`nodemcu_v3_4ch_relay_easyeda.zip`** _(EasyEDA mewajibkan file `.kicad_pcb` dibungkus di dalam `.zip`)_.
4. Setelah terbuka:
   - Pastikan **Copper Area (`GND`)** di Bottom layer aktif, lalu tekan **Shift + B** (_Rebuild All Copper Areas_) agar area ground terisi penuh.
   - Jalankan **Design → Check DRC** untuk verifikasi final di EasyEDA.
   - Klik **Fabrication → PCB Fabrication File (Gerber)** (atau export ke PDF / Mirror `BottomLayer` untuk cetak setrika/sablon DIY).

---

## 4. Pemetaan Pin NodeMCU V3 LoLin ↔ Relay & Web Dashboard

> **Orientasi Pemasangan `U1` (NodeMCU V3 LoLin)**: Antena PCB menghadap ke **ATAS**, port Micro-USB menghadap ke **BAWAH**.

| Channel  |   Pin Relay   | GPIO Relay |   Pin Push Button (`J6`)    | Driver                      | Relay & Terminal Output (`1=N, 2=OUT`) | Setting di Web Dashboard                 |
| :------: | :-----------: | :--------: | :-------------------------: | :-------------------------- | :------------------------------------- | :--------------------------------------- |
| **CH 1** | `D1` (Pin 4)  |  `GPIO 5`  | `D7 (GPIO 13)` → `J6 Pin 2` | `U2 (PC817)` + `Q1 (S8050)` | `K1` → `J2 (1=N, 2=OUT)`               | Pin `D1 (GPIO 5)`, `Active LOW = Aktif`  |
| **CH 2** | `D2` (Pin 5)  |  `GPIO 4`  | `D4 (GPIO 2)` → `J6 Pin 3`  | `U3 (PC817)` + `Q2 (S8050)` | `K2` → `J3 (1=N, 2=OUT)`               | Pin `D2 (GPIO 4)`, `Active LOW = Aktif`  |
| **CH 3** | `D5` (Pin 10) | `GPIO 14`  | `D3 (GPIO 0)` → `J6 Pin 4`  | `U4 (PC817)` + `Q3 (S8050)` | `K3` → `J4 (1=N, 2=OUT)`               | Pin `D5 (GPIO 14)`, `Active LOW = Aktif` |
| **CH 4** | `D6` (Pin 11) | `GPIO 12`  | `D0 (GPIO 16)` → `J6 Pin 5` | `U5 (PC817)` + `Q4 (S8050)` | `K4` → `J5 (1=N, 2=OUT)`               | Pin `D6 (GPIO 12)`, `Active LOW = Aktif` |

> **Wiring Terminal Push Button (`J6` — 5-Pin `P5.08mm` di kiri bawah PCB)**:
>
> - `J6 Pin 1` = **`GND`** _(kabel ground bersama untuk semua 4 tombol)_
> - `J6 Pin 2` = **`BTN 1`** (terhubung ke saklar momentary/push button 1 ↔ `GND`)
> - `J6 Pin 3` = **`BTN 2`** (terhubung ke saklar momentary/push button 2 ↔ `GND`)
> - `J6 Pin 4` = **`BTN 3`** (terhubung ke saklar momentary/push button 3 ↔ `GND`)
> - `J6 Pin 5` = **`BTN 4`** (terhubung ke saklar momentary/push button 4 ↔ `GND`)
> - Gunakan saklar tipe **Push Button / Momentary (Bell Switch)**, **1× tekan = ON, 1× tekan = OFF**. Jangan sambungkan listrik 220V AC ke `J6`!
> - Ke-4 tombol tetap bekerja normal saat **Wi-Fi mati**, dan otomatis tersinkron ke Web/AI begitu Wi-Fi pulih. Tahan **`BTN 1 + BTN 2` selama 5 detik** untuk masuk Mode Portal Setup Wi-Fi kapan saja.

---

## 5. Daftar Kawat Jumper Sisi Atas (`JMP1–JMP8`)

Karena menggunakan 1-layer murni, terdapat **8 kawat jumper lurus** di sisi atas komponen (pakai potongan kaki resistor/dioda atau resistor `0Ω`) agar jalur tanpa persilangan dan EasyEDA DRC bersih:

| Ref    |   Pitch    | Keterangan Jalur                                                                   |
| :----- | :--------: | :--------------------------------------------------------------------------------- |
| `JMP1` | `17.78 mm` | Jembatan sinyal `GPIO 4 (D2 → CH2)` melompati jalur `5V_SYS`, `3V3`, dan `GPIO5_R` |
| `JMP2` | `15.24 mm` | Jembatan sinyal `GPIO 5 (D1 → CH1)` melompati jalur `5V_SYS` dan `3V3`             |
| `JMP3` | `10.16 mm` | Jembatan sinyal `GPIO 12 (D6 → CH4)` melompati jalur `GND`                         |
| `JMP4` | `16.51 mm` | Jembatan sinyal `GPIO 14 (D5 → CH3)` melompati jalur `GND` dan `GPIO12_R`          |
| `JMP5` | `10.16 mm` | Jembatan suplai `+5V` ke koil & flyback **CH 2 (`K2`)** melompati tulang `GND`     |
| `JMP6` | `10.16 mm` | Jembatan suplai `+5V` ke koil & flyback **CH 3 (`K3`)** melompati tulang `GND`     |
| `JMP7` | `10.16 mm` | Jembatan suplai `+5V` ke koil & flyback **CH 4 (`K4`)** melompati tulang `GND`     |
| `JMP8` | `7.62 mm`  | Jembatan suplai `+5V_RAW` (`PSU1` → `F1/J1`) melompati rel atas `GND`              |

_(Catatan: Untuk mempermudah solder `JMP1–JMP4` yang berada di atas/bawah area NodeMCU, disarankan memasang `U1` memakai soket **Pin Header Female `1×15`**, lalu jumper disolder rata PCB sebelum NodeMCU ditancapkan.)_

---

## 6. Daftar Komponen (BOM — Ukuran Standar Besar)

| Ref               | Komponen & Nilai                                   |            Ukuran / Pitch            | Qty | Catatan                                                                                                                                                                                                                                    |
| :---------------- | :------------------------------------------------- | :----------------------------------: | :-: | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `U1`              | Pin Header Female `1×15 Pin` × 2                   |  `2.54 mm` (antar baris `27.94 mm`)  |  2  | Soket **NodeMCU V3 LoLin**                                                                                                                                                                                                                 |
| `J7`              | Screw Terminal `2-Pin` (`AC_IN_220V`)              |              `5.08 mm`               |  1  | **Input AC 220V Utama** (`1=L-IN`, `2=N`) — cukup sambung 1 pasang kabel AC ke sini                                                                                                                                                        |
| `F2`              | Dudukan Sekring Kaca `5×20mm` + Fuse `5A–10A`      |              `22.5 mm`               |  1  | Sekring pengaman total jalur fasa (`AC_L_IN → AC_L_FUSED`)                                                                                                                                                                                 |
| `PSU1`            | Bay Modul Charger HP 5V (`4-Pin` AC→DC, min `2A`)  | Area `56 × 20 mm` (lubang `Ø1.5 mm`) |  1  | Kanan: `AC-N`, `AC-L`; Kiri: `GND`, `+5V` _(tersedia 2 pasang jarak lubang DC: `40.5 mm` & `50.5 mm` terhadap sisi AC)_                                                                                                                    |
| `J1`              | Screw Terminal `2-Pin` (`DC_5V_ALT_IN`, opsional)  |              `5.08 mm`               |  1  | Input/cek `5V DC` opsional (`1=GND [bulat]`, `2=+5V [kotak]`) — tidak perlu dipasang saat memakai `PSU1`                                                                                                                                   |
| `F1`              | Resettable Fuse `PTC 1A` / Fuse                    |              `7.62 mm`               |  1  | Pengaman arus lebih jalur 5V                                                                                                                                                                                                               |
| `D1`              | Dioda `1N5819` atau `1N4007` (`DO-41`)             |              `10.16 mm`              |  1  | Pengaman polaritas terbalik (`1=Katoda [kotak]`, `2=Anoda`)                                                                                                                                                                                |
| `C1`              | Elco `1000µF / 16V`                                |          `Ø10 mm, P 5.0 mm`          |  1  | Menahan lonjakan arus saat 4 relay aktif bersamaan (`1=+ [kotak]`, `2=-`)                                                                                                                                                                  |
| `C2`              | Kapasitor MKT / Keramik `100nF (104)`              |              `P 5.0 mm`              |  1  | Filter noise jalur 5V                                                                                                                                                                                                                      |
| `J6`              | Screw Terminal `5-Pin` (KF301/MKDS)                |             `P 5.08 mm`              |  1  | Terminal 4× Push Button (`1=GND`, `2=BTN1`, `3=BTN2`, `4=BTN3`, `5=BTN4`)                                                                                                                                                                  |
| `R13–R16`         | Resistor `1kΩ` 1/4W–1/2W (dipasang tegak / bridge) |             `P 12.2 mm`              |  4  | Proteksi ESD & jembatan sinyal `BTN1–BTN4` dari bawah NodeMCU ke `J6`                                                                                                                                                                      |
| `R17–R20`         | Resistor `4.7kΩ` 1/4W–1/2W                         |             `P 10.16 mm`             |  4  | Pull-up eksternal ke `3V3` di bawah area `U1` (wajib agar `D0/D3/D4/D7` stabil `HIGH` saat boot)                                                                                                                                           |
| `C3–C6`           | Kapasitor MKT / Keramik `100nF (104)`              |              `P 5.0 mm`              |  4  | Filter anti-bounce & peredam interferensi kabel saklar dinding ke `GND`                                                                                                                                                                    |
| `U2–U5`           | Optocoupler `PC817` (`DIP-4`)                      |           `7.62 × 2.54 mm`           |  4  | Isolasi `3.3V` NodeMCU dari driver `5V`                                                                                                                                                                                                    |
| `Q1–Q4`           | Transistor NPN `S8050` / `BC547` (`TO-92`)         |          `P 2.54 mm` inline          |  4  | **Cek pinout**: susunan kaki pada PCB `Pin 1 = E (bawah/GND)`, `Pin 2 = B (tengah)`, `Pin 3 = C (atas/Koil-)` _(cocok langsung untuk `S8050` sisi datar menghadap kanan; jika pakai `2N2222`/`BC547`, sesuaikan kaki E-B-C saat menekuk!)_ |
| `D2–D5`           | Dioda Flyback `1N4007` (`DO-41`)                   |              `10.16 mm`              |  4  | Dipasang paralel terbalik pada koil relay (`1=Katoda [+5V]`, `2=Anoda [Koil-]`)                                                                                                                                                            |
| `R1, R4, R7, R10` | Resistor `330Ω` 1/4W–1/2W                          |              `10.16 mm`              |  4  | Pembatas arus LED PC817                                                                                                                                                                                                                    |
| `R2, R5, R8, R11` | Resistor `1kΩ` 1/4W–1/2W                           |              `10.16 mm`              |  4  | Resistor basis transistor `Q1–Q4`                                                                                                                                                                                                          |
| `R3, R6, R9, R12` | Resistor `10kΩ` 1/4W–1/2W                          |              `10.16 mm`              |  4  | Pull-down basis `Q1–Q4`                                                                                                                                                                                                                    |
| `K1–K4`           | Relay 5V 10A SPDT (`SRD-05VDC-SL-C`)               |            Standar Songle            |  4  | Semua pin `COM` otomatis tersambung ke `AC_L_FUSED` di PCB                                                                                                                                                                                 |
| `J2–J5`           | Screw Terminal `2-Pin` (`KF301`)                   |              `5.08 mm`               |  4  | **Output Colokan AC 4-Channel**: `1=Netral (N)`, `2=Live Keluaran Relay (OUT/NO)` — tinggal colok kedua kabel perangkat ke tiap terminal                                                                                                   |
| `JMP1–JMP8`       | Kawat Jumper / Resistor `0Ω`                       |          `7.62 – 17.78 mm`           |  8  | Disolder di sisi atas PCB                                                                                                                                                                                                                  |
| `H1–H4`           | Lubang Baut `M3`                                   |              `Ø3.2 mm`               |  4  | Di keempat sudut PCB (`158 × 144 mm`)                                                                                                                                                                                                      |

---

## 7. Catatan Penting Catu Daya & Keselamatan

- **Alur Wiring Simpel (1 Input AC + 4 Output Colokan):** Sambungkan kabel PLN 220V ke **`J7` (`L-IN` & `N`)**, dan sambungkan 2 kabel masing-masing colokan/perangkat langsung ke **`J2–J5` (`1=N`, `2=OUT`)**. Tidak perlu lagi menjumper `L`/`N` di luar PCB maupun memakai adaptor charger eksternal terpisah.
- **Pemasangan Modul Charger `PSU1`:** Pastikan sisi primer **220V (`AC-N` & `AC-L`)** menghadap ke **KANAN** (zona AC sebelah kanan garis kuning isolasi) dan sisi sekunder **5V (`GND` & `+5V`)** menghadap ke **KIRI** (zona DC). Jangan sampai terbalik! Beri ganjal/penyangga isolator tipis di bawah kepingan modul charger jika modul telanjang agar komponen SMD di bagian bawah modul tidak menyentuh papan.
- Saat **upload firmware** via kabel USB ke NodeMCU, **CABUT KABEL AC 220V** atau cabut NodeMCU dari soket `U1` terlebih dahulu.
- Pastikan pemasangan **`Q1–Q4` (`E-B-C`)** dan polaritas **`D1–D5`, `C1`, `U2–U5`** sesuai tanda pad kotak/silkscreen sebelum menyalakan daya.
