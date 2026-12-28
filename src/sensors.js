// Bluetooth LE sensors: a Garmin watch in Virtual Run mode (pace/cadence/HR)
// and treadmills that speak the standard Fitness Machine Service.

export const RSC = 0x1814, RSC_MEASUREMENT = 0x2a53;
export const HR = 0x180d, HR_MEASUREMENT = 0x2a37;
export const FTMS = 0x1826, TREADMILL_DATA = 0x2acd;

export function parseRSC(v) {
  const speed = v.getUint16(1, true) / 256; // m/s
  return { speed, cadence: stepsPerMinute(v.getUint8(3), speed) };
}

// Some devices send strides (one leg), others send steps (both legs).
export function stepsPerMinute(raw, speed) {
  return raw && raw < (speed > 2 ? 115 : 75) ? raw * 2 : raw;
}

export function parseHR(v) {
  return v.getUint8(0) & 1 ? v.getUint16(1, true) : v.getUint8(1);
}

// Fields are optional and packed in flag order. Bit 0 is inverted: 0 = speed present.
export function parseTreadmill(v) {
  const flags = v.getUint16(0, true);
  let o = 2;
  const out = {};
  if (!(flags & 1)) { out.speed = v.getUint16(o, true) / 100 / 3.6; o += 2; }
  if (flags & 2) o += 2; // average speed
  if (flags & 4) o += 3; // total distance
  if (flags & 8) {
    const raw = v.getInt16(o, true);
    if (raw !== 0x7fff) out.incline = raw / 10;
  }
  return out;
}

const PARSERS = [
  { service: RSC, char: RSC_MEASUREMENT, kind: 'pace', parse: parseRSC },
  { service: HR, char: HR_MEASUREMENT, kind: 'hr', parse: (v) => ({ hr: parseHR(v) }) },
  { service: FTMS, char: TREADMILL_DATA, kind: 'treadmill', parse: parseTreadmill },
];

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export const bluetoothSupported = () => !!navigator.bluetooth;

/**
 * Opens the browser's device picker, then streams data until disconnect() is called.
 * onData(sample), onStatus('connecting' | 'connected' | 'reconnecting' | 'lost', kinds)
 */
export async function connectSensor({ type, showAll, onData, onStatus }) {
  const wanted = type === 'treadmill' ? [FTMS, RSC] : [RSC, HR];
  const options = { optionalServices: wanted };
  if (showAll) options.acceptAllDevices = true;
  else options.filters = wanted.map((s) => ({ services: [s] }));
  const device = await navigator.bluetooth.requestDevice(options);
  let stopped = false;

  async function open() {
    const server = await device.gatt.connect();
    const kinds = [];
    const subscribe = async (p) => {
      try {
        const service = await server.getPrimaryService(p.service);
        const char = await service.getCharacteristic(p.char);
        // Add the listener once per characteristic object; reconnects yield new objects.
        char.addEventListener('characteristicvaluechanged', (e) => {
          if (!stopped) onData(p.parse(e.target.value));
        });
        await char.startNotifications();
        kinds.push(p.kind);
      } catch { /* service not offered by this device */ }
    };
    const parsers = PARSERS.filter((p) => wanted.includes(p.service));
    for (const p of parsers) await subscribe(p);
    // Pace can show up a moment after the link opens, so look a second time.
    if (type === 'watch' && !kinds.includes('pace') && server.connected) {
      await wait(2000);
      await subscribe(parsers.find((p) => p.kind === 'pace'));
    }
    if (!kinds.length) throw new Error('This device connected but is not sending running data.');
    return kinds;
  }

  async function reconnect() {
    if (stopped) return;
    onStatus('reconnecting', []);
    for (let i = 0; i < 20 && !stopped; i++) {
      await wait(Math.min(1000 * 1.5 ** i, 10000));
      if (stopped) return;
      try { onStatus('connected', await open()); return; } catch { /* keep trying */ }
    }
    if (!stopped) onStatus('lost', []);
  }

  onStatus('connecting', []);
  try {
    const kinds = await open();
    if (!device.gatt.connected) throw new Error('The device disconnected during pairing.');
    device.addEventListener('gattserverdisconnected', reconnect);
    onStatus('connected', kinds);
  } catch (e) {
    stopped = true;
    device.gatt.disconnect();
    throw e;
  }
  return {
    name: device.name || 'Bluetooth device',
    disconnect() { stopped = true; device.gatt.disconnect(); },
  };
}
