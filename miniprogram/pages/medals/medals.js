const db = wx.cloud.database()

// 勋章定义
const MEDAL_DEFS = {
  // 连续天数（需要申请挑战）
  streak: [
    { id: 'streak_1', name: '初试微醺', icon: '🍺', threshold: 1, desc: '连续打卡1天' },
    { id: 'streak_3', name: '三日之约', icon: '🔥', threshold: 3, desc: '连续打卡3天' },
    { id: 'streak_7', name: '周饮达人', icon: '⭐', threshold: 7, desc: '连续打卡7天' },
    { id: 'streak_15', name: '半月坚持', icon: '🌙', threshold: 15, desc: '连续打卡15天' },
    { id: 'streak_30', name: '月度酒神', icon: '👑', threshold: 30, desc: '连续打卡30天' },
    { id: 'streak_60', name: '双月传奇', icon: '💎', threshold: 60, desc: '连续打卡60天' },
    { id: 'streak_100', name: '百日宗师', icon: '🏆', threshold: 100, desc: '连续打卡100天' }
  ],
  // 品类达人
  category: [
    { id: 'beer_10', name: '啤酒爱好者', icon: '🍺', threshold: 10, drinkType: '啤酒', desc: '记录10次啤酒' },
    { id: 'wine_10', name: '红酒品鉴师', icon: '🍷', threshold: 10, drinkType: '葡萄酒', desc: '记录10次葡萄酒' },
    { id: 'baijiu_10', name: '白酒豪杰', icon: '🥃', threshold: 10, drinkType: '白酒', desc: '记录10次白酒' },
    { id: 'whisky_10', name: '威士忌绅士', icon: '🥂', threshold: 10, drinkType: '威士忌', desc: '记录10次威士忌' },
    { id: 'cocktail_10', name: '调酒大师', icon: '🍸', threshold: 10, drinkType: '鸡尾酒', desc: '记录10次鸡尾酒' },
    { id: 'sake_10', name: '清酒雅士', icon: '🍶', threshold: 10, drinkType: '清酒', desc: '记录10次清酒' }
  ],
  // 总打卡次数
  total: [
    { id: 'total_1', name: '初入酒途', icon: '🌱', threshold: 1, desc: '累计打卡1次' },
    { id: 'total_5', name: '小试牛刀', icon: '🎯', threshold: 5, desc: '累计打卡5次' },
    { id: 'total_10', name: '渐入佳境', icon: '🎪', threshold: 10, desc: '累计打卡10次' },
    { id: 'total_30', name: '酒场老手', icon: '🎭', threshold: 30, desc: '累计打卡30次' },
    { id: 'total_50', name: '品酒达人', icon: '🎨', threshold: 50, desc: '累计打卡50次' },
    { id: 'total_100', name: '百杯传说', icon: '🏅', threshold: 100, desc: '累计打卡100次' },
    { id: 'total_200', name: '酒界宗师', icon: '👑', threshold: 200, desc: '累计打卡200次' },
    { id: 'total_300', name: '千杯不醉', icon: '💎', threshold: 300, desc: '累计打卡300次' }
  ]
}

Page({
  data: {
    safeTop: 0,
    tabs: [
      { key: 'streak', name: '连续天数' },
      { key: 'category', name: '品类达人' },
      { key: 'total', name: '打卡次数' }
    ],
    currentTab: 0,
    medals: [],
    userStats: {
      totalCheckins: 0,
      categoryCount: {}
    },
    activeChallenges: {}, // 正在进行的挑战
    completedChallenges: {} // 已完成的挑战
  },

  onLoad() {
    this.calculateSafeArea()
    this.loadUserData()
  },

  async onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 2 })
    }
    await this.loadUserData()
  },

  calculateSafeArea() {
    const systemInfo = wx.getSystemInfoSync()
    const menuButton = wx.getMenuButtonBoundingClientRect()
    const capsuleBottom = menuButton.bottom
    const safeTop = capsuleBottom + 10
    this.setData({ safeTop })
  },

  async loadUserData() {
    const app = getApp()

    // 先显示勋章（即使未登录也显示）
    this.updateMedals()

    if (!app.globalData.openid) {
      try {
        const res = await wx.cloud.callFunction({ name: 'login' })
        app.globalData.openid = res.result.openid
      } catch (err) {
        console.error('登录失败', err)
        wx.showToast({
          title: '登录失败，请检查云开发配置',
          icon: 'none',
          duration: 2000
        })
        // 登录失败也要显示勋章（未解锁状态）
        return
      }
    }

    try {
      // 获取总打卡次数
      const totalRes = await db.collection('CheckIns')
        .where({ userId: app.globalData.openid })
        .count()

      // 分批获取所有打卡记录（客户端每次最多20条）
      const total = totalRes.total
      const batchSize = 20
      const batchCount = Math.ceil(total / batchSize)
      const batchPromises = []
      for (let i = 0; i < batchCount; i++) {
        batchPromises.push(
          db.collection('CheckIns')
            .where({ userId: app.globalData.openid })
            .skip(i * batchSize)
            .limit(batchSize)
            .get()
        )
      }
      const batchResults = await Promise.all(batchPromises)
      const allRecords = batchResults.reduce((acc, cur) => acc.concat(cur.data), [])

      // 统计各品类打卡次数
      const categoryCount = {}
      allRecords.forEach(item => {
        const type = item.drinkType || '其他'
        categoryCount[type] = (categoryCount[type] || 0) + 1
      })

      // 获取用户的挑战记录
      const challengesRes = await db.collection('UserChallenges')
        .where({ userId: app.globalData.openid })
        .get()

      const activeChallenges = {}
      const completedChallenges = {}

      challengesRes.data.forEach(challenge => {
        if (challenge.status === 'completed') {
          completedChallenges[challenge.medalId] = challenge
        } else if (challenge.status === 'active') {
          activeChallenges[challenge.medalId] = challenge
        }
      })

      this.setData({
        userStats: {
          totalCheckins: totalRes.total,
          categoryCount
        },
        activeChallenges,
        completedChallenges
      })

      // 更新勋章显示
      this.updateMedals()
    } catch (err) {
      console.error('加载用户数据失败', err)
      // 即使失败也要显示勋章（全部为未解锁状态）
      this.updateMedals()
    }
  },

  updateMedals() {
    const { currentTab, userStats, activeChallenges, completedChallenges } = this.data
    const tabKey = this.data.tabs[currentTab].key
    const medalDefs = MEDAL_DEFS[tabKey]

    if (!medalDefs) {
      console.error('找不到勋章定义', tabKey)
      return
    }

    const medals = medalDefs.map(def => {
      let current = 0
      let state = 'locked'
      let canStart = false

      if (tabKey === 'streak') {
        // 连续天数：需要申请挑战
        if (completedChallenges[def.id]) {
          state = 'achieved'
          current = def.threshold
        } else if (activeChallenges[def.id]) {
          state = 'active'
          current = activeChallenges[def.id].currentStreak || 0
        } else {
          state = 'locked'
          canStart = true // 可以开启挑战
        }
      } else if (tabKey === 'category') {
        // 品类达人：自动统计
        current = userStats.categoryCount[def.drinkType] || 0
        if (current >= def.threshold) {
          state = 'achieved'
        } else if (current > 0) {
          state = 'active'
        }
      } else if (tabKey === 'total') {
        // 总打卡次数：自动统计
        current = userStats.totalCheckins
        if (current >= def.threshold) {
          state = 'achieved'
        } else if (current > 0) {
          state = 'active'
        }
      }

      const percent = Math.min(100, Math.floor((current / def.threshold) * 100))

      return {
        ...def,
        current,
        state,
        percent,
        canStart,
        progressText: `${current}/${def.threshold}`
      }
    })

    this.setData({ medals })
  },

  switchTab(e) {
    const index = e.currentTarget.dataset.index
    this.setData({ currentTab: index }, () => {
      this.updateMedals()
    })
  },

  // 开启挑战
  async startChallenge(e) {
    const medalId = e.currentTarget.dataset.id
    const medal = this.data.medals.find(m => m.id === medalId)

    if (!medal) {
      wx.showToast({ title: '勋章信息错误', icon: 'none' })
      return
    }

    const app = getApp()

    // 如果未登录，先尝试登录
    if (!app.globalData.openid) {
      wx.showLoading({ title: '登录中...' })
      try {
        const res = await wx.cloud.callFunction({ name: 'login' })
        app.globalData.openid = res.result.openid
        wx.hideLoading()
      } catch (err) {
        wx.hideLoading()
        console.error('登录失败', err)
        wx.showModal({
          title: '登录失败',
          content: '请检查云开发配置是否正确。错误信息：' + (err.errMsg || '未知错误'),
          showCancel: false
        })
        return
      }
    }

    wx.showModal({
      title: '开启挑战',
      content: `确定要开启"${medal.name}"挑战吗？挑战期间需要连续打卡${medal.threshold}天。`,
      confirmText: '开启',
      cancelText: '取消',
      success: async (res) => {
        if (res.confirm) {
          wx.showLoading({ title: '开启中...' })
          try {
            // 创建挑战记录
            const result = await db.collection('UserChallenges').add({
              data: {
                userId: app.globalData.openid,
                medalId: medal.id,
                medalName: medal.name,
                threshold: medal.threshold,
                currentStreak: 0,
                startDate: new Date(),
                status: 'active',
                createdAt: new Date()
              }
            })

            wx.hideLoading()
            wx.showToast({
              title: '挑战已开启',
              icon: 'success'
            })

            // 重新加载数据
            setTimeout(() => {
              this.loadUserData()
            }, 500)
          } catch (err) {
            wx.hideLoading()
            console.error('开启挑战失败', err)
            wx.showModal({
              title: '开启失败',
              content: `错误信息：${err.errMsg || '未知错误'}`,
              showCancel: false
            })
          }
        }
      }
    })
  }
})
