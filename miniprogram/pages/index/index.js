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
    city: '定位中...',
    // 授权弹窗（使用微信官方 chooseAvatar + nickname 组件）
    showAuthModal: false,
    authAvatarUrl: '',
    authNickName: ''
  },

  onLoad() {
    this.calculateLayout();
    this.setGreeting();
    this.getUserLocation();
  },

  async onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 0 });
    }
    await this.initPage();
  },

  async initPage() {
    try {
      const shouldSkipLogin = app.globalData.skipAutoLogin
      if (shouldSkipLogin) {
        this.setData({ greeting: '欢迎回来' })
        return
      }

      if (!app.globalData.openid) {
        await this.login();
      }

      await this.checkChallengeStatus();

      const hasAuth = await this.checkUserAuth();

      if (hasAuth) {
        this.loadUserInfo();
        this.loadWeeklyCount();
      }

      if (app.globalData.openid) {
        this.loadMedalProgress();
      }
    } catch (err) {
      console.error('初始化页面失败', err);
    }
  },

  async login() {
    try {
      const res = await wx.cloud.callFunction({ name: 'login' });
      if (res.result && res.result.openid) {
        app.globalData.openid = res.result.openid;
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

  async checkChallengeStatus() {
    try {
      const { result } = await wx.cloud.callFunction({
        name: 'checkChallengeStatus'
      });

      if (result && result.code === 0 && result.failedChallenges && result.failedChallenges.length > 0) {
        const failedList = result.failedChallenges.map(c => `"${c.medalName}"(${c.threshold}天)`).join('、');
        wx.showModal({
          title: '挑战失败提醒',
          content: `您的挑战 ${failedList} 因未连续打卡已失败，请重新开启挑战。`,
          confirmText: '知道了',
          showCancel: false
        });
      }
    } catch (err) {
      console.log('挑战状态检查跳过（云函数可能未部署）:', err.errMsg || err.message);
    }
  },

  async checkUserAuth() {
    try {
      const { data } = await db.collection('Users').doc(app.globalData.openid).get();

      if (data && data.nickName) {
        app.globalData.userInfo = data;
        return true;
      } else {
        this.setData({ showAuthModal: true });
        return false;
      }
    } catch (err) {
      this.setData({ showAuthModal: true });
      return false;
    }
  },

  // 微信官方 chooseAvatar 组件回调
  onChooseAvatar(e) {
    const { avatarUrl } = e.detail;
    this.setData({ authAvatarUrl: avatarUrl });
  },

  onAuthNickName(e) {
    this.setData({ authNickName: e.detail.value });
  },

  async submitAuth() {
    const { authAvatarUrl, authNickName } = this.data;
    if (!authNickName || !authNickName.trim()) {
      wx.showToast({ title: '请输入昵称', icon: 'none' });
      return;
    }

    wx.showLoading({ title: '保存中...' });

    try {
      let avatarFileID = '';
      if (authAvatarUrl) {
        const cloudPath = `avatar/${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`;
        const uploadRes = await wx.cloud.uploadFile({
          cloudPath,
          filePath: authAvatarUrl
        });
        avatarFileID = uploadRes.fileID;
      }

      await db.collection('Users').doc(app.globalData.openid).set({
        data: {
          nickName: authNickName.trim(),
          avatarUrl: avatarFileID,
          exp: 0,
          level: 1,
          createdAt: new Date(),
          updatedAt: new Date()
        }
      });

      app.globalData.userInfo = { nickName: authNickName.trim(), avatarUrl: avatarFileID };

      this.setData({ showAuthModal: false });
      wx.hideLoading();
      wx.showToast({ title: '设置成功', icon: 'success' });

      setTimeout(() => {
        this.loadUserInfo();
        this.loadMedalProgress();
        this.loadWeeklyCount();
      }, 500);
    } catch (err) {
      wx.hideLoading();
      console.error('保存用户信息失败', err);
      wx.showToast({ title: '保存失败', icon: 'none' });
    }
  },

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

  getUserLocation() {
    this.setData({ city: '定位中...' });

    wx.getSetting({
      success: (res) => {
        if (res.authSettings && res.authSettings['scope.userLocation']) {
          this.doGetLocation();
        } else {
          wx.authorize({
            scope: 'scope.userLocation',
            success: () => {
              this.doGetLocation();
            },
            fail: () => {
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
