const axios = require('axios');

const PRAYER_LIST = [
  { key: 'Fajr', label: 'Subuh' },
  { key: 'Dhuhr', label: 'Dzuhur' },
  { key: 'Asr', label: 'Ashar' },
  { key: 'Maghrib', label: 'Maghrib' },
  { key: 'Isha', label: 'Isya' },
];

const cache = new Map(); // `${dateStr}|${city}|${tz}` -> timings object
const sentKeys = new Set(); // `${dateStr}|${key}|${kind}`

function getLocalParts(timeZone = 'Asia/Jakarta', date = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = fmt.formatToParts(date);
  const map = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const hour = map.hour === '24' ? '00' : map.hour;
  return {
    dateStr: `${map.year}-${map.month}-${map.day}`,
    hhmm: `${hour}:${map.minute}`,
    minutesNow: parseInt(hour, 10) * 60 + parseInt(map.minute, 10),
  };
}

function parseHHMM(val) {
  const clean = String(val || '').trim().split(' ')[0];
  const m = clean.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  return {
    text: `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`,
    totalMinutes: h * 60 + min,
  };
}

async function fetchPrayerTimes(city = 'Bengkulu', timeZone = 'Asia/Jakarta') {
  const cleanCity = String(city || 'Bengkulu').trim() || 'Bengkulu';
  const { dateStr } = getLocalParts(timeZone);
  const cacheKey = `${dateStr}|${cleanCity.toLowerCase()}|${timeZone}`;
  if (cache.has(cacheKey)) {
    return cache.get(cacheKey);
  }

  try {
    const res = await axios.get('https://api.aladhan.com/v1/timingsByCity', {
      params: {
        city: cleanCity,
        country: 'Indonesia',
        method: 20, // Kemenag RI
      },
      timeout: 12000,
    });

    const raw = res.data?.data?.timings;
    if (!raw) throw new Error('Data jadwal sholat kosong dari API');

    const schedule = PRAYER_LIST.map((p) => {
      const parsed = parseHHMM(raw[p.key]);
      return {
        key: p.key,
        label: p.label,
        time: parsed ? parsed.text : String(raw[p.key] || '--:--'),
        totalMinutes: parsed ? parsed.totalMinutes : -1,
      };
    });

    const payload = {
      city: cleanCity,
      timeZone,
      date: dateStr,
      source: 'Aladhan (Kemenag RI)',
      schedule,
    };

    cache.set(cacheKey, payload);
    // Keep cache compact
    if (cache.size > 10) {
      const firstKey = cache.keys().next().value;
      cache.delete(firstKey);
    }
    return payload;
  } catch (err) {
    return {
      city: cleanCity,
      timeZone,
      date: dateStr,
      source: 'offline',
      error: err.message,
      schedule: [],
    };
  }
}

function getNextPrayer(data) {
  if (!data || !Array.isArray(data.schedule) || data.schedule.length === 0) return null;
  const { minutesNow } = getLocalParts(data.timeZone || 'Asia/Jakarta');
  for (const item of data.schedule) {
    if (item.totalMinutes > minutesNow) {
      const diff = item.totalMinutes - minutesNow;
      return {
        label: item.label,
        time: item.time,
        inMinutes: diff,
      };
    }
  }
  const first = data.schedule[0];
  return {
    label: first.label,
    time: first.time,
    inMinutes: (1440 - minutesNow) + first.totalMinutes,
  };
}

function formatPrayerMessage(template, { sholat, jam, kota, isPre = false, preMinutes = 5 }) {
  if (isPre) {
    return (
      `╭─── •「 PENGINGAT SHOLAT 」• ───╮\n` +
      `│  ${preMinutes} menit lagi masuk waktu *${sholat}*\n` +
      `│  Jadwal : ${jam}\n` +
      `│  Kota   : ${kota}\n` +
      `│  Siapkan diri & wudhu ya.\n` +
      `╰────────────────────────╯`
    );
  }
  const base = String(template || '').trim();
  if (base) {
    return base
      .replace(/\{sholat\}/gi, sholat)
      .replace(/\{jam\}/gi, jam)
      .replace(/\{kota\}/gi, kota);
  }
  return (
    `╭─── •「 WAKTU SHOLAT 」• ───╮\n` +
    `│  Telah masuk waktu *${sholat}*\n` +
    `│  Pukul  : ${jam}\n` +
    `│  Kota   : ${kota}\n` +
    `│  Jangan lupa tunaikan sholat.\n` +
    `╰───────────────────────╯`
  );
}

function shouldSendNow(dateStr, prayerKey, kind) {
  const k = `${dateStr}|${prayerKey}|${kind}`;
  if (sentKeys.has(k)) return false;
  sentKeys.add(k);
  if (sentKeys.size > 120) {
    const first = sentKeys.values().next().value;
    sentKeys.delete(first);
  }
  return true;
}

module.exports = {
  PRAYER_LIST,
  getLocalParts,
  fetchPrayerTimes,
  getNextPrayer,
  formatPrayerMessage,
  shouldSendNow,
};
