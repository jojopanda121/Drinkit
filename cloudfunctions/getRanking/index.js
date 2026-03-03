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

function getMonthStart() {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0)
}

function getYearStart() {
  const now = new Date()
  return new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0)
}

exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const currentUserId = wxContext.OPENID
  const { type, period = 'week' } = event

  // Determine start date based on period
  let periodStart
  switch (period) {
    case 'month':
      periodStart = getMonthStart()
      break
    case 'year':
      periodStart = getYearStart()
      break
    case 'week':
    default:
      periodStart = getWeekStart()
      break
  }

  try {
    let currentUser = {}
    try {
      const currentUserRes = await db.collection('Users').doc(currentUserId).get()
      currentUser = currentUserRes.data
    } catch (e) {
      // user not found
    }
    const userCity = currentUser.city || ''

    // Get check-ins for the selected period
    // Cloud DB limit is 1000 per query; for month/year we may need multiple fetches
    let checkIns = []
    const batchSize = 1000
    let skip = 0
    let hasMore = true

    while (hasMore) {
      const res = await db.collection('CheckIns')
        .where({ createdAt: _.gte(periodStart) })
        .skip(skip)
        .limit(batchSize)
        .get()
      checkIns = checkIns.concat(res.data)
      if (res.data.length < batchSize) {
        hasMore = false
      } else {
        skip += batchSize
        // Safety cap: max 5000 records
        if (skip >= 5000) hasMore = false
      }
    }

    // Aggregate by userId
    const userCounts = {}
    checkIns.forEach(c => {
      userCounts[c.userId] = (userCounts[c.userId] || 0) + 1
    })

    const userIds = Object.keys(userCounts)
    if (userIds.length === 0) {
      return { code: 0, rankList: [], myRank: null }
    }

    // Fetch user details (batch if > 100)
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

    // Build ranking list
    let ranking = userIds.map(uid => {
      const user = usersMap[uid] || {}
      return {
        userId: uid,
        nickName: user.nickName || '匿名用户',
        avatarUrl: user.avatarUrl || '',
        level: user.level || 1,
        city: user.city || '',
        checkinCount: userCounts[uid]
      }
    })

    // Filter by city if needed
    if (type === 'city' && userCity) {
      ranking = ranking.filter(r => r.city === userCity)
    }

    // Sort descending by count
    ranking.sort((a, b) => b.checkinCount - a.checkinCount)

    // Find current user's rank before slicing
    let myRank = null
    const myIndex = ranking.findIndex(r => r.userId === currentUserId)
    if (myIndex !== -1) {
      myRank = { ...ranking[myIndex], rank: myIndex + 1 }
    }

    // Take top 50 only
    ranking = ranking.slice(0, 50)
    ranking.forEach((r, i) => { r.rank = i + 1 })

    // If user is not in top 50, append
    if (myRank && myRank.rank > 50) {
      ranking.push({
        ...myRank,
        displayPosition: 51,
        isCurrentUser: true
      })
    }

    return { code: 0, rankList: ranking, myRank }
  } catch (err) {
    console.error('getRanking error:', err)
    return { code: -1, message: '获取排行榜失败', error: err.message }
  }
}
