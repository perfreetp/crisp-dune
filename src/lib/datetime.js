// 纯函数日期/时区工具。存储一律 UTC，渲染按果园时区（IANA）。
// 关键不变量：同一 UTC 时刻，切换果园时区后“墙钟时间”跟随变化，但排期的绝对时间不变。

const MS_MIN = 60_000
const MS_HOUR = 3_600_000
const MS_DAY = 86_400_000

export const SNAP_MIN = 30 // 拖拽吸附 30 分钟

// Intl 支持的 IANA 时区清单（老浏览器降级为常用列表）
export const TIMEZONES = (() => {
  try {
    const supported = Intl.supportedValuesOf?.('timeZone')
    if (supported && supported.length) return supported
  } catch { /* ignore */ }
  return [
    'Asia/Shanghai', 'Asia/Urumqi', 'Asia/Tokyo', 'Asia/Bangkok',
    'Asia/Singapore', 'Asia/Dubai', 'Europe/London', 'UTC',
    'Australia/Sydney', 'America/Los_Angeles', 'America/New_York'
  ]
})()

export const TZ_LABELS = {
  'Asia/Shanghai': '中国标准时间（UTC+8）',
  'Asia/Urumqi': '乌鲁木齐时间（UTC+6）',
  'Asia/Tokyo': '东京时间（UTC+9）',
  'Asia/Bangkok': '曼谷时间（UTC+7）',
  'Asia/Singapore': '新加坡时间（UTC+8）',
  'Asia/Dubai': '迪拜时间（UTC+4）',
  'Europe/London': '伦敦时间（UTC+0/+1）',
  UTC: '协调世界时 UTC',
  'Australia/Sydney': '悉尼时间（UTC+10/+11）',
  'America/Los_Angeles': '洛杉矶时间（UTC-8/-7）',
  'America/New_York': '纽约时间（UTC-5/-4）'
}

// 某 UTC 时刻在指定时区的偏移（分钟，东为正）
export function tzOffsetMs(utcMs, timeZone) {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour12: false,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit'
  })
  const parts = Object.fromEntries(dtf.formatToParts(new Date(utcMs)).filter((p) => p.type !== 'literal').map((p) => [p.type, p.value]))
  const hour = Number(parts.hour === '24' ? '00' : parts.hour)
  const asUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), hour, Number(parts.minute), Number(parts.second))
  return asUtc - utcMs
}

// 墙钟部件（指定时区下的年月日时分）
export function zonedParts(utcMs, timeZone) {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone, hour12: false,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', weekday: 'short'
  })
  const p = Object.fromEntries(dtf.formatToParts(new Date(utcMs)).filter((x) => x.type !== 'literal').map((x) => [x.type, x.value]))
  return {
    year: Number(p.year),
    month: Number(p.month),
    day: Number(p.day),
    hour: Number(p.hour === '24' ? 0 : p.hour),
    minute: Number(p.minute),
    weekday: p.weekday
  }
}

// 墙钟 -> UTC：给定时区下的 Y/M/D h:m，反推 UTC 毫秒
export function wallToUtc(year, month, day, hour, minute, timeZone) {
  const guess = Date.UTC(year, month - 1, day, hour, minute)
  const offset = tzOffsetMs(guess, timeZone)
  let utc = guess - offset
  // DST 边界校正（个别时区墙钟不连续，二次逼近）
  const offset2 = tzOffsetMs(utc, timeZone)
  if (offset2 !== offset) utc = guess - offset2
  return utc
}

export function startOfWeekUtc(anchorMs, timeZone) {
  // 先取锚点在该时区的日期，再找该时区日期的周一 00:00 墙钟，最后转 UTC
  const p = zonedParts(anchorMs, timeZone)
  const dayIdx = (new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay() + 6) % 7 // 周一=0
  const mondayWall = Date.UTC(p.year, p.month - 1, p.day) - dayIdx * MS_DAY
  const md = new Date(mondayWall)
  return wallToUtc(md.getUTCFullYear(), md.getUTCMonth() + 1, md.getUTCDate(), 0, 0, timeZone)
}

export function addDaysUtc(weekStartUtc, n, timeZone) {
  // 按“果园时区的自然日”加 n 天（避免 DST 下固定 86400ms 的漂移）
  const p = zonedParts(weekStartUtc, timeZone)
  return wallToUtc(p.year, p.month, p.day + n, 0, 0, timeZone)
}

export function weekDays(weekStartUtc, timeZone) {
  return Array.from({ length: 7 }, (_, i) => addDaysUtc(weekStartUtc, i, timeZone))
}

export function dayKey(utcMs, timeZone) {
  const p = zonedParts(utcMs, timeZone)
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`
}

export function fmtTime(utcMs, timeZone) {
  const p = zonedParts(utcMs, timeZone)
  return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`
}

export function fmtDateTime(utcMs, timeZone) {
  const p = zonedParts(utcMs, timeZone)
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')} ${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`
}

export function fmtDayLabel(dayUtcMs, timeZone) {
  const p = zonedParts(dayUtcMs, timeZone)
  const names = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
  const d = new Date(Date.UTC(p.year, p.month - 1, p.day))
  const idx = (d.getUTCDay() + 6) % 7
  return { title: names[idx], date: `${p.month}/${p.day}`, full: `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}` }
}

export function isSameLocalDay(aMs, bMs, timeZone) {
  return dayKey(aMs, timeZone) === dayKey(bMs, timeZone)
}

// “明天”按果园时区判定
export function isTomorrowLocal(utcMs, nowMs, timeZone) {
  const p1 = zonedParts(utcMs, timeZone)
  const p2 = zonedParts(nowMs, timeZone)
  const a = Date.UTC(p1.year, p1.month - 1, p1.day)
  const b = Date.UTC(p2.year, p2.month - 1, p2.day)
  return a - b === MS_DAY
}

export function snapMs(ms) {
  return Math.round(ms / (SNAP_MIN * MS_MIN)) * (SNAP_MIN * MS_MIN)
}

// 拖拽落点：把单元格内 Y 坐标换算为 UTC 开始时间（吸附 30 分钟）
export function yToUtc(dayStartUtc, offsetMs, pxPerMs, timeZone) {
  const raw = dayStartUtc + offsetMs / pxPerMs
  return snapMs(raw)
}

export const HOUR_MS = MS_HOUR
export const DAY_MS = MS_DAY
