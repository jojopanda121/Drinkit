# 数据库权限配置说明

## 需要创建的集合及权限设置

### 1. Users（用户信息）
**权限设置**：
- 读权限：仅创建者可读
- 写权限：仅创建者可写

**字段**：
```json
{
  "_id": "用户openid",
  "nickName": "用户昵称",
  "avatarUrl": "头像URL",
  "exp": 0,
  "level": 1,
  "city": "",
  "createdAt": "创建时间",
  "updatedAt": "更新时间"
}
```

### 2. CheckIns（打卡记录）
**权限设置**：
- 读权限：所有用户可读
- 写权限：仅创建者可写

**字段**：
```json
{
  "_id": "自动生成",
  "userId": "用户openid",
  "drinkType": "酒类",
  "abv": 5,
  "volume": 330,
  "photoFileID": "照片云存储ID",
  "locationName": "地点名称",
  "barName": "酒吧名称",
  "latitude": 0,
  "longitude": 0,
  "createdAt": "创建时间"
}
```

**索引**：
- userId + createdAt（降序）

### 3. UserChallenges（用户挑战）
**权限设置**：
- 读权限：仅创建者可读
- 写权限：仅创建者可写

**字段**：
```json
{
  "_id": "自动生成",
  "userId": "用户openid",
  "medalId": "勋章ID",
  "medalName": "勋章名称",
  "threshold": 7,
  "currentStreak": 0,
  "startDate": "开始日期",
  "status": "active|completed|failed",
  "createdAt": "创建时间"
}
```

**索引**：
- userId + status + createdAt（降序）

## 如何设置权限

1. 登录微信小程序后台
2. 进入"云开发" -> "数据库"
3. 创建上述集合
4. 点击集合名称 -> "权限设置"
5. 选择对应的权限模式

## 开发工具中测试

在开发工具中，数据库权限可能不生效。如果遇到权限问题：
1. 确保已登录（调用了 login 云函数）
2. 检查 app.globalData.openid 是否有值
3. 在真机上测试
