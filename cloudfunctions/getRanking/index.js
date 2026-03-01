const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command
const $ = db.command.aggregate

function getWeekStart() {
  const now = new Date()
  const day = now.getDay() || 7 // Sunday = 7
  const diff = now.getDate() - day + 1 // Monday
  const monday = new Date(now)
  monday.setDate(diff)
  monday.setHours(0, 0, 0, 0)
  return monday
}

exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const currentUserId = wxContext.OPENID
  const { type } = event
  const weekStart = getWeekStart()

  try {
    // 获取当前用户信息（包括城市）- 统一使用 doc(openid)
    let currentUser = {}
    try {
      const currentUserRes = await db.collection('Users').doc(currentUserId).get()
      currentUser = currentUserRes.data
    } catch (e) {
      // 用户不存在
    }
    const userCity = currentUser.city || ''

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

    // Get user details
    const userIds = Object.keys(userCounts)
    if (userIds.length === 0) {
      return {
        code: 0,
        rankList: [],
        myRank: null
      }
    }

    // 统一使用 _id 查询用户
    const usersRes = await db.collection('Users')
      .where({ _id: _.in(userIds) })
      .limit(100)
      .get()
    const usersMap = {}
    usersRes.data.forEach(u => {
      usersMap[u._id] = u
    })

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

    // Filter by city if type is 'city'
    if (type === 'city' && userCity) {
      ranking = ranking.filter(r => r.city === userCity)
    }

    // Sort descending by count
    ranking.sort((a, b) => b.checkinCount - a.checkinCount)

    // Find current user's rank before slicing
    let myRank = null
    const myIndex = ranking.findIndex(r => r.userId === currentUserId)
    if (myIndex !== -1) {
      myRank = {
        ...ranking[myIndex],
        rank: myIndex + 1
      }
    }

    // Take top 50 only
    ranking = ranking.slice(0, 50)

    // Add rank number
    ranking.forEach((r, i) => {
      r.rank = i + 1
    })

    // If user is not in top 50, add them at position 51
    if (myRank && myRank.rank > 50) {
      // Keep the user's actual rank but show at position 51
      ranking.push({
        ...myRank,
        displayPosition: 51,
        isCurrentUser: true
      })
    }

    return {
      code: 0,
      rankList: ranking,
      myRank: myRank
    }
  } catch (err) {
    console.error('getRanking error:', err)
    return {
      code: -1,
      message: '获取排行榜失败',
      error: err.message
    }
  }
}
