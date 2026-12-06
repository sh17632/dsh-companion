/**
 * 文件存储适配器：每条记忆一行 JSONL，读取时全量进内存。
 *
 * 这是 P0 的简单实现，接口只依赖 { all, get, append, update, flush }，
 * 之后换成 storage domain / SQLite 时上层不用改。
 */
import fs from 'node:fs/promises'
import path from 'node:path'

function parseLine(line) {
  try {
    const parsed = JSON.parse(line.replace(/^\uFEFF/, ''))
    return parsed && typeof parsed.id === 'string' ? parsed : null
  } catch {
    return null
  }
}

export async function createFileStore({
  root,
  characterId,
  fileName = 'memories.jsonl',
  logger = console,
}) {
  const dir = path.join(root, characterId)
  await fs.mkdir(dir, { recursive: true })
  const file = path.join(dir, fileName)

  const records = []
  const index = new Map()
  let badLines = 0
  let fileMtime = null

  async function readAll() {
    records.length = 0
    index.clear()
    badLines = 0
    try {
      const raw = await fs.readFile(file, 'utf8')
      for (const line of raw.split(/\r?\n/)) {
        if (!line.trim()) continue
        const record = parseLine(line)
        if (record) {
          records.push(record)
          index.set(record.id, record)
        } else {
          badLines += 1
        }
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
  }

  async function mtimeOf() {
    try {
      const stat = await fs.stat(file)
      return `${stat.size}:${stat.mtimeMs}`
    } catch {
      return null
    }
  }

  /**
   * 文件被外部改过（例如离线种子/手改）就重新加载，
   * 避免内存里的旧副本在回写时把新内容覆盖掉。
   */
  async function syncIfChanged() {
    const current = await mtimeOf()
    if (current === fileMtime) return
    await readAll()
    fileMtime = current
    if (badLines > 0) logger?.warn?.(`[companion] skipped ${badLines} malformed memory line(s) in ${file}`)
  }

  await readAll()
  fileMtime = await mtimeOf()
  if (badLines > 0) logger?.warn?.(`[companion] skipped ${badLines} malformed memory line(s) in ${file}`)

  async function append(record) {
    await syncIfChanged()
    records.push(record)
    index.set(record.id, record)
    await fs.appendFile(file, `${JSON.stringify(record)}\n`, 'utf8')
    fileMtime = await mtimeOf()
  }

  /** 整文件原子重写；记录量在万级以内足够快。 */
  async function flush() {
    const body = records.map((record) => JSON.stringify(record)).join('\n')
    const tmp = `${file}.tmp`
    await fs.writeFile(tmp, records.length > 0 ? `${body}\n` : '', 'utf8')
    await fs.rename(tmp, file)
    fileMtime = await mtimeOf()
  }

  async function update(id, patch) {
    await syncIfChanged()
    const record = index.get(id)
    if (!record) return false
    Object.assign(record, patch)
    await flush()
    return true
  }

  /** 物理删除一条记录；返回是否删到。 */
  async function remove(id) {
    await syncIfChanged()
    const position = records.findIndex((record) => record.id === id)
    if (position < 0) return false
    records.splice(position, 1)
    index.delete(id)
    await flush()
    return true
  }

  return {
    all: () => records,
    get: (id) => index.get(id),
    append,
    update,
    remove,
    flush,
    sync: syncIfChanged,
    stats: () => ({ records: records.length, badLines, file }),
  }
}

/** 读取 JSON 状态文件；不存在时返回 null。 */
export async function readJson(file) {
  try {
    const raw = await fs.readFile(file, 'utf8')
    return JSON.parse(raw.replace(/^\uFEFF/, ''))
  } catch (error) {
    if (error.code === 'ENOENT') return null
    if (error instanceof SyntaxError) return null
    throw error
  }
}

/** 原子写 JSON。 */
export async function writeJson(file, value) {
  await fs.mkdir(path.dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  await fs.writeFile(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
  await fs.rename(tmp, file)
}

/** 追加一行 JSONL（用于逐轮诊断日志）。 */
export async function appendJsonl(file, value) {
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.appendFile(file, `${JSON.stringify(value)}\n`, 'utf8')
}
