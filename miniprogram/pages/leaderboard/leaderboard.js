Page({
  data: {
    safeTop: 0,
    activeTab: 'city',
    weekLabel: '',
    rankList: [],
    restList: [],
    myRank: null,
    userCity: '定位中...'
  },

  onLoad() {
    this.calculateSafeArea();
    this.setWeekLabel();
    this.getUserCity();
  },

  // 计算安全区域
  calculateSafeArea() {
    const systemInfo = wx.getSystemInfoSync();
    const menuButton = wx.getMenuButtonBoundingClientRect();
    const capsuleBottom = menuButton.bottom;
    const safeTop = capsuleBottom + 10;
    this.setData({ safeTop });
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 1 });
    }
    this.loadRanking();
  },

  setWeekLabel() {
    const now = new Date();
    const startOfYear = new Date(now.getFullYear(), 0, 1);
    const weekNum = Math.ceil(((now - startOfYear) / 86400000 + startOfYear.getDay() + 1) / 7);
    this.setData({ weekLabel: `${now.getFullYear()}年 第${weekNum}周` });
  },

  switchTab(e) {
    const type = e.currentTarget.dataset.type;
    if (type === this.data.activeTab) return;
    this.setData({ activeTab: type });
    this.loadRanking();
  },

  // 获取用户城市
  getUserCity() {
    const app = getApp();
    if (app.globalData.userCity) {
      this.setData({ userCity: app.globalData.userCity });
    } else {
      // 从数据库获取
      const db = wx.cloud.database();
      if (app.globalData.openid) {
        db.collection('Users').doc(app.globalData.openid).get().then(res => {
          if (res.data && res.data.city) {
            this.setData({ userCity: res.data.city });
            app.globalData.userCity = res.data.city;
          } else {
            this.setData({ userCity: '未知城市' });
          }
        }).catch(() => {
          this.setData({ userCity: '未知城市' });
        });
      }
    }
  },

  async loadRanking() {
    wx.showLoading({ title: '加载中' });
    try {
      const { result } = await wx.cloud.callFunction({
        name: 'getRanking',
        data: { type: this.data.activeTab }
      });
      const list = result.rankList || [];

      // 分离前50名和当前用户（如果不在前50）
      let top50 = list.filter(item => !item.isCurrentUser);
      let currentUserOutside = list.find(item => item.isCurrentUser);

      this.setData({
        rankList: top50.slice(0, 3),
        restList: top50.slice(3),
        myRank: currentUserOutside || result.myRank || null
      });
    } catch (err) {
      console.error('loadRanking failed:', err);
    } finally {
      wx.hideLoading();
    }
  }
});
