// 种子数据：用户 / 原料库 / 配方单（长列表）/ 工艺参数 / 状态事件 / 交付单
// 运行：node src/seed.js [--force]
import { db, initSchema, nowIso } from './db.js'

const FORCE = process.argv.includes('--force')

initSchema()

const count = db.prepare('SELECT COUNT(*) AS n FROM formulas').get().n
if (count > 0 && !FORCE) {
  console.log(`[seed] 已有 ${count} 条配方，跳过。使用 --force 重建。`)
  process.exit(0)
}
if (FORCE) {
  db.exec(`
    DELETE FROM events; DELETE FROM deliveries; DELETE FROM process_steps;
    DELETE FROM formula_ingredients; DELETE FROM formulas; DELETE FROM ingredients; DELETE FROM users;
    DELETE FROM sqlite_sequence;
  `)
}

const users = [
  { id: 'u-rd-01', name: '林砚', role: 'rd', org: '味研食品研发中心', title: '高级研发工程师', color: '#0e7a5f' },
  { id: 'u-rd-02', name: '苏禾', role: 'rd', org: '味研食品研发中心', title: '配方研发师', color: '#2563eb' },
  { id: 'u-qc-01', name: '沈知微', role: 'qc', org: '品控与合规部', title: '品控经理', color: '#b45309' },
  { id: 'u-qc-02', name: '陆衡', role: 'qc', org: '品控与合规部', title: '资深品控工程师', color: '#be123c' },
  { id: 'u-cust-01', name: '顾澜', role: 'customer', org: '青禾茶饮连锁', title: '产品采购总监', color: '#7c3aed' },
  { id: 'u-cust-02', name: '周启明', role: 'customer', org: '麦香烘焙集团', title: '研发对接人', color: '#0891b2' },
]
const insUser = db.prepare('INSERT INTO users (id,name,role,org,title,color) VALUES (?,?,?,?,?,?)')
for (const u of users) insUser.run(u.id, u.name, u.role, u.org, u.title, u.color)

// ---------- 原料库（48 条，带配色用于本地 SVG 缩略图） ----------
const ingredientDefs = [
  ['i-tea-01', '祁门红茶萃取液', '茶基', '#8b4513', '安徽祁门茶厂'],
  ['i-tea-02', '茉莉绿茶浸提液', '茶基', '#6b8e23', '福建福鼎茶业'],
  ['i-tea-03', '乌龙茶浓缩汁', '茶基', '#a0522d', '福建安溪'],
  ['i-milk-01', '全脂牛乳', '乳基', '#f5f0e1', '内蒙古乌兰布和牧场'],
  ['i-milk-02', '脱脂乳粉', '乳基', '#e8e0cc', '新西兰恒天然'],
  ['i-milk-03', '稀奶油 35%', '乳基', '#fff4d6', '丹麦 Arla'],
  ['i-sweet-01', '白砂糖', '甜味剂', '#ffffff', '广西糖业'],
  ['i-sweet-02', '赤藓糖醇', '甜味剂', '#e0f2fe', '山东三元生物'],
  ['i-sweet-03', '结晶果糖', '甜味剂', '#fef3c7', '中粮科技'],
  ['i-sweet-04', '罗汉果甜苷', '甜味剂', '#dcfce7', '桂林吉福思'],
  ['i-acid-01', '柠檬酸', '酸度调节', '#fde68a', '潍坊英轩'],
  ['i-acid-02', '苹果酸', '酸度调节', '#fecaca', '苏州恒祥'],
  ['i-acid-03', '柠檬汁浓缩汁', '风味汁', '#facc15', '四川安岳'],
  ['i-fruit-01', '白桃果粒', '果料', '#fda4af', '山东蒙阴'],
  ['i-fruit-02', '葡萄原汁', '风味汁', '#7c3aed', '新疆吐鲁番'],
  ['i-fruit-03', '草莓果酱', '果料', '#e11d48', '辽宁丹东'],
  ['i-fruit-04', '芒果浆', '果料', '#f59e0b', '广西百色'],
  ['i-fruit-05', '西柚粒', '果料', '#fb7185', '福建漳州'],
  ['i-fruit-06', '百香果浓缩浆', '风味汁', '#fbbf24', '广西北流'],
  ['i-flavor-01', '天然香草香精', '香精', '#d6b27e', '上海百润'],
  ['i-flavor-02', '白桃香精', '香精', '#f9a8d4', '华宝香精'],
  ['i-flavor-03', '焙烤咖啡香精', '香精', '#6f4e37', '国际香料 IFF'],
  ['i-thick-01', '果胶 HM', '增稠稳定', '#fcd34d', '丹麦 CP Kelco'],
  ['i-thick-02', '黄原胶', '增稠稳定', '#e7d8b1', '山东阜丰'],
  ['i-thick-03', '羧甲基纤维素钠', '增稠稳定', '#d6d3d1', '山东赫达'],
  ['i-thick-04', '微晶纤维素', '增稠稳定', '#f5f5f4', '杜邦'],
  ['i-emul-01', '单双甘油脂肪酸酯', '乳化剂', '#fef9c3', '广州嘉德乐'],
  ['i-emul-02', '蔗糖脂肪酸酯', '乳化剂', '#fef08a', '三菱化学'],
  ['i-salt-01', '食用海盐', '咸味', '#e2e8f0', '天津长芦'],
  ['i-salt-02', '氯化钾', '矿物质', '#cbd5e1', '青海盐湖'],
  ['i-func-01', '胶原蛋白肽', '功能原料', '#fbcfe8', '海南华研'],
  ['i-func-02', '透明质酸钠', '功能原料', '#bae6fd', '华熙生物'],
  ['i-func-03', '茶多酚', '功能原料', '#84cc16', '浙江中大'],
  ['i-func-04', '维生素C', '功能原料', '#fde047', '石药集团'],
  ['i-func-05', '菊粉', '膳食纤维', '#d9f99d', '比利时 Cosucra'],
  ['i-grain-01', '燕麦粉', '谷物', '#d6c08a', '内蒙古燕谷坊'],
  ['i-grain-02', '奇亚籽', '谷物', '#44403c', '墨西哥进口'],
  ['i-grain-03', '青稞爆谷', '谷物', '#c9a86a', '西藏雪域'],
  ['i-bake-01', '高筋小麦粉', '烘焙原料', '#f5f0e6', '河北金沙河'],
  ['i-bake-02', '黄油', '烘焙原料', '#fde68a', '新西兰'],
  ['i-bake-03', '鸡蛋液', '烘焙原料', '#fcd34d', '德青源'],
  ['i-bake-04', '酵母', '烘焙原料', '#a3a3a3', '乐斯福'],
  ['i-bake-05', '可可粉', '烘焙原料', '#5b3a29', '加纳进口'],
  ['i-bake-06', '巧克力豆', '烘焙原料', '#3f2a1d', '比利时百乐嘉利宝'],
  ['i-pack-01', '氮气', '包装气体', '#cbd5e1', '本地气体站'],
  ['i-water-01', 'RO 纯净水', '水基', '#bfdbfe', '厂内水处理'],
]
const insIngredient = db.prepare('INSERT INTO ingredients (id,name,category,supplier,unit,color,note) VALUES (?,?,?,?,?,?,?)')
for (const [id, name, category, color, supplier] of ingredientDefs) {
  insIngredient.run(id, name, category, supplier, 'g', color, '')
}

// ---------- 配方名与工艺模板 ----------
const categories = ['新式茶饮', '乳饮甜品', '烘焙面点', '功能饮品']
const namePool = {
  '新式茶饮': [
    ['f-0001', '白桃乌龙鲜奶茶', ['i-tea-03', 'i-milk-01', 'i-fruit-01', 'i-sweet-02', 'i-flavor-02', 'i-thick-01', 'i-water-01']],
    ['f-0002', '茉莉绿茶轻乳茶', ['i-tea-02', 'i-milk-02', 'i-sweet-01', 'i-thick-02', 'i-water-01']],
    ['f-0003', '祁门红茶醇厚拿铁', ['i-tea-01', 'i-milk-01', 'i-milk-03', 'i-sweet-01', 'i-salt-01', 'i-water-01']],
    ['f-0004', '百香果双响炮', ['i-tea-02', 'i-fruit-06', 'i-fruit-02', 'i-sweet-03', 'i-thick-03', 'i-water-01']],
    ['f-0005', '西柚茉莉冰茶', ['i-tea-02', 'i-fruit-05', 'i-acid-03', 'i-sweet-02', 'i-func-04', 'i-water-01']],
  ],
  '乳饮甜品': [
    ['f-0006', '香草燕麦奶冻', ['i-milk-01', 'i-grain-01', 'i-sweet-04', 'i-flavor-01', 'i-thick-01', 'i-emul-02']],
    ['f-0007', '草莓乳酪布丁', ['i-milk-01', 'i-milk-03', 'i-fruit-03', 'i-sweet-01', 'i-thick-01', 'i-emul-01']],
    ['f-0008', '芒果椰香奶昔', ['i-milk-01', 'i-fruit-04', 'i-sweet-03', 'i-thick-02', 'i-grain-02']],
    ['f-0009', '胶原蛋白莓果饮', ['i-milk-02', 'i-fruit-03', 'i-func-01', 'i-func-02', 'i-sweet-02', 'i-acid-01']],
    ['f-0010', '提拉米苏风味奶', ['i-milk-01', 'i-milk-03', 'i-bake-05', 'i-flavor-03', 'i-sweet-01', 'i-emul-02']],
  ],
  '烘焙面点': [
    ['f-0011', '可可巧克力豆软欧', ['i-bake-01', 'i-bake-05', 'i-bake-06', 'i-bake-02', 'i-bake-03', 'i-bake-04', 'i-salt-01']],
    ['f-0012', '海盐黄油可颂面团', ['i-bake-01', 'i-bake-02', 'i-bake-03', 'i-bake-04', 'i-salt-01', 'i-sweet-01']],
    ['f-0013', '青稞奇亚籽全麦包', ['i-bake-01', 'i-grain-03', 'i-grain-02', 'i-bake-04', 'i-bake-02', 'i-salt-01']],
    ['f-0014', '白桃果粒夹心面包', ['i-bake-01', 'i-bake-03', 'i-bake-02', 'i-fruit-01', 'i-sweet-01', 'i-bake-04', 'i-emul-01']],
    ['f-0015', '燕麦高纤玛芬', ['i-bake-01', 'i-grain-01', 'i-bake-03', 'i-bake-02', 'i-sweet-02', 'i-bake-04', 'i-func-05']],
  ],
  '功能饮品': [
    ['f-0016', '茶多酚无糖气泡水', ['i-tea-03', 'i-func-03', 'i-sweet-04', 'i-acid-01', 'i-func-04', 'i-pack-01', 'i-water-01']],
    ['f-0017', '菊粉膳食纤维饮', ['i-func-05', 'i-fruit-02', 'i-sweet-02', 'i-acid-02', 'i-thick-03', 'i-water-01']],
    ['f-0018', '透明质酸荔枝饮', ['i-func-02', 'i-fruit-03', 'i-sweet-04', 'i-flavor-01', 'i-acid-03', 'i-water-01']],
    ['f-0019', '电解质海盐运动饮', ['i-salt-01', 'i-salt-02', 'i-sweet-03', 'i-acid-01', 'i-func-04', 'i-fruit-05', 'i-water-01']],
    ['f-0020', '益生菌燕麦发酵饮', ['i-grain-01', 'i-milk-01', 'i-sweet-02', 'i-func-05', 'i-thick-02', 'i-water-01']],
  ],
}

const processTemplates = {
  '新式茶饮': [
    ['茶汤萃取', '92℃', '8 min', '—', '120 rpm', '茶水比 1:30，三段式注水，萃取后 60 秒内急速冷却至 25℃'],
    ['配料混合', '25℃', '6 min', '—', '300 rpm', '按顺序加入糖、乳基与茶汤，边加边搅拌避免结团'],
    ['均质乳化', '65℃', '4 min', '18 MPa', '600 rpm', '高压均质两道，确保乳蛋白与茶多酚稳定'],
    ['杀菌', '85℃', '15 s', '—', '—', '巴氏杀菌，出口温度 ≤ 25℃ 冷链暂存'],
    ['灌装封口', '20℃', '—', '充氮 0.12 MPa', '—', '无菌冷灌，顶空充氮降低氧化'],
  ],
  '乳饮甜品': [
    ['原料预处理', '—', '10 min', '—', '200 rpm', '乳基预热至 40℃，干粉类过 80 目筛后加入'],
    ['熬煮糊化', '88℃', '12 min', '—', '250 rpm', '胶体提前与糖干混，升温至 88℃ 保持至完全糊化'],
    ['均质', '70℃', '3 min', '20 MPa', '500 rpm', '均质后冷却至 30℃ 以下'],
    ['注模/灌装', '25℃', '—', '—', '—', '果料定量投放后灌注，避免气泡'],
    ['冷藏定型', '4℃', '4 h', '—', '—', '0–4℃ 冷藏至凝胶完全定型'],
  ],
  '烘焙面点': [
    ['和面', '26℃', '18 min', '—', '低速 3 min / 高速 15 min', '面团中心温度控制在 24–26℃，面筋扩展至完全阶段'],
    ['基础发酵', '28℃ / RH75%', '60 min', '—', '—', '发酵至体积 2.5 倍，手指戳洞缓慢回弹'],
    ['分割整形', '25℃', '—', '—', '—', '按 80 g/个分割，松弛 12 min 后整形'],
    ['最后发酵', '35℃ / RH85%', '50 min', '—', '—', '发至 1.5 倍大，表面刷蛋液'],
    ['烘烤', '上火 190℃ / 下火 170℃', '16 min', '—', '—', '烤至中心温度 ≥ 92℃，出炉冷却 40 min'],
  ],
  '功能饮品': [
    ['用水处理', '—', '—', '电导率 ≤ 5 μS/cm', '—', 'RO 二级反渗透，紫外线杀菌'],
    ['配料溶解', '55℃', '12 min', '—', '400 rpm', '功能原料与甜味剂干混后缓慢撒入，避免结块'],
    ['调酸调香', '25℃', '5 min', '—', '200 rpm', '柠檬酸溶液最后加入，pH 控制 3.4–3.8'],
    ['均质', '60℃', '3 min', '15 MPa', '—', '保障胶体与功能成分均匀分散'],
    ['UHT 杀菌', '121℃', '5 s', '—', '—', '超高温瞬时杀菌后无菌灌装'],
  ],
}

const rejectReasons = [
  '糖酸比偏高，实测可溶性固形物 12.8°Brix 超出规格（10–12），请下调白砂糖/果汁用量后重新提交。',
  '工艺参数中杀菌强度不足：85℃/15s 对该含乳配方微生物风险偏高，建议调整为 95℃/30s 并补充保温验证。',
  '原料配比合计为 96.5%，请核对是否遗漏 RO 纯净水或百分比录入错误，配比之和须为 100%。',
  '稳定性测试第 3 天出现明显分层（沉降层 > 8 mm），建议提高果胶/HM 用量或增加均质压力至 20 MPa。',
  '标签声称“0 蔗糖”但配料表含结晶果糖且未在配方中标注，合规风险，请改为赤藓糖醇体系或调整宣称。',
  '烘焙中心温度记录缺失，且烘烤时间对 80g 面团偏短，建议延长至 18 min 并补充中心温度数据。',
  '感官评审：茶香被乳香掩盖，茶汤比例建议由 18% 提升至 24%，并补充三道萃取参数。',
  '透明质酸钠添加量超出 GB 规定的使用范围（饮料中 ≤ 0.2 g/kg），请核减至限量内。',
]
const approveNotes = [
  '配方与工艺参数完整，三轮小试感官与稳定性均达标，同意生成交付单。',
  '检测报告齐全（微生物、理化、添加剂），糖酸比与目标客户口味模型匹配，审核通过。',
  '成本核算在目标毛利区间内，工艺可落地性确认，通过并转客户确认。',
]
const customerNotes = [
  '样品外观与风味符合预期，包装规格确认，同意批量试制交付。',
  '口感略甜但在可接受范围，先行确认 200 箱试产，后续迭代再沟通。',
  '交付资料齐全（配方说明、工艺卡、检测报告摘要），客户方确认收货。',
]

// 确定性伪随机
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rand = mulberry32(20261204)
const pick = (arr) => arr[Math.floor(rand() * arr.length)]
const pad = (n, l = 4) => String(n).padStart(l, '0')

const insFormula = db.prepare(`
  INSERT INTO formulas (id,code,name,category,product_type,spec,batch_size_kg,summary,status,version,
    creator_id,creator_name,created_at,updated_at,submitted_at,approved_at)
  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
`)
const insIng = db.prepare(`
  INSERT INTO formula_ingredients (formula_id,ingredient_id,name,ratio,amount_g,color,sort_order,note)
  VALUES (?,?,?,?,?,?,?,?)
`)
const insStep = db.prepare(`
  INSERT INTO process_steps (formula_id,step_no,name,temperature,duration,speed,pressure,method,note)
  VALUES (?,?,?,?,?,?,?,?,?)
`)
const insEvent = db.prepare(`
  INSERT INTO events (entity_type,entity_id,action,from_status,to_status,actor_id,actor_name,actor_role,reason,created_at)
  VALUES (?,?,?,?,?,?,?,?,?,?)
`)
const insDelivery = db.prepare(`
  INSERT INTO deliveries (id,code,formula_id,formula_code,formula_name,category,customer_id,customer_name,customer_org,
    contact,spec,trial_batch,sample_count,quality_summary,quality_json,status,created_at,issued_at,confirmed_at,confirm_note,confirmer_name)
  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
`)

const rdUsers = users.filter((u) => u.role === 'rd')
const qcUsers = users.filter((u) => u.role === 'qc')
const customers = users.filter((u) => u.role === 'customer')
const ingMap = new Map(ingredientDefs.map((d) => [d[0], { name: d[1], color: d[2] }]))

const BASE = new Date('2026-09-01T09:00:00+08:00').getTime()
const DAY = 24 * 3600 * 1000
function ts(offsetMin) { return new Date(BASE + offsetMin * 60000).toISOString() }

const STATUS_FLOW = ['draft', 'pending_qc', 'rejected', 'pending_qc', 'approved']
let formulaSeq = 0
let deliverySeq = 0
const deliveryIds = []

// 先放入 20 个“模板配方”（含完整配料/工艺/轨迹），再批量生成 220 条长列表记录
const allSeedSpecs = []
for (const cat of categories) {
  for (const spec of namePool[cat]) allSeedSpecs.push({ cat, id: spec[0], name: spec[1], ingIds: spec[2], template: true })
}
const EXTRA_NAMES = [
  '云雾绿茶底', '冷萃咖啡拿铁', '杨枝甘露饮品', '芋泥啵啵奶茶', '椰云拿铁', '柠檬薄荷气泡',
  '黑豆奶昔', '南瓜拿铁', '紫薯燕麦粥饮', '红豆莲子乳', '桂花酒酿奶茶', '黑糖珍珠鲜奶',
  '抹茶红豆软欧', '碱水结面包', '布里欧修吐司', '全麦贝果', '肉松小贝', '蛋黄酥',
  '蓝莓玛芬', '香蕉核桃蛋糕', '蛋白棒可可味', '电解质泡腾饮', '叶黄素酯饮', '睡眠γ-氨基丁饮',
  '益生菌酸奶块', '低GI杂粮饮', '生姜红枣暖饮', '桂花酸梅汤', '椰子水电解质', '芦荟粒饮料',
]

function buildFormula(spec, idx, bulk) {
  formulaSeq += 1
  const fid = `f-${pad(formulaSeq)}`
  const code = `RF-2026-${pad(1000 + formulaSeq)}`
  const creator = pick(rdUsers)
  const createdOffset = idx * 37 + Math.floor(rand() * 200)
  const createdAt = ts(createdOffset)

  // 配比：给每个原料随机权重后归一到 100（保留 1 位小数，末项补差）
  const weights = spec.ingIds.map(() => 0.4 + rand() * 2.2)
  const wSum = weights.reduce((a, b) => a + b, 0)
  let ratios = weights.map((w) => Math.round((w / wSum) * 1000) / 10)
  const ratioSum = Math.round(ratios.reduce((a, b) => a + b, 0) * 10) / 10
  ratios[ratios.length - 1] = Math.round((ratios[ratios.length - 1] + (100 - ratioSum)) * 10) / 10

  const batchKg = [10, 15, 20, 25, 30][Math.floor(rand() * 5)]
  const specText = spec.cat === '烘焙面点' ? `${80}g × ${Math.round(batchKg * 1000 / 80)} 个/批`
    : `${[350, 500, 700][Math.floor(rand() * 3)]} mL/瓶 × ${Math.round(batchKg * 1000 / 500)} 瓶/批`
  const summary = `${spec.name}：面向${pick(['连锁茶饮门店', '商超零售渠道', '烘焙连锁客户', '功能性饮品线'])}的试制配方，主打${pick(['清爽低甜', '醇厚乳香', '高纤健康', '天然无添加', '稳定货架期'])}，已完成小试三轮。`

  // 状态机：约 12% 草稿、22% 待审、20% 退回(终态或待改)、46% 通过并交付
  const r = rand()
  let status
  if (bulk) {
    status = r < 0.12 ? 'draft' : r < 0.34 ? 'pending_qc' : r < 0.54 ? 'rejected' : 'approved'
  } else {
    // 模板配方覆盖各状态，保证演示数据完整
    status = ['approved', 'pending_qc', 'rejected', 'approved', 'draft'][idx % 5]
  }

  insFormula.run(fid, code, spec.name, spec.cat, spec.cat === '烘焙面点' ? '焙烤食品' : '饮料',
    specText, batchKg, summary, status, 1 + (status === 'rejected' ? 1 : 0),
    creator.id, creator.name, createdAt, createdAt,
    ['pending_qc', 'rejected', 'approved'].includes(status) ? ts(createdOffset + 240) : null,
    status === 'approved' ? ts(createdOffset + 240 + 60 * (2 + Math.floor(rand() * 30))) : null)

  spec.ingIds.forEach((iid, i) => {
    const meta = ingMap.get(iid) || { name: iid, color: '#94a3b8' }
    const ratio = ratios[i]
    const amountG = Math.round(ratio / 100 * batchKg * 1000)
    insIng.run(fid, iid, meta.name, ratio, amountG, meta.color, i, i === 0 ? '主原料' : (ratio < 3 ? '辅料' : ''))
  })

  const steps = processTemplates[spec.cat]
  steps.forEach((s, i) => {
    // 模板数组顺序：[工序名, 温度, 时长, 压力, 转速, 工艺要点]
    insStep.run(fid, i + 1, s[0], s[1], s[2], s[4] || '', s[3] || '', s[5] || '', '')
  })

  // 事件轨迹
  insEvent.run('formula', fid, 'create', '', 'draft', creator.id, creator.name, 'rd', '', createdAt)
  let cursor = createdOffset
  if (status !== 'draft') {
    cursor += 240
    const submittedAt = ts(cursor)
    insEvent.run('formula', fid, 'submit', 'draft', 'pending_qc', creator.id, creator.name, 'rd', '', submittedAt)
  }
  if (status === 'rejected') {
    cursor += 60 * (1 + Math.floor(rand() * 20))
    const qc = pick(qcUsers)
    const reason = pick(rejectReasons)
    insEvent.run('formula', fid, 'reject', 'pending_qc', 'rejected', qc.id, qc.name, 'qc', reason, ts(cursor))
    // 部分退回后研发已修改再提交（仍可能停在待审或再次退回）
    if (rand() < 0.55) {
      cursor += 60 * (1 + Math.floor(rand() * 24))
      insEvent.run('formula', fid, 'resubmit', 'rejected', 'pending_qc', creator.id, creator.name, 'rd',
        '已按审核意见调整配比/工艺参数，附修订说明，提请复审。', ts(cursor))
      if (rand() < 0.4) {
        cursor += 60 * (1 + Math.floor(rand() * 16))
        const qc2 = pick(qcUsers)
        insEvent.run('formula', fid, 'reject', 'pending_qc', 'rejected', qc2.id, qc2.name, 'qc', pick(rejectReasons), ts(cursor))
      }
    }
  }
  if (status === 'approved') {
    cursor += 60 * (2 + Math.floor(rand() * 30))
    const qc = pick(qcUsers)
    const approvedAt = ts(cursor)
    insEvent.run('formula', fid, 'approve', 'pending_qc', 'approved', qc.id, qc.name, 'qc', pick(approveNotes), approvedAt)

    // 生成交付单
    deliverySeq += 1
    const did = `d-${pad(deliverySeq)}`
    const dcode = `DL-2026-${pad(2000 + deliverySeq)}`
    const cust = pick(customers)
    const issuedOffset = cursor + 30 + Math.floor(rand() * 200)
    const issuedAt = ts(issuedOffset)
    const quality = [
      ['感官评分', (8.2 + rand() * 1.6).toFixed(1), '≥ 8.0'],
      ['可溶性固形物 °Brix', (9 + rand() * 3).toFixed(1), '10–12'],
      ['菌落总数 CFU/g', String(Math.floor(2000 + rand() * 8000)), '≤ 30000'],
      ['保质期验证', '21 天 @4℃', '分层/沉淀合格'],
    ]
    const qualityJson = JSON.stringify(quality.map(([k, v, std]) => ({ name: k, value: v, standard: std })))
    const confirmed = rand() < 0.72
    const confirmOffset = issuedOffset + 60 * (1 + Math.floor(rand() * 60))
    insDelivery.run(did, dcode, fid, code, spec.name, spec.cat, cust.id, cust.name, cust.org,
      `${cust.name} 对接群 / ${cust.title}`, specText, `TB-${pad(2026000 + formulaSeq, 7)}`,
      `${Math.round(batchKg * 10)} 箱（每箱 ${Math.round(batchKg * 1000 / (batchKg * 10))} 瓶/个）`,
      '三轮小试+中试样品检测合格，感官/理化/微生物均符合交付规格。', qualityJson,
      confirmed ? 'confirmed' : 'pending_confirm',
      createdAt, issuedAt,
      confirmed ? ts(confirmOffset) : null,
      confirmed ? pick(customerNotes) : '',
      confirmed ? cust.name : '')
    insEvent.run('delivery', did, 'create', '', 'pending_confirm', qc.id, qc.name, 'qc',
      `配方 ${code} 审核通过，系统自动生成交付单并推送客户确认。`, issuedAt)
    if (confirmed) {
      insEvent.run('delivery', did, 'confirm', 'pending_confirm', 'confirmed', cust.id, cust.name, 'customer',
        pick(customerNotes), ts(confirmOffset))
    }
    deliveryIds.push(did)
  }
}

let idx = 0
for (const spec of allSeedSpecs) { buildFormula(spec, idx, false); idx += 1 }
// 批量扩充长列表：复用名称池之外的名称，原料组合从原料库确定性抽取
for (let k = 0; k < 220; k++) {
  const cat = categories[k % categories.length]
  const extraName = EXTRA_NAMES[k % EXTRA_NAMES.length]
  const ingCount = 4 + Math.floor(rand() * 4)
  const pool = ingredientDefs.filter((d) => {
    const c = d[2]
    if (cat === '烘焙面点') return ['烘焙原料', '谷物', '甜味剂', '咸味', '乳化剂', '功能原料'].includes(c)
    if (cat === '功能饮品') return ['功能原料', '甜味剂', '酸度调节', '风味汁', '增稠稳定', '水基', '包装气体'].includes(c)
    if (cat === '乳饮甜品') return ['乳基', '甜味剂', '果料', '增稠稳定', '乳化剂', '香精', '功能原料'].includes(c)
    return ['茶基', '乳基', '甜味剂', '果料', '风味汁', '香精', '增稠稳定', '酸度调节', '水基'].includes(c)
  })
  const chosen = []
  const used = new Set()
  while (chosen.length < ingCount) {
    const d = pick(pool)
    if (!used.has(d[0])) { used.add(d[0]); chosen.push(d[0]) }
  }
  buildFormula({ cat, id: `x-${k}`, name: `${extraName}${k >= EXTRA_NAMES.length ? ` ${Math.floor(k / EXTRA_NAMES.length) + 1} 号` : ''}`, ingIds: chosen }, idx, true)
  idx += 1
}

console.log(`[seed] 用户 ${users.length} | 原料 ${ingredientDefs.length} | 配方 ${formulaSeq} | 交付单 ${deliverySeq}`)
console.log('[seed] 数据库:', process.env.SQLITE_PATH || './server/data/recipe-delivery.db')
