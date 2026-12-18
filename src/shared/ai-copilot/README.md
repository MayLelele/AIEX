# 跟单参数

## 业务职责
保存模拟跟单的仓位偏好。

## 数据流
aiExecPrefsStore 用 Zustand 持久化到 ai-futures-exec-prefs-v1。

## 交互关键点
跟单轨迹调整保证金和杠杆，点击模拟跟单才提交。

## 待办扩展
按交易员分别配置参数。
