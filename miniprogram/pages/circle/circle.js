const app = getApp()
const db = wx.cloud.database()
const _ = db.command

Page({
  data: {
    safeTop: 0,
    circles: [],
    currentCircle: null,
    feed: [],
    commentText: '',
    activeCheckinId: ''
  },

  onLoad() {
    this.calculateSafeArea();
    this.loadCircles();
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
      this.getTabBar().setData({ selected: 2 });
    }
    if (this.data.currentCircle) this.loadCircleFeed(this.data.currentCircle._id);
  },

  async loadCircles() {
    const { result } = await wx.cloud.callFunction({ name: 'circle', data: { action: 'list' } })
    this.setData({ circles: result.data || [] })
  },

  createCircle() {
    wx.showModal({
      title: '创建圈子', editable: true, placeholderText: '输入圈子名称',
      success: async (res) => {
        if (!res.confirm || !res.content) return
        await wx.cloud.callFunction({ name: 'circle', data: { action: 'create', name: res.content } })
        wx.showToast({ title: '创建成功' })
        this.loadCircles()
      }
    })
  },

  joinCircle() {
    wx.showModal({
      title: '加入圈子', editable: true, placeholderText: '输入圈子ID',
      success: async (res) => {
        if (!res.confirm || !res.content) return
        await wx.cloud.callFunction({ name: 'circle', data: { action: 'join', circleId: res.content } })
        wx.showToast({ title: '加入成功' })
        this.loadCircles()
      }
    })
  },

  async enterCircle(e) {
    const id = e.currentTarget.dataset.id
    const circle = this.data.circles.find(c => c._id === id)
    this.setData({ currentCircle: circle })
    this.loadCircleFeed(id)
  },

  backToList() { this.setData({ currentCircle: null, feed: [] }) },

  async loadCircleFeed(circleId) {
    const { result } = await wx.cloud.callFunction({ name: 'circle', data: { action: 'feed', circleId } })
    const feed = (result.data || []).map(item => ({
      ...item,
      timeStr: this.formatTime(item.createTime),
      showAllComments: false,
      comments: item.comments || []
    }))
    this.setData({ feed })
  },

  async handleCheers(e) {
    const checkinId = e.currentTarget.dataset.id
    await wx.cloud.callFunction({ name: 'circle', data: { action: 'cheers', checkinId } })
    this.loadCircleFeed(this.data.currentCircle._id)
  },

  onCommentInput(e) { this.setData({ commentText: e.detail.value }) },

  async handleComment() {
    const { commentText, feed } = this.data
    if (!commentText.trim()) return
    const checkinId = feed.length > 0 ? feed[0]._id : ''
    if (!checkinId) return
    await wx.cloud.callFunction({
      name: 'circle', data: { action: 'comment', checkinId, content: commentText }
    })
    this.setData({ commentText: '' })
    this.loadCircleFeed(this.data.currentCircle._id)
  },

  expandComments(e) {
    const idx = e.currentTarget.dataset.idx
    this.setData({ [`feed[${idx}].showAllComments`]: true })
  },

  formatTime(ts) {
    if (!ts) return ''
    const d = new Date(ts)
    const mm = d.getMonth() + 1, dd = d.getDate()
    const hh = String(d.getHours()).padStart(2, '0')
    const mi = String(d.getMinutes()).padStart(2, '0')
    return `${mm}/${dd} ${hh}:${mi}`
  }
})
