import { useNodeConnections } from "@xyflow/react";
import { formatVec3 } from "./formatters";

/** The offset typed on a pattern, position or prop Offset node, unless a vector is connected in its place. */
export function OffsetFields({ fields }: { fields: Record<string, unknown> }) {
  const connected = useNodeConnections({ handleType: "target", handleId: "Offset" }).length > 0;
  return (
    <div className="flex items-start justify-between gap-2 min-w-0">
      <span className="text-tn-text-muted shrink-0">Offset</span>
      <span className="min-w-0 truncate text-right tabular-nums">{connected ? "Connected" : formatVec3(fields.Offset)}</span>
    </div>
  );
}
