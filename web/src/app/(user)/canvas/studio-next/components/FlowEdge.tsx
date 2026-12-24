"use client";

/*
 * Canvas Studio Next — prototype rebuilt for infinite-canvas, 2026-12-16.
 * Derived from videvo-canvas-source Canvas Studio (Copyright (C) 2023-2026 QuantumNous,
 * AGPL-3.0-or-later; see project NOTICE).
 */
import { BaseEdge, EdgeLabelRenderer, getBezierPath, type Edge, type EdgeProps } from "@xyflow/react";
import { Scissors } from "lucide-react";

export type StudioFlowEdgeData = {
    onDelete: (edgeId: string) => void;
    role?: string;
};

export type StudioFlowEdge = Edge<StudioFlowEdgeData, "studio-edge">;

export function StudioEdgeView({
    id,
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    selected,
    data,
}: EdgeProps<StudioFlowEdge>) {
    const [path, labelX, labelY] = getBezierPath({
        sourceX,
        sourceY,
        sourcePosition,
        targetX,
        targetY,
        targetPosition,
    });
    return (
        <>
            <BaseEdge
                path={path}
                className={selected ? "cs-edge-path is-selected" : "cs-edge-path"}
                interactionWidth={22}
            />
            {selected ? (
                <EdgeLabelRenderer>
                    <button
                        type="button"
                        className="cs-edge-delete nodrag nopan"
                        style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
                        aria-label="删除连线"
                        title="删除连线"
                        onClick={(event) => {
                            event.stopPropagation();
                            data?.onDelete(id);
                        }}
                    >
                        <Scissors size={12} strokeWidth={1.9} aria-hidden="true" />
                    </button>
                </EdgeLabelRenderer>
            ) : null}
        </>
    );
}

export const studioEdgeTypes = { "studio-edge": StudioEdgeView };
