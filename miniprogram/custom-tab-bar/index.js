Component({
  data: {
    selected: 0,
    list: [
      { pagePath: "/pages/index/index", text: "首页", icon: "⌂" },
      { pagePath: "/pages/leaderboard/leaderboard", text: "排行", icon: "▲" },
      { pagePath: "/pages/circle/circle", text: "酒友圈", icon: "◎" },
      { pagePath: "/pages/medals/medals", text: "勋章", icon: "✦" },
      { pagePath: "/pages/profile/profile", text: "我的", icon: "◉" }
    ]
  },
  methods: {
    switchTab(e) {
      const idx = e.currentTarget.dataset.index;
      const url = this.data.list[idx].pagePath;
      wx.switchTab({ url });
    }
  }
});
