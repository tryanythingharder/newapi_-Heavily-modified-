<div align="center">

# New API — 二开版（图像工场集成）

**基于 [QuantumNous/new-api](https://github.com/QuantumNous/new-api) 深度定制的 AI 网关，内置「图像工场」AI 绘图板块**

</div>

---

## 这是什么

本仓库是 new-api 的**二次开发版本**，在上游完整能力（多模型网关、令牌计费、渠道管理、用户系统等）之上，新增了一个开箱即用的 **AI 绘图板块「图像工场」**：

- 用户从顶部导航或控制台侧边栏进入「图像工场」，在一个内嵌的专业绘图界面里生图
- **免配置**：绘图应用自动使用本站接口地址（`ServerAddress + /v1`），由后端统一下发预置配置
- **免粘贴密钥**：界面内直接下拉选择自己名下的 API 令牌（显示所属分组），选中即自动填入
- **模型跟着分组走**：选定令牌后自动拉取该分组可用模型列表（尽力过滤出支持生图的模型），下拉选择即可
- **首次引导**：第一次进入弹出两步引导（选令牌 → 选模型），可跳过稍后在设置里完成
- 管理员可在「系统设置 → 维护 → 顶部导航」中开闭该板块，并控制是否强制登录

## 架构一览

```
┌────────────────────────── new-api (本仓库, main 分支) ──────────────────────────┐
│  Go 后端                                 React 前端                             │
│  ├─ /pgp/** → 反代绘图应用容器           ├─ /image-playground 公开页（顶栏入口） │
│  ├─ /api/image_playground/preset.json    ├─ /playground-image 控制台内嵌页       │
│  │   （下发 ServerAddress 预置配置）     ├─ 导航模块开关 + 管理端设置            │
│  └─ image_playground_enabled 状态位      └─ 7 语言 i18n                          │
└────────────────────────────────────────────┬───────────────────────────────────┘
                                             │ 反向代理
                      ┌──────────────────────▼──────────────────────┐
                      │  gpt_image_playground 定制版                 │
                      │  （image-playground 分支，独立容器，:8090）   │
                      └─────────────────────────────────────────────┘
```

两个代码库、一次部署：
- **`main` 分支** = new-api 二开（本说明所属）
- **[`image-playground` 分支](https://github.com/tryanythingharder/newapi_-Heavily-modified-/tree/image-playground)** = 绘图应用定制版（基于 [CookSleep/gpt_image_playground](https://github.com/CookSleep/gpt_image_playground)，MIT），做了去品牌化、移除 Agent 模式、new-api 集成层（令牌/分组/模型下拉 + 首次引导）、暖色主题

## 部署

### 一体化部署（推荐，一个命令全起）

两个仓库并列克隆，然后用整合 compose 一次启动全部四个服务（new-api + 图像工场 + PostgreSQL + Redis）：

```bash
git clone -b main https://github.com/tryanythingharder/newapi_-Heavily-modified-.git newapi
git clone -b image-playground https://github.com/tryanythingharder/newapi_-Heavily-modified-.git gpt_image_playground
cd newapi
docker compose -f docker-compose.full.yml up -d --build
```

打开 `http://localhost:3000`，图像工场入口在顶部导航。容器间通过服务名 `http://gpt-image-playground:80` 互访，无需额外配置。

### 分开部署（各容器独立运行）

也可以两个项目分开跑（如调试时绘图应用单独热更新）：

**1. 部署绘图应用（image-playground 分支）**

```bash
git clone -b image-playground https://github.com/tryanythingharder/newapi_-Heavily-modified-.git gpt_image_playground
cd gpt_image_playground
docker build -f deploy/Dockerfile -t gpt-image-playground:newapi .
docker run -d --name gpt-image-playground --restart unless-stopped -p 8090:80 \
  -e DEFAULT_API_URL=http://host.docker.internal:3000/api/image_playground/preset.json \
  -e LOCK_PRESET_CONFIG_PARAMS=true \
  -e SHOW_PRESET_CONFIG_ONLY=true \
  -e ENABLE_API_PROXY=false \
  --add-host host.docker.internal:host-gateway \
  gpt-image-playground:newapi
```

### 2. 部署 new-api（main 分支）

```bash
git clone -b main https://github.com/tryanythingharder/newapi_-Heavily-modified-.git newapi
cd newapi
# 开发栈（前端 :5173 / 后端 :3000，绘图应用需另按上节单独跑在 8090）
docker compose -f docker-compose.dev.yml up -d
# 或生产构建
docker build -t newapi-custom .
```

关键环境变量说明：

| 变量 | 说明 |
| --- | --- |
| `IMAGE_PLAYGROUND_UPSTREAM` | 绘图应用地址。一体化 compose 用 `http://gpt-image-playground:80`；分开部署用 `http://host.docker.internal:8090`。不设则隐藏导航入口 |
| `SESSION_COOKIE_SECURE` | HTTPS 部署时设 `true`（登录 Cookie 安全策略） |

### 3. 启用板块

管理员登录 → 系统设置 → 维护 → 顶部导航 → 打开「图像工场」（可选：强制登录后才能访问）。

## 相对上游的改动清单

<details>
<summary>后端（Go）</summary>

- `router/image-playground.go`：`/pgp/**` 反向代理（NoRoute 链，屏蔽 PWA Service Worker，入口页禁缓存）
- `common/image_playground.go`：上游地址配置与启用判断
- `controller/image_playground_preset.go`：预置配置端点，按 `ServerAddress` 动态生成
- `controller/misc.go` / `router/api-router.go`：状态位与路由注册
- `docker-compose.dev.yml`：容器互联

</details>

<details>
<summary>前端（React）</summary>

- `features/image-playground/`：iframe 容器组件（公开页/控制台页复用）
- `routes/image-playground/` + `routes/_authenticated/playground-image/`：两条路由
- `hooks/use-top-nav-links.ts` + `hooks/use-sidebar-data.ts`：导航入口（与后端开关联动）
- `lib/nav-modules.ts` + 系统设置页：管理端模块开关
- `i18n/locales/*`：7 种语言的板块文案

</details>

上游的完整功能介绍、Quick Start 与开发文档见 **[QuantumNous/new-api](https://github.com/QuantumNous/new-api)**。

## 与上游保持同步

```bash
git remote add upstream https://github.com/QuantumNous/new-api.git
git fetch upstream main
git merge upstream/main   # 冲突大概率集中在 router/web-router.go 与导航相关文件
```

## License

本仓库遵循上游的 **AGPL-3.0**（见 [LICENSE](./LICENSE)）。`image-playground` 分支的绘图应用基于 MIT 协议，原作者署名已按协议保留。

Additional terms under AGPLv3 Section 7 apply. Modified versions must preserve
the author attribution notice `Frontend design and development by New API
contributors.` in the appropriate legal notices and in any prominent about,
legal, footer, or attribution location presented by the user interface.

Modified versions that present a user interface must also preserve a visible
link to the original project: <https://github.com/QuantumNous/new-api>.

See [NOTICE](./NOTICE) and [third-party licenses](./THIRD-PARTY-LICENSES.md) for attribution and dependency notices.
