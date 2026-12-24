import OpenHostCanvas from "../open-host-canvas";

export default async function CanvasWorkspacePage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    return <OpenHostCanvas origin={process.env.CANVAS_HOST_ORIGIN} projectId={id} />;
}
