import { StudioShell } from "./shell";

export default function StudioLayout({ children }: { children: React.ReactNode }) {
    return <StudioShell>{children}</StudioShell>;
}
