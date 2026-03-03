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
  const wxContext = cloud.getWXContext()
  const currentUserId = wxContext.OPENID
  const weekStart = getWeekStart()

  try {
    // Get current user's city from DB
    let userCity = ''
    try {
      const userRes = await db.collection('Users').doc(currentUserId).get()
      userCity = userRes.data.city || ''
    } catch (e) {
      // user not found
    }

    // Get this week's check-ins
    const checkInsRes = await db.collection('CheckIns')
      .where({ createdAt: _.gte(weekStart) })
      .limit(1000)
      .get()
    const checkIns = checkInsRes.data

    // Aggregate by userId
    const userCounts = {}
    checkIns.forEach(c => {
      userCounts[c.userId] = (userCounts[c.userId] || 0) + 1
    })

    const userIds = Object.keys(userCounts)
    if (userIds.length === 0) {
      return { code: 0, cityBeatPercent: 0, nationalBeatPercent: 0 }
    }

    // Compute myCount from actual data
    const myCount = userCounts[currentUserId] || 0

    // Fetch user details for city filtering
    let allUsers = []
    for (let i = 0; i < userIds.length; i += 100) {
      const batch = userIds.slice(i, i + 100)
      const usersRes = await db.collection('Users')
        .where({ _id: _.in(batch) })
        .limit(100)
        .get()
      allUsers = allUsers.concat(usersRes.data)
    }
    const usersMap = {}
    allUsers.forEach(u => { usersMap[u._id] = u })

    // National beat percentage
    const allCounts = Object.values(userCounts)
    const totalUsers = allCounts.length
    const usersBelowNational = allCounts.filter(count => count < myCount).length
    const nationalBeatPercent = totalUsers > 0
      ? Math.round((usersBelowNational / totalUsers) * 100)
      : 0

    // City beat percentage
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

    return { code: 0, cityBeatPercent, nationalBeatPercent }
  } catch (err) {
    console.error('getBeatPercentage error:', err)
    return { code: -1, message: '获取战胜百分比失败', error: err.message }
  }
}
