import { Check } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { clock } from "../clock";
import {
  type Pairing,
  reachesOverNetwork,
  signInClient,
  type SignInClient,
  type TurnedOffHere,
  turnedOffHere,
} from "../signIn";
import { networkAccessControl } from "../world/networkAccessControl";
import "./SignIn.css";

const CHECK_MS = 1_500;
const QUIET_ZONE = 4;

/** The squares as one path; always dark on white, so any camera reads it. */
function QrCode({ rows, label }: { rows: string[]; label: string }) {
  const size = rows.length + QUIET_ZONE * 2;
  const path = rows
    .flatMap((row, y) =>
      [...row].flatMap((dark, x) =>
        dark === "1" ? [`M${x + QUIET_ZONE} ${y + QUIET_ZONE}h1v1h-1z`] : [],
      ),
    )
    .join("");
  return (
    <svg
      className="sign-in-qr"
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
    >
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}

const minutes = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

type Shown =
  | { step: "loading" }
  | { step: "failed"; error: string }
  | { step: "waiting"; pairing: Pairing; left: number; codeOff: boolean }
  | { step: "used"; device: string }
  | { step: "expired" };

/** The switch as World published it; every browser shows the same one. */
const usePublishedNetworkAccess = () =>
  useSyncExternalStore(
    networkAccessControl.subscribe,
    networkAccessControl.get,
    networkAccessControl.get,
  );

/** Whether this page still reaches World. */
const useConnected = () =>
  useSyncExternalStore(
    networkAccessControl.subscribe,
    networkAccessControl.connected,
    networkAccessControl.connected,
  );

/**
 * "Let devices on my network connect": only for a World started by hand,
 * which answers on this computer alone until it is on. The switch shows
 * World's published value and changes it through a World command.
 */
function NetworkSwitch({
  leaving,
  setLeaving,
}: {
  leaving: TurnedOffHere;
  setLeaving: (next: TurnedOffHere) => void;
}) {
  const network = usePublishedNetworkAccess();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Turning it off from a phone cuts that phone off: ask first.
  const [askingOff, setAskingOff] = useState(false);
  if (!network?.offered) return null;
  if (leaving === "gone")
    // This page turned it off and lost World with it; what it last saw
    // (switch on, a code) no longer holds, and nothing here can change it.
    return (
      <div className="sign-in-network">
        <label>
          <input type="checkbox" role="switch" checked={false} disabled />
          <span>Let devices on my network connect</span>
        </label>
        <p role="status">
          Turned off, so this device is disconnected. Turn it back on from the
          computer running World.
        </p>
      </div>
    );
  const apply = (on: boolean, cutsThisPage = false) => {
    setAskingOff(false);
    setBusy(true);
    setError("");
    if (cutsThisPage) setLeaving("sent");
    void networkAccessControl
      .set(on)
      .then((problem) => {
        // Losing World on the way is what turning it off here does.
        if (cutsThisPage && !networkAccessControl.connected()) return;
        if (problem && cutsThisPage) setLeaving("no");
        setError(problem ?? "");
      })
      .finally(() => setBusy(false));
  };
  return (
    <div className="sign-in-network">
      <label>
        <input
          type="checkbox"
          role="switch"
          checked={network.on && !askingOff}
          disabled={busy || askingOff}
          onChange={(event) => {
            const on = event.target.checked;
            if (!on && reachesOverNetwork(location.hostname))
              setAskingOff(true);
            else apply(on);
          }}
        />
        <span>Let devices on my network connect</span>
      </label>
      {askingOff ? (
        <div role="alert" className="sign-in-network-warning">
          <p>
            This device seems to reach World over your network. Turning this off
            disconnects it now; turn it back on from the computer running World.
          </p>
          <button type="button" onClick={() => apply(false, true)}>
            Turn off
          </button>
          <button type="button" onClick={() => setAskingOff(false)}>
            Keep on
          </button>
        </div>
      ) : (
        <p className="sign-in-muted">
          Anyone on this network can then see the sign-in page. Use it at home,
          not on public Wi-Fi.
        </p>
      )}
      {error ? <p role="alert">{error}</p> : null}
    </div>
  );
}

/** Add a device: the network switch, then one code. */
export function AddDevice({
  client = signInClient,
}: {
  client?: SignInClient;
}) {
  // A new code once World publishes the switch changed: its addresses
  // follow the listeners.
  const on = usePublishedNetworkAccess()?.on ?? null;
  const connected = useConnected();
  const [leaving, setLeaving] = useState<TurnedOffHere>("no");
  useEffect(() => {
    setLeaving((now) => turnedOffHere(now, connected));
  }, [connected, leaving]);
  return (
    <div className="sign-in-step">
      <NetworkSwitch leaving={leaving} setLeaving={setLeaving} />
      {leaving === "gone" ? null : (
        <PairingCode key={String(on)} client={client} />
      )}
    </div>
  );
}

/** One code, shown at once and cancelled when this closes. */
function PairingCode({ client }: { client: SignInClient }) {
  const [round, setRound] = useState(0);
  const [shown, setShown] = useState<Shown>({ step: "loading" });
  const [address, setAddress] = useState(0);

  useEffect(() => {
    let open = true;
    let timer: number | undefined;
    let started: Pairing | null = null;
    setShown({ step: "loading" });
    setAddress(0);
    void client.startPairing().then(
      (pairing) => {
        started = pairing;
        if (!open) {
          void client.cancelPairing(pairing.id).catch(() => {});
          return;
        }
        setShown({
          step: "waiting",
          pairing,
          left: pairing.expires_in,
          codeOff: false,
        });
        timer = clock.setInterval(() => {
          void client.pairingState(pairing.id).then(
            (state) => {
              if (!open) return;
              if (state.state === "waiting") {
                setShown({
                  step: "waiting",
                  pairing,
                  left: state.expires_in,
                  codeOff: state.code_off,
                });
                return;
              }
              clock.clearInterval(timer);
              setShown(
                state.state === "used"
                  ? { step: "used", device: state.device }
                  : { step: "expired" },
              );
            },
            // One missed check is not news; the next one tells.
            () => {},
          );
        }, CHECK_MS);
      },
      (error: Error) => {
        if (open) setShown({ step: "failed", error: error.message });
      },
    );
    return () => {
      open = false;
      clock.clearInterval(timer);
      if (started) void client.cancelPairing(started.id).catch(() => {});
    };
  }, [client, round]);

  const again = (label: string) => (
    <button type="button" onClick={() => setRound((value) => value + 1)}>
      {label}
    </button>
  );

  if (shown.step === "loading")
    return (
      <div className="sign-in-step" role="status">
        Getting a code…
      </div>
    );
  if (shown.step === "failed")
    return (
      <div className="sign-in-step">
        <p role="alert">{shown.error}</p>
        {again("Try again")}
      </div>
    );
  if (shown.step === "used")
    return (
      <div className="sign-in-step sign-in-done" role="status">
        <Check size={28} aria-hidden="true" />
        <strong>{shown.device} is signed in</strong>
        {again("Add another")}
      </div>
    );
  if (shown.step === "expired")
    return (
      <div className="sign-in-step" role="status">
        <p>This code has expired.</p>
        {again("Show a new one")}
      </div>
    );

  const { pairing, left, codeOff } = shown;
  const target = pairing.addresses[address] ?? pairing.addresses[0];
  const code = codeOff ? (
    <p role="alert">
      Someone typed five wrong codes, so the code is off.{" "}
      {target ? "The QR code still works." : null}
    </p>
  ) : (
    <output className="sign-in-code" aria-label="6-digit code">
      {pairing.code.slice(0, 3)} {pairing.code.slice(3)}
    </output>
  );
  return (
    <div className="sign-in-step">
      {target ? (
        <div className="sign-in-add">
          <QrCode rows={target.qr} label="QR code that signs a device in" />
          <div className="sign-in-steps">
            <p>
              <strong>Scan this with your phone's camera.</strong>
            </p>
            <p>
              Or open <span className="sign-in-address">{target.origin}</span>{" "}
              on the other device and type:
            </p>
            {code}
          </div>
        </div>
      ) : (
        <>
          <p>
            <strong>Phones can't reach this World yet.</strong> It answers only
            on this computer.{" "}
            <a
              href="https://herdr.world/tutorial/#tailscale"
              target="_blank"
              rel="noopener noreferrer"
            >
              Set it up for your phone
            </a>
          </p>
          <p>
            In another browser on this computer, open{" "}
            <span className="sign-in-address">{pairing.local}</span> and type:
          </p>
          {code}
        </>
      )}
      {pairing.addresses.length > 1 ? (
        <label className="sign-in-other">
          Phone can't open it? Try another address{" "}
          <select
            value={address}
            onChange={(event) => setAddress(Number(event.target.value))}
          >
            {pairing.addresses.map(({ origin }, index) => (
              <option key={origin} value={index}>
                {origin}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <p className="sign-in-muted">
        Works once. {minutes(left)} left. Keep this open until it signs in.
      </p>
    </div>
  );
}
