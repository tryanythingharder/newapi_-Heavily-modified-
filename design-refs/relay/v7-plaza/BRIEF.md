# 中转站 v7 · 共用说明（必读）
## 用户反馈脉络
- 否决：常规 SaaS 骨架（hero+终端+特性卡+三步）、全屏大标题+分章节叙事、数据大屏当首页、星系/X光/胶片。
- 首页要"设计感很强"，参考 sloshseltzer.com（Buttermax/Active Theory，Awwwards SOTD 2024-06-05）：可玩的产品物件即导航、极繁配色、窄体大字、贴纸涂鸦、鼠标流体、液体/棋盘格转场。
- v6 两版（3D 万能插头、3D 收音机）用户评价"挺不错但达不到"，原因：**画面精度不够**；以及**最重要的模型广场没展示**。
- 不要录视频。只交 HTML + 截图。

## 视觉语言（沿用 v6 插头版）
奶油纸 #F2EFE6、墨 #0A0A0A、信号橙 #FF4F1F；供应商色：Anthropic #C8643B、OpenAI #0A0A0A/奶油、Google #2F6BD9、DeepSeek #2A9D8F、字节 #8C5BD6、Moonshot #D9A21B、通义 #D6457A、智谱 #3B6E8F。窄体大写拉丁字（Nimbus Sans Narrow Bold）、等宽数字（DejaVu Sans Mono）、贴纸式按钮（粗黑描边+硬投影）、圆形旋转文字徽章。中文只有 WenQuanYi Zen Hei（无粗体）。

## 产品事实（全部示意数据）
¥1 = $1（官方美元价直接按人民币付），分组倍率再省；失败不计费、自动换线路；312 模型 / 38 家供应商 / 30 个公开分组；注册送 ¥2、10 元起充、首充返 5%、邀请 2% 永久分成；base_url https://api.zhongzhuan.ai/v1（Claude Code 用根地址）。
官方价 $/1M（入/出/缓存读）：claude-opus-4.1 15/75/1.5；claude-sonnet-4.5 3/15/0.3；claude-haiku-4.5 1/5/0.1；gpt-5.1 1.25/10/0.125；gpt-5.1-codex 1.25/10/0.125；o4-mini 1.1/4.4/0.275；gemini-3-pro 2/12/0.2；gemini-2.5-flash 0.3/2.5/0.03；deepseek-v3.2 0.28/0.42/0.028；deepseek-r1 0.55/2.19/0.14；kimi-k2 0.6/2.5/0.15；qwen3-max 1.2/6/—；qwen3-coder-plus 1/5/0.1；glm-4.6 0.6/2.2/0.11；doubao-seed-1.6 0.11/1.1/0.022；图片 gpt-image-1 $0.04/张、seedream-4.0 $0.03/张；视频 veo-3.1 $0.40/秒、seedance-1.0 $0.15/秒。上下文：claude 200K（sonnet 1M beta）、gpt-5.1 400K、gemini 1M、deepseek 128K、kimi 256K、qwen3-max 256K、glm 200K。
分组：Claude 官 key ×1.0（P50 1.9s, 99.6%, 正常）；Claude 特价 ×0.55（2.4s, 98.1%, 波动）；GPT 官价池 ×0.6（1.2s, 99.8%）；Codex 专用 ×0.5（1.5s, 99.5%）；Gemini ×0.88（1.6s, 99.4%）；DeepSeek 谷时 ×0.4（0.9s, 99.9%）；国产混合 ×0.7（1.1s, 99.7%）；图像按次 ×1.0（6.1s, 99.0%）。

## 技术
单个自包含 HTML，离线，桌面 1440×860 为主（1280×760 也要好）。
- GSAP 3.15.1：/workspace/work/relay/motion/lib/*.min.js（gsap, ScrollTrigger, SplitText, MotionPathPlugin, ScrambleTextPlugin, Flip, DrawSVGPlugin, Observer, CustomEase）。
- three.js r170 完整包：/workspace/work/relay/motion/lib/three-pkg/（build/three.module.js，examples/jsm/ 下有 RoomEnvironment、RoundedBoxGeometry、EffectComposer、UnrealBloomPass、OutputPass、SMAAPass、FilmPass 等）。用 `npx esbuild@0.24 entry.js --bundle --format=iife --minify` 打包成一段脚本再内联（npx 可联网装）。
- 验证：python playwright（必要时 `pip install -q playwright && python3 -m playwright install chromium && python3 -m playwright install-deps chromium`），WebGL 用 `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader`。pageerror/console error 为 0；截关键状态，自己 read_file 看图修问题。截图前等过渡结束。
