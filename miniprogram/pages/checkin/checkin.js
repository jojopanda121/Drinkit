const app = getApp()
const defaultABV = {
  '啤酒': 5, '葡萄酒': 13, '白酒': 52, '威士忌': 43,
  '伏特加': 40, '鸡尾酒': 15, '清酒': 15, '其他': 10
}

Page({
  data: {
    tempFilePath: '',
    currentTime: '',
    drinkTypes: ['啤酒', '葡萄酒', '白酒', '威士忌', '伏特加', '鸡尾酒', '清酒', '其他'],
    drinkTypeIndex: 0,
    degree: 5,
    volume: 330,
    locationName: '定位中...',
    barName: '',
    latitude: 0,
    longitude: 0,
    city: '', // 添加城市字段
    submitting: false
  },

  onLoad(options) {
    // 获取照片路径
    if (options.img) {
      this.setData({ tempFilePath: decodeURIComponent(options.img) })
    }

    // 设置当前时间
    this.setCurrentTime()

    // 自动定位
    this.getLocation()

    // 启用分享菜单（让用户可以通过右上角菜单分享）
    wx.showShareMenu({
      withShareTicket: true,
      menus: ['shareAppMessage', 'shareTimeline']
    })
  },

  // 设置当前时间
  setCurrentTime() {
    const now = new Date()
    const year = now.getFullYear()
    const month = String(now.getMonth() + 1).padStart(2, '0')
    const day = String(now.getDate()).padStart(2, '0')
    const hour = String(now.getHours()).padStart(2, '0')
    const minute = String(now.getMinutes()).padStart(2, '0')

    this.setData({
      currentTime: `${year}-${month}-${day} ${hour}:${minute}`
    })
  },

  // 获取位置
  getLocation() {
    // 先检查授权状态
    wx.getSetting({
      success: (res) => {
        if (res.authSettings && res.authSettings['scope.userLocation']) {
          // 已授权，直接获取位置
          this.doGetLocation()
        } else {
          // 未授权，请求授权
          wx.authorize({
            scope: 'scope.userLocation',
            success: () => {
              this.doGetLocation()
            },
            fail: () => {
              // 用户拒绝授权，引导用户打开设置
              wx.showModal({
                title: '需要位置权限',
                content: '打卡需要获取您的位置信息，请在设置中开启位置权限',
                confirmText: '去设置',
                success: (modalRes) => {
                  if (modalRes.confirm) {
                    wx.openSetting()
                  } else {
                    this.setData({ locationName: '未授权定位' })
                  }
                }
              })
            }
          })
        }
      }
    })
  },

  // 执行获取位置
  doGetLocation() {
    wx.getLocation({
      type: 'gcj02',
      success: res => {
        this.setData({
          latitude: res.latitude,
          longitude: res.longitude
        })
        this.reverseGeocode(res.latitude, res.longitude)
      },
      fail: (err) => {
        console.error('获取位置失败', err)
        this.setData({ locationName: '定位失败' })
        wx.showToast({
          title: '定位失败，请检查定位权限',
          icon: 'none'
        })
      }
    })
  },

  // 逆地理编码
  reverseGeocode(lat, lng) {
    wx.request({
      url: `https://apis.map.qq.com/ws/geocoder/v1/`,
      data: {
        location: `${lat},${lng}`,
        key: 'UMIBZ-Z6OKT-NMRXS-LEG7O-QVQG3-IAF5S',
        get_poi: 1
      },
      success: res => {
        const data = res.data && res.data.result
        if (data && res.data.status === 0) {
          const addr = data.address_component
          const city = addr.city
          const location = `${addr.city}${addr.district}`
          this.setData({
            locationName: location,
            city: city // 保存城市
          })
        } else {
          this.setData({ locationName: '定位失败' })
        }
      },
      fail: () => {
        this.setData({ locationName: '定位失败' })
      }
    })
  },

  onDrinkTypeChange(e) {
    const idx = Number(e.detail.value)
    const type = this.data.drinkTypes[idx]
    this.setData({
      drinkTypeIndex: idx,
      degree: defaultABV[type]
    })
  },

  onDegreeChange(e) {
    this.setData({ degree: e.detail.value })
  },

  onVolumePreset(e) {
    this.setData({ volume: Number(e.currentTarget.dataset.v) })
  },

  onVolumeInput(e) {
    this.setData({ volume: Number(e.detail.value) || 0 })
  },

  onBarNameInput(e) {
    this.setData({ barName: e.detail.value })
  },

  submitCheckIn() {
    if (this.data.submitting) return

    const { drinkTypes, drinkTypeIndex, degree, volume,
      latitude, longitude, locationName, barName, tempFilePath, city } = this.data

    // 验证必填项
    if (!tempFilePath) {
      wx.showToast({ title: '请先拍照', icon: 'none' })
      return
    }

    this.setData({ submitting: true })

    // 上传照片
    const cloudPath = `checkin/${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`
    wx.cloud.uploadFile({
      cloudPath,
      filePath: tempFilePath,
      success: uploadRes => {
        // 调用云函数保存打卡记录
        wx.cloud.callFunction({
          name: 'checkIn',
          data: {
            fileID: uploadRes.fileID,
            drinkType: drinkTypes[drinkTypeIndex],
            abv: degree,
            volume,
            latitude,
            longitude,
            locationName,
            barName: barName || locationName,
            city: city || locationName // 传递城市信息
          },
          success: () => {
            wx.showToast({ title: '打卡成功', icon: 'success' })

            // 打卡成功后返回首页并刷新数据
            setTimeout(() => {
              wx.navigateBack({
                success: () => {
                  // 获取首页实例并刷新数据
                  const pages = getCurrentPages()
                  const prevPage = pages[pages.length - 2]
                  if (prevPage && prevPage.route === 'pages/index/index') {
                    prevPage.loadWeeklyCount()
                    prevPage.loadMedalProgress()
                  }
                }
              })
            }, 1500)
          },
          fail: err => {
            console.error('打卡失败', err)
            wx.showToast({ title: '打卡失败', icon: 'none' })
          },
          complete: () => {
            this.setData({ submitting: false })
          }
        })
      },
      fail: err => {
        console.error('上传失败', err)
        wx.showToast({ title: '上传失败', icon: 'none' })
        this.setData({ submitting: false })
      }
    })
  },

  // 分享到微信
  shareToWeChat() {
    wx.showShareMenu({
      withShareTicket: true,
      menus: ['shareAppMessage', 'shareTimeline']
    })
  },

  // 自定义分享内容
  onShareAppMessage() {
    const { tempFilePath } = this.data
    return {
      title: '今天你喝了麻？',
      path: '/pages/index/index',
      imageUrl: tempFilePath // 使用打卡照片作为分享图
    }
  },

  onShareTimeline() {
    const { tempFilePath } = this.data
    return {
      title: '今天你喝了麻？',
      query: '',
      imageUrl: tempFilePath
    }
  },

  // 分享成功回调
  onShareSuccess() {
    // 分享按钮点击后，用户会弹出分享界面
    // 分享完成后会回调 onShareAppMessage
    console.log('用户点击了分享按钮')
  }
})
