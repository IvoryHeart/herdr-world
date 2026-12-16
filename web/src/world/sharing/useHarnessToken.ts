import { useCallback, useEffect, useState } from "react";

/** Whether this person's token for a harness is in the Vault (never its value). */
export type ReadToken = (harness: string) => Promise<{ set: boolean }>;

/**
 * Whether the Vault holds a token for the harness: true or false once read,
 * null while reading or when it could not be read (then the service decides
 * when the run starts). `recheck` reads it again, such as after a refusal.
 */
export function useHarnessToken(harness: string, read: ReadToken) {
  const [set, setSet] = useState<boolean | null>(null);
  const [round, setRound] = useState(0);
  useEffect(() => {
    let current = true;
    if (!harness) return;
    setSet(null);
    read(harness).then(
      (status) => current && setSet(status.set),
      () => current && setSet(null),
    );
    return () => {
      current = false;
    };
  }, [harness, read, round]);
  const recheck = useCallback(() => setRound((now) => now + 1), []);
  return { set, recheck };
}
