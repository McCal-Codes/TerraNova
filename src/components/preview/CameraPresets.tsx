import { focusRing } from "@/components/ui/settingsPrimitives";
import type { ReactNode } from "react";
import { useCallback, useRef } from "react";
import { useThree } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import { Vector3 } from "three";

const PRESETS: { label: string; position: [number, number, number] }[] = [
  { label: "Top", position: [0, 50, 0.01] },
  { label: "Iso", position: [45, 38, 45] },
  { label: "Front", position: [0, 10, 50] },
];

const presetButtonClass =
  `px-2 py-1 text-[11px] rounded bg-tn-panel text-tn-text-muted hover:text-tn-text border border-tn-border hover:bg-tn-surface transition-colors ${focusRing}`;

/** `info` renders above the buttons in the same stack, so the two never overlap. */
export function CameraPresets({ info }: { info?: ReactNode } = {}) {
  const { camera, controls } = useThree();
  const animRef = useRef<number | null>(null);

  const animateTo = useCallback(
    (target: [number, number, number]) => {
      if (animRef.current !== null) {
        cancelAnimationFrame(animRef.current);
      }

      const start = camera.position.clone();
      const end = new Vector3(...target);
      const startTime = performance.now();
      // Reduced motion: go straight to the view instead of flying there.
      const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
      const duration = reduceMotion ? 0 : 500;

      const animate = () => {
        const elapsed = performance.now() - startTime;
        const t = duration > 0 ? Math.min(1, elapsed / duration) : 1;
        // Smooth ease-out
        const ease = 1 - Math.pow(1 - t, 3);

        camera.position.lerpVectors(start, end, ease);
        camera.lookAt(0, 0, 0);

        const ctrl = controls as { update?: () => void } | null;
        ctrl?.update?.();

        if (t < 1) {
          animRef.current = requestAnimationFrame(animate);
        } else {
          animRef.current = null;
        }
      };

      animRef.current = requestAnimationFrame(animate);
    },
    [camera, controls],
  );

  return (
    <Html fullscreen style={{ pointerEvents: "none" }}>
      <div className="absolute bottom-2 left-2 flex flex-col items-start gap-1.5" style={{ pointerEvents: "auto" }}>
        {info}
        <div className="flex gap-1">
        {PRESETS.map(({ label, position }) => (
          <button
            key={label}
            type="button"
            onClick={() => animateTo(position)}
            className={presetButtonClass}
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => animateTo([45, 38, 45])}
          className={presetButtonClass}
        >
          Reset
        </button>
        </div>
      </div>
    </Html>
  );
}
