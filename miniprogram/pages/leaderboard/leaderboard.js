Page({
  data: {
    safeTop: 0,
    activeTab: 'city',
    activePeriod: 'week',
    periodLabel: '',
    rankList: [],
    restList: [],
    myRank: null,
    userCity: '定位中...'
  },

  onLoad() {
    this.calculateSafeArea();
    this.setPeriodLabel();
    this.getUserCity();
  },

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

  setPeriodLabel() {
    const now = new Date();
    const period = this.data.activePeriod;

    if (period === 'week') {
      const startOfYear = new Date(now.getFullYear(), 0, 1);
      const weekNum = Math.ceil(((now - startOfYear) / 86400000 + startOfYear.getDay() + 1) / 7);
      this.setData({ periodLabel: `${now.getFullYear()}年 第${weekNum}周` });
    } else if (period === 'month') {
      this.setData({ periodLabel: `${now.getFullYear()}年${now.getMonth() + 1}月` });
    } else if (period === 'year') {
      this.setData({ periodLabel: `${now.getFullYear()}年度` });
    }
  },

  switchPeriod(e) {
    const period = e.currentTarget.dataset.period;
    if (period === this.data.activePeriod) return;
    this.setData({ activePeriod: period });
    this.setPeriodLabel();
    this.loadRanking();
  },

  switchTab(e) {
    const type = e.currentTarget.dataset.type;
    if (type === this.data.activeTab) return;
    this.setData({ activeTab: type });
    this.loadRanking();
  },

  getUserCity() {
    const app = getApp();
    if (app.globalData.userCity) {
      this.setData({ userCity: app.globalData.userCity });
    } else {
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
        data: {
          type: this.data.activeTab,
          period: this.data.activePeriod
        }
      });
      const list = result.rankList || [];

      let top = list.filter(item => !item.isCurrentUser);
      let currentUserOutside = list.find(item => item.isCurrentUser);

      this.setData({
        rankList: top.slice(0, 3),
        restList: top.slice(3),
        myRank: currentUserOutside || result.myRank || null
      });
    } catch (err) {
      console.error('loadRanking failed:', err);
    } finally {
      wx.hideLoading();
    }
  }
});
