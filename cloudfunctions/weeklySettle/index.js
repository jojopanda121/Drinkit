const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

function getWeekId(date) {
  const d = new Date(date)
  const yearStart = new Date(d.getFullYear(), 0, 1)
  const weekNo = Math.ceil(((d - yearStart) / 86400000 + yearStart.getDay() + 1) / 7)
  return `${d.getFullYear()}-W${String(weekNo).padStart(2, '0')}`
}

function getLastWeekRange() {
  const now = new Date()
  const day = now.getDay() || 7
  const thisMonday = new Date(now)
  thisMonday.setDate(now.getDate() - day + 1)
  thisMonday.setHours(0, 0, 0, 0)
  const lastMonday = new Date(thisMonday)
  lastMonday.setDate(thisMonday.getDate() - 7)
  return { start: lastMonday, end: thisMonday }
}

exports.main = async (event, context) => {
  // Designed to be triggered by timer every Monday 10:00
  try {
    const { start, end } = getLastWeekRange()
    const weekId = getWeekId(start)

    // Check if already settled
    const existingRes = await db.collection('WeeklyRanking')
      .where({ weekId }).count()
    if (existingRes.total > 0) {
      return { code: 0, message: '本周已结算', weekId }
    }

    // Get last week's check-ins
    const checkInsRes = await db.collection('CheckIns')
      .where({ createdAt: _.gte(start).and(_.lt(end)) })
      .limit(1000).get()

    // Aggregate by user
    const userCounts = {}
    checkInsRes.data.forEach(c => {
      userCounts[c.userId] = (userCounts[c.userId] || 0) + 1
    })

    // Build ranking snapshot
    const ranking = Object.entries(userCounts)
      .map(([userId, count]) => ({ userId, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 100)
      .map((r, i) => ({ ...r, rank: i + 1 }))

    // Store weekly ranking
    await db.collection('WeeklyRanking').add({
      data: { weekId, weekStart: start, weekEnd: end,
        ranking, createdAt: new Date() }
    })

    // Reset weekly counters for all users - 统一使用 doc(uid)
    const userIds = Object.keys(userCounts)
    for (const uid of userIds) {
      try {
        await db.collection('Users').doc(uid).update({
          data: { weeklyCheckInCount: 0 }
        })
      } catch (e) {
        // 用户可能不存在，跳过
      }
    }

    return {
      code: 0,
      data: { weekId, settledUsers: userIds.length, topRanking: ranking.slice(0, 10) }
    }
  } catch (err) {
    console.error('weeklySettle error:', err)
    return { code: -1, message: '周结算失败', error: err.message }
  }
}
