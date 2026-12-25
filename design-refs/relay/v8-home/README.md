# 中转站首页 v8 · 冰箱贴

- 成品：`中转站首页-冰箱贴.html`（单文件，离线可用，约 1.4 MB：内嵌 GSAP + three r170 打包、字体子集、图标数据、拉丝纹理）
- 截图：`shots/`
- 源码：`src/`
  - `src.html` 模板（CSS + 结构，`{{HL:*}}` 大标题占位）
  - `app.js` 交互与 3D（`/*FLUID*/` 处拼入 `fluid.js`，即 v7 的 GPU 流体 + 液体/棋盘格擦除）
  - `prep.py` 图标预处理 → `icons.json`（规范化 SVG、原始路径、shapely 模切外轮廓、「免费拿 KEY」字形与模切）
  - `glyphs.py` 大标题转 SVG 路径（沿用 v7）
  - `gl/entry.js` → `gl/three.bundle.js`（esbuild：three + RoomEnvironment + SVGLoader）
  - `build.py` 组装单文件；`shot.py` 截图；`verify.py` HTTP / 减少动态 / 无 WebGL 验证
- 重建：`cd src && python3 prep.py && python3 build.py`
- 截图环境注意：swiftshader 下需加 `--disable-gpu-rasterization`，否则 Chromium 会丢瓦片（真实 GPU 无此问题）；软件渲染约 1–5 fps，脚本按真实时间等待。

各厂商图标为其所有者的商标，仅用于原型展示。价格 / 倍率 / 成功率均为示意数据。
