/**
 * 喝了么 - 数据库索引建议
 * 在微信云开发控制台 -> 数据库 -> 索引管理 中创建以下索引
 *
 * ============ Collections & Indexes ============
 *
 * 1. Users
 *    - openid (唯一索引)
 *    - city + level (组合索引, 用于城市排行)
 *
 * 2. CheckIns
 *    - userId + createdAt (组合索引, 降序, 用于用户打卡历史)
 *    - createdAt (单字段索引, 降序, 用于周排行统计)
 *    - userId + drinkType (组合索引, 用于品类勋章统计)
 *    - location (地理位置索引, 2dsphere, 用于附近打卡)
 *
 * 3. Circles
 *    - creatorId (单字段索引)
 *    - members (多值索引, 用于查询用户所在圈子)
 *
 * 4. UserMedals
 *    - userId (单字段索引)
 *    - userId + medalName (组合唯一索引, 防止重复发放)
 *
 * 5. UserChallenges
 *    - userId + type + status (组合索引, 用于查询活跃挑战)
 *
 * 6. Cheers
 *    - checkInId (单字段索引, 用于统计敬一杯数)
 *    - toUserId (单字段索引, 用于社交勋章统计)
 *    - checkInId + fromUserId (组合唯一索引, 防止重复)
 *
 * 7. Comments
 *    - checkInId + createdAt (组合索引, 降序)
 *
 * 8. WeeklyRanking
 *    - weekId (唯一索引)
 *
 * ============ 安全规则建议 ============
 * 所有集合设置为: 仅创建者可读写 + 云函数可读写
 * 前端不直接操作数据库, 所有写操作通过云函数完成
 */
