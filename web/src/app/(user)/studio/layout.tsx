import type { Metadata } from "next";
import { StudioShell } from "./shell";

export const metadata: Metadata = {
    title: "New API 创作台",
    description: "创作图片和视频，制作电商套图，管理你的作品。",
};

export default function StudioLayout({ children }: { children: React.ReactNode }) {
    return <StudioShell>{children}</StudioShell>;
}
