App({
  onLaunch() {
    if (!wx.cloud) {
      console.error('请使用 2.2.3 以上的基础库以使用云能力');
      return;
    }

    // 初始化云开发
    // 重要：请按以下步骤配置：
    // 1. 在微信小程序后台开通云开发服务
    // 2. 创建云开发环境，获取环境ID
    // 3. 将下面的 'YOUR_ENV_ID' 替换为你的云环境ID（例如：'cloud1-xxxxx'）
    wx.cloud.init({
      env: 'cloudbase-5gvcv68q17918df3', // 云环境ID
      traceUser: true
    });

    // 检查是否已退出登录（用户主动退出时设置此标记）
    const hasLoggedOut = wx.getStorageSync('hasLoggedOut')
    if (hasLoggedOut) {
      // 用户已退出登录，清除标记但不让自动登录
      wx.removeStorageSync('hasLoggedOut')
      this.globalData.skipAutoLogin = true
    }

    // 计算导航栏高度
    this.calculateNavBarHeight();
  },

  // 计算导航栏高度
  calculateNavBarHeight() {
    const sysInfo = wx.getSystemInfoSync();
    const menuButton = wx.getMenuButtonBoundingClientRect();

    const statusBarHeight = sysInfo.statusBarHeight;
    const menuButtonTop = menuButton.top;
    const navBarHeight = menuButton.height + (menuButtonTop - statusBarHeight) + 10;
    const navBarTop = menuButtonTop + menuButton.height;

    this.globalData.navBarHeight = navBarHeight;
    this.globalData.navBarTop = navBarTop;
    this.globalData.statusBarHeight = statusBarHeight;
    this.globalData.menuButtonBottom = menuButton.top + menuButton.height;
  },

  globalData: {
    userInfo: null,
    openid: null,
    skipAutoLogin: false,  // 是否跳过自动登录
    navBarHeight: 44,
    navBarTop: 48,
    statusBarHeight: 20,
    menuButtonBottom: 48,

    // 酒类分类
    drinkTypes: ['啤酒', '葡萄酒', '白酒', '威士忌', '伏特加', '鸡尾酒', '清酒', '其他'],

    // 等级系统：与勋章打卡次数对齐，打卡1次=100经验值
    levelConfig: [
      { level: 1, name: '初入酒途', exp: 0, color: '#8B7355' },        // 0次
      { level: 2, name: '小试牛刀', exp: 100, color: '#A0826D' },      // 1次
      { level: 3, name: '渐入佳境', exp: 500, color: '#B8956A' },      // 5次
      { level: 4, name: '酒场新秀', exp: 1000, color: '#D4A843' },     // 10次
      { level: 5, name: '品酒达人', exp: 3000, color: '#E6B84D' },     // 30次
      { level: 6, name: '酒界高手', exp: 5000, color: '#F0C060' },     // 50次
      { level: 7, name: '百杯传说', exp: 10000, color: '#FFD700' },    // 100次
      { level: 8, name: '酒神宗师', exp: 20000, color: '#FFA500' },    // 200次
      { level: 9, name: '千杯不醉', exp: 30000, color: '#FF8C00' },    // 300次
      { level: 10, name: '酒仙至尊', exp: 50000, color: '#FF6347' }    // 500次
    ]
  }
});
