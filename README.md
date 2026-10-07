<div align="center">

# 图像工场（NewAPI 定制版）

**基于 [CookSleep/gpt_image_playground](https://github.com/CookSleep/gpt_image_playground) 定制的 AI 绘图应用，作为 [new-api 二开版](https://github.com/tryanythingharder/newapi_-Heavily-modified-) 的内置绘图板块**

[![License](https://img.shields.io/badge/license-MIT-10b981?style=flat-square)](LICENSE)
[![React](https://img.shields.io/badge/React-19-20232A?style=flat-square&logo=react&logoColor=61DAFB)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)

</div>

---

## 这是什么

原项目是一个优秀的 OpenAI 图片生成与编辑前端。本分支将其改造为 **new-api 站点的内置绘图板块「图像工场」**：用户在站点内点击即可进入，无需手动配置接口地址或粘贴密钥。

> 原项目的功能介绍、在线体验与完整文档见 [上游 README](https://github.com/CookSleep/gpt_image_playground#readme)。本说明只覆盖相对上游的定制内容。

## 相对上游的定制

### 1. new-api 站点集成

- **免配置接入**：通过 Docker 环境变量注入的预置配置，启动后 API 地址自动指向宿主 new-api 站点（`ServerAddress + /v1`），界面内不可改
- **令牌下拉选择**（`src/lib/newApiConfig.ts`）：进入页面后用站内登录态换取访问令牌，拉取当前用户令牌列表，下拉选择即自动填入密钥（原文密钥按需获取，走 new-api 的审计与限频通道）
- **模型按分组联动**：选定令牌后自动拉取其分组可用模型，并尽力通过 `/api/pricing` 过滤出支持生图的模型；分组变化时列表实时刷新
- **首次引导**：第一次进入弹出四步引导（认识界面 → 选令牌 → 选模型 → 完成），可跳过
- **锁定策略放宽**：部署方锁定的预置参数（接口地址、供应商、超时等）保持只读，但放开用户偏好——密钥、模型、流式开关、透明背景方式、推理强度等均可自行调整且不被预置重置

### 2. 去品牌化

- 应用更名为「图像工场」，PWA manifest / 页面标题 / Apple 图标同步替换
- 更换为中性图标与空白赞助配置
- 依据上游源码中的声明，保留 MIT 协议要求的作者署名（「关于」页一行说明本站点基于该项目修改）

### 3. 功能裁剪

- 移除 Agent 对话模式的全部入口，保留纯画廊式生图工作流（数据层未动，便于后续按需恢复）
- 移除 Agent/画廊 顶部模式切换，仅保留画廊模式

### 4. 视觉定制

- 保留上游原版白色设计风格（gray→zinc 调色板映射），未做主题改动
- 标题固定为「图像工场」

## 部署

本应用配合 [new-api 二开版 main 分支](https://github.com/tryanythingharder/newapi_-Heavily-modified-/tree/main)使用（反代与预置配置端点在那一侧）：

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

| 环境变量 | 说明 |
| --- | --- |
| `DEFAULT_API_URL` | 预置配置下载地址（指向 new-api 的 preset.json 端点） |
| `LOCK_PRESET_CONFIG_PARAMS` | 锁定部署方参数（baseUrl/供应商/超时等） |
| `SHOW_PRESET_CONFIG_ONLY` | 只显示预置配置，隐藏自定义供应商 |
| `ENABLE_API_PROXY` | 容器内 API 代理（站点集成场景关闭，由 new-api 反代） |

独立部署（不接 new-api）也完全可行——不设 `DEFAULT_API_URL` 即退回原项目的手动配置模式，用法见上游文档。

## 开发

```bash
npm install
npm run dev      # 开发服务器
npm test         # Vitest
npm run build    # 产物构建
```

## 协议与致谢

- 本分支遵循上游的 **MIT** 协议（[LICENSE](LICENSE)）
- 原项目：**[GPT Image Playground](https://github.com/CookSleep/gpt_image_playground)** by [CookSleep](https://github.com/CookSleep) —— 本站点基于该项目修改，感谢原作者的出色工作
- 宿主网关：[QuantumNous/new-api](https://github.com/QuantumNous/new-api)（AGPL-3.0）
