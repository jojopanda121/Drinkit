const formatTime = date => {
  const y = date.getFullYear();
  const m = date.getMonth() + 1;
  const d = date.getDate();
  const h = date.getHours();
  const min = date.getMinutes();
  return `${y}-${pad(m)}-${pad(d)} ${pad(h)}:${pad(min)}`;
};
const pad = n => (n < 10 ? '0' + n : '' + n);

// 计算纯酒精摄入量(ml)
const calcAlcohol = (volumeMl, abvPercent) => {
  return Math.round(volumeMl * (abvPercent / 100) * 0.789 * 10) / 10;
};

// 获取本周一 00:00 时间戳
const getWeekStart = () => {
  const now = new Date();
  const day = now.getDay() || 7;
  now.setDate(now.getDate() - day + 1);
  now.setHours(0, 0, 0, 0);
  return now.getTime();
};

module.exports = { formatTime, calcAlcohol, getWeekStart };
