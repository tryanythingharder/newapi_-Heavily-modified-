"use client";

import type { ReactNode } from "react";
import { ProConfigProvider } from "@ant-design/pro-components";

/**
 * 独立成文件是为了让它能被 next/dynamic 懒加载：@ant-design/pro-components 体积较大，
 * 而只有管理员后台的 ProTable 页面需要它，普通页面不应把它打进初始 chunk。
 */
export default function AdminProProvider({ dark, children }: { dark: boolean; children: ReactNode }) {
    return <ProConfigProvider dark={dark}>{children}</ProConfigProvider>;
}
