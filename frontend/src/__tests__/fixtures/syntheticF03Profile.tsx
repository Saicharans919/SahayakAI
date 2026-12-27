import { useLayoutEffect, useState, type ComponentProps } from "react";
import type { SessionContextValue, SessionProvider } from "../../app/SessionProvider";

type FixtureProps = Pick<ComponentProps<typeof SessionProvider>, "children" | "onProfileHydrated">;

/**
 * Existing mounted finance suites use a synthetic food owner and separately
 * mocked witness/readback endpoints. Publish that owner's fixture through the
 * same callback that a real SessionProvider invokes after profile hydration.
 * This is not a production default, a witnessed unit, or a confirmed balance.
 */
export function createSyntheticF03ProfileProvider(readSession: () => SessionContextValue) {
  return function SyntheticF03ProfileProvider({ children, onProfileHydrated }: FixtureProps) {
    const s = readSession();
    const owner = s.phase === "authenticated" && !!s.authToken &&
      !s.practiceMode && !s.hydrating ? s.founderId : null;
    const scope = owner ? JSON.stringify([owner, s.authToken, s.generation]) : null;
    const [published, setPublished] = useState<string | null>(null);
    useLayoutEffect(() => {
      if (owner && scope) {
        onProfileHydrated?.({
          businessCategory: "food", entryMode: "start_new", unitLabel: "basket",
          offeringName: "Fictional profile fixture", dailyHours: 2,
          skills: [], equipment: [], confirmed: true, firewall: null,
        }, owner, s.generation);
      }
      setPublished(scope);
    }, [owner, scope, s.generation, onProfileHydrated]);

    // Wait for the fixture callback before rendering an owner's finance tools;
    // do not allow an automatic legacy preview from an unhydrated placeholder.
    return scope && published !== scope ? null : children;
  };
}
