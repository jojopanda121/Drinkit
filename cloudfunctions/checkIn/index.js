const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

const LEVEL_THRESHOLDS = [0, 10, 30, 60, 100, 160, 240, 350, 500, 700]

function calcLevel(exp) {
  let level = 1
  for (let i = LEVEL_THRESHOLDS.length - 1; i >= 0; i--) {
    if (exp >= LEVEL_THRESHOLDS[i]) { level = i + 1; break }
  }
  return level
}

async function checkMedals(userId, drinkType) {
  const checkins = await db.collection('CheckIns')
    .where({ userId }).get()
  const records = checkins.data
  // 品类勋章: count by drinkType
  const typeCounts = {}
  records.forEach(r => {
    typeCounts[r.drinkType] = (typeCounts[r.drinkType] || 0) + 1
  })
  const newMedals = []
  const typeThresholds = [
    { count: 5, suffix: '初识' },
    { count: 20, suffix: '行家' },
    { count: 50, suffix: '大师' }
  ]

  // Check existing medals
  const existingRes = await db.collection('UserMedals')
    .where({ userId }).get()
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

  // Batch insert new medals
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
    // Calculate alcohol amount (grams of pure alcohol)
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
      city: city || locationName, // 保存城市信息
      createdAt: now
    }

    const addRes = await db.collection('CheckIns').add({ data: checkInData })

    // Update user stats
    const userRes = await db.collection('Users').where({ _openid: openid }).get()

    if (userRes.data.length === 0) {
      // 用户不存在，创建用户记录
      await db.collection('Users').add({
        data: {
          _openid: openid,
          exp: 100,
          level: 1,
          city: city || locationName,
          createdAt: now,
          updatedAt: now
        }
      })
    } else {
      const user = userRes.data[0]
      const newExp = (user.exp || 0) + 100
      const newLevel = calcLevel(newExp)
      const leveledUp = newLevel > (user.level || 1)

      // 更新用户信息，包括城市
      const updateData = {
        exp: newExp,
        level: newLevel,
        updatedAt: now
      }

      // 如果有城市信息，更新用户的城市
      if (city) {
        updateData.city = city
      }

      await db.collection('Users').where({ _openid: openid }).update({
        data: updateData
      })
    }

    // Check medals inline
    const newMedals = await checkMedals(openid, drinkType)

    // Update active challenges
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

// 更新挑战进度
async function updateChallenges(userId) {
  try {
    const challengesRes = await db.collection('UserChallenges')
      .where({ userId, status: 'active' })
      .get()

    for (const challenge of challengesRes.data) {
      // 获取连续打卡天数
      const checkInsRes = await db.collection('CheckIns')
        .where({ userId })
        .orderBy('createdAt', 'desc')
        .limit(100)
        .get()

      const dates = [...new Set(checkInsRes.data.map(r =>
        new Date(r.createdAt).toISOString().slice(0, 10)
      ))].sort().reverse()

      let streak = 1
      for (let i = 1; i < dates.length; i++) {
        const prev = new Date(dates[i - 1])
        const curr = new Date(dates[i])
        const diff = (prev - curr) / (1000 * 60 * 60 * 24)
        if (diff === 1) streak++
        else break
      }

      // 更新挑战进度
      const updateData = {
        currentStreak: streak,
        updatedAt: new Date()
      }

      // 如果达到目标，标记为完成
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
