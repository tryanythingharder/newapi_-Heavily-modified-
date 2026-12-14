import { FileText, Images, Maximize2, Sparkles } from "lucide-react";

// 创作相关入口收敛为一个创作中心，画布和作品库是它的下一层；旧工作台路由仍然可以直接访问。
export const navigationTools = [
    {
        slug: "studio",
        label: "AI 创作",
        icon: Sparkles,
    },
    {
        slug: "canvas",
        label: "我的画布",
        icon: Maximize2,
    },
    {
        slug: "works",
        label: "作品库",
        icon: Images,
        href: "/studio/works",
    },
    {
        slug: "prompts",
        label: "提示词库",
        icon: FileText,
    },
] as const;

export type NavigationToolSlug = (typeof navigationTools)[number]["slug"];

export function navigationToolHref(tool: (typeof navigationTools)[number]) {
    return "href" in tool && tool.href ? tool.href : "/" + tool.slug;
}
