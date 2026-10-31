# 原生图片响应读取（2026-10-31）

## 问题与调整

AndroidImageLoader 和 DesktopImageLoader 的网络分支原先直接调用 InputStream.readBytes()，在图片解码之前即可无上限累积编码数据，读取期间也没有协程取消检查。

两端现在复用 `core/ImageResponseBytes.kt`，以固定大小缓冲分块读取。编码响应上限为 32 MiB：声明的 Content-Length 超限时提前失败；缺失或低报长度时按实际读取量检查，最多向传入流多读取一个探测字节便拒绝。失败不会把截断响应提交到磁盘缓存。现有加载器继续显示原有失败回退。

这是新增的图片加载边界：超过 32 MiB 的编码图片不再加载。它不限制解码后的像素内存，也不代表整个加载过程只有 32 MiB 峰值内存；动态字节缓冲、结果副本及解码仍有额外开销。没有据此宣称实测内存或耗时降幅。

每次读取前后检查协程取消，随后由已有 use/finally 关闭输入流和 HTTP 连接。阻塞中的单次网络读取仍受既有超时约束，不能保证立即打断。WeightedLoadCache 继续共享同键下载，取消一个等待者不会取消其他等待者；本轮没有改变缓存所有权和去重规则。

## 跨端与验证范围

Web 的 ChatWindow、SidebarUsers 等组件使用浏览器 img URL 加载，不会通过 JVM 的 readBytes()，本次读取器不适用；不为对齐原生上限额外增加浏览器整图 fetch。CLI 不编译或运行 GUI 图片加载器。协议、上传限制、接口均未修改。

新增测试覆盖精确上限、空响应、低报或未知长度、超限头部拒绝和读取期间取消。Android 完整 Debug APK 构建及单测、JVM 回归、Detekt、Android Lint 用于验证接入；不启动真实账号或线上图片请求，设备回归另行执行。

实际执行 `:test :detekt :androidApp:assembleDebug :androidApp:testDebugUnitTest :androidApp:lintDebug` 通过：JVM 165 项测试、Android Debug 10 项测试全部通过且无跳过，Detekt 零问题。Android Lint 零错误，仍有既有的 82 条调试预览依赖引出的 Material 提示。APK 使用已有预构建 JNI，未重编译原生库；Web/CLI 未运行本轮回归（未改其运行时代码），未做设备验证。
