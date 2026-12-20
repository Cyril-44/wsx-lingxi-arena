-- 无记录时沿用启动配置。保存空列表表示暂停接受所有游戏来源。
CREATE TABLE origin_policy (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  origins TEXT NOT NULL
);
