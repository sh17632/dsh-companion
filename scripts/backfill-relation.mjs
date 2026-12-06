/**
 * 一次性回填：把老记忆里的关系事实标成 predicate=relation。
 *
 * 只处理 kind=fact、没有 predicate、且正文命中关系词的事实；
 * 其余保持原样。运行前会备份 memories.jsonl。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const root = path.join(os.homedir(), '.dsh', 'storages', 'companion', 'sessions')
const pattern = /(男朋友|女朋友|未婚夫|未婚妻|情侣|恋人|伴侣|对象|前任|暗恋|表白|暧昧|丈夫|妻子|老公|老婆|朋友|好友|闺蜜|兄弟|姐妹|同事|同学|邻居|敌人|对手|仇人|家人|父母|哥哥|姐姐|弟弟|妹妹|师父|徒弟)/
let total = 0
for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue
  const file = path.join(root, entry.name, 'memories.jsonl')
  if (!fs.existsSync(file)) continue
  const lines = fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean)
  let changed = 0
  const out = lines.map((line) => {
    let record
    try { record = JSON.parse(line) } catch { return line }
    if (record.kind !== 'fact' || record.predicate) return line
    const match = String(record.text ?? '').match(pattern)
    if (!match) return line
    record.predicate = 'relation'
    record.value = match[1]
    changed += 1
    return JSON.stringify(record)
  })
  if (changed === 0) continue
  fs.copyFileSync(file, file + '.before-relation-backfill')
  fs.writeFileSync(file, out.join('\n') + '\n', 'utf8')
  console.log(entry.name.slice(8, 20), 'tagged', changed)
  total += changed
}
console.log('total tagged', total)
