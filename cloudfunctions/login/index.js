const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID

  // 直接返回 openid，不创建用户记录
  // 用户记录将在授权后由前端创建
  return { openid }
}
