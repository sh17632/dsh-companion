/**
 * 时间工具：衰减权重、相对时间窗口解析、年龄文案。
 * 只处理本地时区的自然语言时间，返回毫秒区间；解析失败返回 null。
 */

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

export function toMs(value) {
  if (value instanceof Date) return value.getTime()
  if (typeof value === 'number') return value
  const ms = Date.parse(String(value))
  return Number.isFinite(ms) ? ms : NaN
}

export function startOfDay(ms) {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

export function addDays(ms, days) {
  return ms + days * DAY
}

/** 指数衰减：ageDays 为 0 时权重 1，tauDays 为半衰参数（此处为 e 折）。 */
export function decayWeight(ageDays, tauDays) {
  if (!Number.isFinite(ageDays) || ageDays <= 0) return 1
  if (!Number.isFinite(tauDays) || tauDays <= 0) return 0
  return Math.exp(-ageDays / tauDays)
}

/** 半衰期形式的衰减：halflife 单位由调用方决定。 */
export function halfLifeDecay(elapsed, halfLife) {
  if (!Number.isFinite(halfLife) || halfLife <= 0) return 1
  if (!Number.isFinite(elapsed) || elapsed <= 0) return 1
  return Math.pow(2, -elapsed / halfLife)
}

const WEEKDAYS = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 0, 天: 0 }

function monthRange(ms) {
  const d = new Date(ms)
  const start = new Date(d.getFullYear(), d.getMonth(), 1).getTime()
  const end = new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime()
  return { from: start, to: end }
}

/**
 * 解析查询里的相对时间说法，返回 [from, to) 毫秒区间。
 * 支持：今天/昨天/前天/这周/上周/这个月/上个月/去年/最近N天/N天前。
 */
export function parseTimeWindow(text, nowMs = Date.now()) {
  const s = String(text ?? '')
  if (!s) return null

  const dayStart = startOfDay(nowMs)

  // 绝对日期：4月28日 / 四月二十八号 / 2026年4月28日
  const absolute = s.match(/(?:(\d{4})年)?\s*(\d{1,2}|[一二三四五六七八九十]{1,3})\s*月\s*(\d{1,2}|[一二三四五六七八九十]{1,3})\s*[日号]?/)
  if (absolute) {
    const toNumber = (value) => {
      if (/^\d+$/.test(value)) return Number(value)
      const map = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 }
      if (value === '十') return 10
      if (value.startsWith('十')) return 10 + (map[value[1]] ?? 0)
      if (value.includes('十')) {
        const [tens, ones] = value.split('十')
        return (map[tens] ?? 0) * 10 + (map[ones] ?? 0)
      }
      return map[value] ?? NaN
    }
    const year = absolute[1] ? Number(absolute[1]) : new Date(nowMs).getFullYear()
    const month = toNumber(absolute[2])
    const day = toNumber(absolute[3])
    if (Number.isFinite(month) && Number.isFinite(day)) {
      let start = new Date(year, month - 1, day).getTime()
      if (!absolute[1] && start > nowMs + 86_400_000) start = new Date(year - 1, month - 1, day).getTime()
      return { from: start, to: start + 86_400_000 }
    }
  }

  if (/前天/.test(s)) return { from: addDays(dayStart, -2), to: addDays(dayStart, -1) }
  if (/昨天|昨晚|昨儿/.test(s)) return { from: addDays(dayStart, -1), to: dayStart }
  if (/今天|今晚|今早/.test(s)) return { from: dayStart, to: nowMs + MINUTE }

  if (/上上周/.test(s)) {
    const monday = mondayOf(nowMs)
    return { from: addDays(monday, -14), to: addDays(monday, -7) }
  }
  if (/上周|上星期/.test(s)) {
    const monday = mondayOf(nowMs)
    return { from: addDays(monday, -7), to: monday }
  }
  if (/这周|本周|这星期/.test(s)) {
    const monday = mondayOf(nowMs)
    return { from: monday, to: addDays(monday, 7) }
  }

  if (/上上个月/.test(s)) {
    const d = new Date(nowMs)
    const twoAgo = new Date(d.getFullYear(), d.getMonth() - 2, 1).getTime()
    const oneAgo = new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime()
    return { from: twoAgo, to: oneAgo }
  }
  if (/上个月|上月/.test(s)) {
    const d = new Date(nowMs)
    return {
      from: new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime(),
      to: new Date(d.getFullYear(), d.getMonth(), 1).getTime(),
    }
  }
  if (/这个月|本月/.test(s)) return monthRange(nowMs)

  if (/去年/.test(s)) {
    const d = new Date(nowMs)
    return { from: new Date(d.getFullYear() - 1, 0, 1).getTime(), to: new Date(d.getFullYear(), 0, 1).getTime() }
  }
  if (/今年/.test(s)) {
    const d = new Date(nowMs)
    return { from: new Date(d.getFullYear(), 0, 1).getTime(), to: new Date(d.getFullYear() + 1, 0, 1).getTime() }
  }

  const recent = s.match(/最近\s*(\d{1,3})\s*天/)
  if (recent) {
    const n = Number(recent[1])
    return { from: addDays(dayStart, -n), to: nowMs + MINUTE }
  }

  const ago = s.match(/(\d{1,3})\s*天前/)
  if (ago) {
    const n = Number(ago[1])
    return { from: addDays(dayStart, -n), to: addDays(dayStart, -n + 1) }
  }

  const weekday = s.match(/(?:上)?(?:周|星期)([一二三四五六日天])/)
  if (weekday && WEEKDAYS[weekday[1]] !== undefined) {
    const target = WEEKDAYS[weekday[1]]
    const monday = mondayOf(nowMs)
    const offset = (target - 1 + 7) % 7
    return { from: addDays(monday, -7 + offset), to: addDays(monday, -7 + offset + 1) }
  }

  return null
}

function mondayOf(ms) {
  const d = new Date(ms)
  const day = d.getDay() || 7 // 周日算 7
  const monday = startOfDay(ms) - (day - 1) * DAY
  return monday
}

/** 把时间差渲染成中文年龄文案。 */
export function formatAge(ms, nowMs = Date.now()) {
  const diff = Math.max(0, nowMs - ms)
  if (diff < HOUR) return '刚才'
  if (diff < DAY) return `${Math.round(diff / HOUR)} 小时前`
  const days = Math.floor(diff / DAY)
  if (days === 1) return '昨天'
  if (days < 7) return `${days} 天前`
  if (days < 30) return `${Math.floor(days / 7)} 周前`
  if (days < 365) return `${Math.floor(days / 30)} 个月前`
  return `${Math.floor(days / 365)} 年前`
}
