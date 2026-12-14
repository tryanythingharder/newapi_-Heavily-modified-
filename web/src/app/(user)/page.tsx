import { redirect } from "next/navigation";

// 统一创作入口：旧首页的助手输入已经并入创作中心，这里直接进入三种创作模式。
export default function IndexPage() {
    redirect("/studio");
}
