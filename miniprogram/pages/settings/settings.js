const db = wx.cloud.database()
const app = getApp()

Page({
  data: {
    safeTop: 0,
    avatarUrl: '',
    nickName: '',
    age: '',
    city: '',
    favoriteDrinks: [],
    genderIndex: 0,
    genderOptions: ['未知', '男', '女'],
    drinkTypes: ['啤酒', '葡萄酒', '白酒', '威士忌', '伏特加', '鸡尾酒', '清酒', '其他']
  },

  onLoad() {
    this.calculateSafeArea()
    this.initUserData()
  },

  calculateSafeArea() {
    const systemInfo = wx.getSystemInfoSync()
    const menuButton = wx.getMenuButtonBoundingClientRect()
    const capsuleBottom = menuButton.bottom
    const safeTop = capsuleBottom + 10
    this.setData({ safeTop })
  },

  // 初始化用户数据
  async initUserData() {
    try {
      // 先登录获取openid
      if (!app.globalData.openid) {
        const res = await wx.cloud.callFunction({ name: 'login' })
        if (res.result && res.result.openid) {
          app.globalData.openid = res.result.openid
        } else {
          wx.showToast({ title: '登录失败', icon: 'none' })
          return
        }
      }

      // 获取用户信息
      const { data } = await db.collection('Users').doc(app.globalData.openid).get()

      if (data) {
        this.setData({
          avatarUrl: data.avatarUrl || '',
          nickName: data.nickName || '',
          age: data.age || '',
          city: data.city || '',
          favoriteDrinks: data.favoriteDrinks || [],
          genderIndex: data.gender || 0
        })
      } else {
        // 新用户，请求授权
        this.requestUserProfile()
      }
    } catch (err) {
      console.error('加载用户信息失败', err)
      // 用户不存在，请求授权
      this.requestUserProfile()
    }
  },

  // 请求用户授权
  async requestUserProfile() {
    try {
      const res = await wx.getUserProfile({
        desc: '用于完善个人资料'
      })
      const { avatarUrl, nickName } = res.userInfo

      // 创建用户记录
      await db.collection('Users').doc(app.globalData.openid).set({
        data: {
          avatarUrl,
          nickName,
          exp: 0,
          level: 1,
          createdAt: new Date(),
          updatedAt: new Date()
        }
      })

      this.setData({ avatarUrl, nickName })
      wx.showToast({ title: '授权成功', icon: 'success' })
    } catch (err) {
      console.error('获取用户信息失败', err)
      if (!err.errMsg || !err.errMsg.includes('cancel')) {
        wx.showToast({ title: '授权失败', icon: 'none' })
      }
    }
  },

  // 选择头像
  chooseAvatar() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const tempFilePath = res.tempFiles[0].tempFilePath
        wx.showLoading({ title: '上传中...' })

        // 上传到云存储
        const cloudPath = `avatar/${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`
        wx.cloud.uploadFile({
          cloudPath,
          filePath: tempFilePath,
          success: (uploadRes) => {
            this.setData({ avatarUrl: uploadRes.fileID })
            wx.hideLoading()
            wx.showToast({ title: '上传成功', icon: 'success' })
          },
          fail: (err) => {
            console.error('上传头像失败', err)
            wx.hideLoading()
            wx.showToast({ title: '上传失败', icon: 'none' })
          }
        })
      }
    })
  },

  // 昵称输入
  onNickNameInput(e) {
    this.setData({ nickName: e.detail.value })
  },

  // 年龄输入
  onAgeInput(e) {
    this.setData({ age: e.detail.value })
  },

  // 城市输入
  onCityInput(e) {
    this.setData({ city: e.detail.value })
  },

  // 性别选择
  onGenderChange(e) {
    this.setData({ genderIndex: Number(e.detail.value) })
  },

  // 喜欢的酒类选择
  onDrinkTypeChange(e) {
    this.setData({ favoriteDrinks: e.detail.value })
  },

  // 保存设置
  async saveSettings() {
    const { nickName, avatarUrl, age, city, favoriteDrinks, genderIndex } = this.data

    if (!nickName || nickName.trim() === '') {
      wx.showToast({ title: '请输入昵称', icon: 'none' })
      return
    }

    wx.showLoading({ title: '保存中...' })

    try {
      await db.collection('Users').doc(app.globalData.openid).update({
        data: {
          nickName: nickName.trim(),
          avatarUrl: avatarUrl || '',
          age: age ? Number(age) : 0,
          city: city || '',
          favoriteDrinks: favoriteDrinks || [],
          gender: genderIndex,
          updatedAt: new Date()
        }
      })

      // 更新全局数据
      app.globalData.userInfo = {
        ...app.globalData.userInfo,
        nickName: nickName.trim(),
        avatarUrl,
        age: age ? Number(age) : 0,
        city,
        favoriteDrinks,
        gender: genderIndex
      }

      wx.hideLoading()
      wx.showToast({ title: '保存成功', icon: 'success' })

      // 延迟返回
      setTimeout(() => {
        wx.navigateBack()
      }, 1500)
    } catch (err) {
      console.error('保存失败', err)
      wx.hideLoading()
      wx.showToast({ title: '保存失败', icon: 'none' })
    }
  }
})
