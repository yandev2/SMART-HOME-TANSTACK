/**
 * Smart Home AI - Firmware NodeMCU (ESP8266) Khusus Lampu RGB WS2812 ("WLED Mandiri")
 *
 * Fitur Utama:
 * 1. Berdiri sendiri tanpa MQTT & tanpa layanan pihak ketiga: langsung konek Wi-Fi ke
 *    server Smart Home AI (/api/iot/led-sync) sehingga bisa dikontrol jarak jauh lewat
 *    Web Portal maupun Asisten AI (termasuk kontrol warna bebas, efek, preset, & mood AI).
 * 2. Captive Portal Setup ("SmartLED-Setup-XXXX" di 192.168.4.1):
 *    - Isi SSID Wi-Fi, Password, Device Token WLED dari tab "WLED", dan URL Server Sync.
 *    - Bisa dipanggil kapan saja dengan menahan tombol FLASH (D3/GPIO 0) di NodeMCU 5 detik,
 *      atau mengetik SETUP pada Serial Monitor.
 * 3. Animasi Smooth ~40 FPS dengan 8 Efek + Transisi Halus (Cross-Fade):
 *    - solid, breathe, rainbow, chase, sparkle, fire, meteor, gradient.
 *    - Jumlah LED (1..300) & pin Data otomatis menyesuaikan pengaturan dari Web UI.
 * 4. Tahan Offline + Tombol Darurat Bawaan (FLASH / GPIO 0):
 *    - Status warna & efek terakhir tersimpan di EEPROM.
 *    - Menekan tombol FLASH pada board NodeMCU (< 1 detik) menyalakan/mematikan LED secara
 *      instan meski Wi-Fi mati, lalu otomatis sinkron kembali saat Wi-Fi terhubung.
 *
 * Library yang wajib diinstall di Arduino IDE:
 * - Board   : esp8266 by ESP8266 Community (pilih "NodeMCU 1.0 (ESP-12E Module)")
 * - Library : "Adafruit NeoPixel" by Adafruit (via Library Manager)
 *
 * Pin Default:
 * - DATA WS2812 : D4 (GPIO 2) -> pasang resistor seri 330-470 Ohm ke pin DIN strip LED.
 * - PSU Strip   : Adaptor 5V 2A-5A langsung ke +5V & GND strip LED (satukan GND dgn NodeMCU).
 */

#include <ESP8266WiFi.h>
#include <WiFiClient.h>
#include <WiFiClientSecure.h>
#include <ESP8266WebServer.h>
#include <DNSServer.h>
#include <EEPROM.h>
#include <Adafruit_NeoPixel.h>

// ==================== KONFIGURASI DEFAULT ====================
const char* DEFAULT_LED_SYNC_URL = "http://192.168.0.163:3000/api/iot/led-sync";
const int DEFAULT_LED_PIN = 2;    // D4 (GPIO 2)
const int DEFAULT_LED_COUNT = 60; // Default 60 mata LED (otomatis ikut setting Web UI)

const unsigned long SYNC_INTERVAL_MS = 2000;       // Poll ke server setiap 2 detik
const unsigned long NET_CONNECT_TIMEOUT_MS = 1500; // Timeout connect TCP/TLS singkat agar non-blocking responsif
const unsigned long NET_RESPONSE_TIMEOUT_MS = 2500;// Watchdog timeout tunggu balasan server
const unsigned long WIFI_RETRY_INTERVAL_MS = 15000;
const unsigned long PORTAL_AUTO_RETRY_MS = 120000;
const unsigned long EEPROM_SAVE_DELAY_MS = 5000;
const int MAX_UNAUTHORIZED_BEFORE_PORTAL = 3;
// =============================================================

const uint32_t CONFIG_MAGIC = 0x574C4431; // "WLD1"
const uint32_t STATE_MAGIC = 0x4C535432;  // "LST2"
const int EEPROM_SIZE = 1024;
const int EEPROM_STATE_ADDR = 432;

// Tabel koreksi Gamma ~2.2 di Flash PROGMEM (0 byte RAM) agar redup/fade linear di mata manusia
const uint8_t PROGMEM GAMMA8_LUT[256] = {
    0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,
    0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  1,  1,  1,  1,
    1,  1,  1,  1,  1,  1,  1,  1,  1,  2,  2,  2,  2,  2,  2,  2,
    2,  3,  3,  3,  3,  3,  3,  3,  4,  4,  4,  4,  4,  5,  5,  5,
    5,  6,  6,  6,  6,  7,  7,  7,  7,  8,  8,  8,  9,  9,  9, 10,
   10, 10, 11, 11, 11, 12, 12, 13, 13, 13, 14, 14, 15, 15, 16, 16,
   17, 17, 18, 18, 19, 19, 20, 20, 21, 21, 22, 22, 23, 24, 24, 25,
   25, 26, 27, 27, 28, 29, 29, 30, 31, 32, 32, 33, 34, 35, 35, 36,
   37, 38, 39, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 50,
   51, 52, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 66, 67, 68,
   69, 70, 72, 73, 74, 75, 77, 78, 79, 81, 82, 83, 85, 86, 87, 89,
   90, 92, 93, 95, 96, 98, 99,101,102,104,105,107,109,110,112,114,
  115,117,119,120,122,124,126,127,129,131,133,135,137,138,140,142,
  144,146,148,150,152,154,156,158,160,162,164,167,169,171,173,175,
  177,180,182,184,186,189,191,193,196,198,200,203,205,208,210,213,
  215,218,220,223,225,228,231,233,236,239,241,244,247,249,252,255
};

enum FxId : uint8_t {
  FX_SOLID = 0,
  FX_BREATHE = 1,
  FX_RAINBOW = 2,
  FX_CHASE = 3,
  FX_SPARKLE = 4,
  FX_FIRE = 5,
  FX_METEOR = 6,
  FX_GRADIENT = 7
};

enum SyncState : uint8_t {
  SYNC_IDLE = 0,
  SYNC_READ_HEADERS = 1,
  SYNC_READ_BODY = 2
};

struct StoredLedConfig {
  uint32_t magic;
  char ssid[64];
  char password[64];
  char deviceToken[96];
  char syncUrl[160];
  int16_t defaultLedCount;
  int16_t defaultPin;
};

struct LocalLedSnapshot {
  uint32_t magic;
  uint8_t isOn;
  uint8_t dirtyOn;
  uint8_t brightness;
  uint8_t r;
  uint8_t g;
  uint8_t b;
  uint8_t speed;
  uint8_t smoothness;
  uint8_t pin;
  uint16_t ledCount;
  char effect[16];
};

struct ScannedNetwork {
  String ssid;
  int rssi;
};

const int MAX_SCANNED_NETWORKS = 12;
ScannedNetwork scannedNetworks[MAX_SCANNED_NETWORKS];
int scannedCount = 0;

StoredLedConfig appConfig;
LocalLedSnapshot ledSnapshot;

ESP8266WebServer webServer(80);
DNSServer dnsServer;

Adafruit_NeoPixel* strip = nullptr;
int activePin = -1;
int activeLedCount = 0;

// Target state dari Server / Tombol
bool targetOn = false;
uint8_t targetBri = 180;
uint8_t targetR = 56;
uint8_t targetG = 189;
uint8_t targetB = 248;
uint8_t targetSpeed = 128;
uint8_t targetSmooth = 160;
String targetEffect = "solid";
bool dirtyOnState = false;
uint32_t localActionGen = 0;

// State interpolasi & engine animasi 50 FPS berbasis delta-time (smooth & bebas stutter)
float curBri = 0.0f;
float curR = 56.0f;
float curG = 189.0f;
float curB = 248.0f;
float curSpeed = 128.0f;
float curSmooth = 160.0f;
FxId targetFxId = FX_SOLID;
FxId activeFxId = FX_SOLID;

unsigned long lastFrameAt = 0;
unsigned long lastSolidRefreshAt = 0;
bool ledOutputDirty = true;

// Akumulator fase floating-point kontinyu (bebas wrap-around glitch)
float breatheRad = 0.0f;
float rainbowOffset = 0.0f;
float chasePos = 0.0f;
float meteorPos = 0.0f;
float prevMeteorPos = 0.0f;
float gradShiftRad = 0.0f;
float fireTickAccum = 0.0f;
float sparkleSpawnAccum = 0.0f;
float fxBlend = 1.0f;

// Buffer kerja RGB (skala murni 0..255 sebelum master brightness & Gamma LUT) + cross-fade
uint8_t workR[300];
uint8_t workG[300];
uint8_t workB[300];
uint8_t prevR[300];
uint8_t prevG[300];
uint8_t prevB[300];
uint8_t sparkleState[300]; // Bit 7: 1=naik 0=turun, bit 0..6: level 0..127
uint8_t fireHeat[300];

// Koneksi Keep-Alive persisten & State Machine Non-Blocking
WiFiClient plainClient;
WiFiClientSecure secureClient;
BearSSL::Session tlsSession;

bool syncIsHttps = false;
String syncHost = "";
uint16_t syncPort = 80;
String syncPath = "/api/iot/led-sync";

SyncState syncState = SYNC_IDLE;
unsigned long syncStartedAt = 0;
uint32_t reqGenAtStart = 0;
bool reqWasPost = false;
bool respHeaderDone = false;
int respStatusCode = 0;
int respContentLength = -1;
bool respChunked = false;
bool respConnClose = false;
int respBytesRead = 0;
long respChunkRemaining = -1;
bool respExpectChunkCrlf = false;
bool respChunkDone = false;
String respLineBuf = "";
String respBody = "";
String respRedirectLocation = "";
uint8_t redirectFollowCount = 0;

// Status Portal & Wi-Fi
bool inPortalMode = false;
bool portalAllowAutoRetry = false;
String portalReason = "";
String apSsidName = "";
unsigned long portalEnteredAt = 0;
bool pendingRestart = false;
unsigned long pendingRestartAt = 0;

unsigned long lastSyncTime = 0;
unsigned long pushScheduledAt = 0;
bool pushScheduled = false;
unsigned long lastWifiAttemptAt = 0;
bool wasWifiConnected = false;
int unauthorizedStreak = 0;
bool firstSyncSucceeded = false;
unsigned long lastErrorLogAt = 0;

bool eepromSavePending = false;
unsigned long eepromSaveAt = 0;

// Tombol fisik bawaan FLASH (GPIO 0) untuk toggle cepat offline & masuk Setup
const int FLASH_BUTTON_PIN = 0;
int lastBtnSample = HIGH;
bool btnIsPressed = false;
unsigned long btnStableSince = 0;
unsigned long btnPressedAt = 0;
bool btnHoldTriggered = false;

void enterConfigPortal(const String& reason, bool allowAutoRetry);
void startWiFiNonBlocking();
void parseSyncUrl(const char* rawUrl);
FxId parseFxId(const String& fx);

// -------------------- Helper String & EEPROM --------------------

void safeCopy(char* dest, size_t destSize, const String& src) {
  if (destSize == 0) return;
  size_t len = src.length();
  if (len >= destSize) len = destSize - 1;
  memcpy(dest, src.c_str(), len);
  dest[len] = '\0';
}

String htmlEscape(const String& input) {
  String out;
  out.reserve(input.length() + 16);
  for (size_t i = 0; i < input.length(); i++) {
    char c = input[i];
    if (c == '&') out += F("&amp;");
    else if (c == '<') out += F("&lt;");
    else if (c == '>') out += F("&gt;");
    else if (c == '"') out += F("&quot;");
    else if (c == '\'') out += F("&#39;");
    else out += c;
  }
  return out;
}

String normalizeSyncUrl(String url) {
  url.trim();
  if (url.length() >= 7 && url.substring(0, 7).equalsIgnoreCase("http://")) {
    url = "http://" + url.substring(7);
  } else if (url.length() >= 8 && url.substring(0, 8).equalsIgnoreCase("https://")) {
    url = "https://" + url.substring(8);
  }
  while (url.endsWith("/")) {
    url.remove(url.length() - 1);
  }
  if (url.length() > 0 && !url.endsWith("/api/iot/led-sync")) {
    url += "/api/iot/led-sync";
  }
  return url;
}

bool isSafeWs2812Gpio(int pin) {
  switch (pin) {
    case 0:
    case 2:
    case 4:
    case 5:
    case 12:
    case 13:
    case 14:
    case 15:
      return true;
    default:
      return false;
  }
}

void resetConfigToDefault() {
  memset(&appConfig, 0, sizeof(appConfig));
  appConfig.magic = CONFIG_MAGIC;
  safeCopy(appConfig.syncUrl, sizeof(appConfig.syncUrl), DEFAULT_LED_SYNC_URL);
  appConfig.defaultLedCount = DEFAULT_LED_COUNT;
  appConfig.defaultPin = DEFAULT_LED_PIN;
}

void resetSnapshotToDefault() {
  memset(&ledSnapshot, 0, sizeof(ledSnapshot));
  ledSnapshot.magic = STATE_MAGIC;
  ledSnapshot.isOn = 0;
  ledSnapshot.dirtyOn = 0;
  ledSnapshot.brightness = 180;
  ledSnapshot.r = 56;
  ledSnapshot.g = 189;
  ledSnapshot.b = 248;
  ledSnapshot.speed = 128;
  ledSnapshot.smoothness = 160;
  ledSnapshot.pin = DEFAULT_LED_PIN;
  ledSnapshot.ledCount = DEFAULT_LED_COUNT;
  safeCopy(ledSnapshot.effect, sizeof(ledSnapshot.effect), "solid");
}

void loadConfigAndSnapshot() {
  EEPROM.begin(EEPROM_SIZE);
  EEPROM.get(0, appConfig);
  if (appConfig.magic != CONFIG_MAGIC) {
    resetConfigToDefault();
  } else {
    appConfig.ssid[sizeof(appConfig.ssid) - 1] = '\0';
    appConfig.password[sizeof(appConfig.password) - 1] = '\0';
    appConfig.deviceToken[sizeof(appConfig.deviceToken) - 1] = '\0';
    appConfig.syncUrl[sizeof(appConfig.syncUrl) - 1] = '\0';
    if (strlen(appConfig.syncUrl) == 0) {
      safeCopy(appConfig.syncUrl, sizeof(appConfig.syncUrl), DEFAULT_LED_SYNC_URL);
    }
    if (appConfig.defaultLedCount < 1 || appConfig.defaultLedCount > 300) {
      appConfig.defaultLedCount = DEFAULT_LED_COUNT;
    }
    if (!isSafeWs2812Gpio(appConfig.defaultPin)) {
      appConfig.defaultPin = DEFAULT_LED_PIN;
    }
  }

  EEPROM.get(EEPROM_STATE_ADDR, ledSnapshot);
  if (ledSnapshot.magic != STATE_MAGIC) {
    resetSnapshotToDefault();
    ledSnapshot.pin = (uint8_t)appConfig.defaultPin;
    ledSnapshot.ledCount = (uint16_t)appConfig.defaultLedCount;
  } else {
    ledSnapshot.effect[sizeof(ledSnapshot.effect) - 1] = '\0';
  }

  targetOn = ledSnapshot.isOn != 0;
  dirtyOnState = ledSnapshot.dirtyOn != 0;
  targetBri = ledSnapshot.brightness > 0 ? ledSnapshot.brightness : 180;
  targetR = ledSnapshot.r;
  targetG = ledSnapshot.g;
  targetB = ledSnapshot.b;
  targetSpeed = ledSnapshot.speed;
  targetSmooth = ledSnapshot.smoothness;
  targetEffect = strlen(ledSnapshot.effect) > 0 ? String(ledSnapshot.effect) : "solid";
  targetFxId = parseFxId(targetEffect);
  activeFxId = targetFxId;

  curBri = targetOn ? (float)targetBri : 0.0f;
  curR = (float)targetR;
  curG = (float)targetG;
  curB = (float)targetB;
  curSpeed = (float)targetSpeed;
  curSmooth = (float)targetSmooth;
  parseSyncUrl(appConfig.syncUrl);
}

void saveConfig() {
  appConfig.magic = CONFIG_MAGIC;
  EEPROM.put(0, appConfig);
  EEPROM.commit();
}

void saveSnapshotNow() {
  LocalLedSnapshot nextSnap;
  memset(&nextSnap, 0, sizeof(nextSnap));
  nextSnap.magic = STATE_MAGIC;
  nextSnap.isOn = targetOn ? 1 : 0;
  nextSnap.dirtyOn = dirtyOnState ? 1 : 0;
  nextSnap.brightness = targetBri;
  nextSnap.r = targetR;
  nextSnap.g = targetG;
  nextSnap.b = targetB;
  nextSnap.speed = targetSpeed;
  nextSnap.smoothness = targetSmooth;
  nextSnap.pin = (uint8_t)(activePin >= 0 ? activePin : appConfig.defaultPin);
  nextSnap.ledCount = (uint16_t)(activeLedCount > 0 ? activeLedCount : appConfig.defaultLedCount);
  safeCopy(nextSnap.effect, sizeof(nextSnap.effect), targetEffect);

  if (memcmp(&ledSnapshot, &nextSnap, sizeof(LocalLedSnapshot)) == 0) {
    eepromSavePending = false;
    return;
  }

  ledSnapshot = nextSnap;
  EEPROM.put(EEPROM_STATE_ADDR, ledSnapshot);
  EEPROM.commit();
  eepromSavePending = false;
}

void scheduleSnapshotSave() {
  eepromSavePending = true;
  eepromSaveAt = millis() + EEPROM_SAVE_DELAY_MS;
}

void clearConfig() {
  resetConfigToDefault();
  resetSnapshotToDefault();
  EEPROM.put(0, appConfig);
  EEPROM.put(EEPROM_STATE_ADDR, ledSnapshot);
  EEPROM.commit();
}

bool hasRequiredConfig() {
  return strlen(appConfig.ssid) > 0 &&
         strlen(appConfig.deviceToken) > 0 &&
         strlen(appConfig.syncUrl) > 0;
}

// -------------------- Pengaturan Strip WS2812 & Animasi --------------------

void configureStrip(int pin, int count) {
  if (!isSafeWs2812Gpio(pin)) pin = DEFAULT_LED_PIN;
  if (count < 1) count = 1;
  if (count > 300) count = 300;

  if (strip != nullptr && activePin == pin && activeLedCount == count) {
    return;
  }

  if (strip != nullptr) {
    strip->clear();
    strip->show();
    delete strip;
    strip = nullptr;
  }

  activePin = pin;
  activeLedCount = count;
  strip = new Adafruit_NeoPixel((uint16_t)count, (uint16_t)pin, NEO_GRB + NEO_KHZ800);
  strip->begin();
  strip->clear();
  strip->show();
  ledOutputDirty = true;

  Serial.printf("[LED] Strip WS2812 aktif: %d LED pada GPIO %d\n", activeLedCount, activePin);
}

FxId parseFxId(const String& fx) {
  if (fx == "breathe") return FX_BREATHE;
  if (fx == "rainbow") return FX_RAINBOW;
  if (fx == "chase") return FX_CHASE;
  if (fx == "sparkle") return FX_SPARKLE;
  if (fx == "fire") return FX_FIRE;
  if (fx == "meteor") return FX_METEOR;
  if (fx == "gradient") return FX_GRADIENT;
  return FX_SOLID;
}

unsigned long getTargetFrameIntervalMs() {
  if (activeLedCount > 220) return 30; // ~33 FPS agar aman bagi interrupt Wi-Fi >220 LED
  if (activeLedCount > 120) return 25; // ~40 FPS
  return 20;                           // 50 FPS untuk <= 120 LED
}

inline uint8_t gammaCorrectChannel(uint8_t linearVal, uint8_t sourceVal) {
  if (linearVal == 0) return 0;
  uint8_t g = pgm_read_byte(&GAMMA8_LUT[linearVal]);
  // Floor clamp 1 untuk warna redup yg disengaja agar tidak mendadak padam sebelum 0%
  if (g == 0 && sourceVal >= 16) return 1;
  return g;
}

void colorWheelSmooth(float pos, float smNorm, uint8_t& outR, uint8_t& outG, uint8_t& outB) {
  pos = fmodf(pos, 256.0f);
  if (pos < 0.0f) pos += 256.0f;

  // 1) Spektrum segitiga linear klasik
  float lr = 0.0f, lg = 0.0f, lb = 0.0f;
  float p = 255.0f - pos;
  if (p < 85.0f) {
    lr = 255.0f - p * 3.0f;
    lb = p * 3.0f;
  } else if (p < 170.0f) {
    p -= 85.0f;
    lg = p * 3.0f;
    lb = 255.0f - p * 3.0f;
  } else {
    p -= 170.0f;
    lr = p * 3.0f;
    lg = 255.0f - p * 3.0f;
  }

  // 2) Spektrum kosinus kontinyu 3-fasa (bebas sudut patah R/G/B/Y/C/M)
  float rad = (pos / 256.0f) * 6.2831853f;
  float cr = 127.5f + 127.5f * cosf(rad);
  float cg = 127.5f + 127.5f * cosf(rad - 2.0943951f);
  float cb = 127.5f + 127.5f * cosf(rad - 4.1887902f);

  float r = lr * (1.0f - smNorm) + cr * smNorm;
  float g = lg * (1.0f - smNorm) + cg * smNorm;
  float b = lb * (1.0f - smNorm) + cb * smNorm;

  outR = (uint8_t)constrain((int)lroundf(r), 0, 255);
  outG = (uint8_t)constrain((int)lroundf(g), 0, 255);
  outB = (uint8_t)constrain((int)lroundf(b), 0, 255);
}

void addScaledPixelWork(int idx, uint8_t r, uint8_t g, uint8_t b, float w) {
  if (idx < 0 || idx >= activeLedCount || w <= 0.0f) return;
  if (w > 1.0f) w = 1.0f;
  int nr = workR[idx] + (int)lroundf(r * w);
  int ng = workG[idx] + (int)lroundf(g * w);
  int nb = workB[idx] + (int)lroundf(b * w);
  workR[idx] = (uint8_t)(nr > 255 ? 255 : nr);
  workG[idx] = (uint8_t)(ng > 255 ? 255 : ng);
  workB[idx] = (uint8_t)(nb > 255 ? 255 : nb);
}

void renderLedFrame() {
  if (!strip || activeLedCount <= 0) return;

  unsigned long now = millis();
  unsigned long frameInterval = getTargetFrameIntervalMs();
  if (now - lastFrameAt < frameInterval) return;

  float dt = (lastFrameAt == 0) ? 0.02f : ((float)(now - lastFrameAt) / 1000.0f);
  if (dt < 0.001f) dt = 0.001f;
  if (dt > 0.1f) dt = 0.1f; // Clamp agar tidak melompat kasar setelah gangguan koneksi
  lastFrameAt = now;

  // Deteksi perpindahan efek -> snapshot frame lama untuk cross-fade halus ~380ms
  if (targetFxId != activeFxId) {
    memcpy(prevR, workR, (size_t)activeLedCount);
    memcpy(prevG, workG, (size_t)activeLedCount);
    memcpy(prevB, workB, (size_t)activeLedCount);
    activeFxId = targetFxId;
    fxBlend = 0.0f;
    ledOutputDirty = true;
    if (activeFxId == FX_METEOR || activeFxId == FX_SPARKLE) {
      memset(workR, 0, (size_t)activeLedCount);
      memset(workG, 0, (size_t)activeLedCount);
      memset(workB, 0, (size_t)activeLedCount);
    }
  }

  // Interpolasi eksponensial berbasis dt + skala kemulusan transisi
  float goalBri = targetOn ? (float)targetBri : 0.0f;
  float smNormNow = constrain(curSmooth / 255.0f, 0.0f, 1.0f);
  float transRate = 14.0f - smNormNow * 9.5f; // 0%=cepat (~200ms), 100%=lembut (~650ms)
  float fadeAlpha = 1.0f - expf(-dt * transRate);
  float paramAlpha = 1.0f - expf(-dt * 8.0f);
  bool fading =
      (fxBlend < 1.0f) ||
      (fabsf(goalBri - curBri) >= 0.4f) ||
      (fabsf((float)targetR - curR) >= 0.4f) ||
      (fabsf((float)targetG - curG) >= 0.4f) ||
      (fabsf((float)targetB - curB) >= 0.4f);

  curBri += (goalBri - curBri) * fadeAlpha;
  curR += ((float)targetR - curR) * fadeAlpha;
  curG += ((float)targetG - curG) * fadeAlpha;
  curB += ((float)targetB - curB) * fadeAlpha;
  curSpeed += ((float)targetSpeed - curSpeed) * paramAlpha;
  curSmooth += ((float)targetSmooth - curSmooth) * paramAlpha;

  if (fxBlend < 1.0f) {
    fxBlend += dt * (3.6f - smNormNow * 1.8f);
    if (fxBlend > 1.0f) fxBlend = 1.0f;
  }

  if (!targetOn && curBri < 0.6f) {
    if (curBri > 0.0f || ledOutputDirty) {
      curBri = 0.0f;
      fxBlend = 1.0f;
      ledOutputDirty = false;
      memset(workR, 0, (size_t)activeLedCount);
      memset(workG, 0, (size_t)activeLedCount);
      memset(workB, 0, (size_t)activeLedCount);
      strip->clear();
      strip->show();
    }
    return;
  }

  // Untuk mode "solid" yang sudah selesai transisi, kirim ulang ke strip cukup tiap 500ms
  // agar interrupt Wi-Fi & TLS tidak terganggu.
  if (activeFxId == FX_SOLID && !fading && !ledOutputDirty && (now - lastSolidRefreshAt < 500)) {
    return;
  }
  ledOutputDirty = false;
  if (activeFxId == FX_SOLID) {
    lastSolidRefreshAt = now;
  }

  float briFactor = constrain(curBri / 255.0f, 0.0f, 1.0f);
  float spdNorm = constrain(curSpeed / 255.0f, 0.0f, 1.0f);
  float smNorm = constrain(curSmooth / 255.0f, 0.0f, 1.0f);
  uint8_t baseR = (uint8_t)constrain((int)lroundf(curR), 0, 255);
  uint8_t baseG = (uint8_t)constrain((int)lroundf(curG), 0, 255);
  uint8_t baseB = (uint8_t)constrain((int)lroundf(curB), 0, 255);

  const float TWO_PI_F = 6.2831853f;

  switch (activeFxId) {
    case FX_BREATHE: {
      // Gelombang napas kontinyu: smoothness mengatur kedalaman & kelembutan kurva kosinus
      breatheRad = fmodf(breatheRad + (0.9f + spdNorm * 4.8f) * dt, TWO_PI_F);
      float rawWave = 0.5f - 0.5f * cosf(breatheRad);
      float shapedWave = powf(constrain(rawWave, 0.0f, 1.0f), 1.0f + smNorm * 0.75f);
      float minFloor = 0.04f + (1.0f - smNorm) * 0.20f;
      float pulse = minFloor + (1.0f - minFloor) * shapedWave;
      uint8_t pr = (uint8_t)lroundf(baseR * pulse);
      uint8_t pg = (uint8_t)lroundf(baseG * pulse);
      uint8_t pb = (uint8_t)lroundf(baseB * pulse);
      for (int i = 0; i < activeLedCount; i++) {
        workR[i] = pr;
        workG[i] = pg;
        workB[i] = pb;
      }
      break;
    }

    case FX_RAINBOW: {
      // Smoothness mengatur kurva kosinus spektrum + bentangan gelombang (0.4..1.55 siklus di strip)
      rainbowOffset = fmodf(rainbowOffset + (6.0f + spdNorm * 135.0f) * dt, 256.0f);
      float cycles = 1.55f - smNorm * 1.15f;
      float stepPerLed = (256.0f * cycles) / (float)activeLedCount;
      for (int i = 0; i < activeLedCount; i++) {
        uint8_t wr, wg, wb;
        colorWheelSmooth(((float)i * stepPerLed) + rainbowOffset, smNorm, wr, wg, wb);
        workR[i] = wr;
        workG[i] = wg;
        workB[i] = wb;
      }
      break;
    }

    case FX_CHASE: {
      // Smoothness melebarkan & melembutkan feathering tepi cahaya yang berjalan
      float period = 5.0f + smNorm * 4.5f;
      float pulseWidth = 1.6f + smNorm * 3.4f;
      chasePos = fmodf(chasePos + (0.4f + spdNorm * 15.0f) * dt, period);
      for (int i = 0; i < activeLedCount; i++) {
        float d = fmodf(((float)i) - chasePos + (period * 100.0f), period);
        float intensity = 0.07f;
        if (d < pulseWidth) {
          float normD = d / pulseWidth; // 0..1
          float peak = 0.35f + smNorm * 0.15f;
          float lobe = (normD < peak)
              ? (0.5f + 0.5f * cosf((peak - normD) * 3.1415926f / peak))
              : (0.5f + 0.5f * cosf((normD - peak) * 3.1415926f / (1.0f - peak)));
          intensity = 0.07f + 0.93f * constrain(lobe, 0.0f, 1.0f);
        }
        workR[i] = (uint8_t)lroundf(baseR * intensity);
        workG[i] = (uint8_t)lroundf(baseG * intensity);
        workB[i] = (uint8_t)lroundf(baseB * intensity);
      }
      break;
    }

    case FX_SPARKLE: {
      // Smoothness memperlambat & memperhalus fade-in / fade-out kelap-kelip
      float spawnPerSec = (float)max(2, activeLedCount / 6) * (0.4f + spdNorm * 2.4f);
      sparkleSpawnAccum += spawnPerSec * dt;
      int toSpawn = (int)sparkleSpawnAccum;
      sparkleSpawnAccum -= (float)toSpawn;
      for (int s = 0; s < toSpawn; s++) {
        int idx = (int)random(activeLedCount);
        if ((sparkleState[idx] & 0x7F) < 20) {
          sparkleState[idx] = 0x80 | 2;
        }
      }

      float speedScale = 1.35f - smNorm * 0.75f;
      int deltaStep = max(1, (int)lroundf((100.0f + spdNorm * 280.0f) * speedScale * dt));
      uint8_t hiR = (uint8_t)min(255, (int)baseR + 85);
      uint8_t hiG = (uint8_t)min(255, (int)baseG + 85);
      uint8_t hiB = (uint8_t)min(255, (int)baseB + 85);

      for (int i = 0; i < activeLedCount; i++) {
        uint8_t st = sparkleState[i];
        uint8_t lvl = st & 0x7F;
        bool rising = (st & 0x80) != 0;
        if (rising) {
          int nl = (int)lvl + deltaStep * 2;
          if (nl >= 127) {
            lvl = 127;
            rising = false;
          } else {
            lvl = (uint8_t)nl;
          }
          sparkleState[i] = (rising ? 0x80 : 0x00) | lvl;
        } else if (lvl > 0) {
          int nl = (int)lvl - deltaStep;
          lvl = (uint8_t)(nl > 0 ? nl : 0);
          sparkleState[i] = lvl;
        }

        float rawT = (float)lvl / 127.0f;
        float t = smNorm > 0.2f ? (rawT * rawT * (3.0f - 2.0f * rawT)) : rawT;
        float bg = 0.18f + smNorm * 0.10f;
        workR[i] = (uint8_t)lroundf(baseR * bg * (1.0f - t) + hiR * t);
        workG[i] = (uint8_t)lroundf(baseG * bg * (1.0f - t) + hiG * t);
        workB[i] = (uint8_t)lroundf(baseB * bg * (1.0f - t) + hiB * t);
      }
      break;
    }

    case FX_FIRE: {
      // Update simulasi api + smoothing temporal & spasial berbasis smoothness
      float fireHz = 18.0f + spdNorm * 28.0f;
      fireTickAccum += dt * fireHz;
      int steps = min(3, (int)fireTickAccum);
      fireTickAccum -= (float)steps;

      int cooling = 45;
      int sparking = 85 + (int)(spdNorm * 95.0f);
      for (int st = 0; st < steps; st++) {
        for (int i = 0; i < activeLedCount; i++) {
          int cool = (int)random(0, ((cooling * 10) / activeLedCount) + 2);
          fireHeat[i] = fireHeat[i] > cool ? (uint8_t)(fireHeat[i] - cool) : 0;
        }
        for (int k = activeLedCount - 1; k >= 2; k--) {
          fireHeat[k] = (uint8_t)((fireHeat[k - 1] + fireHeat[k - 2] + fireHeat[k - 2]) / 3);
        }
        if (random(255) < sparking) {
          int y = (int)random(min(7, activeLedCount));
          int nextHeat = (int)fireHeat[y] + (int)random(150, 255);
          fireHeat[y] = (uint8_t)min(255, nextHeat);
        }
      }

      float fireLerp = 1.0f - expf(-dt * (28.0f - smNorm * 18.0f));
      float neighborMix = smNorm * 0.40f;
      for (int j = 0; j < activeLedCount; j++) {
        int prevJ = (j > 0) ? j - 1 : j;
        int nextJ = (j + 1 < activeLedCount) ? j + 1 : j;
        float smoothHeat =
            (float)fireHeat[j] * (1.0f - neighborMix) +
            0.5f * ((float)fireHeat[prevJ] + (float)fireHeat[nextJ]) * neighborMix;
        uint8_t t192 = (uint8_t)((lroundf(smoothHeat) * 191) / 255);
        uint8_t heatRamp = (t192 & 0x3F) << 2;
        uint8_t fr, fg, fb;
        if (t192 > 0x80) {
          fr = 255; fg = 255; fb = heatRamp;
        } else if (t192 > 0x40) {
          fr = 255; fg = heatRamp; fb = 0;
        } else {
          fr = heatRamp; fg = 0; fb = 0;
        }
        workR[j] = (uint8_t)lroundf(workR[j] + ((float)fr - workR[j]) * fireLerp);
        workG[j] = (uint8_t)lroundf(workG[j] + ((float)fg - workG[j]) * fireLerp);
        workB[j] = (uint8_t)lroundf(workB[j] + ((float)fb - workB[j]) * fireLerp);
      }
      break;
    }

    case FX_METEOR: {
      // Ekor meluruh halus (durasi & aura lembut dikontrol smoothness) + kepala sub-pixel
      float decayRate = (4.8f - smNorm * 3.1f) + spdNorm * 3.5f;
      float decay = expf(-dt * decayRate);
      for (int i = 0; i < activeLedCount; i++) {
        if (workR[i] > 0) {
          int nr = (int)lroundf(workR[i] * decay);
          workR[i] = (uint8_t)(nr >= workR[i] ? workR[i] - 1 : nr);
        }
        if (workG[i] > 0) {
          int ng = (int)lroundf(workG[i] * decay);
          workG[i] = (uint8_t)(ng >= workG[i] ? workG[i] - 1 : ng);
        }
        if (workB[i] > 0) {
          int nb = (int)lroundf(workB[i] * decay);
          workB[i] = (uint8_t)(nb >= workB[i] ? workB[i] - 1 : nb);
        }
      }

      prevMeteorPos = meteorPos;
      float advance = (1.8f + spdNorm * 32.0f) * dt;
      meteorPos += advance;
      while (meteorPos >= (float)activeLedCount) {
        meteorPos -= (float)activeLedCount;
      }

      int startLed = (int)floorf(prevMeteorPos);
      int totalHops = max(1, (int)ceilf(advance));
      for (int h = 0; h < totalHops; h++) {
        int segIdx = (startLed + h) % activeLedCount;
        float w = (h == totalHops - 1) ? 0.85f : 0.75f;
        addScaledPixelWork(segIdx, baseR, baseG, baseB, w);
      }
      int idx0 = (int)floorf(meteorPos) % activeLedCount;
      int idx1 = (idx0 + 1) % activeLedCount;
      int idxPrev = (idx0 - 1 + activeLedCount) % activeLedCount;
      float frac = meteorPos - floorf(meteorPos);
      addScaledPixelWork(idxPrev, baseR, baseG, baseB, smNorm * 0.35f);
      addScaledPixelWork(idx0, baseR, baseG, baseB, 1.0f - frac * 0.45f);
      addScaledPixelWork(idx1, baseR, baseG, baseB, 0.25f + frac * 0.75f);
      break;
    }

    case FX_GRADIENT: {
      // Smoothness melebarkan gelombang gradasi & memperkaya transisi pastel tengah
      uint8_t secR = baseB;
      uint8_t secG = baseR;
      uint8_t secB = baseG;
      float cycles = 1.55f - smNorm * 1.10f;
      gradShiftRad = fmodf(gradShiftRad + (0.45f + spdNorm * 4.2f) * dt, TWO_PI_F);
      for (int i = 0; i < activeLedCount; i++) {
        float t = 0.5f + 0.5f * sinf(gradShiftRad + ((float)i / (float)activeLedCount) * TWO_PI_F * cycles);
        workR[i] = (uint8_t)lroundf(baseR * (1.0f - t) + secR * t);
        workG[i] = (uint8_t)lroundf(baseG * (1.0f - t) + secG * t);
        workB[i] = (uint8_t)lroundf(baseB * (1.0f - t) + secB * t);
      }
      break;
    }

    case FX_SOLID:
    default: {
      for (int i = 0; i < activeLedCount; i++) {
        workR[i] = baseR;
        workG[i] = baseG;
        workB[i] = baseB;
      }
      break;
    }
  }

  // Smoothstep curve untuk transisi antar-efek agar pergantian mode tidak menyentak
  float mixT = fxBlend * fxBlend * (3.0f - 2.0f * fxBlend);
  float invMixT = 1.0f - mixT;

  for (int i = 0; i < activeLedCount; i++) {
    uint8_t srcR = workR[i];
    uint8_t srcG = workG[i];
    uint8_t srcB = workB[i];
    if (fxBlend < 1.0f) {
      srcR = (uint8_t)lroundf(prevR[i] * invMixT + workR[i] * mixT);
      srcG = (uint8_t)lroundf(prevG[i] * invMixT + workG[i] * mixT);
      srcB = (uint8_t)lroundf(prevB[i] * invMixT + workB[i] * mixT);
    }

    uint8_t linR = (uint8_t)constrain((int)lroundf(srcR * briFactor), 0, 255);
    uint8_t linG = (uint8_t)constrain((int)lroundf(srcG * briFactor), 0, 255);
    uint8_t linB = (uint8_t)constrain((int)lroundf(srcB * briFactor), 0, 255);

    strip->setPixelColor(
        i,
        strip->Color(
            gammaCorrectChannel(linR, srcR),
            gammaCorrectChannel(linG, srcG),
            gammaCorrectChannel(linB, srcB)));
  }

  strip->show();
  yield();
}

// -------------------- Tombol Bawaan NodeMCU (FLASH / GPIO 0) --------------------

void handleFlashButton() {
  // Jika pengguna memakai GPIO 0 sebagai pin Data LED, nonaktifkan pembacaan tombol FLASH
  if (activePin == FLASH_BUTTON_PIN) return;

  unsigned long now = millis();
  int raw = digitalRead(FLASH_BUTTON_PIN);
  if (raw != lastBtnSample) {
    lastBtnSample = raw;
    btnStableSince = now;
    return;
  }

  if (!btnIsPressed && raw == LOW && (now - btnStableSince >= 35)) {
    btnIsPressed = true;
    btnPressedAt = now;
    btnHoldTriggered = false;
  } else if (btnIsPressed) {
    if (!inPortalMode && !btnHoldTriggered && (now - btnPressedAt >= 5000)) {
      btnHoldTriggered = true;
      enterConfigPortal("Masuk Mode Setup via tahan tombol FLASH (5 detik).", true);
      return;
    }
    if (raw == HIGH && (now - btnStableSince >= 40)) {
      btnIsPressed = false;
      if (!btnHoldTriggered) {
        // Ketukan singkat -> toggle ON/OFF langsung (jalan meski Wi-Fi mati!)
        targetOn = !targetOn;
        dirtyOnState = true;
        ledOutputDirty = true;
        localActionGen++;
        pushScheduled = true;
        pushScheduledAt = now + 120;
        scheduleSnapshotSave();
        Serial.printf("[BTN] FLASH ditekan -> LED %s\n", targetOn ? "ON" : "OFF");
      }
    }
  }
}

// -------------------- Captive Portal (Access Point Setup) --------------------

void scanNearbyWiFi() {
  scannedCount = 0;
  WiFi.softAPdisconnect(true);
  WiFi.disconnect(false);
  WiFi.mode(WIFI_STA);
  delay(80);

  int found = WiFi.scanNetworks(false, false);
  for (int i = 0; i < found && scannedCount < MAX_SCANNED_NETWORKS; i++) {
    String candidate = WiFi.SSID(i);
    if (candidate.length() == 0) continue;
    bool dup = false;
    for (int j = 0; j < scannedCount; j++) {
      if (scannedNetworks[j].ssid == candidate) {
        dup = true;
        break;
      }
    }
    if (!dup) {
      scannedNetworks[scannedCount].ssid = candidate;
      scannedNetworks[scannedCount].rssi = WiFi.RSSI(i);
      scannedCount++;
    }
  }
  WiFi.scanDelete();
}

String buildPortalPage(const String& errorMsg) {
  String page;
  page.reserve(4600);
  page += F("<!DOCTYPE html><html lang='id'><head><meta charset='UTF-8'>");
  page += F("<meta name='viewport' content='width=device-width,initial-scale=1'>");
  page += F("<title>Setup Smart LED WS2812</title>");
  page += F("<style>");
  page += F("*{box-sizing:border-box;font-family:system-ui,-apple-system,sans-serif}");
  page += F("body{margin:0;padding:16px;background:#090d16;color:#e2e8f0}");
  page += F(".card{max-width:440px;margin:0 auto;background:#111827;border:1px solid #1f2937;border-radius:14px;padding:18px}");
  page += F("h1{margin:0 0 6px;font-size:18px;color:#38bdf8}");
  page += F("p.sub{margin:0 0 14px;font-size:12px;color:#94a3b8;line-height:1.45}");
  page += F(".alert{padding:10px 12px;border-radius:10px;font-size:12px;margin-bottom:14px;line-height:1.45}");
  page += F(".warn{background:#422006;border:1px solid #92400e;color:#fde68a}");
  page += F(".err{background:#450a0a;border:1px solid #991b1b;color:#fecaca}");
  page += F("label{display:block;font-size:12px;font-weight:600;margin:10px 0 4px;color:#cbd5e1}");
  page += F("input[type=text],input[type=password],input[type=number]{width:100%;padding:10px;border-radius:8px;border:1px solid #334155;background:#020617;color:#f8fafc;font-size:13px}");
  page += F(".nets{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 10px}");
  page += F(".chip{padding:5px 9px;border-radius:999px;border:1px solid #334155;background:#0f172a;color:#cbd5e1;font-size:11px;cursor:pointer}");
  page += F(".row{display:flex;align-items:center;gap:8px;margin-top:6px;font-size:12px;color:#94a3b8;font-weight:400}");
  page += F(".row input{width:auto;margin:0}");
  page += F("button.btn{width:100%;margin-top:16px;padding:11px;border:0;border-radius:9px;background:#38bdf8;color:#082f49;font-weight:700;font-size:14px;cursor:pointer}");
  page += F(".hint{font-size:11px;color:#64748b;margin-top:4px}");
  page += F("</style></head><body><div class='card'>");
  page += F("<h1>Smart Home AI • Setup Smart LED (WLED)</h1>");
  page += F("<p class='sub'>Isi jaringan Wi-Fi dan Device Token WLED dari tab <b>WLED</b> di Web Dashboard.</p>");

  if (portalReason.length() > 0) {
    page += F("<div class='alert warn'>");
    page += htmlEscape(portalReason);
    page += F("</div>");
  }
  if (errorMsg.length() > 0) {
    page += F("<div class='alert err'>");
    page += htmlEscape(errorMsg);
    page += F("</div>");
  }

  page += F("<form method='POST' action='/save'>");
  page += F("<label>Pilih Wi-Fi (2.4 GHz)</label>");
  if (scannedCount > 0) {
    page += F("<div class='nets'>");
    for (int i = 0; i < scannedCount; i++) {
      page += F("<button type='button' class='chip' onclick=\"document.getElementById('ssid').value=this.dataset.s\" data-s=\"");
      page += htmlEscape(scannedNetworks[i].ssid);
      page += F("\">");
      page += htmlEscape(scannedNetworks[i].ssid);
      page += F(" (");
      page += String(scannedNetworks[i].rssi);
      page += F("dBm)</button>");
    }
    page += F("</div>");
  }

  page += F("<label for='ssid'>Nama Wi-Fi (SSID)</label>");
  page += F("<input id='ssid' name='ssid' type='text' required maxlength='63' value=\"");
  page += htmlEscape(String(appConfig.ssid));
  page += F("\" placeholder='Contoh: WiFi_Rumah'>");

  page += F("<label for='pass'>Password Wi-Fi</label>");
  page += F("<input id='pass' name='password' type='password' maxlength='63' placeholder='Kosongkan jika ingin memakai password lama'>");
  page += F("<label class='row'><input type='checkbox' onclick=\"var p=document.getElementById('pass');p.type=this.checked?'text':'password'\"> Tampilkan password</label>");

  page += F("<label for='token'>Device Token WLED (dari Tab WLED)</label>");
  page += F("<input id='token' name='token' type='text' required maxlength='95' value=\"");
  page += htmlEscape(String(appConfig.deviceToken));
  page += F("\" placeholder='Salin token unit WLED di sini'>");

  page += F("<label for='url'>URL Server Sync (/api/iot/led-sync)</label>");
  page += F("<input id='url' name='sync_url' type='text' required maxlength='159' value=\"");
  page += htmlEscape(String(appConfig.syncUrl));
  page += F("\">");
  page += F("<div class='hint'>Contoh Vercel: https://domain-kamu.vercel.app/api/iot/led-sync</div>");

  page += F("<label for='ledn'>Jumlah LED Awal (1-300)</label>");
  page += F("<input id='ledn' name='led_count' type='number' min='1' max='300' value='");
  page += String(appConfig.defaultLedCount);
  page += F("'>");

  page += F("<button class='btn' type='submit'>Simpan &amp; Hubungkan</button>");
  page += F("</form></div></body></html>");
  return page;
}

void handlePortalRoot() {
  webServer.send(200, "text/html", buildPortalPage(""));
}

void handlePortalSave() {
  if (pendingRestart) {
    webServer.send(200, "text/plain", "Restarting...");
    return;
  }

  String ssid = webServer.arg("ssid");
  String password = webServer.arg("password");
  String token = webServer.arg("token");
  String syncUrl = normalizeSyncUrl(webServer.arg("sync_url"));
  int ledCountVal = webServer.arg("led_count").toInt();
  token.trim();

  if (ssid.length() == 0) {
    webServer.send(400, "text/html", buildPortalPage("Nama Wi-Fi (SSID) wajib diisi."));
    return;
  }
  if (token.length() == 0) {
    webServer.send(400, "text/html", buildPortalPage("Device Token WLED wajib diisi."));
    return;
  }
  if (!syncUrl.startsWith("http://") && !syncUrl.startsWith("https://")) {
    webServer.send(400, "text/html", buildPortalPage("URL Server Sync harus diawali http:// atau https://"));
    return;
  }
  String syncUrlLower = syncUrl;
  syncUrlLower.toLowerCase();
  if (syncUrlLower.indexOf("localhost") >= 0 || syncUrlLower.indexOf("127.0.0.1") >= 0) {
    webServer.send(400, "text/html", buildPortalPage("Jangan pakai localhost/127.0.0.1 karena NodeMCU tidak bisa mengakses localhost PC. Gunakan IP LAN PC (mis. http://192.168.0.163:3000/api/iot/led-sync) atau URL Vercel https://..."));
    return;
  }
  if (ledCountVal < 1 || ledCountVal > 300) ledCountVal = DEFAULT_LED_COUNT;

  bool sameSsid = (ssid == String(appConfig.ssid));
  if (password.length() == 0 && sameSsid && strlen(appConfig.password) > 0) {
    password = String(appConfig.password);
  }

  safeCopy(appConfig.ssid, sizeof(appConfig.ssid), ssid);
  safeCopy(appConfig.password, sizeof(appConfig.password), password);
  safeCopy(appConfig.deviceToken, sizeof(appConfig.deviceToken), token);
  safeCopy(appConfig.syncUrl, sizeof(appConfig.syncUrl), syncUrl);
  appConfig.defaultLedCount = (int16_t)ledCountVal;
  saveConfig();

  webServer.sendHeader("Connection", "close");
  webServer.send(200, "text/html",
                 F("<!DOCTYPE html><html><body style='background:#090d16;color:#e2e8f0;font-family:sans-serif;text-align:center;padding:30px'><h2 style='color:#38bdf8'>Konfigurasi WLED Tersimpan!</h2><p>NodeMCU sedang restart untuk menyambung ke Wi-Fi...</p></body></html>"));
  pendingRestart = true;
  pendingRestartAt = millis() + 1400;
}

void handleCaptiveRedirect() {
  webServer.sendHeader("Location", "http://192.168.4.1/", true);
  webServer.send(302, "text/plain", "");
}

void enterConfigPortal(const String& reason, bool allowAutoRetry) {
  if (inPortalMode) return;
  if (syncState != SYNC_IDLE) {
    netClient().stop();
    syncState = SYNC_IDLE;
  }
  saveSnapshotNow();
  inPortalMode = true;
  portalAllowAutoRetry = allowAutoRetry && hasRequiredConfig();
  portalEnteredAt = millis();
  pendingRestart = false;
  portalReason = reason;
  unauthorizedStreak = 0;

  scanNearbyWiFi();

  uint16_t chipSuffix = (uint16_t)(ESP.getChipId() & 0xFFFF);
  char apBuf[32];
  snprintf(apBuf, sizeof(apBuf), "SmartLED-Setup-%04X", chipSuffix);
  apSsidName = String(apBuf);

  IPAddress apIP(192, 168, 4, 1);
  IPAddress netMask(255, 255, 255, 0);
  WiFi.mode(WIFI_AP);
  WiFi.softAPConfig(apIP, apIP, netMask);
  WiFi.softAP(apSsidName.c_str());

  dnsServer.setErrorReplyCode(DNSReplyCode::NoError);
  dnsServer.start(53, "*", apIP);

  webServer.on("/", HTTP_GET, handlePortalRoot);
  webServer.on("/save", HTTP_POST, handlePortalSave);
  webServer.on("/favicon.ico", HTTP_GET, []() { webServer.send(204, "text/plain", ""); });
  webServer.on("/generate_204", HTTP_GET, handleCaptiveRedirect);
  webServer.on("/hotspot-detect.html", HTTP_GET, handleCaptiveRedirect);
  webServer.on("/connecttest.txt", HTTP_GET, handleCaptiveRedirect);
  webServer.on("/ncsi.txt", HTTP_GET, handleCaptiveRedirect);
  webServer.onNotFound(handleCaptiveRedirect);
  webServer.begin();

  Serial.println("[PORTAL] AP Aktif: " + apSsidName + " -> http://192.168.4.1");
}

// -------------------- Koneksi Wi-Fi & Sync JSON LED --------------------

void startWiFiNonBlocking() {
  if (!hasRequiredConfig()) return;
  lastWifiAttemptAt = millis();
  Serial.printf("[WIFI] Menyambung ke \"%s\"...\n", appConfig.ssid);
  WiFi.persistent(false);
  WiFi.mode(WIFI_STA);
  WiFi.setSleepMode(WIFI_NONE_SLEEP);
  WiFi.setAutoReconnect(true);
  if (strlen(appConfig.password) > 0) {
    WiFi.begin(appConfig.ssid, appConfig.password);
  } else {
    WiFi.begin(appConfig.ssid);
  }
}

int skipJsonWs(const String& s, int pos, int limit) {
  while (pos < limit && (s[pos] == ' ' || s[pos] == '\t' || s[pos] == '\r' || s[pos] == '\n')) {
    pos++;
  }
  return pos;
}

int findJsonKeyStart(const String& s, const char* key, int limit) {
  String needle = String("\"") + key + "\"";
  int idx = s.indexOf(needle);
  if (idx < 0 || idx + (int)needle.length() >= limit) return -1;
  int after = skipJsonWs(s, idx + (int)needle.length(), limit);
  if (after < limit && s[after] == ':') {
    return skipJsonWs(s, after + 1, limit);
  }
  return -1;
}

bool readJsonBool(const String& s, const char* key, bool fallback) {
  int limit = (int)s.length();
  int p = findJsonKeyStart(s, key, limit);
  if (p < 0) return fallback;
  if (p + 4 <= limit && s.substring(p, p + 4) == "true") return true;
  if (p + 5 <= limit && s.substring(p, p + 5) == "false") return false;
  return fallback;
}

int readJsonInt(const String& s, const char* key, int fallback) {
  int limit = (int)s.length();
  int p = findJsonKeyStart(s, key, limit);
  if (p < 0 || p >= limit) return fallback;
  bool neg = false;
  if (s[p] == '-') {
    neg = true;
    p++;
  }
  int res = 0;
  bool hasDigit = false;
  while (p < limit && s[p] >= '0' && s[p] <= '9') {
    hasDigit = true;
    res = res * 10 + (s[p] - '0');
    p++;
  }
  if (!hasDigit) return fallback;
  return neg ? -res : res;
}

String readJsonString(const String& s, const char* key, const String& fallback) {
  int limit = (int)s.length();
  int p = findJsonKeyStart(s, key, limit);
  if (p < 0 || p >= limit || s[p] != '"') return fallback;
  int endQuote = s.indexOf('"', p + 1);
  if (endQuote < 0) return fallback;
  return s.substring(p + 1, endQuote);
}

void applyLedPayload(const String& payload, uint32_t genAtStart) {
  if (!readJsonBool(payload, "ok", false)) return;

  int nextPin = readJsonInt(payload, "pin", activePin);
  int nextCount = readJsonInt(payload, "n", activeLedCount);
  configureStrip(nextPin, nextCount);

  bool srvOn = readJsonBool(payload, "on", targetOn);
  int srvBri = constrain(readJsonInt(payload, "bri", targetBri), 1, 255);
  int srvR = constrain(readJsonInt(payload, "r", targetR), 0, 255);
  int srvG = constrain(readJsonInt(payload, "g", targetG), 0, 255);
  int srvB = constrain(readJsonInt(payload, "b", targetB), 0, 255);
  int srvSpd = constrain(readJsonInt(payload, "spd", targetSpeed), 0, 255);
  int srvSm = constrain(readJsonInt(payload, "sm", targetSmooth), 0, 255);
  String srvFx = readJsonString(payload, "fx", targetEffect);

  bool changed = false;

  // Hanya terapkan "on" dari server jika tidak ada antrean perubahan tombol fisik
  if (!dirtyOnState && localActionGen == genAtStart) {
    if (targetOn != srvOn) {
      targetOn = srvOn;
      changed = true;
    }
  }

  if (targetBri != (uint8_t)srvBri ||
      targetR != (uint8_t)srvR ||
      targetG != (uint8_t)srvG ||
      targetB != (uint8_t)srvB ||
      targetSpeed != (uint8_t)srvSpd ||
      targetSmooth != (uint8_t)srvSm ||
      targetEffect != srvFx) {
    targetBri = (uint8_t)srvBri;
    targetR = (uint8_t)srvR;
    targetG = (uint8_t)srvG;
    targetB = (uint8_t)srvB;
    targetSpeed = (uint8_t)srvSpd;
    targetSmooth = (uint8_t)srvSm;
    targetEffect = srvFx;
    targetFxId = parseFxId(srvFx);
    changed = true;
  }

  if (changed) {
    ledOutputDirty = true;
    scheduleSnapshotSave();
    Serial.printf("[SYNC] ON=%d RGB=(%d,%d,%d) BRI=%d FX=%s SPD=%d SM=%d\n",
                  targetOn ? 1 : 0, targetR, targetG, targetB, targetBri,
                  targetEffect.c_str(), targetSpeed, targetSmooth);
  }
}

void parseSyncUrl(const char* rawUrl) {
  String url = String(rawUrl);
  url.trim();
  String lower = url;
  lower.toLowerCase();
  if (lower.startsWith("https://")) {
    syncIsHttps = true;
    syncPort = 443;
    url = url.substring(8);
  } else if (lower.startsWith("http://")) {
    syncIsHttps = false;
    syncPort = 80;
    url = url.substring(7);
  } else {
    syncHost = "";
    return;
  }

  int slashIdx = url.indexOf('/');
  String hostPort = (slashIdx >= 0) ? url.substring(0, slashIdx) : url;
  syncPath = (slashIdx >= 0) ? url.substring(slashIdx) : "/";
  if (syncPath.length() == 0) syncPath = "/";

  int colonIdx = hostPort.indexOf(':');
  if (colonIdx > 0) {
    syncHost = hostPort.substring(0, colonIdx);
    int parsedPort = hostPort.substring(colonIdx + 1).toInt();
    if (parsedPort > 0 && parsedPort <= 65535) {
      syncPort = (uint16_t)parsedPort;
    }
  } else {
    syncHost = hostPort;
  }
  syncHost.trim();
}

WiFiClient& netClient() {
  if (syncIsHttps) {
    return (WiFiClient&)secureClient;
  }
  return plainClient;
}

void resetAsyncParserState(uint32_t genAtStart, bool wasPost) {
  reqGenAtStart = genAtStart;
  reqWasPost = wasPost;
  syncStartedAt = millis();
  respHeaderDone = false;
  respStatusCode = 0;
  respContentLength = -1;
  respChunked = false;
  respConnClose = false;
  respBytesRead = 0;
  respChunkRemaining = -1;
  respExpectChunkCrlf = false;
  respChunkDone = false;
  respLineBuf = "";
  respBody = "";
  respBody.reserve(192);
  respRedirectLocation = "";
}

void finalizeAsyncSync() {
  WiFiClient& client = netClient();
  if (respConnClose || (!respChunked && respContentLength < 0)) {
    client.stop();
  }
  syncState = SYNC_IDLE;
  lastSyncTime = millis();

  if (respStatusCode == 200) {
    unauthorizedStreak = 0;
    redirectFollowCount = 0;
    if (!firstSyncSucceeded) {
      firstSyncSucceeded = true;
      Serial.println("[OK] Sync pertama ke server WLED berhasil! Status di Web sekarang Online.");
    }
    if (reqWasPost && localActionGen == reqGenAtStart) {
      dirtyOnState = false;
      scheduleSnapshotSave();
    }
    applyLedPayload(respBody, reqGenAtStart);
    return;
  }

  if (respStatusCode == 401) {
    client.stop();
    unauthorizedStreak++;
    Serial.printf("[ERR] HTTP 401 Token WLED salah (%d/%d).\n",
                  unauthorizedStreak, MAX_UNAUTHORIZED_BEFORE_PORTAL);
    if (unauthorizedStreak >= MAX_UNAUTHORIZED_BEFORE_PORTAL) {
      enterConfigPortal("Device Token WLED ditolak server (HTTP 401).", false);
    }
    return;
  }

  if ((respStatusCode == 301 || respStatusCode == 302 ||
       respStatusCode == 307 || respStatusCode == 308) &&
      respRedirectLocation.length() > 0 &&
      redirectFollowCount < 2) {
    client.stop();
    redirectFollowCount++;
    String nextLoc = respRedirectLocation;
    if (nextLoc.startsWith("/")) {
      syncPath = nextLoc;
    } else if (nextLoc.startsWith("http://") || nextLoc.startsWith("https://")) {
      parseSyncUrl(nextLoc.c_str());
    }
    Serial.printf("[NET] Ikuti redirect HTTP %d -> %s%s\n",
                  respStatusCode, syncHost.c_str(), syncPath.c_str());
    lastSyncTime = millis() - SYNC_INTERVAL_MS;
    return;
  }

  client.stop();
  unsigned long nowErr = millis();
  if (nowErr - lastErrorLogAt >= 4000) {
    lastErrorLogAt = nowErr;
    Serial.printf("[ERR] Sync WLED gagal, HTTP: %d | Heap: %u | Host: %s\n",
                  respStatusCode, ESP.getFreeHeap(), syncHost.c_str());
  }
}

void startAsyncSync() {
  if (WiFi.status() != WL_CONNECTED || syncHost.length() == 0) return;

  uint32_t genAtStart = localActionGen;
  bool needPost = dirtyOnState;

  WiFiClient& client = netClient();
  if (!client.connected()) {
    // Pastikan LED mendapat frame segar sebelum koneksi TCP/TLS baru dibuka
    renderLedFrame();
    if (syncIsHttps) {
      secureClient.setInsecure();
      secureClient.setSession(&tlsSession);
      secureClient.setBufferSizes(4096, 512);
      secureClient.setTimeout(NET_CONNECT_TIMEOUT_MS);
    } else {
      plainClient.setTimeout(NET_CONNECT_TIMEOUT_MS);
    }
    client.setNoDelay(true);
    if (!client.connect(syncHost.c_str(), syncPort)) {
      unsigned long nowErr = millis();
      if (nowErr - lastErrorLogAt >= 4000) {
        lastErrorLogAt = nowErr;
        Serial.printf("[ERR] Gagal konek ke %s:%u | Heap: %u\n",
                      syncHost.c_str(), syncPort, ESP.getFreeHeap());
      }
      client.stop();
      lastSyncTime = millis();
      return;
    }
  }

  String postBody;
  if (needPost) {
    postBody = String("{\"on\":") + (targetOn ? "true" : "false") + "}";
  }

  String req;
  req.reserve(320);
  req += needPost ? F("POST ") : F("GET ");
  req += syncPath;
  req += F(" HTTP/1.1\r\nHost: ");
  req += syncHost;
  if ((syncIsHttps && syncPort != 443) || (!syncIsHttps && syncPort != 80)) {
    req += ':';
    req += String(syncPort);
  }
  req += F("\r\nConnection: keep-alive\r\nAccept: application/json\r\nx-device-token: ");
  req += appConfig.deviceToken;
  if (needPost) {
    req += F("\r\nContent-Type: application/json\r\nContent-Length: ");
    req += String(postBody.length());
    req += F("\r\n\r\n");
    req += postBody;
  } else {
    req += F("\r\n\r\n");
  }

  size_t sent = client.write((const uint8_t*)req.c_str(), req.length());
  if (sent != req.length()) {
    client.stop();
    lastSyncTime = millis();
    return;
  }

  resetAsyncParserState(genAtStart, needPost);
  syncState = SYNC_READ_HEADERS;
}

void handleHeaderLine(const String& rawLine) {
  if (respStatusCode == 0) {
    int sp = rawLine.indexOf(' ');
    if (sp > 0) {
      respStatusCode = rawLine.substring(sp + 1).toInt();
    }
    return;
  }

  String lower = rawLine;
  lower.toLowerCase();
  if (lower.startsWith("content-length:")) {
    respContentLength = rawLine.substring(15).toInt();
  } else if (lower.startsWith("transfer-encoding:") && lower.indexOf("chunked") >= 0) {
    respChunked = true;
  } else if (lower.startsWith("connection:") && lower.indexOf("close") >= 0) {
    respConnClose = true;
  } else if (lower.startsWith("location:")) {
    respRedirectLocation = rawLine.substring(9);
    respRedirectLocation.trim();
  }
}

void processAsyncSync() {
  if (syncState == SYNC_IDLE) return;

  WiFiClient& client = netClient();
  if ((long)(millis() - syncStartedAt) >= (long)NET_RESPONSE_TIMEOUT_MS) {
    client.stop();
    syncState = SYNC_IDLE;
    lastSyncTime = millis();
    unsigned long nowErr = millis();
    if (nowErr - lastErrorLogAt >= 4000) {
      lastErrorLogAt = nowErr;
      Serial.println(F("[ERR] Timeout menunggu balasan server WLED."));
    }
    return;
  }

  int budget = 512;
  while (budget-- > 0 && client.available() > 0) {
    int ch = client.read();
    if (ch < 0) break;
    char c = (char)ch;

    if (syncState == SYNC_READ_HEADERS) {
      if (c == '\r') continue;
      if (c == '\n') {
        if (respLineBuf.length() == 0) {
          respHeaderDone = true;
          if (!respChunked && respContentLength == 0) {
            finalizeAsyncSync();
            return;
          }
          syncState = SYNC_READ_BODY;
        } else {
          handleHeaderLine(respLineBuf);
          respLineBuf = "";
        }
      } else if (respLineBuf.length() < 320) {
        respLineBuf += c;
      }
      continue;
    }

    // SYNC_READ_BODY
    if (respChunked) {
      if (respExpectChunkCrlf) {
        if (c == '\n') {
          respExpectChunkCrlf = false;
          respChunkRemaining = -1;
        }
        continue;
      }
      if (respChunkRemaining < 0) {
        if (c == '\r') continue;
        if (c == '\n') {
          respLineBuf.trim();
          int semi = respLineBuf.indexOf(';');
          String hexLen = (semi >= 0) ? respLineBuf.substring(0, semi) : respLineBuf;
          hexLen.trim();
          long len = strtol(hexLen.c_str(), nullptr, 16);
          respLineBuf = "";
          if (len <= 0) {
            respChunkDone = true;
            // Konsumsi sisa CRLF trailer di buffer bila sudah tiba
            while (client.available() > 0 && client.peek() <= ' ') {
              client.read();
            }
            finalizeAsyncSync();
            return;
          }
          respChunkRemaining = len;
        } else if (respLineBuf.length() < 24) {
          respLineBuf += c;
        }
      } else {
        if (respBody.length() < 1024) {
          respBody += c;
        }
        respChunkRemaining--;
        if (respChunkRemaining == 0) {
          respExpectChunkCrlf = true;
        }
      }
    } else {
      if (respBody.length() < 1024) {
        respBody += c;
      }
      respBytesRead++;
      if (respContentLength >= 0 && respBytesRead >= respContentLength) {
        finalizeAsyncSync();
        return;
      }
    }
  }

  // Jika server menutup koneksi tanpa Content-Length (Connection: close), selesaikan body
  if (syncState == SYNC_READ_BODY && !client.connected() && !client.available()) {
    finalizeAsyncSync();
  }
}

void handleSerialCommands() {
  if (!Serial.available()) return;
  String cmd = Serial.readStringUntil('\n');
  cmd.trim();
  cmd.toUpperCase();
  if (cmd == "SETUP") {
    enterConfigPortal("Diminta melalui Serial Monitor.", true);
  } else if (cmd == "RESET") {
    clearConfig();
    delay(250);
    ESP.restart();
  }
}

void setup() {
  Serial.begin(115200);
  delay(80);
  Serial.println("\n=== Smart Home AI - NodeMCU Smart LED (WS2812) ===");

  pinMode(FLASH_BUTTON_PIN, INPUT_PULLUP);
  loadConfigAndSnapshot();

  int initPin = isSafeWs2812Gpio(ledSnapshot.pin) ? ledSnapshot.pin : appConfig.defaultPin;
  int initCount = (ledSnapshot.ledCount >= 1 && ledSnapshot.ledCount <= 300)
                      ? ledSnapshot.ledCount
                      : appConfig.defaultLedCount;
  configureStrip(initPin, initCount);

  if (!hasRequiredConfig()) {
    enterConfigPortal("Konfigurasi awal Smart LED. Masukkan Wi-Fi & Device Token WLED.", false);
    return;
  }

  Serial.printf("[CFG] Sync URL: %s\n", appConfig.syncUrl);
  startWiFiNonBlocking();
}

void loop() {
  handleSerialCommands();
  handleFlashButton();
  renderLedFrame();

  if (eepromSavePending && (long)(millis() - eepromSaveAt) >= 0) {
    saveSnapshotNow();
  }

  if (inPortalMode) {
    dnsServer.processNextRequest();
    webServer.handleClient();

    if (pendingRestart && (long)(millis() - pendingRestartAt) >= 0) {
      saveSnapshotNow();
      delay(50);
      ESP.restart();
    }

    if (portalAllowAutoRetry && !pendingRestart &&
        WiFi.softAPgetStationNum() == 0 &&
        (millis() - portalEnteredAt >= PORTAL_AUTO_RETRY_MS)) {
      dnsServer.stop();
      webServer.stop();
      WiFi.softAPdisconnect(true);
      inPortalMode = false;
      startWiFiNonBlocking();
    }

    yield();
    return;
  }

  unsigned long now = millis();
  if (WiFi.status() != WL_CONNECTED) {
    if (syncState != SYNC_IDLE) {
      netClient().stop();
      syncState = SYNC_IDLE;
    }
    if (wasWifiConnected) {
      wasWifiConnected = false;
      lastWifiAttemptAt = now;
    } else if (hasRequiredConfig() && (long)(now - lastWifiAttemptAt) >= (long)WIFI_RETRY_INTERVAL_MS) {
      startWiFiNonBlocking();
    }
    yield();
    return;
  }

  if (!wasWifiConnected) {
    wasWifiConnected = true;
    Serial.println("[WIFI] Terhubung! IP: " + WiFi.localIP().toString());
    lastSyncTime = now - SYNC_INTERVAL_MS;
    if (dirtyOnState) {
      pushScheduled = true;
      pushScheduledAt = now + 80;
    }
  }

  bool doPush = pushScheduled && ((long)(now - pushScheduledAt) >= 0);
  bool doPoll = ((long)(now - lastSyncTime) >= (long)SYNC_INTERVAL_MS);

  if (syncState != SYNC_IDLE) {
    processAsyncSync();
  } else if (doPush || doPoll) {
    pushScheduled = false;
    startAsyncSync();
  }

  yield();
}

