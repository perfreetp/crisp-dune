// 演示数据播种：以“本周一”为锚点生成，任何时间启动都有当周数据
// 所有时间统一存 UTC（Z 结尾），前端按果园时区渲染
function iso(date) {
  return date.toISOString()
}

function mondayOf(d) {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
  const day = x.getUTCDay() // 0=Sun ... 6=Sat
  const diff = (day + 6) % 7 // 距周一的天数
  x.setUTCDate(x.getUTCDate() - diff)
  return x
}

function at(base, dayOffset, hh, mm = 0) {
  const d = new Date(base.getTime())
  d.setUTCDate(d.getUTCDate() + dayOffset)
  d.setUTCHours(hh, mm, 0, 0)
  return d
}

export function seedDatabase() {
  const monday = mondayOf(new Date())

  const resources = [
    // 地块（作业对象，可被多台机械/队伍服务）
    { id: 'plot-a1', type: 'plot', name: 'A1 坡地脐橙园', meta: { area: '86 亩', crop: '脐橙', location: '北坡' } },
    { id: 'plot-a2', type: 'plot', name: 'A2 梯田脐橙园', meta: { area: '64 亩', crop: '脐橙', location: '北坡' } },
    { id: 'plot-b1', type: 'plot', name: 'B1 平地沃柑园', meta: { area: '120 亩', crop: '沃柑', location: '南垅' } },
    { id: 'plot-b2', type: 'plot', name: 'B2 低洼沃柑园', meta: { area: '75 亩', crop: '沃柑', location: '南垅' } },
    { id: 'plot-c1', type: 'plot', name: 'C1 砂糖橘育苗区', meta: { area: '40 亩', crop: '砂糖橘', location: '东沟' } },
    { id: 'plot-c2', type: 'plot', name: 'C2 砂糖橘成林区', meta: { area: '93 亩', crop: '砂糖橘', location: '东沟' } },
    // 打药机（同一时段只能服务一块地 —— 冲突检测重点）
    { id: 'sprayer-01', type: 'sprayer', name: '1号打药机', meta: { model: '3WZ-400 自走式', tank: '400L' } },
    { id: 'sprayer-02', type: 'sprayer', name: '2号打药机', meta: { model: '3WZ-300 履带式', tank: '300L' } },
    { id: 'sprayer-03', type: 'sprayer', name: '3号打药机（备用）', meta: { model: '担架式', tank: '200L' } },
    // 采果队
    { id: 'team-alpha', type: 'team', name: '采果一队（张师傅）', meta: { workers: 12, vehicle: '轻卡 ×2' } },
    { id: 'team-beta', type: 'team', name: '采果二队（李师傅）', meta: { workers: 10, vehicle: '轻卡 ×1' } }
  ]

  const jobs = []
  const seq = { n: 0 }
  const add = (j) => {
    seq.n += 1
    jobs.push({
      id: `job-seed-${seq.n}`,
      seriesId: null,
      recurrence: null,
      note: '',
      doseUnit: 'L',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      ...j
    })
    return jobs[jobs.length - 1]
  }

  // —— 周一：打药机1 给 A1 打药（每周重复，持续 4 周）——
  const weekly1Start = at(monday, 0, 1) // 09:00 中国时区的常用演示锚点（UTC 01:00）
  const weekly1End = at(monday, 0, 4)
  add({
    resourceId: 'sprayer-01',
    plotNo: 'A1',
    taskType: '打药',
    operator: '王建国',
    productName: '阿维菌素 1.8% 乳油',
    dose: 120,
    startUtc: iso(weekly1Start),
    endUtc: iso(weekly1End),
    seriesId: 'ser-weekly-a1',
    recurrence: {
      freq: 'weekly',
      interval: 1,
      untilUtc: iso(at(monday, 28, 4))
    }
  })

  // —— 周二：打药机1 给 B1 打药（每 3 天重复，演示按几日重复展开）——
  const n3Start = at(monday, 1, 6)
  const n3End = at(monday, 1, 9)
  add({
    resourceId: 'sprayer-01',
    plotNo: 'B1',
    taskType: '打药',
    operator: '王建国',
    productName: '代森锰锌 80% 可湿性粉剂',
    dose: 90,
    startUtc: iso(n3Start),
    endUtc: iso(n3End),
    seriesId: 'ser-days3-b1',
    recurrence: {
      freq: 'days',
      interval: 3,
      untilUtc: iso(at(monday, 21, 9))
    }
  })

  // —— 周三：打药机2 给 A2 施肥（一次性）——
  add({
    resourceId: 'sprayer-02',
    plotNo: 'A2',
    taskType: '施肥',
    operator: '陈志强',
    productName: '高钾水溶肥 12-6-40',
    dose: 60,
    doseUnit: 'kg',
    startUtc: iso(at(monday, 2, 2)),
    endUtc: iso(at(monday, 2, 5))
  })

  // —— 周四：打药机2 给 C2 打药（每 2 天重复）——
  const n2Start = at(monday, 3, 1)
  const n2End = at(monday, 3, 3, 30)
  add({
    resourceId: 'sprayer-02',
    plotNo: 'C2',
    taskType: '打药',
    operator: '陈志强',
    productName: '螺螨酯 240g/L 悬浮剂',
    dose: 75,
    startUtc: iso(n2Start),
    endUtc: iso(n2End),
    seriesId: 'ser-days2-c2',
    recurrence: {
      freq: 'days',
      interval: 2,
      untilUtc: iso(at(monday, 14, 3, 30))
    }
  })

  // —— 内置冲突样例：周四同一天，打药机1 同时被 A1 和 B2 占用 ——
  // 与每3天系列（周二起，第3天=周五）错开半天，这里人工在周四再排一条重叠作业
  add({
    resourceId: 'sprayer-01',
    plotNo: 'A1',
    taskType: '打药',
    operator: '王建国',
    productName: '吡唑醚菌酯 25% 悬浮剂',
    dose: 80,
    startUtc: iso(at(monday, 3, 2)),
    endUtc: iso(at(monday, 3, 5)),
    note: '与 B2 临时加单冲突，待协调'
  })
  add({
    resourceId: 'sprayer-01',
    plotNo: 'B2',
    taskType: '打药',
    operator: '赵海军',
    productName: '氢氧化铜 77% 可湿性粉剂',
    dose: 100,
    startUtc: iso(at(monday, 3, 3)),
    endUtc: iso(at(monday, 3, 6)),
    note: '临时加单'
  })

  // —— 周五：采果一队 C1 采摘（每周重复）——
  const pickStart = at(monday, 4, 2)
  const pickEnd = at(monday, 4, 8)
  add({
    resourceId: 'team-alpha',
    plotNo: 'C1',
    taskType: '采果',
    operator: '张师傅',
    productName: '砂糖橘（鲜果采收）',
    dose: 1,
    doseUnit: '次',
    startUtc: iso(pickStart),
    endUtc: iso(pickEnd),
    seriesId: 'ser-weekly-pick-c1',
    recurrence: {
      freq: 'weekly',
      interval: 1,
      untilUtc: iso(at(monday, 35, 8))
    }
  })

  // —— 周六：采果二队 B1 采摘（一次性，跨中午演示长作业）——
  add({
    resourceId: 'team-beta',
    plotNo: 'B1',
    taskType: '采果',
    operator: '李师傅',
    productName: '沃柑（鲜果采收）',
    dose: 1,
    doseUnit: '次',
    startUtc: iso(at(monday, 5, 3)),
    endUtc: iso(at(monday, 5, 9)),
    note: '订单加急'
  })

  // —— 周日：打药机3 给 C1 除草（一次性）——
  add({
    resourceId: 'sprayer-03',
    plotNo: 'C1',
    taskType: '除草',
    operator: '刘敏',
    productName: '草铵膦 200g/L 水剂',
    dose: 45,
    startUtc: iso(at(monday, 6, 1)),
    endUtc: iso(at(monday, 6, 3))
  })

  // —— 下周一也排一条，演示切换周时增量拉取 ——
  add({
    resourceId: 'sprayer-02',
    plotNo: 'B2',
    taskType: '施肥',
    operator: '陈志强',
    productName: '均衡复合肥 17-17-17',
    dose: 80,
    doseUnit: 'kg',
    startUtc: iso(at(monday, 7, 2)),
    endUtc: iso(at(monday, 7, 5))
  })

  const poolTasks = [
    {
      id: 'pool-1',
      plotNo: 'A2',
      taskType: '打药',
      operator: '',
      productName: '石硫合剂 45% 结晶',
      dose: 50,
      doseUnit: 'L',
      preferredResourceType: 'sprayer',
      note: '清园用药，等待排期',
      createdAt: new Date().toISOString()
    },
    {
      id: 'pool-2',
      plotNo: 'B2',
      taskType: '施肥',
      operator: '',
      productName: '腐熟羊粪有机肥',
      dose: 2000,
      doseUnit: 'kg',
      preferredResourceType: 'sprayer',
      note: '基肥，需提前备料',
      createdAt: new Date().toISOString()
    },
    {
      id: 'pool-3',
      plotNo: 'C2',
      taskType: '采果',
      operator: '',
      productName: '砂糖橘（鲜果采收）',
      dose: 1,
      doseUnit: '次',
      preferredResourceType: 'team',
      note: '等糖度检测达标',
      createdAt: new Date().toISOString()
    },
    {
      id: 'pool-4',
      plotNo: 'A1',
      taskType: '除草',
      operator: '',
      productName: '草甘膦异丙胺盐 41%',
      dose: 30,
      doseUnit: 'L',
      preferredResourceType: 'sprayer',
      note: '',
      createdAt: new Date().toISOString()
    }
  ]

  return {
    resources,
    jobs,
    poolTasks,
    settings: {
      orchardTimeZone: 'Asia/Shanghai',
      workdayStart: 6,
      workdayEnd: 20
    }
  }
}
