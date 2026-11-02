# 二十项改进：业务边界、资源预算与可读性（2026-11-03）

本轮共 20 项：Web 7 项、共享原生客户端 7 项、后端 6 项。按当前数据与协议实现，不新增历史数据迁移、双格式读取或回退兼容分支。客户端本轮改动不包含工作区原有的 CI、后端检出脚本和历史批处理文档修改。

## Web：7 项

| 编号 | 已确认的问题 | 实施结果与源码 |
| --- | --- | --- |
| W1 | 请求被某个来源取消后，其余来源监听器和超时器仍等到请求最终完成才释放。 | `web/src/utils/requestScope.ts`：取消时立即清理监听器及 deadline；来源去重，清理幂等。普通完成仍由 close 清理。 |
| W2 | 重复提交相同的编辑值也递增草稿 revision，可能让已发送草稿无法正确清空。 | `web/src/services/composerDrafts.ts`：比较文本及回复身份和内容，无实际变化时保留 revision；真正的新编辑仍阻止旧发送完成回调清空。 |
| W3 | 服务器先返回冷却时，本地尚无账号预算条目，defer 会被忽略。 | `web/src/services/contactSearchBudget.ts`：统一预算条目创建，defer 也初始化账号；忽略无效时长，保留账号隔离和 100 条上限。 |
| W4 | 发现页写缓存先序列化/反序列化复制，再序列化估算大小，每次又重算所有页预算。 | `web/src/services/socialViewCache.ts`：单次序列化同时得到快照和大小，增量维护总量，删除/过期/失效统一扣减；读取仍隔离 UI 修改。 |
| W5 | Agent 历史终态会挤掉活跃请求，后续 delta 丢失已累计文本；完成后还保留全部 seq 集合。 | `web/src/services/agentStreamReducer.ts`：优先淘汰已完成请求，活动更新刷新 LRU，终态清空 seq 索引；仍保留终态结果供失败落盘重试。总量仍最多 200 个会话。 |
| W6 | 重复高度测量即使值不变也更新整条 Fenwick 路径，每次滚动还重新计算二进制查找起点。 | `web/src/utils/virtualLayout.ts`：同值更新直接返回，reset 时计算查找步长；定位和 overscan 规则不变。 |
| W7 | 联系人刷新用负的时间差命中 15 秒冷却，系统时钟回退后可能长期不发请求。 | `web/src/services/contactDirectorySync.ts`：只有正常的非负时间差才命中冷却，时钟回退后重新校验权威快照。 |

新增回归：`web/tests/optimization-pass-20.test.cjs`，加上已有请求、草稿、社交缓存、流、虚拟列表和目录生命周期测试。

## 原生桌面/CLI/Android：7 项

| 编号 | 已确认的问题 | 实施结果与源码 |
| --- | --- | --- |
| N1 | Throttle 使用线程安全 Map，但读取与预占不是原子操作；墙钟调整也影响冷却。 | `core/Throttle.kt`：同一锁完成判断与预占，使用单调时间；reset/clear 与预占共用锁，EnumMap 明确操作枚举边界。 |
| N2 | WeightedLoadCache 只限制权重，不限制数量，零权重或小对象可积累大量条目。 | `core/WeightedLoadCache.kt`：增加 256 条默认 LRU 数量上限，与字节预算共同约束；共享加载和取消所有权不变。 |
| N3 | 社交页命中不刷新访问次序，常用页仍按写入次序淘汰；过期页仍占预算，每次写入重算总量。 | `core/SocialLocalCache.kt`：命中更新 LRU，过期即移除，统一增量字符计数；读取不会延长 20 秒租约，账号代次与失效检查不变。 |
| N4 | 同一草稿版本重复 flush 仍进行原子替换和 fsync。 | `core/SocialLocalCache.kt`：在现有磁盘锁和所有权校验后，内容相同时不重写；不同版本、不同内容仍提交到磁盘。 |
| N5 | 空历史读取仍解析账号目录；空别名查询仍打开 journal 并加载索引。 | `core/HistoryMessageCodec.kt`、`core/MessageIdAliases.kt`：空输入直接返回，不访问目录、journal 或提交队列。 |
| N6 | ConflatedStreamUpdates.clear 只清空 pending，消费者已取出的批次仍能继续投递。 | `core/ConflatedStreamUpdates.kt`：清空时递增代次，逐项派发前检查批次代次；已开始执行的 apply 仍由调用方 scope 的取消负责，clear 不承诺撤销已执行的业务操作。 |
| N7 | 轻遇消息合并用 distinctBy 保留旧 seq 的首次副本，权威更新无法替换旧内容；拉黑响应也应无条件丢弃消息正文。 | `presentation/viewmodel/EncounterRoomState.kt`：同房间按 seq 保留最新响应；无房间身份不继承旧行，BLOCKED 清空。Web 同步提取 `utils/encounterMessages.ts` 并由 useEncounter 调用，保证相同业务语义。 |

新增回归：`src/commonTest/kotlin/core/OptimizationPass20Test.kt`。共享源码改动由桌面编译和 Android Kotlin 编译分别检查；CLI 对应共享历史代码由独立模块测试检查。

## 后端：6 项

完整实现、路径及验证见相邻后端 [后端六项改进](../../../chat-room/docs/development/OPTIMIZATION-PASS-20.md)。编号 B1–B6 分别为登录失败计数、IP 计数与封禁、验证码失败计数、用户查询缓存失效、持久消息时间戳核验、好友请求发布与 TTL。加上 W1–W7、N1–N7，总计 20 项。

## 双向评估

- W1、W6 使用浏览器事件与 DOM 高度索引，原生没有相同运行时；原生通过协程 scope 管理生命周期。
- W2 的原生草稿已比较提交版本，本轮 N4 另解决原生重复落盘；不引入 Web 的磁盘行为。
- W3 为 Web 账号本地 UI 预算，原生不维护同一预算表，权威搜索限额仍由后端执行。
- W4/N3 对齐 LRU、短 TTL、过期释放、账号隔离与容量预算，实现分别适配 JSON 与 Kotlin 数据模型。
- W5/N6 都保留累计文本、终态、清空边界。Web 消费 delta，需要 seq 集合；原生消费累计快照，不复制一套 seq 集合。
- W7 的原生联系人生命周期不使用这份 Web 的 checkedAt 冷却状态，不需要同步同一分支。
- N1 解决原生并发线程预占，浏览器单线程节流没有这类读写竞态；N2 的加权加载缓存是原生图片运行时特有实现。
- N5 的原生 journal 与 Web IndexedDB 分离，Web 不读取该目录或别名文件。N7 已同步两端并各有回归。
- 六项后端内部状态改动不改变 REST、Protobuf 或 ACK/客户端落盘时点，无需客户端协议改动。

## 实际验证

- Web：`npm run build` 通过，包含 vue-tsc、客户端构建及 4 路由 SSR；生成资源没有额外 Git 漂移。
- Web：全部 175 项测试通过。首次默认并行执行出现 Node runner 的 `Unable to deserialize cloned data`；消息契约单独运行 8 项通过，全套用 `node --experimental-vm-modules --test --test-concurrency=1 --test-reporter=tap tests/*.test.cjs` 运行 175 项通过。
- Desktop：`scripts/gradle-windows.ps1 :test :cli:test :cli:verifyHeadlessRuntime` 通过，JVM 172 项、CLI 28 项均实际执行，无跳过。首次使用未限定的 test 任务把根测试过滤器也传给 CLI，已改为显式 `:test` 后验证。
- Android：`scripts/gradle-windows.ps1 :androidApp:compileDebugKotlin :androidApp:testDebugUnitTest -x :androidApp:buildQuicNative` 通过，10 项模块单测实际执行。未构建 JNI、未生成 APK、未真机运行；共享业务回归位于 JVM 的 commonTest，本次 Android 单测没有重复执行它们。
- `scripts/check-test-results.py` 确认上述 JVM/CLI/Android 报告均不是空测试；`scripts/check-protocol-copies.py` 确认双 proto 四处副本一致。
- `scripts/gradle-windows.ps1 :detekt` 通过。检查中发现 Session 方法数与 saveDraft 复杂度达到阈值，已提取 `SocialDirectoryPages` 管理页预算，并提取 `writeChanged` 管理重复写入判断；未压制规则或提高阈值，提取后各端编译和测试重新通过。
- 未连接线上账号、消息或付费模型；未执行真实 Redis/Mongo/MySQL 故障注入或跨端在线收发。
