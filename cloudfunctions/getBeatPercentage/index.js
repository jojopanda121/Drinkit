const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

function getWeekStart() {
  const now = new Date()
  const day = now.getDay() || 7
  const diff = now.getDate() - day + 1
  const monday = new Date(now)
  monday.setDate(diff)
  monday.setHours(0, 0, 0, 0)
  return monday
}

exports.main = async (event, context) => {
  const { myCount, userCity } = event
  const weekStart = getWeekStart()

  try {
    // 获取本周所有打卡记录
    const checkInsRes = await db.collection('CheckIns')
      .where({ createdAt: _.gte(weekStart) })
      .limit(1000)
      .get()
    const checkIns = checkInsRes.data

    // 按用户ID统计打卡次数
    const userCounts = {}
    checkIns.forEach(c => {
      userCounts[c.userId] = (userCounts[c.userId] || 0) + 1
    })

    // 获取用户详细信息
    const userIds = Object.keys(userCounts)
    if (userIds.length === 0) {
      return {
        code: 0,
        cityBeatPercent: 0,
        nationalBeatPercent: 0
      }
    }

    // 统一使用 _id 查询用户
    const usersRes = await db.collection('Users')
      .where({ _id: _.in(userIds) })
      .limit(1000)
      .get()

    const usersMap = {}
    usersRes.data.forEach(u => {
      usersMap[u._id] = u
    })

    // 全国排名计算
    const allCounts = Object.values(userCounts)
    const totalUsers = allCounts.length
    const usersBelowNational = allCounts.filter(count => count < myCount).length
    const nationalBeatPercent = totalUsers > 0
      ? Math.round((usersBelowNational / totalUsers) * 100)
      : 0

    // 城市排名计算
    let cityBeatPercent = 0
    if (userCity) {
      const cityCounts = []
      userIds.forEach(uid => {
        const user = usersMap[uid]
        if (user && user.city === userCity) {
          cityCounts.push(userCounts[uid])
        }
      })

      const cityUsers = cityCounts.length
      const usersBelowCity = cityCounts.filter(count => count < myCount).length
      cityBeatPercent = cityUsers > 0
        ? Math.round((usersBelowCity / cityUsers) * 100)
        : 0
    }

    return {
      code: 0,
      cityBeatPercent,
      nationalBeatPercent
    }
  } catch (err) {
    console.error('getBeatPercentage error:', err)
    return {
      code: -1,
      message: '获取战胜百分比失败',
      error: err.message
    }
  }
}
