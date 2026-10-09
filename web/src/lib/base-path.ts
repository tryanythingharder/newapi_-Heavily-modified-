// 部署在子路径（如 /canvas）时，Next 的 basePath 会自动作用于路由与 /_next 静态资源，
// 但手写的 fetch("/api/...")、url(/logo.svg) 这类根路径绝对地址不会带上前缀，
// 统一走这里拼接。空字符串表示部署在根路径，此时所有函数都是恒等映射。
export const BASE_PATH = (process.env.NEXT_PUBLIC_BASE_PATH || "").replace(/\/+$/, "");

/** 给根路径绝对地址加上 basePath；相对路径、完整 URL、已带前缀的地址原样返回 */
export function withBasePath(path: string) {
    if (!path.startsWith("/")) return path;
    if (!BASE_PATH) return path;
    if (path === BASE_PATH || path.startsWith(`${BASE_PATH}/`)) return path;
    return `${BASE_PATH}${path}`;
}
