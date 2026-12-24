import OpenHostCanvas from "./open-host-canvas";

export default async function CanvasPage({ searchParams }: { searchParams: Promise<{ id?: string | string[] }> }) {
    const { id } = await searchParams;
    return <OpenHostCanvas origin={process.env.CANVAS_HOST_ORIGIN} projectId={typeof id === "string" ? id : undefined} />;
}
