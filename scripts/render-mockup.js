/**
 * 生成面板草图（SVG -> PNG），不依赖浏览器。
 * 用途：评审信息布局，不代表最终 UI 实现。
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire('C:/Users/sh/AppData/Roaming/npm/node_modules/@deepseek-ai/dsh/package.json')
const sharp = require('sharp')

const W = 1100
const H = 760
const FONT = 'Microsoft YaHei, Segoe UI, sans-serif'

const C = {
  bg: '#0f1115',
  side: '#12151b',
  panel: '#171a21',
  panel2: '#1d212a',
  line: '#2a2f3a',
  text: '#e6e9ef',
  muted: '#8b93a3',
  dim: '#6f7787',
  accent: '#6ea8fe',
  violet: '#b38af8',
  warm: '#f2a65a',
  ok: '#64d2a0',
}

const parts = []
const esc = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function rect(x, y, w, h, { fill = 'none', stroke = null, r = 0, sw = 1, opacity = 1 } = {}) {
  parts.push(
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"` +
      `${stroke ? ` stroke="${stroke}" stroke-width="${sw}"` : ''} opacity="${opacity}"/>`,
  )
}
function line(x1, y1, x2, y2, color = C.line, sw = 1) {
  parts.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${sw}"/>`)
}
function text(x, y, value, { size = 12, fill = C.text, weight = 400, anchor = 'start', opacity = 1 } = {}) {
  parts.push(
    `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${size}" fill="${fill}" ` +
      `font-weight="${weight}" text-anchor="${anchor}" opacity="${opacity}">${esc(value)}</text>`,
  )
}
function circle(cx, cy, r, fill) {
  parts.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/>`)
}
function badge(x, y, label, color, w = 40) {
  rect(x, y, w, 16, { stroke: color, r: 4, opacity: 0.5 })
  text(x + w / 2, y + 12, label, { size: 10, fill: color, anchor: 'middle' })
}
function importanceDots(x, y, score) {
  const filled = Math.round(score * 5)
  for (let i = 0; i < 5; i += 1) circle(x + i * 7, y, 2, i < filled ? C.ok : '#2f3646')
}

rect(0, 0, W, H, { fill: C.bg })

// 顶栏
rect(0, 0, 720, 56, { fill: C.bg })
line(0, 56, 720, 56)
circle(34, 28, 14, 'url(#avatar)')
text(34, 32, '香', { size: 12, weight: 600, anchor: 'middle' })
text(58, 26, '香雪', { size: 14, weight: 600 })
rect(98, 13, 58, 18, { stroke: C.line, r: 9 })
text(127, 25, 'roleplay', { size: 10, fill: C.muted, anchor: 'middle' })
text(58, 44, '好感 62 · 亲近 · 记忆 318 条', { size: 11, fill: C.muted })

// 对话
rect(372, 88, 324, 36, { fill: '#24304a', r: 12 })
text(388, 110, '今天好累，也不太想说话', { size: 13 })

rect(24, 140, 476, 60, { fill: C.panel2, r: 12 })
text(40, 164, '那就先别说。我把灯调暗一点，', { size: 13 })
text(40, 186, '你靠一会儿，想讲了再讲。', { size: 13 })

rect(24, 212, 580, 108, { fill: '#14171d', stroke: C.line, r: 10 })
circle(40, 228, 3, C.accent)
text(50, 232, '这次想起 3 条', { size: 11, weight: 600 })
text(128, 232, '· 92 tokens', { size: 11, fill: C.muted })
text(588, 232, '语义 0.72 · 词法 0.40 · 时间 0.55', { size: 10, fill: C.muted, anchor: 'end' })
line(24, 242, 604, 242)

const recallRows = [
  ['事实', C.accent, '你怕吵，喜欢安静的地方', '0.71'],
  ['事件', C.violet, '上周你也是加班到很晚，第二天没精神', '0.63'],
  ['约定', C.warm, '周六 15:00 图书馆门口', '0.58'],
]
recallRows.forEach((row, index) => {
  const y = 258 + index * 22
  badge(36, y - 12, row[0], row[1], 40)
  text(84, y, row[2], { size: 12 })
  text(588, y, row[3], { size: 11, fill: C.muted, anchor: 'end' })
})

rect(330, 338, 366, 36, { fill: '#24304a', r: 12 })
text(346, 360, '你还记得我上次说的那个吗', { size: 13 })

rect(24, 390, 470, 60, { fill: C.panel2, r: 12 })
text(40, 414, '记得，你说想学吉他。要不要这周末', { size: 13 })
text(40, 436, '先去琴行看看？', { size: 13 })

rect(18, 688, 684, 52, { stroke: C.line, r: 12 })
text(36, 720, '输入消息…', { size: 13, fill: C.muted })
rect(628, 704, 58, 22, { fill: C.accent, r: 8 })
text(657, 719, '发送', { size: 11, weight: 600, fill: '#0d1016', anchor: 'middle' })

// 右侧面板
rect(720, 0, 380, H, { fill: C.side })
line(720, 0, 720, H)

rect(736, 16, 348, 238, { fill: C.panel, stroke: C.line, r: 12 })
text(752, 42, '她的状态', { size: 11, fill: C.muted })
text(752, 74, '平静', { size: 20, weight: 600 })
text(1068, 68, 'valence 0.31 · arousal 0.28', { size: 10, fill: C.muted, anchor: 'end' })

text(752, 104, '好感度', { size: 11, fill: C.muted })
text(1068, 104, '62 / 100', { size: 11, fill: C.muted, anchor: 'end' })
rect(752, 112, 316, 8, { fill: '#232833', r: 4 })
rect(752, 112, 196, 8, { fill: 'url(#affection)', r: 4 })
;['初识', '朋友', '亲近', '暧昧', '恋人'].forEach((label, index) => {
  text(752 + index * 74, 136, label, { size: 9, fill: C.dim })
})

const bars = [
  ['信任', 0.71, C.ok, '0.71', 160],
  ['唤醒', 0.28, C.warm, '0.28', 186],
]
bars.forEach(([label, ratio, color, value, y]) => {
  text(752, y + 4, label, { size: 11, fill: C.muted })
  rect(800, y - 2, 232, 5, { fill: '#232833', r: 3 })
  rect(800, y - 2, 232 * ratio, 5, { fill: color, r: 3 })
  text(1068, y + 4, value, { size: 11, fill: C.muted, anchor: 'end' })
})

rect(736, 266, 348, 396, { fill: C.panel, stroke: C.line, r: 12 })
text(752, 292, '记忆 · 318 条', { size: 11, fill: C.muted })
text(1068, 292, '最近召回 3 条', { size: 10, fill: C.muted, anchor: 'end' })

rect(752, 304, 316, 28, { stroke: C.line, fill: '#10131a', r: 8 })
text(764, 322, '搜索记忆 / 实体 / 时间…', { size: 11, fill: C.muted })

const filters = ['全部', '事实', '事件', '约定']
let fx = 752
filters.forEach((label, index) => {
  const w = 44
  rect(fx, 342, w, 20, { stroke: index === 0 ? '#3b4a6b' : C.line, fill: index === 0 ? '#1b2436' : 'none', r: 10 })
  text(fx + w / 2, 356, label, { size: 10, fill: index === 0 ? C.text : C.muted, anchor: 'middle' })
  fx += w + 8
})

const memories = [
  ['事实', C.accent, '你怕吵，喜欢安静的咖啡馆', '3 周前', 0.9, '用过 6 次'],
  ['约定', C.warm, '周六 15:00 图书馆门口', '昨天', 1, '待办'],
  ['事件', C.violet, '上周你加班到很晚，第二天没精神', '6 天前', 0.6, '用过 1 次'],
  ['事实', C.accent, '你想学吉他，还没买琴', '2 周前', 0.6, '用过 2 次'],
  ['事件', C.violet, '上次因为回消息慢，她有点别扭，后来你道歉了', '3 天前', 0.8, '用过 0 次'],
  ['事实', C.accent, '生日是 3 月 1 日', '1 个月前', 1, '固定层'],
]
memories.forEach((item, index) => {
  const y = 388 + index * 46
  line(752, y - 14, 1068, y - 14, index === 0 ? C.panel : '#232833', 1)
  badge(752, y - 4, item[0], item[1], 40)
  text(804, y + 4, item[2], { size: 12 })
  text(804, y + 22, item[3], { size: 10, fill: C.muted })
  importanceDots(856, y + 18, item[4])
  text(1068, y + 22, item[5], { size: 10, fill: C.muted, anchor: 'end' })
})

text(752, 690, '草图 v0 · 面板在 P1 接入（sessionProjections + 客户端插件）', { size: 10, fill: '#5c6474' })
text(752, 708, '时间线 / 记忆图谱在 P3；当前 P0 只有注入，没有界面', { size: 10, fill: '#5c6474' })

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W * 2}" height="${H * 2}" viewBox="0 0 ${W} ${H}">
<defs>
  <linearGradient id="avatar" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#7c9cf5"/><stop offset="1" stop-color="#b38af8"/>
  </linearGradient>
  <linearGradient id="affection" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#6ea8fe"/><stop offset="1" stop-color="#b38af8"/>
  </linearGradient>
</defs>
${parts.join('\n')}
</svg>`

const outDir = path.resolve('docs')
await fs.mkdir(outDir, { recursive: true })
await fs.writeFile(path.join(outDir, 'ui-mockup.svg'), svg, 'utf8')
await sharp(Buffer.from(svg)).png().toFile(path.join(outDir, 'ui-mockup.png'))
console.log('rendered docs/ui-mockup.png')
