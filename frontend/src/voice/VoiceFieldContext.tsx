import { RotateCcw, Mic } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

export interface VoiceFieldDescriptor {
  name: string;
  label: string;
  type: "text" | "number" | "enum";
  enumValues?: string[];
}

export interface VoiceFieldApplyResult {
  applied: string[];
  skipped: string[];
}

export interface VoiceFieldTarget {
  screenId: string;
  priority?: number;
  fields: VoiceFieldDescriptor[];
  getFieldRevisions: () => Record<string, number>;
  applyVoiceUpdates: (
    updates: Record<string, unknown>,
    baseFieldRevisions: Record<string, number>,
  ) => VoiceFieldApplyResult;
}

interface VoiceFieldContextValue {
  activeScreenId: string | null;
  registerTarget: (id: string, target: VoiceFieldTarget) => () => void;
  getActiveTarget: () => VoiceFieldTarget | null;
}

const VoiceFieldContext = createContext<VoiceFieldContextValue | null>(null);

/**
 * Lightweight screen-aware Voice-to-Field registry.
 * Active modals (e.g. Entry Sheet, priority 20) override background screens (priority 10).
 * Revisions are snapshotted before ASR/LLM calls so in-flight voice updates NEVER clobber
 * fields manually edited by the user while voice was processing.
 */
export function VoiceFieldProvider({ children }: { children: ReactNode }) {
  const targetsRef = useRef<Map<string, VoiceFieldTarget>>(new Map());
  const [activeScreenId, setActiveScreenId] = useState<string | null>(null);

  const pickActive = useCallback((): VoiceFieldTarget | null => {
    let best: VoiceFieldTarget | null = null;
    let bestPriority = -1;
    targetsRef.current.forEach((target) => {
      const p = target.priority ?? 10;
      if (p >= bestPriority) {
        best = target;
        bestPriority = p;
      }
    });
    return best;
  }, []);

  const registerTarget = useCallback(
    (id: string, target: VoiceFieldTarget) => {
      targetsRef.current.set(id, target);
      const next = pickActive();
      setActiveScreenId(next?.screenId ?? null);
      return () => {
        targetsRef.current.delete(id);
        const updated = pickActive();
        setActiveScreenId(updated?.screenId ?? null);
      };
    },
    [pickActive],
  );

  const getActiveTarget = useCallback((): VoiceFieldTarget | null => pickActive(), [pickActive]);

  return (
    <VoiceFieldContext.Provider value={{ activeScreenId, registerTarget, getActiveTarget }}>
      {children}
    </VoiceFieldContext.Provider>
  );
}

export function useVoiceFieldContext(): VoiceFieldContextValue | null {
  return useContext(VoiceFieldContext);
}

export function useRegisterVoiceFields(
  id: string,
  target: VoiceFieldTarget | null,
): void {
  const ctx = useVoiceFieldContext();
  const targetRef = useRef<VoiceFieldTarget | null>(target);
  targetRef.current = target;
  const enabled = Boolean(target);

  useEffect(() => {
    if (!ctx || !enabled) return;
    const proxy: VoiceFieldTarget = {
      get screenId() {
        return targetRef.current?.screenId ?? id;
      },
      get priority() {
        return targetRef.current?.priority ?? 10;
      },
      get fields() {
        return targetRef.current?.fields ?? [];
      },
      getFieldRevisions: () => targetRef.current?.getFieldRevisions() ?? {},
      applyVoiceUpdates: (updates, baseRevs) =>
        targetRef.current?.applyVoiceUpdates(updates, baseRevs) ?? { applied: [], skipped: [] },
    };
    return ctx.registerTarget(id, proxy);
  }, [ctx, enabled, id]);
}

export interface VoiceFieldBadgeProps {
  fieldName: string;
  label: string;
  undoLabel: string;
  onUndo: () => void;
}

/**
 * High-contrast subtle "Voice filled" chip with a >=48x48px 1-tap Undo button.
 */
export function VoiceFieldBadge({ fieldName, label, undoLabel, onUndo }: VoiceFieldBadgeProps) {
  return (
    <span
      data-testid={`voice-filled-badge-${fieldName}`}
      className="inline-flex items-center gap-1.5"
    >
      <span className="inline-flex items-center gap-1 rounded-full border border-primary bg-primarySoft px-2.5 py-0.5 text-sm font-bold text-primary">
        <Mic className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </span>
      <button
        type="button"
        data-testid={`undo-voice-field-${fieldName}`}
        onClick={onUndo}
        aria-label={undoLabel}
        className="inline-flex min-h-[48px] min-w-[48px] items-center justify-center gap-1 rounded-xl border border-borderStrong bg-surfaceRaised px-2.5 py-1.5 text-sm font-bold text-ink hover:border-primary"
      >
        <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{undoLabel}</span>
      </button>
    </span>
  );
}
