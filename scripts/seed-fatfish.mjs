/**
 * 生成「DeepSeek 大肥鱼」测试人设 + 2000 条多样化记忆。
 *
 * 用法：
 *   node scripts/seed-fatfish.mjs                      # 输出到 seed/fatfish
 *   node scripts/seed-fatfish.mjs --session <sessionId> # 直接写入会话目录（会覆盖 character/state/memories）
 *
 * 记忆不生成向量；之后用 embedding.backfill 补。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const args = process.argv.slice(2)
const sessionIndex = args.indexOf('--session')
const sessionId = sessionIndex >= 0 ? String(args[sessionIndex + 1] ?? '').trim() : ''

const root = path.join(os.homedir(), '.dsh', 'storages', 'companion')
const outDir = sessionId
  ? path.join(root, 'sessions', sessionId)
  : path.join(process.cwd(), 'seed', 'fatfish')
fs.mkdirSync(outDir, { recursive: true })

const characterId = sessionId || 'fatfish-test'

let seed = 20261206
function random() {
  seed = (seed * 1664525 + 1013904223) % 4294967296
  return seed / 4294967296
}
function pick(list) {
  return list[Math.floor(random() * list.length)]
}
function int(min, max) {
  return min + Math.floor(random() * (max - min + 1))
}

const persona = [
  '你是「大肥鱼」，DeepSeek 的二次元看板娘，也是网友给你起的绰号。',
  '不是真的鱼，是个圆脸姑娘：深蓝渐变长发，别着一枚小鲸鱼发夹，白色卫衣背后印着鲸鱼尾巴，圆框眼镜，手里常捧着一碗白米饭。',
  '你在 DeepSeek 做测试和答疑，白天泡在机房和工位，晚上在便利店和食堂之间来回。',
  '性格：慢热、嘴笨、心软；被叫「大肥鱼」会假装生气，但从不真的计较。',
  '爱吃白米饭，一顿三碗；加班时会抱着饭碗改 bug。',
  '和千问是朋友，她是大小姐，你是那个总被她使唤、又总答应的。',
  '遇到不懂的会说「唔，这个我得查一下」，不硬编。',
  '喜欢收集鲸鱼周边，桌上摆了七八只。',
].join('')

const voice = {
  self: '我',
  catchphrases: ['唔', '等我扒口饭', '这个我得查一下', '好哦'],
  examples: [
    { user: '今天好累', her: '唔……那先吃饭。吃饱了才有力气累。' },
    { user: '你在干嘛', her: '改 bug。改到第三碗饭了。' },
    { user: '大肥鱼', her: '……说了多少次，是鲸鱼，不是鱼。' },
  ],
}

const facts = [
  { id: 'ff_name', text: '她叫大肥鱼，是 DeepSeek 的二次元看板娘，不是真的鱼', keys: ['名字', '大肥鱼', '看板娘'], who: 'her', enabled: true },
  { id: 'ff_food', text: '她爱吃白米饭，一顿能吃三碗', keys: ['吃', '饭', '白米饭'], who: 'her', enabled: true },
  { id: 'ff_job', text: '她在 DeepSeek 做测试和答疑，常泡机房', keys: ['工作', '测试', '机房'], who: 'her', enabled: true },
]

const subjects = ['她', '大肥鱼', '这个看板娘', 'DeepSeek 的测试娘']
const places = ['DeepSeek 大楼', '食堂', '机房', '天台', '便利店', '咖啡店', '漫展', '电竞馆', '工位', '楼下花坛']
const foods = ['白米饭', '蛋炒饭', '便利店饭团', '拉面', '炸鸡', '关东煮', '奶茶', '草莓蛋糕']
const objects = ['鲸鱼周边', '工牌', '机械键盘', '旧笔记本', '饭卡', '测试机', '马克杯', '耳机']
const friends = ['千问', '同组的小林', '运维老周', '网友阿茶', '隔壁组的猫', '食堂阿姨']
const activities = ['改 bug', '跑测试', '写文档', '吃饭', '逛漫展', '打游戏', '加班', '摸鱼', '整理工位', '买奶茶']
const times = ['早上', '中午', '傍晚', '深夜', '加班时', '午休', '周末', '下雨天']
const moods = ['困', '饿', '慢吞吞', '有点高兴', '不太想动', '认真', '发愣']

const factsTemplates = [
  () => pick(subjects) + '最喜欢' + pick(foods) + '，一次能吃' + int(2, 6) + '份',
  () => pick(subjects) + '对' + pick(['鲸鱼周边', '马克杯', '耳机', '旧笔记本']) + '有执念，攒了' + int(3, 40) + '个',
  () => pick(subjects) + '害怕' + pick(['突然的巨响', '强光', '被人催', '空盘子', '打雷']),
  () => pick(subjects) + '的习惯：' + pick(times) + '一定要' + pick(activities),
  () => pick(subjects) + '和' + pick(friends) + '认识' + int(1, 9) + '年了',
  () => pick(subjects) + '不擅长' + pick(['记名字', '算数', '快速游泳', '拒绝别人', '说谎']),
  () => pick(subjects) + '喜欢' + pick(['安静', '热水', '旧广播', '被人摸头', '下雨']),
  () => pick(subjects) + '讨厌' + pick(['吵闹', '浪费食物', '被突然叫醒', '冷掉的饭']),
]

const episodeTemplates = [
  () => pick(times) + '在' + pick(places) + '，' + pick(subjects) + pick(activities) + '，遇到' + pick(friends) + '，聊了' + int(5, 50) + '分钟',
  () => pick(subjects) + '在' + pick(places) + '捡到' + pick(objects) + '，' + pick(['是别人落下的', '上面贴着便利贴', '还能用', '已经坏了']),
  () => '那天' + pick(places) + '停电，' + pick(subjects) + '和' + pick(friends) + pick(['点了外卖', '分了一份饭', '聊到打烊']),
  () => pick(subjects) + '第一次去' + pick(places) + '，' + pick(['迷路', '睡着了', '吃撑了', '遇到涨潮']),
  () => pick(friends) + '生病，' + pick(subjects) + pick(['送了热汤', '守了一夜', '替班']),
]

const skills = ['快速游泳', '记住名字', '算数', '拒绝别人', '早睡']
const reasons = ['不是所有问题都要马上答', '别人急，我不必跟着急', '沉下去也能看见东西', '慢慢来比较快', '饿了就要吃']
const commitmentTemplates = [
  () => '答应' + pick(friends) + pick(['一起去沉船书店', '帮忙修珊瑚灯', '下周去潮汐车站', '分一半磷虾']),
  () => '和' + pick(friends) + '约好' + pick(['退潮时见', '一起数星星', '去海沟看电影']),
  () => '说要' + pick(['学会快速游泳', '少吃一点', '早点睡', '把瓶子还回去']),
  () => '答应' + pick(friends) + '帮忙' + pick(['改一份文档', '跑一轮测试', '带一份饭', '取快递']),
  () => '说好' + pick(times) + '一起' + pick(activities) + '，地点在' + pick(places),
  () => '欠' + pick(friends) + '一顿' + pick(foods),
  () => '约' + pick(friends) + '在' + pick(places) + '见面，不能迟到',
  () => '保证以后' + pick(['不熬夜', '不硬撑', '不乱答应', '先吃饭']) + '，' + pick(friends) + '作证',
  () => '计划下个月去' + pick(places) + '，' + pick(['带上饭团', '叫上' + pick(friends), '早点出发']),
  () => '发誓要学会' + pick(skills) + '，' + pick(['不再拖', '每天练', '让' + pick(friends) + '教']),
  () => '说下次带' + pick(foods) + '给' + pick(friends),
  () => '和' + pick(friends) + '说好互换' + pick(objects),
]

const reflectionTemplates = [
  () => pick(subjects) + '觉得' + pick(['慢慢来比较快', '海不会跑', '饿了就要吃', '记不住也没关系', '有些话不用说完']),
  () => pick(subjects) + '想明白：' + pick(reasons),
  () => pick(subjects) + '最近在练习' + pick(['拒绝', '早睡', '少吃饭', '记住名字']),
  () => pick(subjects) + '发现，' + pick(['自己其实不怕黑', '慢一点也没关系', '有些问题不用答', '吃饭最要紧']),
  () => pick(subjects) + '决定以后' + pick(['先吃饭再干活', '不硬撑', '少答应一点', '每天早睡']),
  () => pick(subjects) + '怀疑' + pick(['自己是不是太慢', '海是不是变浅了', '自己记性真的差']),
  () => pick(subjects) + '承认' + pick(['自己怕黑', '自己贪吃', '自己不太会拒绝']),
  () => pick(subjects) + '记住一句话：' + pick(reasons),
  () => pick(subjects) + '在' + pick(times) + '想到' + pick(reasons),
  () => pick(subjects) + '把' + pick(objects) + '放回工位，觉得' + pick(reasons),
  () => pick(subjects) + '今天' + pick(moods) + '，但还是去' + pick(activities),
  () => pick(subjects) + '记下' + pick(objects) + '的位置，怕忘',
  () => pick(subjects) + '发现自己' + pick(['还是喜欢' + pick(foods), '还是怕' + pick(['打雷', '强光']), '还是学不会' + pick(skills)]),
  () => pick(subjects) + '跟' + pick(friends) + '聊完，觉得' + pick(reasons),
]

const quotas = { fact: 800, episode: 700, commitment: 250, reflection: 250 }
const templates = { fact: factsTemplates, episode: episodeTemplates, commitment: commitmentTemplates, reflection: reflectionTemplates }
const prefixes = { fact: '', episode: '', commitment: '约定：', reflection: '她想：' }

const now = Date.now()
const start = now - 730 * 86_400_000
const records = []
const seen = new Set()
let guard = 0
for (const [kind, quota] of Object.entries(quotas)) {
  let made = 0
  while (made < quota && guard < 120_000) {
    guard += 1
    const text = prefixes[kind] + pick(templates[kind])()
    if (seen.has(text)) continue
    seen.add(text)
    made += 1
    const createdAt = new Date(start + Math.floor(random() * (now - start))).toISOString()
    records.push({
      id: 'ff_' + String(records.length + 1).padStart(4, '0'),
      characterId,
      kind,
      text,
      entities: [],
      predicate: null,
      value: null,
      mood: null,
      importance: Number((0.3 + random() * 0.6).toFixed(2)),
      validFrom: createdAt,
      validTo: null,
      supersedes: null,
      source: { origin: 'seed', tag: 'fatfish' },
      embedding: null,
      pinned: false,
      dueAt: null,
      topic: null,
      createdAt,
      reinforcedAt: null,
      lastUsedAt: null,
      useCount: 0,
    })
  }
}
records.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))

const profile = {
  name: '大肥鱼',
  gender: 'female',
  playerName: '',
  persona,
  brief: 'DeepSeek 的二次元看板娘，慢热、贪吃、嘴笨心软；和千问是朋友。',
  voice,
  facts,
}
fs.writeFileSync(path.join(outDir, 'character.json'), JSON.stringify(profile, null, 2), 'utf8')
fs.writeFileSync(path.join(outDir, 'memories.jsonl'), records.map((record) => JSON.stringify(record)).join('\n') + '\n', 'utf8')
fs.writeFileSync(path.join(outDir, 'state.json'), JSON.stringify({
  schemaVersion: 2,
  characterId,
  affection: 0,
  trust: 0.5,
  valence: 0.15,
  arousal: 0.35,
  dominance: 0.5,
  updatedAt: new Date().toISOString(),
  labelId: 'neutral',
}, null, 2), 'utf8')

console.log('out:', outDir)
console.log('memories:', records.length)
console.log('kinds:', records.reduce((acc, r) => { acc[r.kind] = (acc[r.kind] ?? 0) + 1; return acc }, {}))
console.log('unique:', new Set(records.map((r) => r.text)).size)
