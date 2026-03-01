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
  // 统一使用 doc(openid) 更新用户
  try {
    await db.collection('Users').doc(openid).update({
      data: { circles: _.push(res._id) }
    })
  } catch (e) {
    console.error('更新用户圈子列表失败', e)
  }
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
  try {
    await db.collection('Users').doc(openid).update({
      data: { circles: _.push(circleId) }
    })
  } catch (e) {
    console.error('更新用户圈子列表失败', e)
  }
  return { code: 0, message: '加入成功' }
}

async function getCircleFeed(circleId) {
  const circle = await db.collection('Circles').doc(circleId).get()
  const members = circle.data.members || []
  const checkIns = await db.collection('CheckIns')
    .where({ userId: _.in(members) })
    .orderBy('createdAt', 'desc').limit(50).get()

  if (checkIns.data.length === 0) {
    return { code: 0, data: [] }
  }

  // 批量获取用户信息 - 统一使用 _id
  const usersRes = await db.collection('Users')
    .where({ _id: _.in(members) }).limit(100).get()
  const usersMap = {}
  usersRes.data.forEach(u => { usersMap[u._id] = u })

  // 批量获取所有相关的 cheers 和 comments，避免 N+1 查询
  const checkInIds = checkIns.data.map(c => c._id)

  const [cheersRes, commentsRes] = await Promise.all([
    db.collection('Cheers')
      .where({ checkInId: _.in(checkInIds) })
      .limit(1000).get(),
    db.collection('Comments')
      .where({ checkInId: _.in(checkInIds) })
      .orderBy('createdAt', 'desc')
      .limit(1000).get()
  ])

  // 构建 checkInId -> cheers count 映射
  const cheersCountMap = {}
  cheersRes.data.forEach(c => {
    cheersCountMap[c.checkInId] = (cheersCountMap[c.checkInId] || 0) + 1
  })

  // 构建 checkInId -> comments 映射
  const commentsMap = {}
  commentsRes.data.forEach(c => {
    if (!commentsMap[c.checkInId]) commentsMap[c.checkInId] = []
    commentsMap[c.checkInId].push(c)
  })

  const feed = checkIns.data.map(c => {
    const user = usersMap[c.userId] || {}
    return {
      ...c,
      nickname: user.nickName || '匿名',
      avatarUrl: user.avatarUrl || '',
      cheersCount: cheersCountMap[c._id] || 0,
      comments: (commentsMap[c._id] || []).slice(0, 3)
    }
  })

  return { code: 0, data: feed }
}

async function addCheers(openid, checkInId) {
  const existing = await db.collection('Cheers')
    .where({ checkInId, fromUserId: openid }).count()
  if (existing.total > 0) {
    return { code: -1, message: '已敬过一杯' }
  }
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
  // 统一使用 doc(openid) 获取用户昵称
  let nickName = '匿名'
  try {
    const userRes = await db.collection('Users').doc(openid).get()
    nickName = userRes.data.nickName || '匿名'
  } catch (e) {
    // 用户不存在
  }
  await db.collection('Comments').add({
    data: {
      checkInId, userId: openid, nickName,
      content, createdAt: new Date()
    }
  })
  return { code: 0, message: '评论成功' }
}

async function getUserCircles(openid) {
  // 统一使用 doc(openid)
  let circleIds = []
  try {
    const userRes = await db.collection('Users').doc(openid).get()
    circleIds = userRes.data.circles || []
  } catch (e) {
    return { code: 0, data: [] }
  }
  if (circleIds.length === 0) return { code: 0, data: [] }

  // 批量查询圈子信息，避免逐条查询
  const circles = []
  const batchRes = await db.collection('Circles')
    .where({ _id: _.in(circleIds) })
    .limit(100).get()

  batchRes.data.forEach(c => {
    circles.push({
      _id: c._id, name: c.name,
      memberCount: c.members.length,
      creatorId: c.creatorId
    })
  })
  return { code: 0, data: circles }
}
