Component({
  properties: {
    title: {
      type: String,
      value: '喝了么'
    }
  },

  data: {
    statusBarHeight: 20,
    navBarHeight: 44,
    capsuleTop: 0,
    capsuleHeight: 32
  },

  lifetimes: {
    attached() {
      this.calculateLayout();
    }
  },

  methods: {
    calculateLayout() {
      const systemInfo = wx.getSystemInfoSync();
      const menuButton = wx.getMenuButtonBoundingClientRect();

      const statusBarHeight = systemInfo.statusBarHeight;
      const capsuleTop = menuButton.top;
      const capsuleHeight = menuButton.height;

      // 导航栏高度 = 胶囊高度 + 上下间距
      const gap = capsuleTop - statusBarHeight;
      const navBarHeight = capsuleHeight + gap * 2;

      this.setData({
        statusBarHeight,
        navBarHeight,
        capsuleTop,
        capsuleHeight
      });

      // 通知父组件导航栏总高度
      const totalHeight = statusBarHeight + navBarHeight;
      this.triggerEvent('navheight', { height: totalHeight });
    }
  }
});
