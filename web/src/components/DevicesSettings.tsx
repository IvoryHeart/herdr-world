import { useCallback, useEffect, useState } from "react";
import { clock } from "../clock";
import {
  type SignInDevice,
  type SignInEvent,
  signInClient,
  type SignInClient,
  type SignInOverview,
} from "../signIn";
import { keepSettingsAt } from "../settings/links";
import { AddDevice } from "./AddDevice";
import "./SignIn.css";

const HOW: Record<SignInDevice["how"], string> = {
  computer: "Opened on World's computer",
  paired: "Added with a code",
  password: "Signed in with the password",
  key: "Signed in with the recovery key",
  pin: "Signed in with the PIN",
  earlier: "Signed in earlier",
};

const day = (at: number) =>
  new Date(at).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

/** A history entry's day and time, so a refusal can be placed. */
const dayAndTime = (at: number) =>
  new Date(at).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

/** A history entry in plain words. */
function said(entry: SignInEvent): string {
  const who = entry.device ?? "A device";
  const from = entry.address ? ` from ${entry.address}` : "";
  const times = entry.count && entry.count > 1 ? ` (${entry.count} times)` : "";
  switch (entry.event) {
    case "added":
      return `${who} signed in${entry.how ? ` · ${HOW[entry.how]}` : ""}${from}`;
    case "signed-out":
      return `${who} signed out (${entry.reason})`;
    case "refused":
      return `Wrong ${entry.reason}${from}${times}`;
    default:
      return (
        {
          "password-set": "Password chosen; every device signed out",
          "password-removed": "Password removed; every device signed out",
          "network-on": "Devices on the network may connect",
          "network-off": "Only this computer may connect",
          "devices-back":
            "World's earlier signing key is back; its devices are signed in again",
        }[entry.reason] ?? entry.reason
      );
  }
}

function ago(seconds: number): string {
  if (seconds < 90) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

/**
 * A password change ends this browser's session too and gives it a new one,
 * so World reconnects and Settings mounts this page again. What the change
 * said reaches the page shown then: every mounted page hears it, and with
 * none mounted the next one to mount takes it.
 */
const hearers = new Set<(message: string) => void>();
let unheard = "";

function tell(message: string, carry: boolean) {
  if (hearers.size) for (const hear of hearers) hear(message);
  else if (carry) unheard = message;
}

function takeUnheard() {
  const message = unheard;
  unheard = "";
  return message;
}

/**
 * Settings → This World → Devices and password. Menu → Add a device opens it
 * with a code already showing (`focus` "add").
 */
export function DevicesSettings({
  focus,
  client = signInClient,
}: {
  focus?: string;
  client?: SignInClient;
}) {
  const [adding, setAdding] = useState(focus === "add");
  const [overview, setOverview] = useState<SignInOverview | null>(null);
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(takeUnheard);
  const [error, setError] = useState("");
  useEffect(() => {
    hearers.add(setMessage);
    return () => {
      hearers.delete(setMessage);
    };
  }, []);

  const load = useCallback(async () => {
    try {
      setOverview(await client.overview());
    } catch (cause) {
      setError((cause as Error).message);
    }
  }, [client]);
  // Again when a code closes: the device it signed in joins the list.
  useEffect(() => {
    if (!adding) void load();
  }, [load, adding]);

  /** `renews`: the change signs this browser in anew, so World reconnects. */
  const change = async (
    work: () => Promise<unknown>,
    done: string,
    renews = false,
  ) => {
    setBusy(true);
    setError("");
    setMessage("");
    if (renews) keepSettingsAt("system.devices");
    try {
      await work();
      tell(done, renews);
      setDraft("");
      setEditing(false);
      await load();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (adding)
    return (
      <div className="sign-in-page">
        <AddDevice client={client} />
        {/* From Menu, "‹ Settings" leads to Devices and password. */}
        {focus === "add" ? null : (
          <div className="sign-in-actions">
            <button type="button" onClick={() => setAdding(false)}>
              Back to devices
            </button>
          </div>
        )}
      </div>
    );
  if (!overview)
    return (
      <div className="sign-in-page">
        {error ? <p role="alert">{error}</p> : <p role="status">Loading…</p>}
      </div>
    );
  const { devices, password, history } = overview;
  const now = clock.now();
  const others = devices.filter((device) => !device.current).length;
  return (
    <div className="sign-in-page">
      <section aria-labelledby="sign-in-devices">
        <div className="sign-in-heading">
          <h3 id="sign-in-devices">Signed-in devices</h3>
          <button type="button" onClick={() => setAdding(true)}>
            Add a device
          </button>
        </div>
        <ul className="sign-in-devices">
          {devices.map((device) => (
            <li key={device.id}>
              <div>
                <strong>{device.name}</strong>
                <span className="sign-in-muted">
                  {device.current
                    ? `This browser · added ${day(device.added_at)}`
                    : `${HOW[device.how]} · added ${day(device.added_at)} · last seen ${ago(Math.max(0, (now - device.seen_at) / 1000))}`}
                </span>
              </div>
              {device.current ? null : (
                <button
                  type="button"
                  disabled={busy}
                  aria-label={`Sign out ${device.name}`}
                  onClick={() =>
                    void change(
                      () => client.removeDevice(device.id),
                      `${device.name} is signed out.`,
                    )
                  }
                >
                  Sign out
                </button>
              )}
            </li>
          ))}
        </ul>
        {others > 1 ? (
          <div className="sign-in-actions">
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void change(
                  () => client.signOutOthers(),
                  "Every other device is signed out.",
                )
              }
            >
              Sign out all other devices
            </button>
          </div>
        ) : null}
      </section>
      <section aria-labelledby="sign-in-password">
        <h3 id="sign-in-password">Password</h3>
        {password === "config" ? (
          <p>Set in World's service configuration, so it can't change here.</p>
        ) : (
          <>
            <p>
              {password === "chosen"
                ? "You can sign in with your password."
                : "Optional. Choose one to sign in without a second device."}
            </p>
            {password === "none" || editing ? (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void change(
                    () => client.setPassword(draft),
                    password === "chosen"
                      ? "Password changed. Every other device is signed out; this one stays signed in."
                      : "Password saved. Every other device is signed out; this one stays signed in.",
                    true,
                  );
                }}
              >
                <label htmlFor="sign-in-new-password">New password</label>
                <input
                  id="sign-in-new-password"
                  type="password"
                  autoComplete="new-password"
                  value={draft}
                  disabled={busy}
                  aria-describedby="sign-in-password-hint"
                  onChange={(event) => setDraft(event.target.value)}
                />
                <p id="sign-in-password-hint" className="sign-in-muted">
                  At least 15 characters. Three or four random words work well.
                  Saving signs out every other device; this one stays signed in.
                </p>
                <div className="sign-in-actions">
                  <button type="submit" disabled={busy || !draft}>
                    Save password
                  </button>
                  {editing ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setEditing(false);
                        setDraft("");
                        setError("");
                      }}
                    >
                      Cancel
                    </button>
                  ) : null}
                </div>
              </form>
            ) : (
              <div className="sign-in-actions">
                <button type="button" onClick={() => setEditing(true)}>
                  Change password
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void change(
                      () => client.removePassword(),
                      "Password removed. Every other device is signed out; this one stays signed in.",
                      true,
                    )
                  }
                >
                  Remove password
                </button>
              </div>
            )}
          </>
        )}
      </section>
      {history.length ? (
        <details className="sign-in-history">
          <summary>Sign-in history</summary>
          <ul>
            {history.map((entry, index) => (
              <li key={`${entry.at}-${index}`}>
                <span className="sign-in-muted">{dayAndTime(entry.at)}</span>{" "}
                {said(entry)}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      <p role="status">{message}</p>
      {error ? <p role="alert">{error}</p> : null}
      <p className="sign-in-muted">
        Locked out? Run <code>herdr-world open</code> on the computer that runs
        World.
      </p>
    </div>
  );
}
