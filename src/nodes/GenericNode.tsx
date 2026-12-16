import { Fragment, memo, useMemo } from "react";
import { Handle, useStore } from "@xyflow/react";
import type { TypedNodeProps } from "@/nodes/shared/BaseNode";
import {
  ROW_H,
  handleTop,
  resolveHandleRow,
  isPortLabelSignificant,
  inputPosition,
  outputPosition,
  inputSide,
  outputSide,
} from "@/nodes/shared/nodeLayout";
import { INPUT_HANDLE_COLOR, getHandleColor, type HandleDef } from "@/nodes/shared/handles";
import { useSettingsStore } from "@/stores/settingsStore";
import { useCompoundHandles } from "@/hooks/useCompoundHandles";
import { AssetCategory } from "@/schema/types";

/**
 * Fallback node component for any V2 type that doesn't have
 * a dedicated custom node component yet.
 * Shows the type header, all scalar fields, and generic handles.
 */
export const GenericNode = memo(function GenericNode({ selected, id, ...props }: TypedNodeProps) {
  const data = props.data;
  const typeName = String(data.type ?? "Unknown");
  const flowDirection = useSettingsStore((s) => s.flowDirection);
  const inPos = inputPosition(flowDirection);
  const outPos = outputPosition(flowDirection);
  const inSide = inputSide(flowDirection);
  const outSide = outputSide(flowDirection);

  // Pick a header color based on type name hash (deterministic)
  const headerColor = getTypeColor(typeName);
  // The full kind ("PropDistribution:Union"): the short name can be another kind's, with other ports
  const typeKey = props.type && props.type !== "default" ? props.type : typeName;
  const schemaHandles = useCompoundHandles(id, typeKey);
  const schemaTargetHandles = useMemo(
    () => schemaHandles.filter((handle) => handle.type === "target"),
    [schemaHandles],
  );
  const schemaSourceHandles = useMemo(
    () => schemaHandles.filter((handle) => handle.type === "source"),
    [schemaHandles],
  );

  // Only show scalar fields in the body (not nested objects/arrays)
  const scalarFields = useMemo(() => {
    const fields = data.fields ?? {};
    return Object.entries(fields).filter(
      ([key, v]) => key !== "_comment" && (typeof v === "string" || typeof v === "number" || typeof v === "boolean"),
    );
  }, [data.fields]);

  const inspectorNote =
    typeof data.fields?._comment === "string" ? data.fields._comment.trim() : "";

  // Filter s.edges for handles targeting this node; custom equality prevents re-renders when handles are unchanged
  const uniqueTargetHandles = useStore(
    (s) => {
      const handles: string[] = [];
      for (const edge of s.edges) {
        if (edge.target === id && edge.targetHandle) handles.push(edge.targetHandle);
      }
      return [...new Set(handles)];
    },
    (a, b) => a.length === b.length && a.every((v, i) => v === b[i]),
  );

  const targetHandles: HandleDef[] = schemaTargetHandles.length > 0
    ? [
        ...schemaTargetHandles,
        ...uniqueTargetHandles
          .filter((handleId) => !schemaTargetHandles.some((handle) => handle.id === handleId))
          .map((handleId) => ({ id: handleId, label: handleId, type: "target" as const, category: schemaTargetHandles[0].category })),
      ]
    : uniqueTargetHandles.map((handleId) => ({
        id: handleId,
        label: handleId,
        type: "target" as const,
        category: schemaSourceHandles[0]?.category ?? AssetCategory.Density,
      }));
  const sourceHandles: HandleDef[] = schemaSourceHandles.length > 0
    ? schemaSourceHandles
    : [{ id: "output", label: "Output", type: "source" as const, category: targetHandles[0]?.category ?? AssetCategory.Density }];
  const showFallbackInput = targetHandles.length === 0 && schemaHandles.length === 0;
  const inputCount = targetHandles.length || (showFallbackInput ? 1 : 0);
  const outputCount = sourceHandles.length;
  const showInputIndex = targetHandles.length >= 2;
  const showOutputIndex = sourceHandles.length >= 2;
  const maxRows = Math.max(inputCount || 1, outputCount || 1);

  return (
    <div
      className="rounded-md min-w-[180px] max-w-[280px]"
      style={{
        background: "#262320",
        boxShadow: selected
          ? "0 0 0 2px #f59e0b, 0 2px 8px rgba(0,0,0,0.4)"
          : "0 2px 8px rgba(0,0,0,0.4)",
      }}
    >
      {/* Header */}
      <div
        className="px-3 py-1.5 text-xs font-semibold text-white text-left flex items-center gap-1.5"
        style={{
          backgroundColor: headerColor,
          borderRadius: "5px 5px 0 0",
        }}
      >
        <span className="flex-1 min-w-0 truncate">{typeName}</span>
        {inspectorNote && (
          <span
            className="shrink-0 px-1 py-px rounded text-[10px] font-bold leading-none"
            style={{ backgroundColor: "rgba(251, 191, 36, 0.35)", color: "#fde68a" }}
            title={inspectorNote}
          >
            NOTE
          </span>
        )}
      </div>

      {/* Handle zone */}
      <div className="relative" style={{ height: maxRows * ROW_H }}>
        {targetHandles.map((handle, i) => {
          const row = resolveHandleRow(i, "input", inputCount, outputCount);
          const label = handle.label || handle.id;
          return (
            <Fragment key={handle.id}>
              <Handle
                type="target"
                position={inPos}
                id={handle.id}
                style={{
                  background: INPUT_HANDLE_COLOR,
                  width: 14,
                  height: 14,
                  border: "2px solid rgba(0,0,0,0.4)",
                  top: handleTop(row),
                }}
              />
              {(isPortLabelSignificant(label) || showInputIndex) && (
                <div
                  className="absolute text-tn-text-muted text-[11px] whitespace-nowrap"
                  style={{ top: handleTop(row), [inSide]: 18, transform: "translateY(-50%)" }}
                >
                  {showInputIndex
                    ? isPortLabelSignificant(label) ? `[${i}] ${label}` : `[${i}]`
                    : label}
                </div>
              )}
            </Fragment>
          );
        })}
        {showFallbackInput && (
          <Handle
            type="target"
            position={inPos}
            id="input"
            style={{
              background: INPUT_HANDLE_COLOR,
              width: 14,
              height: 14,
              border: "2px solid rgba(0,0,0,0.4)",
              top: handleTop(resolveHandleRow(0, "input", inputCount, outputCount)),
            }}
          />
        )}

        {sourceHandles.map((handle, i) => {
          const row = resolveHandleRow(i, "output", inputCount, outputCount);
          const label = handle.label || handle.id;
          return (
            <Fragment key={handle.id}>
              <Handle
                type="source"
                position={outPos}
                id={handle.id}
                style={{
                  background: getHandleColor(handle.category) || headerColor,
                  width: 14,
                  height: 14,
                  border: "2px solid rgba(0,0,0,0.4)",
                  top: handleTop(row),
                }}
              />
              {(isPortLabelSignificant(label) || showOutputIndex) && (
                <div
                  className="absolute text-tn-text-muted text-[11px] whitespace-nowrap"
                  style={{ top: handleTop(row), [outSide]: 18, transform: "translateY(-50%)" }}
                >
                  {showOutputIndex
                    ? isPortLabelSignificant(label) ? `[${i}] ${label}` : `[${i}]`
                    : label}
                </div>
              )}
            </Fragment>
          );
        })}
      </div>

      {/* Scalar fields zone */}
      {scalarFields.length > 0 ? (
        <div
          className="px-3 py-2 text-xs"
          style={{ borderTop: `1px solid ${headerColor}33` }}
        >
          <div className="space-y-1">
            {scalarFields.map(([key, value]) => (
              <div key={key} className="flex justify-between gap-3">
                <span className="text-tn-text-muted truncate">{key}</span>
                <span className="truncate font-mono">
                  {typeof value === "boolean" ? (value ? "true" : "false") : String(value)}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div
          className="px-3 py-2 text-xs"
          style={{ borderTop: `1px solid ${headerColor}33` }}
        >
          <span className="text-tn-text-muted italic">No fields</span>
        </div>
      )}
    </div>
  );
});

/** Deterministic color from type name, so each type always gets the same color */
function getTypeColor(typeName: string): string {
  const TYPE_COLORS: Record<string, string> = {
    // World structure types
    NoiseRange: "#5A6FA0",
    // Material types
    Constant: "#5B8DBF",
    SpaceAndDepth: "#C87D3A",
    // Biome/settings
    DAOTerrain: "#4E9E8F",
  };

  if (TYPE_COLORS[typeName]) return TYPE_COLORS[typeName];

  // Hash-based fallback
  let hash = 0;
  for (let i = 0; i < typeName.length; i++) {
    hash = typeName.charCodeAt(i) + ((hash << 5) - hash);
  }
  const h = Math.abs(hash) % 360;
  return `hsl(${h}, 40%, 48%)`;
}
