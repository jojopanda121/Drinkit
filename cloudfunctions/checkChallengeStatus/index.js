const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

// 检查用户的连续打卡挑战是否失败
exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const userId = wxContext.OPENID

  try {
    // 获取所有活跃的挑战
    const challengesRes = await db.collection('UserChallenges')
      .where({
        userId,
        status: 'active'
      })
      .get()

    const failedChallenges = []
    const today = new Date()
    today.setHours(0, 0, 0, 0)

    for (const challenge of challengesRes.data) {
      // 获取最后一次打卡时间
      const lastCheckInRes = await db.collection('CheckIns')
        .where({ userId })
        .orderBy('createdAt', 'desc')
        .limit(1)
        .get()

      if (lastCheckInRes.data.length === 0) {
        // 没有打卡记录，挑战失败
        await db.collection('UserChallenges').doc(challenge._id).update({
          data: {
            status: 'failed',
            failedAt: new Date(),
            updatedAt: new Date()
          }
        })
        failedChallenges.push({
          medalName: challenge.medalName,
          threshold: challenge.threshold
        })
        continue
      }

      const lastCheckIn = lastCheckInRes.data[0]
      const lastCheckInDate = new Date(lastCheckIn.createdAt)
      lastCheckInDate.setHours(0, 0, 0, 0)

      // 计算距离今天的天数差
      const daysDiff = Math.floor((today - lastCheckInDate) / (1000 * 60 * 60 * 24))

      // 如果超过1天没打卡，挑战失败
      if (daysDiff > 1) {
        await db.collection('UserChallenges').doc(challenge._id).update({
          data: {
            status: 'failed',
            failedAt: new Date(),
            updatedAt: new Date()
          }
        })
        failedChallenges.push({
          medalName: challenge.medalName,
          threshold: challenge.threshold
        })
      }
    }

    return {
      code: 0,
      failedChallenges
    }
  } catch (err) {
    console.error('checkChallengeStatus error:', err)
    return {
      code: -1,
      message: '检查挑战状态失败',
      error: err.message
    }
  }
}
