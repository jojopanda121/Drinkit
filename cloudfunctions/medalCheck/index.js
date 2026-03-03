const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command
const $ = db.command.aggregate

const TYPE_THRESHOLDS = [
  { count: 5, suffix: '初识' },
  { count: 20, suffix: '行家' },
  { count: 50, suffix: '大师' }
]
const STREAK_THRESHOLDS = [
  { days: 3, name: '三日之约' },
  { days: 7, name: '周周有酒' },
  { days: 30, name: '月满杯盈' }
]
const SOCIAL_THRESHOLDS = [
  { type: 'circles', count: 1, name: '初入酒圈' },
  { type: 'circles', count: 5, name: '社交达人' },
  { type: 'cheers', count: 10, name: '干杯之星' },
  { type: 'cheers', count: 50, name: '人气王' }
]

async function getExistingMedals(userId) {
  const res = await db.collection('UserMedals')
    .where({ userId }).limit(100).get()
  return new Set(res.data.map(m => m.medalName))
}

async function checkTypeMedals(userId, existing) {
  // 使用聚合统计品类数量，避免 .get() 默认20条限制
  const countRes = await db.collection('CheckIns')
    .aggregate()
    .match({ userId })
    .group({ _id: '$drinkType', count: $.sum(1) })
    .end()

  const typeCounts = {}
  countRes.list.forEach(r => {
    typeCounts[r._id] = r.count
  })

  const medals = []
  for (const [type, count] of Object.entries(typeCounts)) {
    for (const t of TYPE_THRESHOLDS) {
      const name = `${type}${t.suffix}`
      if (count >= t.count && !existing.has(name)) {
        medals.push({ userId, medalName: name, category: '品类勋章',
          drinkType: type, threshold: t.count, earnedAt: new Date() })
      }
    }
  }
  return medals
}

async function checkStreakMedals(userId, existing) {
  const challengeRes = await db.collection('UserChallenges')
    .where({ userId, type: 'streak', status: 'active' }).get()
  if (challengeRes.data.length === 0) return []

  const res = await db.collection('CheckIns')
    .where({ userId }).orderBy('createdAt', 'desc').limit(100).get()
  const dates = [...new Set(res.data.map(r =>
    new Date(r.createdAt).toISOString().slice(0, 10)
  ))].sort().reverse()

  let streak = 1
  for (let i = 1; i < dates.length; i++) {
    const prev = new Date(dates[i - 1])
    const curr = new Date(dates[i])
    const diff = Math.round((prev - curr) / (1000 * 60 * 60 * 24))
    if (diff === 1) streak++
    else break
  }

  const medals = []
  for (const t of STREAK_THRESHOLDS) {
    if (streak >= t.days && !existing.has(t.name)) {
      medals.push({ userId, medalName: t.name, category: '连续天数勋章',
        days: t.days, earnedAt: new Date() })
    }
  }
  return medals
}

async function checkSocialMedals(userId, existing) {
  // 统一使用 doc(userId) 查询用户
  let user = {}
  try {
    const userRes = await db.collection('Users').doc(userId).get()
    user = userRes.data
  } catch (e) {
    // 用户不存在
  }
  const circleCount = (user.circles || []).length

  const cheersRes = await db.collection('Cheers')
    .where({ toUserId: userId }).count()
  const cheersCount = cheersRes.total

  const medals = []
  for (const t of SOCIAL_THRESHOLDS) {
    if (existing.has(t.name)) continue
    if (t.type === 'circles' && circleCount >= t.count) {
      medals.push({ userId, medalName: t.name, category: '社交勋章',
        earnedAt: new Date() })
    }
    if (t.type === 'cheers' && cheersCount >= t.count) {
      medals.push({ userId, medalName: t.name, category: '社交勋章',
        earnedAt: new Date() })
    }
  }
  return medals
}

exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const userId = wxContext.OPENID
  if (!userId) {
    return { code: -1, message: '无法获取用户身份' }
  }

  try {
    const existing = await getExistingMedals(userId)
    const [typeMedals, streakMedals, socialMedals] = await Promise.all([
      checkTypeMedals(userId, existing),
      checkStreakMedals(userId, existing),
      checkSocialMedals(userId, existing)
    ])

    const allNew = [...typeMedals, ...streakMedals, ...socialMedals]
    for (const medal of allNew) {
      await db.collection('UserMedals').add({ data: medal })
    }

    return { code: 0, data: { newMedals: allNew, count: allNew.length } }
  } catch (err) {
    console.error('medalCheck error:', err)
    return { code: -1, message: '勋章检查失败', error: err.message }
  }
}
