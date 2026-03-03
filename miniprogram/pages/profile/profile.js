const db = wx.cloud.database()
const app = getApp()

Page({
  data: {
    safeTop: 0,
    avatarUrl: '',
    nickName: '酒友',
    city: '',
    level: 1,
    levelName: '初入酒途',
    levelColor: '#8B7355',
    exp: 0,
    nextLevelExp: 100,
    expPercent: 0,
    totalCheckins: 0,
    weekCheckins: 0,
    favDrink: '-',
    recentCheckins: [],
    showPosterModal: false,
    currentPoster: null,
    // 战胜百分比
    cityBeatPercent: 0,
    nationalBeatPercent: 0,
    // 编辑资料弹窗
    showEditModal: false,
    editForm: {
      avatarUrl: '',
      nickName: '',
      genderIndex: 0,
      age: ''
    },
    genderOptions: ['未知', '男', '女'],
    // 日历相关
    showCalendar: false,
    currentYear: new Date().getFullYear(),
    currentMonth: new Date().getMonth() + 1,
    isCurrentMonth: true,
    calendarDays: [],
    calendarCheckins: {},  // 日期 -> 打卡记录映射
    // 酒类图标映射
    drinkIcons: {
      '啤酒': '🍺',
      '葡萄酒': '🍷',
      '白酒': '🥃',
      '威士忌': '🥃',
      '伏特加': '🍸',
      '鸡尾酒': '🍹',
      '清酒': '🍶',
      '其他': '🍷'
    }
  },

  onLoad() {
    this.calculateSafeArea()
    this.loadProfile()
  },

  async onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 3 })
    }
    // 先确保 loadProfile 完成（设置 _userId），再加载其他数据
    await this.loadProfile()
    if (this._userId) {
      this.loadStats()
      this.loadRecentCheckins()
      this.loadBeatPercentage()
    }
  },

  calculateSafeArea() {
    const systemInfo = wx.getSystemInfoSync()
    const menuButton = wx.getMenuButtonBoundingClientRect()
    const capsuleBottom = menuButton.bottom
    const safeTop = capsuleBottom + 10
    this.setData({ safeTop })
  },

  async loadProfile() {
    try {
      // Reuse cached openid if available, avoid redundant login calls
      if (!app.globalData.openid) {
        const { result } = await wx.cloud.callFunction({ name: 'login' })
        if (!result || !result.openid) {
          console.error('登录失败，未获取到openid')
          return
        }
        app.globalData.openid = result.openid
      }

      this._userId = app.globalData.openid

      const { data } = await db.collection('Users').doc(this._userId).get()

      if (data) {
        // 计算等级
        const levelInfo = this.calculateLevel(data.exp || 0)

        this.setData({
          avatarUrl: data.avatarUrl || '',
          nickName: data.nickName || '酒友',
          city: data.city || '',
          level: levelInfo.level,
          levelName: levelInfo.name,
          levelColor: levelInfo.color,
          exp: data.exp || 0,
          nextLevelExp: levelInfo.nextExp,
          expPercent: levelInfo.percent,
          gender: data.gender || 0,
          age: data.age || ''
        })
      } else {
        // 新用户，引导去设置页面
        wx.showToast({ title: '请先设置个人资料', icon: 'none' })
      }
    } catch (err) {
      console.error('加载用户信息失败', err)
    }
  },

  // 计算等级
  calculateLevel(exp) {
    const levelConfig = app.globalData.levelConfig
    let currentLevel = levelConfig[0]
    let nextLevel = levelConfig[1]

    for (let i = 0; i < levelConfig.length; i++) {
      if (exp >= levelConfig[i].exp) {
        currentLevel = levelConfig[i]
        nextLevel = levelConfig[i + 1] || levelConfig[i]
      } else {
        break
      }
    }

    const percent = nextLevel.exp > currentLevel.exp
      ? Math.floor(((exp - currentLevel.exp) / (nextLevel.exp - currentLevel.exp)) * 100)
      : 100

    return {
      level: currentLevel.level,
      name: currentLevel.name,
      color: currentLevel.color,
      nextExp: nextLevel.exp,
      percent: Math.min(100, percent)
    }
  },

  async loadStats() {
    try {
      // 总打卡次数
      const totalRes = await db.collection('CheckIns')
        .where({ userId: this._userId })
        .count()

      // 本周打卡次数
      const now = new Date()
      const day = now.getDay() || 7
      const monday = new Date(now)
      monday.setDate(now.getDate() - day + 1)
      monday.setHours(0, 0, 0, 0)

      const weekRes = await db.collection('CheckIns')
        .where({
          userId: this._userId,
          createdAt: db.command.gte(monday)
        })
        .count()

      // 最爱酒类
      const recentRes = await db.collection('CheckIns')
        .where({ userId: this._userId })
        .orderBy('createdAt', 'desc')
        .limit(20)
        .get()

      const drinkCount = {}
      recentRes.data.forEach(item => {
        const type = item.drinkType || '其他'
        drinkCount[type] = (drinkCount[type] || 0) + 1
      })

      const favDrink = Object.keys(drinkCount).sort((a, b) => drinkCount[b] - drinkCount[a])[0] || '-'

      this.setData({
        totalCheckins: totalRes.total,
        weekCheckins: weekRes.total,
        favDrink
      })
    } catch (err) {
      console.error('加载统计数据失败', err)
    }
  },

  async loadRecentCheckins() {
    try {
      const { data } = await db.collection('CheckIns')
        .where({ userId: this._userId })
        .orderBy('createdAt', 'desc')
        .limit(10)
        .get()

      const list = data.map(item => {
        const d = new Date(item.createdAt)
        item.timeStr = `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
        return item
      })

      this.setData({ recentCheckins: list })
    } catch (err) {
      console.error('加载打卡记录失败', err)
    }
  },

  // 切换日历显示
  toggleCalendar() {
    const showCalendar = !this.data.showCalendar
    this.setData({ showCalendar })
    if (showCalendar) {
      this.loadCalendarData()
    }
  },

  // 加载日历数据
  async loadCalendarData() {
    const { currentYear, currentMonth } = this.data
    
    // 获取当月第一天和最后一天
    const firstDay = new Date(currentYear, currentMonth - 1, 1)
    const lastDay = new Date(currentYear, currentMonth, 0)
    
    // 查询当月所有打卡记录（处理超过20条的情况）
    try {
      const countRes = await db.collection('CheckIns')
        .where({
          userId: this._userId,
          createdAt: db.command.gte(firstDay).and(db.command.lte(lastDay))
        })
        .count()
      const total = countRes.total
      const batchSize = 20
      const batchCount = Math.ceil(total / batchSize)
      const batchPromises = []
      for (let i = 0; i < batchCount; i++) {
        batchPromises.push(
          db.collection('CheckIns')
            .where({
              userId: this._userId,
              createdAt: db.command.gte(firstDay).and(db.command.lte(lastDay))
            })
            .skip(i * batchSize).limit(batchSize).get()
        )
      }
      const batchResults = await Promise.all(batchPromises)
      const data = batchResults.reduce((acc, cur) => acc.concat(cur.data), [])

      // 构建日期->打卡记录映射
      const calendarCheckins = {}
      data.forEach(item => {
        const d = new Date(item.createdAt)
        const dateKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
        if (!calendarCheckins[dateKey]) {
          calendarCheckins[dateKey] = []
        }
        calendarCheckins[dateKey].push(item)
      })

      // 生成日历天数
      const days = this.generateCalendarDays(currentYear, currentMonth, calendarCheckins)
      
      this.setData({
        calendarDays: days,
        calendarCheckins
      })
    } catch (err) {
      console.error('加载日历数据失败', err)
    }
  },

  // 生成日历天数
  generateCalendarDays(year, month, checkins) {
    const days = []
    const firstDay = new Date(year, month - 1, 1)
    const lastDay = new Date(year, month, 0)
    const today = new Date()
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
    
    // 获取当月天数
    const daysInMonth = lastDay.getDate()
    
    // 获取第一天是星期几 (0 = 周日)
    const firstDayOfWeek = firstDay.getDay()
    
    // 填充月初的空白天数
    for (let i = 0; i < firstDayOfWeek; i++) {
      days.push({ empty: true })
    }
    
    // 填充日期
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`
      const dayCheckins = checkins[dateStr] || []
      
      days.push({
        day: d,
        dateStr,
        hasCheckin: dayCheckins.length > 0,
        checkins: dayCheckins,
        isToday: dateStr === todayStr,
        isFuture: new Date(year, month - 1, d) > today
      })
    }
    
    return days
  },

  // 上个月
  prevMonth() {
    let { currentYear, currentMonth } = this.data
    if (currentMonth === 1) {
      currentMonth = 12
      currentYear--
    } else {
      currentMonth--
    }
    const today = new Date()
    const isCurrentMonth = currentYear === today.getFullYear() && currentMonth === today.getMonth() + 1
    this.setData({ currentYear, currentMonth, isCurrentMonth })
    this.loadCalendarData()
  },

  // 下个月
  nextMonth() {
    let { currentYear, currentMonth } = this.data
    const today = new Date()
    if (currentYear === today.getFullYear() && currentMonth === today.getMonth() + 1) {
      return // 不能跳到未来月份
    }
    if (currentMonth === 12) {
      currentMonth = 1
      currentYear++
    } else {
      currentMonth++
    }
    const isCurrentMonth = currentYear === today.getFullYear() && currentMonth === today.getMonth() + 1
    this.setData({ currentYear, currentMonth, isCurrentMonth })
    this.loadCalendarData()
  },

  // 加载战胜百分比
  async loadBeatPercentage() {
    if (!this._userId) return

    try {
      // 云函数已改为服务端计算 myCount，无需客户端传递
      const { result } = await wx.cloud.callFunction({
        name: 'getBeatPercentage'
      })

      if (result && result.code === 0) {
        this.setData({
          cityBeatPercent: result.cityBeatPercent || 0,
          nationalBeatPercent: result.nationalBeatPercent || 0
        })
      }
    } catch (err) {
      console.error('加载战胜百分比失败', err)
    }
  },

  // 查看打卡详情（海报）
  viewCheckinDetail(e) {
    const item = e.currentTarget.dataset.item
    this.setData({
      showPosterModal: true,
      currentPoster: item
    })
  },

  closePosterModal() {
    this.setData({
      showPosterModal: false,
      currentPoster: null
    })
  },

  // 跳转到设置页面
  goToSettings() {
    wx.navigateTo({
      url: '/pages/settings/settings'
    })
  },

  // 显示编辑资料弹窗
  showEditProfile() {
    const { avatarUrl, nickName, gender, age } = this.data
    this.setData({
      showEditModal: true,
      editForm: {
        avatarUrl: avatarUrl || '',
        nickName: nickName || '',
        genderIndex: gender !== undefined ? gender : 0,
        age: age || ''
      }
    })
  },

  // 关闭编辑资料弹窗
  closeEditModal() {
    this.setData({ showEditModal: false })
  },

  // 昵称输入
  onNickNameInput(e) {
    this.setData({
      'editForm.nickName': e.detail.value
    })
  },

  // 性别选择
  onGenderChange(e) {
    this.setData({
      'editForm.genderIndex': Number(e.detail.value)
    })
  },

  // 年龄输入
  onAgeInput(e) {
    this.setData({
      'editForm.age': e.detail.value
    })
  },

  // 微信官方 chooseAvatar 组件回调
  onEditChooseAvatar(e) {
    const { avatarUrl } = e.detail
    // 上传到云存储
    const cloudPath = `avatar/${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`
    wx.cloud.uploadFile({
      cloudPath,
      filePath: avatarUrl,
      success: (uploadRes) => {
        this.setData({
          'editForm.avatarUrl': uploadRes.fileID
        })
      },
      fail: (err) => {
        console.error('上传头像失败', err)
        wx.showToast({ title: '上传头像失败', icon: 'none' })
      }
    })
  },

  // 保存资料
  async saveProfile() {
    const { editForm } = this.data
    const { nickName, avatarUrl, genderIndex, age } = editForm

    if (!nickName || nickName.trim() === '') {
      wx.showToast({ title: '请输入昵称', icon: 'none' })
      return
    }

    try {
      // 更新数据库
      await db.collection('Users').doc(this._userId).update({
        data: {
          nickName: nickName.trim(),
          avatarUrl: avatarUrl || '',
          gender: genderIndex,
          age: age ? Number(age) : 0,
          updatedAt: db.serverDate()
        }
      })

      // 更新全局数据和页面数据
      app.globalData.userInfo = {
        ...app.globalData.userInfo,
        nickName: nickName.trim(),
        avatarUrl: avatarUrl,
        gender: genderIndex,
        age: age ? Number(age) : 0
      }

      this.setData({
        nickName: nickName.trim(),
        avatarUrl: avatarUrl,
        showEditModal: false
      })

      wx.showToast({ title: '保存成功', icon: 'success' })
    } catch (err) {
      console.error('保存资料失败', err)
      wx.showToast({ title: '保存失败', icon: 'none' })
    }
  },

  // 退出登录
  handleLogout() {
    wx.showModal({
      title: '退出登录',
      content: '确定要退出登录吗？下次打开需要重新授权。',
      success: (res) => {
        if (res.confirm) {
          // 先设置退出标记
          wx.setStorageSync('hasLoggedOut', true)

          // 清除全局数据
          app.globalData.openid = null
          app.globalData.userInfo = null
          app.globalData.skipAutoLogin = true

          wx.showToast({
            title: '已退出登录',
            icon: 'success'
          })

          // 返回首页
          setTimeout(() => {
            wx.reLaunch({
              url: '/pages/index/index'
            })
          }, 1500)
        }
      }
    })
  }
})
