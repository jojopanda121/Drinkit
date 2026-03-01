const app = getApp();
const db = wx.cloud.database();

Page({
  data: {
    statusBarHeight: 20,
    navBarHeight: 88,
    contentTop: 0,
    greeting: '',
    userInfo: {},
    currentMedal: null,
    medalProgress: 0,
    weeklyCount: 0,
    liquidPercent: 0,
    city: '定位中...'
  },

  onLoad() {
    this.calculateLayout();
    this.setGreeting();
    this.getUserLocation();
  },

  async onShow() {
    // 设置自定义 tabBar 选中态
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 0 });
    }

    // 初始化页面
    await this.initPage();
  },

  // 初始化页面
  async initPage() {
    try {
      // 检查是否需要跳过自动登录（用户主动退出后）
      const shouldSkipLogin = app.globalData.skipAutoLogin
      if (shouldSkipLogin) {
        // 显示欢迎页，提示用户重新登录
        this.setData({ greeting: '欢迎回来' })
        // 不再自动登录，等待用户主动授权
        return
      }

      // 1. 先登录获取 openid
      if (!app.globalData.openid) {
        await this.login();
      }

      // 2. 检查挑战状态
      await this.checkChallengeStatus();

      // 3. 检查用户是否已授权，如果没有则自动获取授权
      const hasAuth = await this.checkUserAuth();

      // 4. 如果已授权，加载数据
      if (hasAuth) {
        this.loadUserInfo();
        this.loadWeeklyCount();
      }

      // 5. 无论是否授权，只要有openid就加载挑战进度
      if (app.globalData.openid) {
        this.loadMedalProgress();
      }
    } catch (err) {
      console.error('初始化页面失败', err);
    }
  },

  // 登录获取 openid
  async login() {
    try {
      const res = await wx.cloud.callFunction({ name: 'login' });
      if (res.result && res.result.openid) {
        app.globalData.openid = res.result.openid;
        console.log('登录成功', res.result.openid);
        return true;
      } else {
        throw new Error('未获取到 openid');
      }
    } catch (err) {
      console.error('登录失败', err);
      wx.showModal({
        title: '登录失败',
        content: '请检查云函数是否部署。错误：' + (err.errMsg || err.message),
        showCancel: false
      });
      return false;
    }
  },

  // 检查挑战状态
  async checkChallengeStatus() {
    try {
      // 先检查云函数是否部署（通过获取云函数列表）
      const { result } = await wx.cloud.callFunction({
        name: 'checkChallengeStatus'
      });

      if (result && result.code === 0 && result.failedChallenges && result.failedChallenges.length > 0) {
        // 有失败的挑战，显示弹窗
        const failedList = result.failedChallenges.map(c => `"${c.medalName}"(${c.threshold}天)`).join('、');
        wx.showModal({
          title: '挑战失败提醒',
          content: `您的挑战 ${failedList} 因未连续打卡已失败，请重新开启挑战。`,
          confirmText: '知道了',
          showCancel: false
        });
      }
    } catch (err) {
      // 云函数未部署时静默处理，不影响后续流程
      console.log('挑战状态检查跳过（云函数可能未部署）:', err.errMsg || err.message);
    }
  },

  // 检查用户授权状态
  async checkUserAuth() {
    try {
      const { data } = await db.collection('Users').doc(app.globalData.openid).get();

      if (data && data.nickName) {
        // 已授权
        app.globalData.userInfo = data;
        return true;
      } else {
        // 未授权
        this.showAuthModal();
        return false;
      }
    } catch (err) {
      // 用户记录不存在，显示授权弹窗而不是自动触发
      this.showAuthModal();
      return false;
    }
  },

  // 显示授权弹窗
  showAuthModal() {
    wx.showModal({
      title: '欢迎使用喝了么',
      content: '需要获取您的昵称和头像，用于个人资料展示',
      confirmText: '授权',
      cancelText: '暂不',
      success: (res) => {
        if (res.confirm) {
          this.getUserProfile();
        }
      }
    });
  },

  // 获取用户信息
  async getUserProfile() {
    try {
      const res = await wx.getUserProfile({
        desc: '用于完善个人资料'
      });

      // 检查返回数据
      if (!res || !res.userInfo) {
        console.log('用户拒绝授权或授权失败');
        return;
      }

      const { nickName, avatarUrl } = res.userInfo;

      // 保存到数据库
      await db.collection('Users').doc(app.globalData.openid).set({
        data: {
          nickName,
          avatarUrl,
          exp: 0,
          level: 1,
          createdAt: new Date(),
          updatedAt: new Date()
        }
      });

      app.globalData.userInfo = { nickName, avatarUrl };

      wx.showToast({
        title: '授权成功',
        icon: 'success'
      });

      // 重新加载数据
      setTimeout(() => {
        this.loadUserInfo();
        this.loadMedalProgress();
        this.loadWeeklyCount();
      }, 500);
    } catch (err) {
      console.error('获取用户信息失败', err);
      if (!err.errMsg || !err.errMsg.includes('cancel')) {
        wx.showModal({
          title: '授权失败',
          content: err.errMsg || '未知错误',
          showCancel: false
        });
      }
    }
  },

  // 计算精确布局
  calculateLayout() {
    const systemInfo = wx.getSystemInfoSync();
    const menuButton = wx.getMenuButtonBoundingClientRect();

    const statusBarHeight = systemInfo.statusBarHeight;
    const capsuleTop = menuButton.top;
    const capsuleHeight = menuButton.height;

    const gap = capsuleTop - statusBarHeight;
    const navBarHeight = capsuleHeight + gap * 2;
    const contentTop = statusBarHeight + navBarHeight + 10;

    this.setData({
      statusBarHeight,
      navBarHeight,
      contentTop
    });
  },

  setGreeting() {
    const h = new Date().getHours();
    let g = '晚上好';
    if (h < 6) g = '夜深了';
    else if (h < 12) g = '上午好';
    else if (h < 18) g = '下午好';
    this.setData({ greeting: g });
  },

  // 获取用户位置（可点击刷新）
  getUserLocation() {
    // 显示定位中状态
    this.setData({ city: '定位中...' });
    
    wx.getSetting({
      success: (res) => {
        if (res.authSettings && res.authSettings['scope.userLocation']) {
          // 已授权，直接获取位置
          this.doGetLocation();
        } else {
          // 未授权，尝试请求授权
          wx.authorize({
            scope: 'scope.userLocation',
            success: () => {
              this.doGetLocation();
            },
            fail: () => {
              // 用户拒绝或授权失败，引导用户手动开启
              wx.showModal({
                title: '需要位置权限',
                content: '需要在设置中开启位置权限',
                confirmText: '去设置',
                success: (modalRes) => {
                  if (modalRes.confirm) {
                    wx.openSetting();
                  }
                }
              });
              this.setData({ city: '未知城市' });
            }
          });
        }
      },
      fail: () => {
        this.setData({ city: '未知城市' });
      }
    });
  },

  // 执行获取位置
  doGetLocation() {
    wx.getLocation({
      type: 'gcj02',
      success: (res) => {
        this.reverseGeocode(res.latitude, res.longitude);
      },
      fail: () => {
        this.setData({ city: '定位失败' });
      }
    });
  },

  // 逆地理编码获取城市
  reverseGeocode(lat, lng) {
    wx.request({
      url: 'https://apis.map.qq.com/ws/geocoder/v1/',
      data: {
        location: `${lat},${lng}`,
        key: 'UMIBZ-Z6OKT-NMRXS-LEG7O-QVQG3-IAF5S',
        get_poi: 0
      },
      success: (res) => {
        if (res.data && res.data.status === 0) {
          const city = res.data.result.address_component.city;
          this.setData({ city });
          // 保存城市到全局数据和数据库
          app.globalData.userCity = city;
          this.saveUserCity(city);
        } else {
          this.setData({ city: '未知城市' });
        }
      },
      fail: () => {
        this.setData({ city: '定位失败' });
      }
    });
  },

  // 保存用户城市到数据库
  async saveUserCity(city) {
    if (!app.globalData.openid) return;

    try {
      await db.collection('Users').doc(app.globalData.openid).update({
        data: {
          city,
          updatedAt: new Date()
        }
      });
    } catch (err) {
      console.error('保存城市信息失败', err);
    }
  },

  loadUserInfo() {
    if (!app.globalData.openid) return;

    db.collection('Users').doc(app.globalData.openid).get().then(res => {
      if (res.data) {
        this.setData({ userInfo: res.data });
      }
    }).catch(err => {
      console.error('加载用户信息失败', err);
    });
  },

  loadMedalProgress() {
    if (!app.globalData.openid) return;

    db.collection('UserChallenges').where({
      userId: app.globalData.openid,
      status: 'active'
    }).orderBy('createdAt', 'desc').limit(1).get().then(res => {
      if (res.data.length) {
        const challenge = res.data[0];
        const progress = Math.min(100, Math.floor((challenge.currentStreak / challenge.threshold) * 100));
        this.setData({
          currentMedal: {
            name: challenge.medalName,
            desc: `连续打卡 ${challenge.threshold} 天`
          },
          medalProgress: progress
        });
      } else {
        this.setData({ currentMedal: null, medalProgress: 0 });
      }
    }).catch(err => {
      console.error('加载挑战进度失败', err);
    });
  },

  loadWeeklyCount() {
    if (!app.globalData.openid) return;

    const now = new Date();
    const day = now.getDay() || 7;
    const monday = new Date(now);
    monday.setDate(now.getDate() - day + 1);
    monday.setHours(0, 0, 0, 0);

    db.collection('CheckIns').where({
      userId: app.globalData.openid,
      createdAt: db.command.gte(monday)
    }).count().then(res => {
      const count = Math.min(res.total, 7);
      const percent = Math.floor((count / 7) * 100);
      this.setData({
        weeklyCount: count,
        liquidPercent: percent
      });
    }).catch(err => {
      console.error('加载本周打卡失败', err);
    });
  },

  handleCheckIn() {
    wx.vibrateShort({ type: 'medium' }).catch(() => {});

    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['camera'],
      camera: 'back',
      success: (res) => {
        const tempFilePath = res.tempFiles[0].tempFilePath;
        wx.navigateTo({
          url: `/pages/checkin/checkin?img=${encodeURIComponent(tempFilePath)}`
        });
      },
      fail: (err) => {
        console.error('调用相机失败', err);
        if (err.errMsg.includes('cancel')) {
          return;
        }
        wx.showModal({
          title: '无法打开相机',
          content: '请检查是否授权相机权限',
          showCancel: false
        });
      }
    });
  }
});
