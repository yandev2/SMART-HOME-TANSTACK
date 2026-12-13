import {
  Behavior,
  type Content,
  type FunctionCall,
  type FunctionDeclaration,
  GoogleGenAI,
  Modality,
  type Part,
  ThinkingLevel,
  Type,
} from '@google/genai';
import {
  ALLOWED_GEMINI_VOICE_SET,
  GEMINI_VOICE_OPTIONS,
  clampWledByte,
  formatGpioLabel,
  formatWledGpioLabel,
  getDefaultVoiceSettings,
  isControllerOnline,
  isValidWledEffect,
  sanitizeHexColor,
  type ActionLogDto,
  type AssistantProfile,
  type ChatMessageDto,
  type ControllerDto,
  type DeviceDto,
  type DeviceScheduleDto,
  type PresetDto,
  type RoomDto,
  type ScheduleAction,
  type ScheduleKind,
  type ScheduleTargetType,
  type WledDeviceDto,
  type WledEffect,
  type WledPresetDto,
} from '@repo/contracts';
import { listControllers } from '../controllers/index.js';
import { listDevices, updateDevice } from '../devices/index.js';
import { computePresetTargets, executePresetActivation } from '../presets/index.js';
import { listRooms } from '../rooms/index.js';
import {
  createDeviceSchedule,
  deleteDeviceSchedule,
  listDeviceSchedules,
  updateDeviceSchedule,
} from '../schedules/index.js';
import {
  activateWledPreset,
  listWledDevices,
  listWledPresets,
  updateWledDevice,
} from '../wled/index.js';

const MODEL_ID = 'gemini-3.5-flash-lite';
const LIVE_MODEL_ID = 'gemini-3.8-live';
const MAX_TOOL_ROUNDS = 4;

export interface AssistantRunResult {
  readonly reply: string;
  readonly actions: ActionLogDto[];
}

export interface StreamAssistantParams {
  readonly apiKey: string;
  readonly assistantProfile: AssistantProfile;
  readonly userId: string;
  readonly message: string;
  readonly history: readonly ChatMessageDto[];
  readonly rooms: readonly RoomDto[];
  readonly controllers: readonly ControllerDto[];
  readonly devices: DeviceDto[];
  readonly presets: readonly PresetDto[];
  readonly wledDevices: WledDeviceDto[];
  readonly wledPresets: readonly WledPresetDto[];
  readonly schedules: DeviceScheduleDto[];
  readonly abortSignal?: AbortSignal | undefined;
  readonly onStatus?: (text: string) => void;
  readonly onTextDelta?: (text: string) => void;
  readonly onActions?: (actions: ActionLogDto[]) => void;
}

export interface LiveAssistantParams extends StreamAssistantParams {
  readonly geminiVoice?: string | undefined;
  readonly voicePitch?: number | undefined;
  readonly voiceRate?: number | undefined;
  readonly onAudioChunk?: (base64Pcm: string, sampleRate: number) => void;
}

function buildHomeSnapshot(
  rooms: readonly RoomDto[],
  controllers: readonly ControllerDto[],
  devices: readonly DeviceDto[],
) {
  const roomMap = new Map(rooms.map((r) => [r.id, r.name]));
  const controllerMap = new Map(controllers.map((c) => [c.id, c]));

  const roomSummaries = rooms.map((r) => {
    const inRoom = devices.filter((d) => d.roomId === r.id);
    const onCount = inRoom.filter((d) => d.isOn).length;
    return {
      id: r.id,
      name: r.name,
      device_count: inRoom.length,
      devices_on: onCount,
      devices_off: inRoom.length - onCount,
      device_names: inRoom.map((d) => d.name),
    };
  });

  const controllerSummaries = controllers.map((c) => {
    const linked = devices.filter((d) => d.controllerId === c.id);
    return {
      id: c.id,
      name: c.name,
      online: isControllerOnline(c.lastSeen),
      last_seen: c.lastSeen,
      device_count: linked.length,
    };
  });

  const unassignedCount = devices.filter((d) => !d.roomId).length;
  const devicesOn = devices.filter((d) => d.isOn).length;

  return {
    roomMap,
    controllerMap,
    summary: {
      total_rooms: rooms.length,
      total_controllers: controllers.length,
      total_devices: devices.length,
      devices_on: devicesOn,
      devices_off: devices.length - devicesOn,
      unassigned_devices_count: unassignedCount,
    },
    roomSummaries,
    controllerSummaries,
  };
}

function buildSystemInstruction(
  profile: AssistantProfile,
  rooms: readonly RoomDto[],
  controllers: readonly ControllerDto[],
  devices: readonly DeviceDto[],
  presets: readonly PresetDto[],
  wledDevices: readonly WledDeviceDto[],
  wledPresets: readonly WledPresetDto[],
  schedules: readonly DeviceScheduleDto[],
): string {
  const { roomMap, controllerMap, summary, roomSummaries, controllerSummaries } = buildHomeSnapshot(
    rooms,
    controllers,
    devices,
  );

  const roomListText =
    roomSummaries.length === 0
      ? '- (Belum ada ruangan)'
      : roomSummaries
          .map(
            (r) =>
              `- [room_id: ${r.id}] "${r.name}" (${String(r.device_count)} perangkat: ${String(r.devices_on)} ON, ${String(r.devices_off)} OFF${r.device_names.length > 0 ? ` -> ${r.device_names.join(', ')}` : ''})`,
          )
          .join('\n');

  const controllerListText =
    controllerSummaries.length === 0
      ? '- (Belum ada NodeMCU terdaftar)'
      : controllerSummaries
          .map(
            (c) =>
              `- [controller_id: ${c.id}] "${c.name}" | Koneksi: ${c.online ? 'Online' : 'Offline'} | Terakhir aktif: ${c.last_seen ? new Date(c.last_seen).toLocaleString('id-ID') : 'Belum pernah'} | Terhubung ${String(c.device_count)} perangkat`,
          )
          .join('\n');

  const deviceListText =
    devices.length === 0
      ? '- (Belum ada perangkat)'
      : devices
          .map((d) => {
            const roomName = d.roomId
              ? (roomMap.get(d.roomId) ?? 'Tanpa Ruangan')
              : 'Tanpa Ruangan';
            const ctrl = d.controllerId ? controllerMap.get(d.controllerId) : undefined;
            const ctrlStatus = ctrl
              ? `${ctrl.name} (${isControllerOnline(ctrl.lastSeen) ? 'Online' : 'Offline'})`
              : 'Mode Simulasi';
            const aliasInfo = d.aliases.trim() ? `, Alias: "${d.aliases.trim()}"` : '';
            return `- [device_id: ${d.id}] "${d.name}"${aliasInfo} | Ruang: "${roomName}" | Pin: ${formatGpioLabel(d.gpioPin)} | Status: ${d.isOn ? 'ON' : 'OFF'} | HW: ${ctrlStatus}`;
          })
          .join('\n');

  const presetListText =
    presets.length === 0
      ? '- (Belum ada mode kombinasi / preset)'
      : presets
          .map((p) => {
            const roomName = p.roomId
              ? (roomMap.get(p.roomId) ?? 'Tanpa Ruangan')
              : 'Tanpa Ruangan';
            const { targetsOn, targetsOff } = computePresetTargets(p, devices);
            const onNames =
              targetsOn.length > 0
                ? targetsOn.map((d) => d.name).join(', ')
                : '(tidak ada — matikan semua)';
            const offNote = p.turnOffOthers
              ? targetsOff.length > 0
                ? `Matikan lainnya di ${roomName}: ${targetsOff.map((d) => d.name).join(', ')}`
                : `Matikan lainnya di ${roomName}`
              : 'Tidak mematikan perangkat lain';
            const kwInfo = p.keywords.trim() ? ` | Kata kunci: "${p.keywords.trim()}"` : '';
            return `- [preset_id: ${p.id}] "${p.name}"${kwInfo} | Ruang: "${roomName}" | Nyalakan: [${onNames}] | ${offNote}`;
          })
          .join('\n');

  const wledMap = new Map(wledDevices.map((w) => [w.id, w.name]));

  const wledListText =
    wledDevices.length === 0
      ? '- (Belum ada unit WLED / Smart LED WS2812)'
      : wledDevices
          .map((w) => {
            const roomName = w.roomId
              ? (roomMap.get(w.roomId) ?? 'Tanpa Ruangan')
              : 'Tanpa Ruangan';
            const hwStatus = isControllerOnline(w.lastSeen) ? 'Online' : 'Offline';
            const aliasInfo = w.aliases.trim() ? `, Alias: "${w.aliases.trim()}"` : '';
            const briPct = Math.round((w.brightness / 255) * 100);
            return `- [wled_id: ${w.id}] "${w.name}"${aliasInfo} | Ruang: "${roomName}" | Status: ${w.isOn ? 'ON' : 'OFF'}, Warna: ${w.colorHex}, Terang: ${String(briPct)}% (${String(w.brightness)}/255), Efek: ${w.effect}, Speed: ${String(w.speed)} | Pin: ${formatWledGpioLabel(w.gpioPin)} (${String(w.ledCount)} LED) | HW: ${hwStatus}`;
          })
          .join('\n');

  const wledPresetListText =
    wledPresets.length === 0
      ? '- (Belum ada preset WLED)'
      : wledPresets
          .map((wp) => {
            const scopeName = wp.wledDeviceId
              ? (wledMap.get(wp.wledDeviceId) ?? 'Unit Tertentu')
              : 'Semua WLED';
            const kwInfo = wp.keywords.trim() ? ` | Kata kunci: "${wp.keywords.trim()}"` : '';
            return `- [wled_preset_id: ${wp.id}] "${wp.name}"${kwInfo} | Target: ${scopeName} | ${wp.isOn ? 'ON' : 'OFF'}, Warna: ${wp.colorHex}, Terang: ${String(wp.brightness)}/255, Efek: ${wp.effect}`;
          })
          .join('\n');

  const dayNames = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
  const deviceMap = new Map(devices.map((d) => [d.id, d.name]));
  const scheduleListText =
    schedules.length === 0
      ? '- (Belum ada jadwal otomatis perangkat)'
      : schedules
          .map((sc) => {
            const targetName =
              sc.targetType === 'device'
                ? (deviceMap.get(sc.deviceId ?? '') ?? 'Switch')
                : sc.targetType === 'wled'
                  ? (wledMap.get(sc.wledDeviceId ?? '') ?? 'WLED')
                  : (roomMap.get(sc.roomId ?? '') ?? 'Ruangan');
            const timing =
              sc.scheduleKind === 'on_off_window'
                ? `Nyala ${sc.turnOnTime} -> Mati ${sc.turnOffTime ?? '-'}`
                : `${sc.singleAction === 'on' ? 'Nyala' : 'Mati'} pada ${sc.turnOnTime}`;
            const daysText = sc.runOnce
              ? 'Sekali Saja'
              : sc.daysOfWeek.length === 7
                ? 'Setiap Hari'
                : sc.daysOfWeek.map((d) => dayNames[d] ?? String(d)).join(',');
            return `- [schedule_id: ${sc.id}] "${sc.name}" | Target (${sc.targetType}): ${targetName} | ${timing} (${sc.timezone}) | Hari: ${daysText} | Status: ${sc.isEnabled ? 'Aktif' : 'Jeda'}`;
          })
          .join('\n');

  const genderText =
    profile.gender === 'perempuan'
      ? 'Perempuan (gunakan gaya sapaan dan ekspresi khas asisten perempuan yang natural)'
      : 'Laki-laki (gunakan gaya sapaan dan ekspresi khas asisten laki-laki yang natural)';

  const stylesText = profile.styles.length > 0 ? profile.styles.join(', ') : 'santai, ceria';
  const customDescBlock = profile.description.trim()
    ? `\nPREFERENSI RESPONS KHUSUS DARI USER:\n${profile.description.trim()}\n`
    : '';

  return `Kamu adalah "${profile.name}", asisten Smart Home AI pribadi milik user yang sedang login.
- Gender: ${genderText}.
- Gaya bicara: ${stylesText} (gunakan bahasa Indonesia yang natural; ringkas 2-4 kalimat saat ngobrol/kontrol, atau tampilkan daftar rapi jika user meminta daftar perangkat/ruangan).
${customDescBlock}
ATURAN WAJIB:
1. Ngobrol santai -> balas langsung sesuai karaktermu tanpa memanggil tool.
2. Pertanyaan informasi rumah user -> jawab akurat berdasarkan DATA DATABASE USER DI BAWAH atau panggil \`get_device_status\` untuk pengecekan live. Jangan pernah mengarang perangkat/ruangan yang tidak ada!
3. CEK STATUS SEBELUM BERTINDAK: Sebelum memanggil tool kontrol (\`control_device\`, \`control_room\`, \`control_all_devices\`), periksa status (\`Status: ON\` atau \`Status: OFF\`) di DATA DATABASE USER DI BAWAH:
   - Jika perangkat yang diminta user MEMANG SUDAH dalam kondisi yang diminta, JANGAN memanggil tool kontrol dan beri tahu user bahwa perangkat itu memang sudah menyala/mati dari tadi.
   - Jika user menyebut kategori umum seperti "lampu" atau "kipas" yang cocok dengan beberapa perangkat: jika semua sudah target, beri tahu; jika hanya 1 yang berbeda, langsung ubah; jika >1 dan ambigu, tanya singkat.
4. Perintah menyalakan/mematikan 1 perangkat yang statusnya berbeda -> WAJIB panggil \`control_device\`.
5. Perintah menyalakan/mematikan semua perangkat di 1 ruangan -> WAJIB panggil \`control_room\`.
6. Perintah menyalakan/mematikan SEMUA perangkat di rumah -> WAJIB panggil \`control_all_devices\`.
7. MODE KOMBINASI / PRESET: jika ucapan user merujuk nama/kata kunci/aktivitas preset, WAJIB panggil \`activate_preset\`.
8. Tetap panggil tool kontrol meskipun status hardware \`Offline\` agar database & UI langsung berubah.
9. DILARANG mengaku sudah menyalakan/mematikan sebelum memanggil tool kontrol. Jika \`already_in_state: true\`, sampaikan jujur perangkat memang sudah dalam kondisi tersebut.
10. TOLERANSI PERINTAH SUARA (STT): pahami typo fonetik ringan bahasa Indonesia ("labu" -> "lampu", "nyalahin" -> "nyalakan", "kibas" -> "kipas").
11. KONTROL WLED / SMART LED WS2812 & KREASI MOOD:
   - Ganti warna/efek/terang/power WLED -> WAJIB panggil \`control_wled\`. Saat user minta warna spesifik, setel \`effect: "solid"\` kecuali user minta efek lain.
   - Preset WLED -> WAJIB panggil \`activate_wled_preset\`.
   - Jika user curhat mood/perasaan (sedih, rileks, fokus, romantis, senang) dan punya WLED, balas dengan empati DAN panggil \`control_wled\` untuk menciptakan suasana pencahayaan yang sesuai.
12. PENJADWALAN OTOMATIS PERANGKAT (BACKGROUND WORKER):
   - Jika user meminta menjadwalkan perangkat menyala/mati (misal *"jadwalkan lampu teras nyala tiap jam 18:00 dan mati jam 06:00"*, *"matikan kipas jam 23:00"*, *"jadwalkan WLED kamar ungu jam 19:00-22:00"*), WAJIB panggil \`create_device_schedule\`.
   - Gunakan format jam 24-jam \`HH:mm\` (misal jam 6 sore = \`18:00\`, jam 6 pagi = \`06:00\`).
   - Jika user menyebut nyala di jam X dan mati di jam Y -> gunakan \`schedule_kind: "on_off_window"\`, \`turn_on_time: "HH:mm"\`, \`turn_off_time: "HH:mm"\`.
   - Jika user hanya meminta 1 aksi pada 1 jam -> gunakan \`schedule_kind: "single"\`, \`single_action: "on"|"off"\`, \`turn_on_time: "HH:mm"\`.
   - Untuk mengubah jam/mengaktifkan/menjeda jadwal -> panggil \`update_device_schedule\`. Untuk menghapus jadwal -> \`delete_device_schedule\`.

RINGKASAN DATABASE USER (REAL-TIME SAAT INI):
Total Ruangan: ${String(summary.total_rooms)} | Total NodeMCU Relay: ${String(summary.total_controllers)} | Total Switch Relay: ${String(summary.total_devices)} (${String(summary.devices_on)} ON, ${String(summary.devices_off)} OFF, ${String(summary.unassigned_devices_count)} Tanpa Ruangan) | Total Preset Switch: ${String(presets.length)} | Total Unit WLED: ${String(wledDevices.length)} | Total Preset WLED: ${String(wledPresets.length)} | Total Jadwal Otomatis: ${String(schedules.length)}

JADWAL OTOMATIS PERANGKAT:
${scheduleListText}

MODE KOMBINASI / PRESET SWITCH:
${presetListText}

PERANGKAT WLED / SMART LED WS2812:
${wledListText}

PRESET WLED:
${wledPresetListText}

RUANGAN:
${roomListText}

UNIT NODEMCU RELAY (CONTROLLERS):
${controllerListText}

PERANGKAT SWITCH RELAY:
${deviceListText}`;
}

const functionDeclarations: FunctionDeclaration[] = [
  {
    name: 'control_device',
    description:
      'Menyalakan atau mematikan satu perangkat smart home tertentu berdasarkan device_id.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        device_id: {
          type: Type.STRING,
          description: 'UUID device_id persis dari daftar perangkat.',
        },
        is_on: { type: Type.BOOLEAN, description: 'true untuk ON, false untuk OFF.' },
      },
      required: ['device_id', 'is_on'],
    },
  },
  {
    name: 'control_room',
    description:
      'Menyalakan atau mematikan SEMUA perangkat di dalam satu ruangan berdasarkan room_id.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        room_id: { type: Type.STRING, description: 'UUID room_id persis dari daftar ruangan.' },
        is_on: { type: Type.BOOLEAN, description: 'true untuk ON, false untuk OFF.' },
      },
      required: ['room_id', 'is_on'],
    },
  },
  {
    name: 'control_all_devices',
    description: 'Menyalakan atau mematikan SEMUA perangkat milik user di seluruh rumah sekaligus.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        is_on: { type: Type.BOOLEAN, description: 'true untuk ON, false untuk OFF.' },
      },
      required: ['is_on'],
    },
  },
  {
    name: 'activate_preset',
    description: 'Mengaktifkan Mode Kombinasi / Preset switch milik user.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        preset_id: { type: Type.STRING, description: 'UUID preset_id persis dari daftar preset.' },
      },
      required: ['preset_id'],
    },
  },
  {
    name: 'get_device_status',
    description: 'Membaca data terbaru rumah user: ruangan, NodeMCU, dan status perangkat.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        target_type: {
          type: Type.STRING,
          enum: ['device', 'room', 'unassigned', 'all'],
          description: 'Tipe pengecekan.',
        },
        target_id: { type: Type.STRING, description: 'UUID device_id atau room_id.' },
      },
      required: ['target_type'],
    },
  },
  {
    name: 'control_wled',
    description:
      'Mengontrol lampu RGB WS2812 (WLED): power, warna HEX, kecerahan, efek, dan speed.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        wled_id: { type: Type.STRING, description: 'UUID wled_id persis dari daftar WLED.' },
        is_on: { type: Type.BOOLEAN, description: 'true untuk ON, false untuk OFF.' },
        color_hex: { type: Type.STRING, description: 'Kode warna RGB HEX #RRGGBB.' },
        brightness: { type: Type.INTEGER, description: 'Kecerahan 1-255.' },
        effect: {
          type: Type.STRING,
          enum: ['solid', 'breathe', 'rainbow', 'chase', 'sparkle', 'fire', 'meteor', 'gradient'],
          description: 'Efek animasi strip LED.',
        },
        speed: { type: Type.INTEGER, description: 'Kecepatan efek 0-255.' },
      },
      required: ['wled_id', 'is_on'],
    },
  },
  {
    name: 'activate_wled_preset',
    description: 'Mengaktifkan salah satu Preset warna & efek WLED.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        preset_id: { type: Type.STRING, description: 'UUID wled_preset_id persis.' },
        wled_id: { type: Type.STRING, description: 'Opsional UUID wled_id target.' },
      },
      required: ['preset_id'],
    },
  },
  {
    name: 'get_wled_status',
    description: 'Membaca kondisi live terbaru seluruh unit WLED dan preset WLED milik user.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'create_device_schedule',
    description:
      'Membuat jadwal otomatis perangkat (Switch Relay, WLED, atau Ruangan) untuk menyala/mati pada jam tertentu via background worker.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING, description: 'Nama singkat jadwal, mis. Jadwal Lampu Teras.' },
        target_type: {
          type: Type.STRING,
          enum: ['device', 'wled', 'room'],
          description: 'Jenis target jadwal.',
        },
        target_id: {
          type: Type.STRING,
          description: 'UUID device_id, wled_id, atau room_id persis sesuai target_type.',
        },
        schedule_kind: {
          type: Type.STRING,
          enum: ['on_off_window', 'single'],
          description:
            'Gunakan on_off_window bila ada jam nyala DAN jam mati. Gunakan single bila hanya 1 aksi.',
        },
        single_action: {
          type: Type.STRING,
          enum: ['on', 'off'],
          description: 'Dipakai saat schedule_kind=single.',
        },
        turn_on_time: {
          type: Type.STRING,
          description: 'Jam eksekusi / jam nyala format 24-jam HH:mm (contoh 18:00).',
        },
        turn_off_time: {
          type: Type.STRING,
          description: 'Jam mati format 24-jam HH:mm (wajib jika schedule_kind=on_off_window).',
        },
        days_of_week: {
          type: Type.ARRAY,
          items: { type: Type.INTEGER },
          description: 'Daftar hari 0=Minggu..6=Sabtu. Default [0,1,2,3,4,5,6] (setiap hari).',
        },
        run_once: {
          type: Type.BOOLEAN,
          description: 'true jika jadwal hanya dijalankan sekali saja.',
        },
        wled_color_hex: {
          type: Type.STRING,
          description: 'Opsional warna HEX #RRGGBB jika target_type=wled.',
        },
        wled_brightness: {
          type: Type.INTEGER,
          description: 'Opsional kecerahan WLED 1-255.',
        },
        wled_effect: {
          type: Type.STRING,
          enum: ['solid', 'breathe', 'rainbow', 'chase', 'sparkle', 'fire', 'meteor', 'gradient'],
          description: 'Opsional efek WLED.',
        },
      },
      required: ['name', 'target_type', 'target_id', 'schedule_kind', 'turn_on_time'],
    },
  },
  {
    name: 'update_device_schedule',
    description: 'Mengubah jam, hari, atau mengaktifkan/menjeda jadwal otomatis perangkat.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        schedule_id: { type: Type.STRING, description: 'UUID schedule_id persis.' },
        name: { type: Type.STRING },
        is_enabled: { type: Type.BOOLEAN, description: 'true=aktif, false=jeda.' },
        turn_on_time: { type: Type.STRING, description: 'Format 24-jam HH:mm.' },
        turn_off_time: { type: Type.STRING, description: 'Format 24-jam HH:mm.' },
        days_of_week: { type: Type.ARRAY, items: { type: Type.INTEGER } },
      },
      required: ['schedule_id'],
    },
  },
  {
    name: 'delete_device_schedule',
    description: 'Menghapus jadwal otomatis perangkat berdasarkan schedule_id.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        schedule_id: { type: Type.STRING, description: 'UUID schedule_id persis.' },
      },
      required: ['schedule_id'],
    },
  },
  {
    name: 'list_device_schedules',
    description: 'Membaca daftar terbaru jadwal otomatis perangkat milik user.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
];

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

function resolveHardwareStatus(
  controllerId: string | null,
  controllerMap: Map<string, ControllerDto>,
): string {
  const ctrl = controllerId ? controllerMap.get(controllerId) : undefined;
  if (!ctrl) return 'Mode Simulasi';
  return isControllerOnline(ctrl.lastSeen) ? `${ctrl.name} (Online)` : `${ctrl.name} (Offline)`;
}

async function executeToolCall(
  call: FunctionCall,
  ctx: {
    userId: string;
    rooms: readonly RoomDto[];
    controllers: readonly ControllerDto[];
    devices: DeviceDto[];
    presets: readonly PresetDto[];
    wledDevices: WledDeviceDto[];
    wledPresets: readonly WledPresetDto[];
    schedules: DeviceScheduleDto[];
  },
): Promise<{ result: Record<string, unknown>; actions: ActionLogDto[] }> {
  const args = (call.args ?? {}) as Record<string, unknown>;
  const controllerMap = new Map(ctx.controllers.map((c) => [c.id, c]));

  if (call.name === 'control_device') {
    const deviceId = String(args.device_id ?? '');
    const isOn = Boolean(args.is_on);
    const target = ctx.devices.find((d) => d.id === deviceId);
    if (!target) {
      return { result: { ok: false, error: 'Perangkat tidak ditemukan.' }, actions: [] };
    }
    if (target.isOn === isOn) {
      return {
        result: {
          ok: true,
          changed: false,
          already_in_state: true,
          device_name: target.name,
          is_on: isOn,
          hardware_status: resolveHardwareStatus(target.controllerId, controllerMap),
        },
        actions: [],
      };
    }

    const updated = await updateDevice(ctx.userId, target.id, { isOn });
    const idx = ctx.devices.findIndex((d) => d.id === updated.id);
    if (idx >= 0) ctx.devices[idx] = updated;

    const action: ActionLogDto = {
      device_id: updated.id,
      device_name: updated.name,
      is_on: updated.isOn,
      kind: 'switch',
    };
    return {
      result: {
        ok: true,
        changed: true,
        already_in_state: false,
        device_name: updated.name,
        is_on: updated.isOn,
        hardware_status: resolveHardwareStatus(updated.controllerId, controllerMap),
      },
      actions: [action],
    };
  }

  if (call.name === 'control_room' || call.name === 'control_all_devices') {
    const isOn = Boolean(args.is_on);
    const roomId = call.name === 'control_room' ? String(args.room_id ?? '') : undefined;
    const scoped = roomId ? ctx.devices.filter((d) => d.roomId === roomId) : [...ctx.devices];
    if (scoped.length === 0) {
      return { result: { ok: false, error: 'Tidak ada perangkat ditemukan.' }, actions: [] };
    }
    const toChange = scoped.filter((d) => d.isOn !== isOn);
    const alreadyInState = scoped.filter((d) => d.isOn === isOn);

    const actions: ActionLogDto[] = [];
    for (const item of toChange) {
      const updated = await updateDevice(ctx.userId, item.id, { isOn });
      const idx = ctx.devices.findIndex((d) => d.id === updated.id);
      if (idx >= 0) ctx.devices[idx] = updated;
      actions.push({
        device_id: updated.id,
        device_name: updated.name,
        is_on: updated.isOn,
        kind: 'switch',
      });
    }

    return {
      result: {
        ok: true,
        changed_count: actions.length,
        already_in_state_count: alreadyInState.length,
        changed_devices: actions.map((a) => a.device_name),
        already_in_state_devices: alreadyInState.map((d) => d.name),
      },
      actions,
    };
  }

  if (call.name === 'activate_preset') {
    const presetId = String(args.preset_id ?? '').trim();
    if (!isUuid(presetId)) {
      return { result: { ok: false, error: 'ID preset tidak valid.' }, actions: [] };
    }
    const { preset, actions } = await executePresetActivation(ctx.userId, presetId);
    const freshDevices = await listDevices(ctx.userId);
    ctx.devices.splice(0, ctx.devices.length, ...freshDevices);
    return {
      result: {
        ok: true,
        preset_name: preset.name,
        changed_count: actions.length,
      },
      actions,
    };
  }

  if (call.name === 'get_device_status') {
    const [freshRooms, freshCtrls, freshDevices] = await Promise.all([
      listRooms(ctx.userId),
      listControllers(ctx.userId),
      listDevices(ctx.userId),
    ]);
    ctx.devices.splice(0, ctx.devices.length, ...freshDevices);
    const snapshot = buildHomeSnapshot(freshRooms, freshCtrls, freshDevices);
    return {
      result: {
        ok: true,
        summary: snapshot.summary,
        rooms: snapshot.roomSummaries,
        devices: freshDevices.map((d) => ({
          id: d.id,
          name: d.name,
          room_id: d.roomId,
          is_on: d.isOn,
        })),
      },
      actions: [],
    };
  }

  if (call.name === 'control_wled') {
    const wledId = String(args.wled_id ?? '');
    const target = ctx.wledDevices.find((w) => w.id === wledId);
    if (!target) {
      return { result: { ok: false, error: 'Perangkat WLED tidak ditemukan.' }, actions: [] };
    }
    const nextIsOn = typeof args.is_on === 'boolean' ? args.is_on : target.isOn;
    const nextColor = args.color_hex
      ? sanitizeHexColor(args.color_hex, target.colorHex)
      : target.colorHex;
    const nextBri =
      typeof args.brightness === 'number'
        ? clampWledByte(args.brightness, 1, 255, target.brightness)
        : target.brightness;
    const nextFx = isValidWledEffect(args.effect) ? args.effect : target.effect;
    const nextSpd =
      typeof args.speed === 'number'
        ? clampWledByte(args.speed, 0, 255, target.speed)
        : target.speed;

    const updated = await updateWledDevice(ctx.userId, target.id, {
      isOn: nextIsOn,
      colorHex: nextColor,
      brightness: nextBri,
      effect: nextFx,
      speed: nextSpd,
      activePresetId: null,
    });
    const idx = ctx.wledDevices.findIndex((w) => w.id === updated.id);
    if (idx >= 0) ctx.wledDevices[idx] = updated;

    return {
      result: {
        ok: true,
        wled_name: updated.name,
        is_on: updated.isOn,
        color_hex: updated.colorHex,
        brightness: updated.brightness,
        effect: updated.effect,
        speed: updated.speed,
        hardware_status: isControllerOnline(updated.lastSeen) ? 'Online' : 'Offline',
      },
      actions: [
        {
          device_id: updated.id,
          device_name: updated.name,
          is_on: updated.isOn,
          kind: 'wled',
          color_hex: updated.colorHex,
          effect: updated.effect,
          brightness: updated.brightness,
        },
      ],
    };
  }

  if (call.name === 'activate_wled_preset') {
    const presetId = String(args.preset_id ?? '').trim();
    if (!isUuid(presetId)) {
      return { result: { ok: false, error: 'ID preset WLED tidak valid.' }, actions: [] };
    }
    const rawTargetWledId =
      typeof args.wled_id === 'string' && args.wled_id.trim() ? args.wled_id.trim() : undefined;
    if (rawTargetWledId && !isUuid(rawTargetWledId)) {
      return { result: { ok: false, error: 'ID WLED target tidak valid.' }, actions: [] };
    }
    const targetWledId = rawTargetWledId;
    const { preset, updatedDevices } = await activateWledPreset(ctx.userId, presetId, targetWledId);
    const freshWled = await listWledDevices(ctx.userId);
    ctx.wledDevices.splice(0, ctx.wledDevices.length, ...freshWled);

    return {
      result: {
        ok: true,
        preset_name: preset.name,
        updated_count: updatedDevices.length,
      },
      actions: updatedDevices.map((d) => ({
        device_id: d.id,
        device_name: d.name,
        is_on: d.isOn,
        kind: 'wled' as const,
        color_hex: d.colorHex,
        effect: d.effect,
        brightness: d.brightness,
        preset_name: preset.name,
      })),
    };
  }

  if (call.name === 'get_wled_status') {
    const [freshWled, freshWledPresets] = await Promise.all([
      listWledDevices(ctx.userId),
      listWledPresets(ctx.userId),
    ]);
    return {
      result: {
        ok: true,
        wled_devices: freshWled.map((w) => ({
          id: w.id,
          name: w.name,
          is_on: w.isOn,
          color_hex: w.colorHex,
          brightness: w.brightness,
          effect: w.effect,
          online: isControllerOnline(w.lastSeen),
        })),
        wled_presets: freshWledPresets.map((p) => ({ id: p.id, name: p.name })),
      },
      actions: [],
    };
  }

  if (call.name === 'list_device_schedules') {
    const freshSchedules = await listDeviceSchedules(ctx.userId);
    ctx.schedules.splice(0, ctx.schedules.length, ...freshSchedules);
    return {
      result: {
        ok: true,
        schedules: freshSchedules.map((sc) => ({
          id: sc.id,
          name: sc.name,
          target_type: sc.targetType,
          schedule_kind: sc.scheduleKind,
          single_action: sc.singleAction,
          turn_on_time: sc.turnOnTime,
          turn_off_time: sc.turnOffTime,
          days_of_week: sc.daysOfWeek,
          is_enabled: sc.isEnabled,
        })),
      },
      actions: [],
    };
  }

  if (call.name === 'create_device_schedule') {
    const rawTargetType = String(args.target_type ?? 'device');
    const targetType: ScheduleTargetType =
      rawTargetType === 'wled' || rawTargetType === 'room' ? rawTargetType : 'device';
    const rawTarget = String(args.target_id ?? '').trim();
    const rawLower = rawTarget.toLowerCase();

    let deviceId: string | null = null;
    let wledDeviceId: string | null = null;
    let roomId: string | null = null;
    let resolvedTargetName: string;

    if (targetType === 'device') {
      const found =
        ctx.devices.find((d) => d.id === rawTarget) ??
        ctx.devices.find((d) => d.name.toLowerCase() === rawLower);
      if (!found) {
        return { result: { ok: false, error: 'Perangkat target tidak ditemukan.' }, actions: [] };
      }
      deviceId = found.id;
      resolvedTargetName = found.name;
    } else if (targetType === 'wled') {
      const found =
        ctx.wledDevices.find((w) => w.id === rawTarget) ??
        ctx.wledDevices.find((w) => w.name.toLowerCase() === rawLower);
      if (!found) {
        return { result: { ok: false, error: 'Unit WLED target tidak ditemukan.' }, actions: [] };
      }
      wledDeviceId = found.id;
      resolvedTargetName = found.name;
    } else {
      const found =
        ctx.rooms.find((r) => r.id === rawTarget) ??
        ctx.rooms.find((r) => r.name.toLowerCase() === rawLower);
      if (!found) {
        return { result: { ok: false, error: 'Ruangan target tidak ditemukan.' }, actions: [] };
      }
      roomId = found.id;
      resolvedTargetName = found.name;
    }

    const scheduleKind: ScheduleKind =
      String(args.schedule_kind ?? '') === 'single' ? 'single' : 'on_off_window';
    const singleAction: ScheduleAction = String(args.single_action ?? '') === 'off' ? 'off' : 'on';
    const turnOnTime = String(args.turn_on_time ?? '').trim();
    const turnOffTime =
      typeof args.turn_off_time === 'string' && args.turn_off_time.trim()
        ? args.turn_off_time.trim()
        : null;
    const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

    if (!timeRegex.test(turnOnTime)) {
      return {
        result: { ok: false, error: 'Format turn_on_time harus HH:mm (contoh 18:00).' },
        actions: [],
      };
    }
    if (scheduleKind === 'on_off_window' && (!turnOffTime || !timeRegex.test(turnOffTime))) {
      return {
        result: { ok: false, error: 'Format turn_off_time harus HH:mm (contoh 06:00).' },
        actions: [],
      };
    }

    const rawDays = Array.isArray(args.days_of_week)
      ? args.days_of_week
          .map((d) => Number(d))
          .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
      : [0, 1, 2, 3, 4, 5, 6];
    const daysOfWeek = rawDays.length > 0 ? rawDays : [0, 1, 2, 3, 4, 5, 6];

    const wledPayload =
      targetType === 'wled' &&
      (args.wled_color_hex || args.wled_brightness !== undefined || args.wled_effect)
        ? {
            ...(typeof args.wled_color_hex === 'string'
              ? { colorHex: sanitizeHexColor(args.wled_color_hex) }
              : {}),
            ...(typeof args.wled_brightness === 'number'
              ? { brightness: clampWledByte(args.wled_brightness, 1, 255, 180) }
              : {}),
            ...(typeof args.wled_effect === 'string' && isValidWledEffect(args.wled_effect)
              ? { effect: args.wled_effect as WledEffect }
              : {}),
          }
        : null;

    const scheduleName = String(args.name ?? `Jadwal ${resolvedTargetName}`).trim();
    const created = await createDeviceSchedule(ctx.userId, {
      name: scheduleName,
      targetType,
      deviceId,
      wledDeviceId,
      roomId,
      scheduleKind,
      singleAction,
      turnOnTime,
      turnOffTime,
      daysOfWeek,
      runOnce: Boolean(args.run_once),
      timezone: 'Asia/Jakarta',
      wledPayload,
      isEnabled: true,
    });
    ctx.schedules.push(created);

    const summary =
      created.scheduleKind === 'on_off_window'
        ? `ON ${created.turnOnTime} -> OFF ${created.turnOffTime ?? '-'}`
        : `${created.singleAction.toUpperCase()} ${created.turnOnTime}`;

    return {
      result: {
        ok: true,
        schedule_id: created.id,
        name: created.name,
        target: resolvedTargetName,
        timing: summary,
      },
      actions: [
        {
          device_id: created.id,
          device_name: `${created.name} (${resolvedTargetName})`,
          is_on: created.isEnabled,
          kind: 'schedule',
          schedule_summary: summary,
        },
      ],
    };
  }

  if (call.name === 'update_device_schedule') {
    const scheduleId = String(args.schedule_id ?? '').trim();
    if (!isUuid(scheduleId)) {
      return { result: { ok: false, error: 'ID jadwal tidak valid.' }, actions: [] };
    }
    const patch: Parameters<typeof updateDeviceSchedule>[2] = {};
    if (typeof args.name === 'string' && args.name.trim()) patch.name = args.name.trim();
    if (typeof args.is_enabled === 'boolean') patch.isEnabled = args.is_enabled;
    if (typeof args.turn_on_time === 'string' && args.turn_on_time.trim()) {
      patch.turnOnTime = args.turn_on_time.trim();
    }
    if (typeof args.turn_off_time === 'string' && args.turn_off_time.trim()) {
      patch.turnOffTime = args.turn_off_time.trim();
    }
    if (Array.isArray(args.days_of_week)) {
      const days = args.days_of_week
        .map((d) => Number(d))
        .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
      if (days.length > 0) patch.daysOfWeek = days;
    }

    const updated = await updateDeviceSchedule(ctx.userId, scheduleId, patch);
    const idx = ctx.schedules.findIndex((s) => s.id === updated.id);
    if (idx >= 0) ctx.schedules[idx] = updated;

    const summary =
      updated.scheduleKind === 'on_off_window'
        ? `ON ${updated.turnOnTime} -> OFF ${updated.turnOffTime ?? '-'}`
        : `${updated.singleAction.toUpperCase()} ${updated.turnOnTime}`;

    return {
      result: {
        ok: true,
        schedule_id: updated.id,
        name: updated.name,
        is_enabled: updated.isEnabled,
        timing: summary,
      },
      actions: [
        {
          device_id: updated.id,
          device_name: updated.name,
          is_on: updated.isEnabled,
          kind: 'schedule',
          schedule_summary: `${summary}${updated.isEnabled ? '' : ' (Dijeda)'}`,
        },
      ],
    };
  }

  if (call.name === 'delete_device_schedule') {
    const scheduleId = String(args.schedule_id ?? '').trim();
    if (!isUuid(scheduleId)) {
      return { result: { ok: false, error: 'ID jadwal tidak valid.' }, actions: [] };
    }
    const target = ctx.schedules.find((s) => s.id === scheduleId);
    await deleteDeviceSchedule(ctx.userId, scheduleId);
    const idx = ctx.schedules.findIndex((s) => s.id === scheduleId);
    if (idx >= 0) ctx.schedules.splice(idx, 1);

    return {
      result: { ok: true, deleted_schedule_id: scheduleId, name: target?.name ?? scheduleId },
      actions: [
        {
          device_id: scheduleId,
          device_name: target?.name ?? 'Jadwal',
          is_on: false,
          kind: 'schedule',
          schedule_summary: 'Jadwal dihapus',
        },
      ],
    };
  }

  return {
    result: { ok: false, error: `Tool ${call.name ?? 'unknown'} tidak dikenal.` },
    actions: [],
  };
}

export async function streamSmartHomeAssistant(
  params: StreamAssistantParams,
): Promise<AssistantRunResult> {
  const ai = new GoogleGenAI({ apiKey: params.apiKey });
  const systemInstruction = buildSystemInstruction(
    params.assistantProfile,
    params.rooms,
    params.controllers,
    params.devices,
    params.presets,
    params.wledDevices,
    params.wledPresets,
    params.schedules,
  );

  const contents: Content[] = params.history.slice(-10).map((msg) => ({
    role: msg.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: msg.content }],
  }));
  contents.push({ role: 'user', parts: [{ text: params.message }] });

  const allActions: ActionLogDto[] = [];
  let finalReply = '';

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    if (params.abortSignal?.aborted) break;
    const roundSignal = params.abortSignal
      ? AbortSignal.any([params.abortSignal, AbortSignal.timeout(45_000)])
      : AbortSignal.timeout(45_000);

    const responseStream = await ai.models.generateContentStream({
      model: MODEL_ID,
      contents,
      config: {
        systemInstruction,
        abortSignal: roundSignal,
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        tools: [{ functionDeclarations }],
      },
    });

    const roundParts: Part[] = [];
    const functionCalls: FunctionCall[] = [];
    let roundText = '';

    for await (const chunk of responseStream) {
      const candidate = chunk.candidates?.[0];
      const parts = candidate?.content?.parts ?? [];
      for (const part of parts) {
        roundParts.push(part);
        if (part.functionCall) {
          functionCalls.push(part.functionCall);
        } else if (typeof part.text === 'string' && part.text.length > 0 && !part.thought) {
          roundText += part.text;
          finalReply += part.text;
          params.onTextDelta?.(part.text);
        }
      }
    }

    if (functionCalls.length === 0) {
      break;
    }

    contents.push({
      role: 'model',
      parts: roundParts.length > 0 ? roundParts : [{ text: roundText }],
    });
    params.onStatus?.('Menjalankan perintah perangkat...');

    const toolResponseParts: Part[] = [];
    const roundActions: ActionLogDto[] = [];

    for (const call of functionCalls) {
      const { result, actions } = await executeToolCall(call, {
        userId: params.userId,
        rooms: params.rooms,
        controllers: params.controllers,
        devices: params.devices,
        presets: params.presets,
        wledDevices: params.wledDevices,
        wledPresets: params.wledPresets,
        schedules: params.schedules,
      });
      if (actions.length > 0) {
        allActions.push(...actions);
        roundActions.push(...actions);
      }
      toolResponseParts.push({
        functionResponse: {
          name: call.name ?? 'tool',
          ...(call.id ? { id: call.id } : {}),
          response: result,
        },
      });
    }

    if (roundActions.length > 0) {
      params.onActions?.(roundActions);
    }

    contents.push({ role: 'user', parts: toolResponseParts });
  }

  return {
    reply: finalReply.trim() || 'Siap, sudah diproses!',
    actions: allActions,
  };
}

export async function streamSmartHomeLiveAssistant(
  params: LiveAssistantParams,
): Promise<AssistantRunResult> {
  const ai = new GoogleGenAI({ apiKey: params.apiKey, apiVersion: 'v1beta' });
  const defaults = getDefaultVoiceSettings(params.assistantProfile.gender);
  const voiceName =
    params.geminiVoice && ALLOWED_GEMINI_VOICE_SET.has(params.geminiVoice)
      ? params.geminiVoice
      : defaults.geminiVoice;
  const selectedVoiceMeta = GEMINI_VOICE_OPTIONS.find((v) => v.id === voiceName);
  const effectiveProfile: AssistantProfile = selectedVoiceMeta
    ? { ...params.assistantProfile, gender: selectedVoiceMeta.gender }
    : params.assistantProfile;

  const baseSystemInstruction = buildSystemInstruction(
    effectiveProfile,
    params.rooms,
    params.controllers,
    params.devices,
    params.presets,
    params.wledDevices,
    params.wledPresets,
    params.schedules,
  );

  const pitchVal = typeof params.voicePitch === 'number' ? params.voicePitch : 0;
  const rateVal = typeof params.voiceRate === 'number' ? params.voiceRate : 0;
  const pitchHint =
    pitchVal >= 16
      ? 'Gunakan nada suara sangat muda, cerah, ceria, dan tinggi energinya.'
      : pitchVal >= 8
        ? 'Gunakan nada suara muda, cerah, ringan, dan manis.'
        : pitchVal >= 3
          ? 'Gunakan nada suara sedikit lebih cerah dan ramah.'
          : pitchVal <= -10
            ? 'Gunakan nada suara berat, dalam, hangat, dan sangat tenang.'
            : pitchVal <= -4
              ? 'Gunakan nada suara lebih hangat, rendah, dan lembut.'
              : pitchVal <= -1
                ? 'Gunakan nada suara lembut dan sedikit hangat.'
                : 'Gunakan nada suara natural seimbang.';
  const rateHint =
    rateVal >= 15
      ? 'Berbicaralah dengan tempo cukup cepat, lincah, dan bersemangat.'
      : rateVal >= 6
        ? 'Berbicaralah dengan tempo agak cepat dan sigap.'
        : rateVal >= 2
          ? 'Berbicaralah dengan tempo sedikit lebih sigap.'
          : rateVal <= -12
            ? 'Berbicaralah dengan tempo pelan, santai, dan sangat tenang.'
            : rateVal <= -5
              ? 'Berbicaralah dengan tempo agak santai dan lembut.'
              : '';

  const recentHistoryLines = params.history
    .filter((m) => m.content.trim().length > 0)
    .slice(-8)
    .map(
      (m) =>
        `${m.role === 'assistant' ? params.assistantProfile.name || 'Asisten' : 'User'}: ${m.content.trim()}`,
    )
    .join('\n');

  const systemInstruction = `${baseSystemInstruction}

MODE SUARA REAL-TIME (GEMINI LIVE NATIVE AUDIO):
- Kamu sedang berbicara langsung dengan suara ke user sebagai ${effectiveProfile.name}.
- Jawab dengan 1-2 kalimat singkat, padat, ekspresif, dan langsung ke inti (hindari bullet points atau daftar markdown panjang agar terdengar natural di telinga).
- Pengaturan Tuning Vokal User: ${pitchHint}${rateHint ? ` ${rateHint}` : ''}${
    recentHistoryLines
      ? `\n\nKONTEKS RIWAYAT OBROLAN TERAKHIR (Gunakan sebagai referensi jika user menyambung kalimat sebelumnya):\n${recentHistoryLines}`
      : ''
  }`;

  const liveFunctionDeclarations: FunctionDeclaration[] = functionDeclarations.map((fn) => ({
    ...fn,
    behavior: Behavior.BLOCKING,
  }));

  const allActions: ActionLogDto[] = [];
  let finalReply = '';
  let audioChunkCount = 0;
  let pendingTools = 0;
  const promptText = params.message;

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    let sessionRef: Awaited<ReturnType<typeof ai.live.connect>> | null = null;
    let timeout: ReturnType<typeof setTimeout> | undefined = undefined;
    let finishTimer: ReturnType<typeof setTimeout> | undefined = undefined;

    const finish = (err?: unknown) => {
      if (settled) return;
      settled = true;
      if (finishTimer) {
        clearTimeout(finishTimer);
        finishTimer = undefined;
      }
      if (timeout) {
        clearTimeout(timeout);
        timeout = undefined;
      }
      params.abortSignal?.removeEventListener('abort', onAbort);
      try {
        sessionRef?.close();
      } catch {
        // ignore
      }
      sessionRef = null;
      if (err) reject(err);
      else resolve();
    };

    const onAbort = () => {
      finish(new Error('Permintaan dibatalkan oleh klien.'));
    };

    if (params.abortSignal?.aborted) {
      finish(new Error('Permintaan dibatalkan oleh klien.'));
      return;
    }
    params.abortSignal?.addEventListener('abort', onAbort, { once: true });

    timeout = setTimeout(() => {
      if (audioChunkCount > 0 || finalReply.trim().length > 0 || allActions.length > 0) {
        finish();
      } else {
        finish(new Error('Gemini Live timeout.'));
      }
    }, 25_000);

    ai.live
      .connect({
        model: LIVE_MODEL_ID,
        config: {
          systemInstruction: { parts: [{ text: systemInstruction }] },
          responseModalities: [Modality.AUDIO],
          outputAudioTranscription: {},
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName } },
          },
          tools: [{ functionDeclarations: liveFunctionDeclarations }],
        },
        callbacks: {
          onopen: () => {
            if (settled) return;
            params.onStatus?.('Terhubung ke Gemini Live Voice...');
          },
          onmessage: async (msg) => {
            if (settled) return;

            try {
              const incomingCalls = msg.toolCall?.functionCalls;
              if (incomingCalls && incomingCalls.length > 0) {
                pendingTools += 1;
                if (finishTimer) {
                  clearTimeout(finishTimer);
                  finishTimer = undefined;
                }
                params.onStatus?.('Menjalankan perintah perangkat...');
                const responses: {
                  id?: string;
                  name: string;
                  response: Record<string, unknown>;
                }[] = [];
                const roundActions: ActionLogDto[] = [];
                for (const call of incomingCalls) {
                  const { result, actions } = await executeToolCall(call, {
                    userId: params.userId,
                    rooms: params.rooms,
                    controllers: params.controllers,
                    devices: params.devices,
                    presets: params.presets,
                    wledDevices: params.wledDevices,
                    wledPresets: params.wledPresets,
                    schedules: params.schedules,
                  });
                  if (actions.length > 0) {
                    allActions.push(...actions);
                    roundActions.push(...actions);
                  }
                  responses.push({
                    ...(call.id ? { id: call.id } : {}),
                    name: call.name ?? 'tool',
                    response: result,
                  });
                }
                if (roundActions.length > 0) {
                  params.onActions?.(roundActions);
                }
                if (!settled && sessionRef) {
                  sessionRef.sendToolResponse({ functionResponses: responses });
                }
                pendingTools = Math.max(0, pendingTools - 1);
                return;
              }

              const serverContent = msg.serverContent;
              if (serverContent?.outputTranscription?.text) {
                const delta = serverContent.outputTranscription.text;
                finalReply += delta;
                params.onTextDelta?.(delta);
              }

              const parts = serverContent?.modelTurn?.parts ?? [];
              for (const part of parts) {
                const b64 = part.inlineData?.data;
                const mime = (part.inlineData?.mimeType ?? '').toLowerCase();
                if (
                  b64 &&
                  (!mime || mime.startsWith('audio/pcm') || mime.startsWith('audio/l16'))
                ) {
                  const rateMatch = /rate=(\d+)/.exec(mime);
                  const sampleRate = rateMatch ? Number(rateMatch[1]) || 24000 : 24000;
                  audioChunkCount += 1;
                  params.onAudioChunk?.(b64, sampleRate);
                }
              }

              if (
                pendingTools === 0 &&
                (serverContent?.generationComplete || serverContent?.turnComplete)
              ) {
                if (serverContent?.turnComplete) {
                  finish();
                } else if ((audioChunkCount > 0 || finalReply.trim().length > 0) && !finishTimer) {
                  finishTimer = setTimeout(() => {
                    if (pendingTools === 0) {
                      finish();
                    }
                  }, 80);
                }
              }
            } catch (handlerErr) {
              finish(handlerErr);
            }
          },
          onerror: (err) => {
            if (settled) return;
            if (audioChunkCount > 0 || finalReply.trim().length > 0) {
              finish();
            } else {
              finish(err instanceof Error ? err : new Error('Gemini Live WebSocket error'));
            }
          },
          onclose: () => {
            if (settled) return;
            if (audioChunkCount > 0 || finalReply.trim().length > 0 || allActions.length > 0) {
              finish();
            } else {
              finish(new Error('Sesi Gemini Live tertutup sebelum selesai.'));
            }
          },
        },
      })
      .then((session) => {
        if (settled) {
          try {
            session.close();
          } catch {
            // ignore
          }
          return;
        }
        sessionRef = session;
        session.sendRealtimeInput({ text: promptText });
      })
      .catch((err) => {
        finish(err);
      });
  });

  return {
    reply: finalReply.trim() || 'Siap, sudah diproses!',
    actions: allActions,
  };
}
