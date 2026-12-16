# Web SEO 与部署验证

全部 176 份参考资料的适用性、证据及后续任务见 [SEO Guide 全量对照](SEO-GUIDE-FULL-AUDIT-2026-10-29.md)；它同时覆盖普通搜索、内容、移动体验、多语言与运营，不能只用 ARD 校验代表 SEO。

SEO 配置由 `web/site.routes.json` 管理；`src/services/pageSeo.ts` 更新客户端路由和语言切换后的元信息，`scripts/build-route-heads.cjs` 为每个已知路由生成独立初始 HTML。标题与描述在三份 locale 文件的 `seo.*` 中维护。

## 页面范围

- `/`、`/features`、`/faq` 可以索引，站点地图仅包含这三个规范 URL。
- `/embed-demo.html` 和 `/docs/api/index.html` 是开发演示/简略入口说明，初始 HTML 保持 `noindex,follow`；它们不进入 sitemap，robots.txt 也不再让爬虫抓取这两个地址。
- `/app`、`/verify`、`/reset`、`/admin`、`/copilot` 初始 HTML 和运行时均为 `noindex,follow`，不进入 sitemap。robots.txt 现在阻止抓取这些纯功能入口，`noindex` 只作为外链直达时的兜底；访问控制仍由认证与后端权限负责。
- `/compare` 暂时 noindex。现有对竞品和加密能力的描述需要单独核实，不将未核实内容作为搜索入口；robots.txt 同样阻止抓取，将来若核实后改为可索引，必须同时删除这条 Disallow。
- Nginx 对未知地址返回真实 404，前端也有本地导航的不存在页。私有入口不包含首页结构化数据；删除了未实现的 SearchAction 和 iOS 支持声明。
- 不再使用构建时间作为 sitemap lastmod；没有可靠内容修订日期时省略。canonical 不含查询参数或 fragment，OG URL 与 canonical 一致。
- 目前语言选择仍使用同一 URL 的浏览器/本地偏好，没有独立语言 URL，因此不伪造 hreflang。发布静态内容固定中文，用户进入后仍可按现有逻辑切换语言。

## 构建与验证

### PWA 导航与首帧

首页 SSR 上线后，旧 PWA 默认 `navigateFallback: 'index.html'` 会让已安装 Worker 的 `/app` 导航先拿到首页正文，再由 Vue 路由替换，产生首页闪现。此前首屏测试设置了 bypassServiceWorker，未覆盖该场景。

`vite.config.ts` 现在禁用统一首页回退，HTML 不进入 Vite 阶段预缓存（HTML 还会被后续 SSR 脚本改写）。`/`、`/features`、`/faq` 和 `/app` 的无查询参数导航按实际请求 URL 使用 NetworkFirst：正常在线读取服务器当前 HTML，网络失败或超过两秒后可用该 URL 已缓存的静态页面。页面缓存只含构建期无账号数据的 HTML，最多16项、7天；不缓存带查询参数的验证码地址，也不把 API 响应放入此页面缓存。未访问过的页面不保证离线可打开，未知路由不会被首页掩盖。

显式配置 skipWaiting/clientsClaim，使更新后的 Worker 能接管旧的导航规则。部署必须同时发布新 `sw.js` 与对应 Workbox 文件，并保留 `sw.js` 不长期缓存的网关配置；客户端仍须先成功下载并激活新版 Worker。不要以清除全部站点数据解决这一问题，避免误删本地会话和消息。

回归：构建后运行 `node tests/pwa-navigation-browser.cjs <browser>`，使用真实 Service Worker，并在应用 JavaScript 禁用时检查 `/app` 的原始 HTML，覆盖旧首页回退升级、在线新版本、离线同路由、404、API及查询参数隔离。普通首屏和SEO回归分别继续运行 `app-ssr-browser.cjs`、`seo-browser.cjs`。

这属于 Web PWA 静态文档缓存修复；桌面/CLI/Android 没有该 Service Worker 链路，无需同步原生代码，认证握手与聊天消息协议不变。

在 `CharRoom/web` 执行：

```text
npm run build
npm run build:seo
node --test tests/seo.test.cjs
node tests/seo-browser.cjs <Chrome-or-Chromium-executable>
```

`build` 生成每个路由的 head；面向生产的完整 SEO 构建使用 `build:seo`，需预先设置 `CHROME_BIN` 为已安装的 Chrome/Chromium 可执行文件。CI 可使用预装浏览器，本脚本不会下载浏览器。预渲染只访问本机 dist，只渲染可索引公开页，固定中文、亮色，不带真实账号，不请求外部 API。任何页面失败都会使命令失败并释放浏览器和本地服务器，不再悄悄发布不完整产物。

构建期 SSR 输出直接写入 `dist/index.html`、`dist/features/index.html`、`dist/faq/index.html` 和 `dist/app/index.html`；`/app` 只渲染无账号数据的真实认证入口，仍为 noindex，不进入 sitemap。其他私有路由保持无账号数据的入口 shell。原有脚本误把首页写到 `dist/index.html/index.html` 的路径错误已修复。生成产物不手改、不提交。

部署 `build:seo` 产生的整个 dist。独立 Web 容器使用本仓库 `web/nginx.conf`；聚合部署实际使用后端 `chat-room/docker/nginx/nginx.conf.template`，两处都必须保持已知路由静态文件优先、未知 URL 404，不能把所有地址都返回首页。canonical 与 sitemap 的正式域名来自同一配置；更换域名时修改配置及 index.html 默认分享图片/站点数据，部署前检查结果，不再通过单独 SITE_BASE_URL 覆盖造成域名不一致。

Google Search Console / 百度站长平台的站点验证、sitemap 提交、实际抓取和收录需通过站点所有者账号在部署后完成。本次不代替账号操作，也不承诺搜索排名。发布后确认首页、FAQ、功能页 HTTP 200，未知页 404，私有页 noindex；检查公开 HTML 正文无需 JavaScript 即可读取。

参考：[Google JavaScript SEO](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics)、[sitemap 与 lastmod](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap)、[noindex](https://developers.google.com/search/docs/crawling-indexing/block-indexing)。

## ARD 资源发现清单

`scripts/resource-catalog.cjs` 从同一索引路由配置与中文元信息生成清单，`generate-static-site-files.cjs` 在构建时写出三个内容相同的 JSON：

- `/.well-known/ard.json`：现行 ARD 规范入口。
- `/.well-known/ai-catalog.json`：兼容旧版消费者。
- `/ai-catalog.json`：兼容直接请求根路径的扫描器。

HTML head 提供 `rel="ard"` 和旧版 `rel="ai-catalog"` 链接。robots.txt 只保留标准指令，不使用会触发 Lighthouse Unknown directive 的 Agentmap；ARD 仍通过 HTML 链接及 well-known URI 发现。目录只列出首页、功能和 FAQ 的公开文档，类型为真实的 `text/html`，不将登录入口或内部聊天 Agent 冒充公开 MCP/A2A 服务，也不声明未经验证的信任签名。

兼容旧版 Lighthouse：根部保留 `specVersion: "1.0"`。现行 ARD 的 ArdManifest 只要求 entries 并允许额外字段，但旧版 AI Catalog schema 还要求 specVersion 为字符串 1.0；只通过现行官方校验不能证明旧版 Lighthouse 通过。三个地址使用同一份兼容格式，并已用两份官方 JSON Schema 逐一验证。新增回归锁定根部版本字段；本轮 139 项测试串行通过、生产构建和 SEO HTTP 回归通过。text/html 的低级别类型提示仍保留真实语义，旧版检测器可能因此轻微扣分，不能承诺部署后 SEO 一定是 100。参见 [旧版 AI Catalog Schema](https://github.com/ards-project/ard-spec/blob/main/spec/schemas/ai-catalog.schema.json) 与 [Lighthouse 的 ARD 兼容问题](https://github.com/GoogleChrome/lighthouse/issues/17251)。

两份 Nginx 配置都为清单提供独立 JSON 路由，绕过首页和 Markdown 回退；文件缺失返回 JSON 404。部署必须包含 dist 的隐藏目录 `.well-known`，不能只复制 `dist/*`。当前 Docker COPY 和共享卷 `cp -a .../.` 会保留该目录。发布时同时更新前端镜像和生产网关配置；仅推送代码不会改变在线响应。如 CDN 缓存了旧的 HTML 回退，需要刷新这三个精确 URL，再检查状态码、Content-Type 与 JSON 正文。

2026-10-29 实测修复前线上三个清单 URL 均为 `200 text/html`，返回首页 doctype；本地修复后生产构建和 HTTP 浏览器测试确认三个地址均为 `application/json`，包括请求 Accept 为 text/markdown 的场景。官方 ARD conformance CLI 使用其 JSON Schema 校验 ArdManifest 与三个 ArdEntry 均通过，无错误；三条提示是 text/html 不在该工具内置的 Agent 类型列表中，不是 schema 失败。现行规范允许按真实 IANA 媒体类型描述资源，见 [ARD §3.3、§4、§5.1](https://agenticresourcediscovery.org/spec/)。

138 项隔离测试串行运行通过；默认并发运行曾遇到 Node 测试运行器 IPC 反序列化错误，串行全量复跑通过。生产构建与 SEO 浏览器回归通过。本机没有 Nginx/Docker，未执行真实 Nginx 联调；HTTP 回归使用 dist 静态服务器，Nginx 分流另有配置断言。跨端评估：只新增 Web 静态发现资源与路由，不改变聊天运行时和协议，桌面/CLI/Android 无对应修改。

跨端评估：本轮只改变 Web 搜索、链接分享和部署输出，原生桌面、CLI、Android 不被网页搜索抓取，无需移植 SEO 元信息；聊天、ACK、本地缓存和接口协议未变更。

## H1 标题的描述性（2026-10-29，必应站长提示）

必应站长工具的 SEO 报告把 `/` 与 `/app` 标为“页面缺少精确且具描述性的 H1”。实测线上两页的静态 HTML 各有一个 H1，问题不在标签缺失，而是 H1 只包含情绪化标语（“聊点小事，也聊点新鲜事。” / “从一句「在吗」开始。”），没有说明页面主题。

现在 `Home.vue` 与 `LoginRegister.vue` 的 H1 包含两段可见文本：品牌＋品类说明（`product.eyebrow` / `product.loginEyebrow`）在前，主标语（`product.headline` / `product.loginTitle`）在后；样式移到 `.home-headline` / `.login-headline`，字号、间距、换行与改动前一致，桌面与移动端视觉不变。文案在三份 locale 中同步说明“网页聊天 / 跨平台即时通讯”和“登录与注册”。没有加入视觉隐藏文本或堆砌关键词，也不会为爬虫单独输出另一份内容。

`/app` 仍是 `noindex,follow`，H1 修复只解决扫描报告的可读性，不代表把登录页作为搜索入口；登录后的聊天界面由 `SidebarUsers.vue` 的问候 H1 承担，同样全页只有一个 H1。`tests/seo.test.cjs` 新增静态断言，锁定两个 H1 同时引用标语与说明文案，并检查三语说明都包含产品名。验证：`npm test`、`npm run build` 均通过；改动前后用同一份 Headless Chromium 比较核心元素几何与计算样式，首页与 `/app` 的标语、段落、按钮坐标和字号一致。带 `CHROME_BIN` 的 `npm run prerender` 与 `tests/seo-browser.cjs` / `tests/app-ssr-browser.cjs` 在本机当前 Node 26 环境因 puppeteer 依赖的 yargs 以 CJS 被当作 ESM 加载而无法启动，与本次改动无关，部署前需在 CI 支持的环境重跑。

参考：[Bing 站长工具推荐项](https://www4.bing.com/webmasters/help/recommendations-55a30304)。

## 必应：内容不足与重复标题/描述（2026-10-29）

必应站长工具同时报告了三条：内容不足的页面过多、标题重复的页面过多、描述重复的页面过多。逐项核对产物与线上响应后，来源按影响排序如下。

1. **同一站点两个主机名**：`https://chatlite.xin/...` 与 `https://www.chatlite.xin/...` 都返回 200 与同一份 HTML。canonical 指向 www，但抓取报告按 URL 统计，于是每个页面在两套主机名下各出现一次，标题与描述完全相同。现在 nginx 的 80 和 443 两个 server 对 `$host = chatlite.xin` 返回 301 到 www；`api.chatlite.xin` 不受影响，sitemap 与 canonical 仍只用 www。
2. **查询参数变体**：站点没有参数化内容页，但 `?utm_*` 一类链接仍会生成标题/描述相同的新 URL。robots.txt 增加 `Disallow: /*?`。
3. **薄页面进入抓取集**：`/app`、`/verify`、`/reset`、`/admin`、`/copilot`、`/compare`、`/docs/api/`、`/embed-demo.html` 与百度验证文件的正文只有 15–400 字符，即使带 noindex 仍会被扫描并计入“内容不足”。robots.txt 现在阻止这些地址，`noindex` 保留作为外链直达的兜底。
4. **可索引页本身偏薄**：`/features` 原来只有 4 张卡约 400 字符。新增两张功能卡（附件与文件、可靠投递与历史恢复）和三条 FAQ（附件额度、断线与重试、浏览器要求），三语同步；内容取自后端与文档里的真实限制：每日 100 张图片/20MiB、服务端 ACK、重连补拉、最近 7 天历史、WebTransport 要求。

`/` 与 `/app` 按“只改元数据、不改视觉”的要求处理：两页的 title 与 description 重写并明确区分——`/` 讲产品、平台与传输/历史能力，`/app` 讲在浏览器里用邮箱或用户 ID 登录/注册，并说明同步与 7 天历史；`og:title`、`og:description` 与 twitter 卡片随构建同步，H1 仍保留品牌＋品类说明。没有给这两页新增可见正文：Bing 的“内容不足”按正文统计，元数据只能消除“两页像同一页面”，不能把正文补厚。`/app` 本身是 `noindex` 且已被 robots 阻止，`/` 的正文量仍按现有设计；若报告继续指向首页，需要产品侧同意在首屏加入可见说明段落，再用 `build:seo` 重新抓取。
5. **历史 404**：旧版 SPA 曾把未知 URL 回退首页，必应可能仍保留这些 URL。现在它们返回真实 404，属于随抓取自然清理的部分，不会再新增同类页面。

守卫：`scripts/build-route-heads.cjs` 生成时校验所有路由（含 404）的 title 与 description 唯一，重复即构建失败；`tests/seo.test.cjs` 同时检查路由 head 与两个独立 HTML、robots 规则、features/FAQ 文案量下限，以及 `/` 与 `/app` 元数据的意图区分（标题不同、描述不同且各自够长）。

未做：没有伪造发布日期、评分或关键词密度；没有把私有入口重新放进 sitemap；没有为爬虫单独输出一份内容。`k8s/nginx.yaml` 仍是简化的 `try_files ... /index.html` 示例，不是生产配置，若采用需套用同一套已知路由与 404 规则。

部署后：重新构建前端镜像（`frontend.Dockerfile` 打包 `npm run build` 的 dist）并发布 nginx 模板；用必应 URL 检查确认 `chatlite.xin` 返回 301、私有页被 robots 阻止、sitemap 仅三条，再观察报告随重抓下降。域名跳转依赖 Cloudflare 把原始 Host 传到源站；若 CF 层已配置同等重定向，两边规则一致即可。

## 首页与 /app 首屏（2026-10-29）

优先保证首页 `/` 在 JavaScript 到达前即可完整呈现。`vite build` 生成客户端 SSR manifest，`scripts/render-ssr.mjs` 收集实际渲染组件的 CSS 并内联进对应 HTML，避免只有正文却缺少懒加载路由样式的首帧。首页首屏对话示例不在 hydration 后重播入场动画；聊天设置与社交样式移到 `/app` 按需加载。首页不读取登录凭证、不校验登录、不请求业务 API，也不预加载聊天运行时。

`/app` 使用同一 `WebApp.vue` / `LoginRegister.vue` 组件渲染与 hydration。验证期间保留品牌、欢迎区与面板；真实空白登录表单以 `visibility:hidden` 保留尺寸并设置 `inert`，完成后原位显示表单或进入聊天，避免猜测骨架高度造成位移。移动端宽度在挂载后读取，SSR 不访问 window；Windows 动态导入 SSR 入口使用 file URL。构建不连接服务器、不保存上次聊天 DOM，不在 HTML 中写入凭证、联系人或消息。已登录用户的聊天内容仍由客户端恢复会话后加载，本项不是私有聊天内容的服务端渲染。

在 `web` 执行（浏览器路径为本机已安装的 Chromium/Edge）：

```text
npm run build
npm test
node tests/app-ssr-browser.cjs <浏览器路径>
node tests/seo-browser.cjs <浏览器路径>
node tests/browser-smoke.cjs <浏览器路径> --startup-only
```

首屏测试暂缓所有 JavaScript，验证桌面 1180px、移动端 390px 的真实首帧样式，然后放行脚本验证 DOM 复用、布局宽度、首页无认证/聊天加载及首页到 `/app` 导航。可选 `CLIENT_SCREENSHOT_DIR` 保存截图。SEO 测试覆盖无 JavaScript 正文、canonical/noindex、404、语言恢复与导航。聊天启动回归使用两份虚构账号、mock REST/WebTransport 与真实 Worker/IndexedDB；`--startup-only` 仅验证会话启动、双向收发和 ACK，不包含完整历史滚动回归。旧测试夹具同步了当前的目录快照、网关发现、length-v1 帧与虚拟列表可交互行。

本次生产构建（含类型检查）、128 项隔离测试、首屏浏览器回归、SEO 浏览器回归和双账号启动回归通过。完整 `browser-smoke.cjs` 在“jump to latest”滚动位置检查超时；该项未修复，不计为完整聊天回归通过。没有连接真实后端或部署，未测线上网络条件下的 LCP 分数。

跨端评估：已检查原生 `App.kt`、`component/LoginRegisterApp.kt` 与 `presentation/viewmodel/AuthViewModel.kt` 的登录入口。本次改变的是 Web 静态 HTML、CSS 装载与 hydration；桌面/CLI/Android 没有对应 SSR 链路，不适用，未修改其登录契约或执行原生构建。

## 本次验证（2026-10-28）

Web 前置检查通过；120 项隔离测试全部通过（含新增 4 项 SEO 测试）；类型检查、生产构建和三个公开页预渲染通过。Edge 无头浏览器验证了禁用 JavaScript 后的公开正文、所有入口初始 canonical/noindex、404、单页导航、语言切换、结构化数据增删和尾斜杠路径。构建首次遇到协议生成文件的临时文件访问错误，重跑完整构建通过，未修改协议生成逻辑。

本机没有 Nginx/Docker，未执行 `nginx -t` 或真实 Nginx HTTP 验证；404 状态测试使用本地静态测试服务器。未部署、未提交搜索引擎站长平台，实际收录与线上响应需部署后检查。原生客户端和后端本轮无改动，未重复执行其构建。


## 必应图标与首页摘要（2026-11-03）

本次线上检查首页、favicon.ico、32px PNG 和 icons 下的 48px PNG 均为 HTTP 200，图标响应为真实图片，无法据此断定占位图源于资源缺失。线上 HTML 已是中文，但用户提供的必应结果仍为旧英文；旧索引或渲染语言可能参与，不能在没有 Bing 抓取记录时断言唯一原因。

源 HTML 移除末尾没有 type/sizes 的构建哈希 SVG 图标声明，保留类型明确的 ICO/PNG。生成脚本新增根路径 favicon-48x48.png，ICO 包含 16、32、48px；48px 图标随每次构建从同一品牌 SVG 生成。og-image 是链接分享大图，不能代替搜索结果中的 favicon。

首页标题与摘要突出 AI 查找/整理聊天和今日一问社交，三种语言与首页可见 lead 同步；初始 HTML、OG、Twitter 与 ARD 资源清单继续使用同一首页文案。未改变同 URL 的语言切换策略，不把这次改动称为多语言索引方案。

验证：图标回归先复现旧声明失败；修复后 16 项 SEO/ARD 定向测试、生产构建（含类型检查和 SSR）、本地浏览器 SEO 检查通过。浏览器覆盖无 JavaScript 正文、canonical/noindex、404 和语言更新，不代表必应已重新收录。桌面、CLI、Android 没有网站搜索元信息链路，无需同步。

发布时部署整个 Web 构建产物（包含隐藏的 .well-known 目录），不要手改后端 docker/nginx/html 中的历史打包副本。发布后核对首页与图标响应，再通过 Bing Webmaster Tools 检查抓取并提交首页更新。搜索引擎可能重写标题和摘要，重新提交不保证立即更换缓存图标。本站此次没有执行部署或站长账号操作。
