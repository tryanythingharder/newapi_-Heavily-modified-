import { Frame, Images, LayoutTemplate, Sparkles } from "lucide-react";

// 创作入口只保留四个：创作首页、画布、创作台、作品库。
export const navigationTools = [
    { slug: "studio", label: "创作", icon: Sparkles },
    { slug: "canvas", label: "画布", icon: Frame },
    { slug: "workbench", label: "创作台", icon: LayoutTemplate, href: "/studio/workbench" },
    { slug: "works", label: "作品库", icon: Images, href: "/studio/works" },
] as const;

export type NavigationToolSlug = (typeof navigationTools)[number]["slug"];

export function navigationToolHref(tool: (typeof navigationTools)[number]) {
    return "href" in tool && tool.href ? tool.href : "/" + tool.slug;
}
