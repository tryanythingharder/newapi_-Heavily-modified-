import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { parseChangelog } from "@/lib/release";

const webDir = dirname(fileURLToPath(import.meta.url));
const localVersion = readFileSync(resolve(webDir, "../VERSION"), "utf8").trim() || "dev";
const localChangelog = readFileSync(resolve(webDir, "../CHANGELOG.md"), "utf8");

// 子路径部署（如 /canvas）时由构建期环境变量指定。basePath 只能在构建期确定，
// 且 Next 只覆盖路由与 /_next 资源，手写的根路径绝对地址需要前端用
// lib/base-path 的 withBasePath 自行拼接，故同时暴露给客户端。
const basePath = (process.env.CANVAS_BASE_PATH || "").replace(/\/+$/, "");

export default function nextConfig(phase: string): NextConfig {
    const isDev = phase === PHASE_DEVELOPMENT_SERVER;
    const releases = parseChangelog(localChangelog);
    const host = process.env.CANVAS_HOST_ORIGIN;
    const home = host && URL.canParse(host) ? new URL(host) : null;
    const studioHome = home && ["http:", "https:"].includes(home.protocol) && !home.username && !home.password ? home.origin : "";

    return {
        output: "standalone",
        basePath: basePath || undefined,
        allowedDevOrigins: isDev ? ["*.*.*.*"] : [],
        typescript: {
            ignoreBuildErrors: true,
        },
        env: {
            NEXT_PUBLIC_BASE_PATH: basePath,
            NEXT_PUBLIC_STUDIO_HOME: studioHome,
            NEXT_PUBLIC_APP_VERSION: localVersion,
            NEXT_PUBLIC_APP_RELEASES: JSON.stringify(releases),
        },
        // 只显式声明按需引入的重型包：Next 对 antd 有内建规则，但这里统一写出来更稳。
        // cpus 限制构建期 worker 数：容器内存较小时（本机 Docker VM 4GB），
        // 默认的每核一个 worker 会在收集 page data 阶段把内存打满导致崩溃。
        experimental: {
            optimizePackageImports: ["antd", "@ant-design/icons", "lucide-react", "@ant-design/pro-components"],
            cpus: 2,
        },
        // public/ 下的资源（尤其预构建的 3D 导演台，约 2.2MB）默认没有缓存头，
        // 浏览器每次导航都要重新校验。带哈希的产物设 immutable，未带哈希的模型文件设长缓存。
        async headers() {
            return [
                {
                    source: "/director/assets/:path*",
                    headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
                },
                {
                    source: "/director/models/:path*",
                    headers: [{ key: "Cache-Control", value: "public, max-age=604800" }],
                },
            ];
        },
    };
}
