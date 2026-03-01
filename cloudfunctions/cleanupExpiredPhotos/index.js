const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

// 自动清理3天前的打卡照片
exports.main = async (event, context) => {
  try {
    // 计算3天前的时间
    const threeDaysAgo = new Date()
    threeDaysAgo.setDate(threeDaysAgo.getDate() - 3)
    threeDaysAgo.setHours(0, 0, 0, 0)

    console.log('开始清理3天前的照片，截至时间:', threeDaysAgo.toISOString())

    // 查询3天前的打卡记录
    const { data: expiredCheckins } = await db.collection('CheckIns')
      .where({
        createdAt: db.command.lt(threeDaysAgo)
      })
      .limit(100)  // 每次最多处理100条
      .get()

    if (expiredCheckins.length === 0) {
      return {
        code: 0,
        message: '没有需要清理的照片',
        deletedCount: 0
      }
    }

    let deletedCount = 0
    const fileIdsToDelete = []
    const checkinIdsToUpdate = []

    // 收集需要删除的文件ID和需要更新的记录
    for (const checkin of expiredCheckins) {
      if (checkin.photoFileID) {
        fileIdsToDelete.push(checkin.photoFileID)
      }
      checkinIdsToUpdate.push(checkin._id)
    }

    // 删除云存储中的照片文件
    if (fileIdsToDelete.length > 0) {
      try {
        const deleteResults = await cloud.deleteFile({
          fileList: fileIdsToDelete
        })
        console.log('删除文件结果:', deleteResults)
        deletedCount = deleteResults.fileList.filter(f => f.status === 0).length
      } catch (err) {
        console.error('删除文件失败:', err)
      }
    }

    // 更新数据库记录，清除照片路径
    for (const checkinId of checkinIdsToUpdate) {
      try {
        await db.collection('CheckIns').doc(checkinId).update({
          data: {
            photoFileID: '',
            photoDeleted: true,
            updatedAt: db.serverDate()
          }
        })
      } catch (err) {
        console.error('更新记录失败:', checkinId, err)
      }
    }

    return {
      code: 0,
      message: `清理完成，共处理 ${deletedCount} 张照片`,
      deletedCount,
      processedCheckins: expiredCheckins.length
    }
  } catch (err) {
    console.error('清理过期照片失败:', err)
    return {
      code: -1,
      message: '清理失败',
      error: err.message
    }
  }
}
