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

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 4 })
    }
    // 每次显示时都重新加载用户信息，确保状态正确
    this.loadProfile()
    this.loadStats()
    this.loadRecentCheckins()
    this.loadBeatPercentage()
  },

  calculateSafeArea() {
    const systemInfo = wx.getSystemInfoSync()
    const menuButton = wx.getMenuButtonBoundingClientRect()
    const capsuleBottom = menuButton.bottom
    const safeTop = capsuleBottom + 10
    this.setData({ safeTop })
  },

  // 请求用户授权
  async requestUserProfile() {
    // 如果没有登录，先登录
    if (!this._userId || !app.globalData.openid) {
      try {
        const res = await wx.cloud.callFunction({ name: 'login' })
        if (res.result && res.result.openid) {
          this._userId = res.result.openid
          app.globalData.openid = res.result.openid
        } else {
          wx.showToast({ title: '登录失败', icon: 'none' })
          return
        }
      } catch (err) {
        console.error('登录失败', err)
        wx.showToast({ title: '登录失败，请检查云函数', icon: 'none' })
        return
      }
    }
    
    try {
      const res = await wx.getUserProfile({
        desc: '用于完善个人资料'
      })
      const { avatarUrl, nickName } = res.userInfo
      this.setData({ avatarUrl, nickName })

      // 先尝试查询用户是否已存在
      try {
        const { data } = await db.collection('Users').doc(this._userId).get()
        // 用户已存在，更新数据
        await db.collection('Users').doc(this._userId).update({
          data: {
            avatarUrl,
            nickName,
            updatedAt: db.serverDate()
          }
        })
      } catch (e) {
        // 用户不存在，创建新记录
        await db.collection('Users').add({
          data: {
            _id: this._userId,
            avatarUrl,
            nickName,
            exp: 0,
            level: 1,
            createdAt: db.serverDate(),
            updatedAt: db.serverDate()
          }
        })
      }
      
      // 重新加载资料
      this.loadProfile()
    } catch (err) {
      console.log('用户拒绝授权', err)
      // 如果用户拒绝授权，也重新加载资料（可能已有记录）
      this.loadProfile()
    }
  },

  async loadProfile() {
    try {
      const { result } = await wx.cloud.callFunction({ name: 'login' })
      
      if (!result || !result.openid) {
        console.error('登录失败，未获取到openid')
        return
      }
      
      this._userId = result.openid
      app.globalData.openid = result.openid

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
        // 新用户，请求授权
        this.requestUserProfile()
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
    
    // 查询当月所有打卡记录
    try {
      const { data } = await db.collection('CheckIns')
        .where({
          userId: this._userId,
          createdAt: db.command.gte(firstDay).and(db.command.lte(lastDay))
        })
        .get()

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
    this.setData({ currentYear, currentMonth })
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
    this.setData({ currentYear, currentMonth })
    this.loadCalendarData()
  },

  // 加载战胜百分比
  async loadBeatPercentage() {
    if (!this._userId) return

    try {
      // 获取本周开始时间
      const now = new Date()
      const day = now.getDay() || 7
      const monday = new Date(now)
      monday.setDate(now.getDate() - day + 1)
      monday.setHours(0, 0, 0, 0)

      // 获取当前用户本周打卡数
      const myCheckinsRes = await db.collection('CheckIns')
        .where({
          userId: this._userId,
          createdAt: db.command.gte(monday)
        })
        .count()
      const myCount = myCheckinsRes.total

      // 获取当前用户信息（包括城市）
      const userRes = await db.collection('Users').doc(this._userId).get()
      const userCity = userRes.data?.city || ''

      // 调用云函数获取排名统计
      const { result } = await wx.cloud.callFunction({
        name: 'getBeatPercentage',
        data: {
          myCount,
          userCity
        }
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

  // 选择头像（使用微信头像选择器）
  chooseAvatar() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const tempFilePath = res.tempFiles[0].tempFilePath
        // 上传到云存储
        const cloudPath = `avatar/${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`
        wx.cloud.uploadFile({
          cloudPath,
          filePath: tempFilePath,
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
