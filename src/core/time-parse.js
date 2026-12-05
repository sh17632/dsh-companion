/**
 * 相对时间解析：把「明天下午三点」「下周三」「12 月 8 号」解析成时间戳。
 * 只覆盖中文口语里常见的说法；解析不出来就返回 null，调用方按无日期处理。
 */

const CN_DAY = { 日: 0, 天: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6 }
const PERIOD_HOUR = { 凌晨: 3, 早上: 8, 上午: 9, 中午: 12, 下午: 15, 傍晚: 18, 晚上: 20, 夜里: 22 }

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

function applyClock(date, period, hour, minute) {
  let h = hour
  if (h !== null) {
    if (period && ['下午', '傍晚', '晚上', '夜里'].includes(period) && h < 12) h += 12
    if (period === '中午' && h < 11) h += 12
    date.setHours(h, minute ?? 0, 0, 0)
  } else if (period) {
    date.setHours(PERIOD_HOUR[period] ?? 12, 0, 0, 0)
  } else {
    date.setHours(12, 0, 0, 0)
  }
  return date
}

const CN_NUM = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 }

function toNumber(value) {
  if (/^\d+$/.test(value)) return Number(value)
  if (value === '十') return 10
  if (value.startsWith('十')) return 10 + (CN_NUM[value[1]] ?? 0)
  if (value.endsWith('十')) return (CN_NUM[value[0]] ?? 0) * 10
  if (value.includes('十')) {
    const [tens, ones] = value.split('十')
    return (CN_NUM[tens] ?? 0) * 10 + (CN_NUM[ones] ?? 0)
  }
  return CN_NUM[value] ?? null
}

function clockOf(text) {
  const match = text.match(/(凌晨|早上|上午|中午|下午|傍晚|晚上|夜里)?\s*(\d{1,2}|[一二两三四五六七八九十]{1,3})\s*[点:：]\s*(\d{1,2})?分?/)
  if (!match) return { period: null, hour: null, minute: null }
  return {
    period: match[1] ?? null,
    hour: toNumber(match[2]),
    minute: match[3] ? Number(match[3]) : 0,
  }
}

/**
 * @param {string} text
 * @param {number} [nowMs]
 * @returns {string | null} ISO 时间
 */
export function parseDueAt(text, nowMs = Date.now()) {
  const source = String(text ?? '')
  if (!source) return null
  const now = new Date(nowMs)
  const clock = clockOf(source)

  const monthDay = source.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]/)
  if (monthDay) {
    const date = new Date(now.getFullYear(), Number(monthDay[1]) - 1, Number(monthDay[2]))
    if (date.getTime() < startOfDay(now).getTime()) date.setFullYear(date.getFullYear() + 1)
    return applyClock(date, clock.period, clock.hour, clock.minute).toISOString()
  }

  const weekday = source.match(/(下周|这周|本周|周)([一二三四五六日天])/) || source.match(/(下|这|本)?周([一二三四五六日天])/)
  if (weekday) {
    const prefix = weekday[1] ?? ''
    const target = CN_DAY[weekday[2]] ?? 1
    const date = startOfDay(now)
    const current = date.getDay()
    let diff = (target - current + 7) % 7
    if (diff === 0) diff = 7
    if (prefix.startsWith('下')) diff += 7
    date.setDate(date.getDate() + diff)
    return applyClock(date, clock.period, clock.hour, clock.minute).toISOString()
  }

  const relative = source.match(/(大后天|后天|明天|今天|今晚|明晚)/)
  if (relative) {
    const offset = relative[1].includes('大后') ? 3 : relative[1].includes('后') ? 2 : 1
    const date = startOfDay(now)
    date.setDate(date.getDate() + offset)
    return applyClock(date, clock.period, clock.hour, clock.minute).toISOString()
  }

  return null
}

/** 距今天数（负数=已过）。 */
export function daysUntil(iso, nowMs = Date.now()) {
  const time = Date.parse(iso)
  if (!Number.isFinite(time)) return null
  return Math.round((time - nowMs) / 86_400_000)
}
