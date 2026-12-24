import { Frame, Images, Shirt, Sparkles } from "lucide-react";

// 创作入口统一为四个：AI 创作台、电商生图、无限画布、作品库。
export const navigationTools = [
    { slug: "studio", label: "AI 创作台", icon: Sparkles },
    { slug: "ecommerce", label: "电商生图", icon: Shirt, href: "/studio/ecommerce" },
    { slug: "canvas", label: "无限画布", icon: Frame },
    { slug: "works", label: "作品库", icon: Images, href: "/studio/works" },
] as const;

export type NavigationToolSlug = (typeof navigationTools)[number]["slug"];

export function navigationToolHref(tool: (typeof navigationTools)[number]) {
    return "href" in tool && tool.href ? tool.href : "/" + tool.slug;
}
