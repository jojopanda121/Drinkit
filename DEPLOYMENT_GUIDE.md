# 部署指南

## 1. 配置云环境 ID

在微信开发者工具中：

1. 打开云开发控制台
2. 复制你的云环境 ID（格式类似：`cloud1-xxx`）
3. 修改 `/miniprogram/app.js` 第 10 行：
   ```javascript
   env: 'cloud1-xxx', // 替换为你的云环境ID
   ```

## 2. 部署云函数

需要部署以下云函数：

### 必需的云函数：
- **login**: 获取用户 openid
- **checkIn**: 处理打卡逻辑

### 可选的云函数（暂未使用）：
- getRanking
- medalCheck
- weeklySettle
- recognizeDrink
- circle

### 部署步骤：

1. 在微信开发者工具中，右键点击 `cloudfunctions/login` 文件夹
2. 选择"上传并部署：云端安装依赖"
3. 等待部署完成
4. 重复以上步骤部署 `checkIn` 云函数

## 3. 创建数据库集合

在云开发控制台 → 数据库中创建以下集合：

### Users 集合
存储用户信息
```json
{
  "_id": "用户openid",
  "nickName": "用户昵称",
  "avatarUrl": "头像URL",
  "exp": 0,
  "level": 1,
  "createdAt": "创建时间",
  "updatedAt": "更新时间"
}
```

### CheckIns 集合
存储打卡记录
```json
{
  "_id": "自动生成",
  "userId": "用户openid",
  "drinkType": "酒类类型",
  "imageUrl": "照片URL",
  "location": "位置信息",
  "createdAt": "打卡时间"
}
```

### UserChallenges 集合
存储用户挑战（连续打卡勋章）
```json
{
  "_id": "自动生成",
  "userId": "用户openid",
  "medalId": "勋章ID",
  "medalName": "勋章名称",
  "threshold": 7,
  "currentStreak": 0,
  "startDate": "开始日期",
  "status": "active",
  "createdAt": "创建时间"
}
```

## 4. 配置数据库权限

参考 `DATABASE_PERMISSIONS.md` 文件配置每个集合的权限。

## 5. 测试授权流程

1. 在微信开发者工具中点击"清除缓存" → "清除全部缓存"
2. 重新编译项目
3. 打开首页，应该会弹出授权提示
4. 点击"授权"按钮
5. 选择头像和昵称
6. 授权成功后应该能看到用户信息

## 6. 常见问题

### 问题1：授权失败，提示"登录失败"
- 检查云环境 ID 是否正确配置
- 检查 login 云函数是否已部署
- 在云开发控制台查看云函数日志

### 问题2：授权成功但数据不显示
- 检查数据库集合是否已创建
- 检查数据库权限是否正确配置
- 在控制台查看是否有错误信息

### 问题3：开发工具中相机打开文件选择器
- 这是正常现象，开发工具无法模拟真实相机
- 在真机上测试时会正常打开相机

## 7. 真机测试

1. 点击微信开发者工具右上角"预览"
2. 用微信扫描二维码
3. 在真机上测试完整流程：
   - 授权
   - 拍照打卡
   - 查看勋章
   - 查看个人资料

## 8. 下一步

完成部署后，可以：
- 测试打卡功能
- 开启连续打卡挑战
- 查看勋章墙
- 测试分享功能
