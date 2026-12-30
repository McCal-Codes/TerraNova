import { memo } from "react";
import { BaseNode, type TypedNodeProps } from "@/nodes/shared/BaseNode";
import { AssetCategory } from "@/schema/types";
import { getHandles } from "@/nodes/handleRegistry";
import { SchemaFields } from "@/nodes/shared/SchemaFields";
import { useCompoundHandles } from "@/hooks/useCompoundHandles";

/** What each true/false node gives, in the words of its ports. */
const LOGIC_SUMMARY: Record<string, string> = {
  LessOrEqual: "A ≤ B",
  LessThan: "A < B",
  GreaterOrEqual: "A ≥ B",
  GreaterThan: "A > B",
  Equal: "A = B",
  Comparator: "−1, 0 or 1",
  Selector: "True or False",
  Nor: "No input is true",
  Xor: "An odd number are true",
};

export const LogicNode = memo(function LogicNode(props: TypedNodeProps) {
  const { type, fields } = props.data;
  const handles = useCompoundHandles(props.id, type);
  return (
    <BaseNode {...props} category={AssetCategory.Density} handles={handles}>
      <div className="text-tn-text-muted text-center py-1">{LOGIC_SUMMARY[type]}</div>
      <SchemaFields typeKey={type} fields={fields} />
    </BaseNode>
  );
});

export const TrigNode = memo(function TrigNode(props: TypedNodeProps) {
  return (
    <BaseNode {...props} category={AssetCategory.Density} handles={getHandles("Trig")}>
      <SchemaFields typeKey="Trig" fields={props.data.fields} />
    </BaseNode>
  );
});
