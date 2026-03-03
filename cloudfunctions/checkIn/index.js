const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command
const $ = db.command.aggregate

// 等级经验阈值 - 与前端 app.js 保持一致
const LEVEL_THRESHOLDS = [0, 100, 500, 1000, 3000, 5000, 10000, 20000, 30000, 50000]

function calcLevel(exp) {
  let level = 1
  for (let i = LEVEL_THRESHOLDS.length - 1; i >= 0; i--) {
    if (exp >= LEVEL_THRESHOLDS[i]) { level = i + 1; break }
  }
  return level
}

async function checkMedals(userId, drinkType) {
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

  const newMedals = []
  const typeThresholds = [
    { count: 5, suffix: '初识' },
    { count: 20, suffix: '行家' },
    { count: 50, suffix: '大师' }
  ]

  const existingRes = await db.collection('UserMedals')
    .where({ userId }).limit(100).get()
  const existingNames = new Set(existingRes.data.map(m => m.medalName))

  for (const [type, count] of Object.entries(typeCounts)) {
    for (const t of typeThresholds) {
      const medalName = `${type}${t.suffix}`
      if (count >= t.count && !existingNames.has(medalName)) {
        newMedals.push({ userId, medalName, category: '品类勋章',
          drinkType: type, threshold: t.count, earnedAt: new Date() })
      }
    }
  }

  for (const medal of newMedals) {
    await db.collection('UserMedals').add({ data: medal })
  }
  return newMedals
}

exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID
  const { photoFileID, fileID, drinkType, abv, volume, volumeMl,
    location, locationName, barName, city, latitude, longitude } = event

  try {
    const actualVolume = volumeMl || volume || 330
    const alcoholGrams = actualVolume * (abv / 100) * 0.789
    const now = new Date()

    const checkInData = {
      userId: openid,
      photoFileID: photoFileID || fileID,
      drinkType,
      abv,
      volume: actualVolume,
      volumeMl: actualVolume,
      alcoholGrams,
      location,
      locationName,
      barName,
      latitude,
      longitude,
      city: city || '',
      createdAt: now
    }

    const addRes = await db.collection('CheckIns').add({ data: checkInData })

    // 统一使用 doc(openid) 查询用户
    let user = null
    try {
      const userRes = await db.collection('Users').doc(openid).get()
      user = userRes.data
    } catch (e) {
      // 用户记录不存在
    }

    if (!user) {
      await db.collection('Users').doc(openid).set({
        data: {
          exp: 100,
          level: 1,
          city: city || '',
          createdAt: now,
          updatedAt: now
        }
      })
    } else {
      const newExp = (user.exp || 0) + 100
      const newLevel = calcLevel(newExp)
      const updateData = {
        exp: newExp,
        level: newLevel,
        updatedAt: now
      }
      if (city) updateData.city = city

      await db.collection('Users').doc(openid).update({
        data: updateData
      })
    }

    const newMedals = await checkMedals(openid, drinkType)
    await updateChallenges(openid)

    return {
      code: 0,
      data: {
        checkInId: addRes._id,
        ...checkInData,
        newMedals
      }
    }
  } catch (err) {
    console.error('checkIn error:', err)
    return { code: -1, message: '打卡失败', error: err.message }
  }
}

// 更新挑战进度（fetch check-ins once, reuse for all challenges）
async function updateChallenges(userId) {
  try {
    const challengesRes = await db.collection('UserChallenges')
      .where({ userId, status: 'active' })
      .get()

    if (challengesRes.data.length === 0) return

    // Fetch check-in dates once
    const checkInsRes = await db.collection('CheckIns')
      .where({ userId })
      .orderBy('createdAt', 'desc')
      .limit(100)
      .get()

    const dates = [...new Set(checkInsRes.data.map(r =>
      new Date(r.createdAt).toISOString().slice(0, 10)
    ))].sort().reverse()

    // Verify streak starts from today or yesterday
    let streak = 0
    if (dates.length > 0) {
      const today = new Date().toISOString().slice(0, 10)
      const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10)
      if (dates[0] === today || dates[0] === yesterday) {
        streak = 1
        for (let i = 1; i < dates.length; i++) {
          const prev = new Date(dates[i - 1])
          const curr = new Date(dates[i])
          const diff = Math.round((prev - curr) / (1000 * 60 * 60 * 24))
          if (diff === 1) streak++
          else break
        }
      }
    }

    // Update all active challenges with the same streak
    for (const challenge of challengesRes.data) {
      const updateData = {
        currentStreak: streak,
        updatedAt: new Date()
      }

      if (streak >= challenge.threshold) {
        updateData.status = 'completed'
        updateData.completedAt = new Date()
      }

      await db.collection('UserChallenges').doc(challenge._id).update({
        data: updateData
      })
    }
  } catch (err) {
    console.error('updateChallenges error:', err)
  }
}
