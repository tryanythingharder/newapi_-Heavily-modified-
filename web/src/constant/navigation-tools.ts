import { Frame, Images, LayoutTemplate, Shirt, Sparkles } from "lucide-react";

// 创作入口：创作首页、电商生图、创作台、画布、作品库。
export const navigationTools = [
    { slug: "studio", label: "创作", icon: Sparkles },
    { slug: "ecommerce", label: "电商生图", icon: Shirt, href: "/studio/ecommerce" },
    { slug: "workbench", label: "创作台", icon: LayoutTemplate, href: "/studio/workbench" },
    { slug: "canvas", label: "画布", icon: Frame },
    { slug: "works", label: "作品库", icon: Images, href: "/studio/works" },
] as const;

export type NavigationToolSlug = (typeof navigationTools)[number]["slug"];

export function navigationToolHref(tool: (typeof navigationTools)[number]) {
    return "href" in tool && tool.href ? tool.href : "/" + tool.slug;
}
