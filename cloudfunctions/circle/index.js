const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID
  const { action } = event

  try {
    if (action === 'create') {
      return await createCircle(openid, event.name)
    } else if (action === 'join') {
      return await joinCircle(openid, event.circleId)
    } else if (action === 'feed') {
      return await getCircleFeed(event.circleId)
    } else if (action === 'cheers') {
      return await addCheers(openid, event.checkInId)
    } else if (action === 'comment') {
      return await addComment(openid, event.checkInId, event.content)
    } else if (action === 'list') {
      return await getUserCircles(openid)
    }
    return { code: -1, message: '未知操作' }
  } catch (err) {
    console.error('circle error:', err)
    return { code: -1, message: err.message }
  }
}

async function createCircle(openid, name) {
  const res = await db.collection('Circles').add({
    data: {
      name, creatorId: openid,
      members: [openid], createdAt: new Date()
    }
  })
  // 更新用户的圈子列表
  await db.collection('Users').where({ openid }).update({
    data: { circles: _.push(res._id) }
  })
  return { code: 0, data: { circleId: res._id } }
}

async function joinCircle(openid, circleId) {
  const circle = await db.collection('Circles').doc(circleId).get()
  if (circle.data.members.includes(openid)) {
    return { code: -1, message: '已在圈子中' }
  }
  await db.collection('Circles').doc(circleId).update({
    data: { members: _.push(openid) }
  })
  await db.collection('Users').where({ openid }).update({
    data: { circles: _.push(circleId) }
  })
  return { code: 0, message: '加入成功' }
}

async function getCircleFeed(circleId) {
  const circle = await db.collection('Circles').doc(circleId).get()
  const members = circle.data.members || []
  const checkIns = await db.collection('CheckIns')
    .where({ userId: _.in(members) })
    .orderBy('createdAt', 'desc').limit(50).get()

  // 获取用户信息
  const usersRes = await db.collection('Users')
    .where({ openid: _.in(members) }).get()
  const usersMap = {}
  usersRes.data.forEach(u => { usersMap[u.openid] = u })

  // 获取每条打卡的敬一杯数和评论
  const feed = []
  for (const c of checkIns.data) {
    const cheersRes = await db.collection('Cheers')
      .where({ checkInId: c._id }).count()
    const commentsRes = await db.collection('Comments')
      .where({ checkInId: c._id })
      .orderBy('createdAt', 'desc').limit(3).get()
    const user = usersMap[c.userId] || {}
    feed.push({
      ...c, nickname: user.nickname || '匿名',
      avatarUrl: user.avatarUrl || '',
      cheersCount: cheersRes.total,
      comments: commentsRes.data
    })
  }
  return { code: 0, data: feed }
}

async function addCheers(openid, checkInId) {
  const existing = await db.collection('Cheers')
    .where({ checkInId, fromUserId: openid }).count()
  if (existing.total > 0) {
    return { code: -1, message: '已敬过一杯' }
  }
  // 获取被敬一杯的用户ID
  const checkIn = await db.collection('CheckIns').doc(checkInId).get()
  await db.collection('Cheers').add({
    data: {
      checkInId, fromUserId: openid,
      toUserId: checkIn.data.userId, createdAt: new Date()
    }
  })
  return { code: 0, message: '敬一杯成功' }
}

async function addComment(openid, checkInId, content) {
  // 获取用户昵称
  const userRes = await db.collection('Users')
    .where({ openid }).get()
  const nickname = userRes.data[0]?.nickname || '匿名'
  await db.collection('Comments').add({
    data: {
      checkInId, userId: openid, nickname,
      content, createdAt: new Date()
    }
  })
  return { code: 0, message: '评论成功' }
}

async function getUserCircles(openid) {
  const userRes = await db.collection('Users')
    .where({ openid }).get()
  const circleIds = userRes.data[0]?.circles || []
  if (circleIds.length === 0) return { code: 0, data: [] }

  const circles = []
  for (const id of circleIds) {
    try {
      const c = await db.collection('Circles').doc(id).get()
      circles.push({
        _id: c.data._id, name: c.data.name,
        memberCount: c.data.members.length,
        creatorId: c.data.creatorId
      })
    } catch (e) { /* 圈子可能已删除 */ }
  }
  return { code: 0, data: circles }
}
