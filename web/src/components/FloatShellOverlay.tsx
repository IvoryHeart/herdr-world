import { useEffect, useRef, useState } from "react";
import { Terminal, type ITheme } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { Power, X } from "lucide-react";
import { bridge, type BridgeControlMsg, type ConnectionStatus } from "../api";
import { TERMINAL_FONT_FAMILY, terminalFontOptions } from "../appearance";
import { isMobileLayout } from "../layoutPreferences";
import { pluginActionShortcut } from "../pluginActionShortcuts";
import { store } from "../store";
import {
  coreAlsoEndedText,
  type CoreAlsoEnded,
} from "../../../shared/coreKill";
import { confirmCoreKill } from "../world/CoreKillConfirm";
import { coreKillConfirmation, coreKillPlan } from "../world/coreControl";
import {
  type FloatShellAuthority,
  floatShellAuthority,
  type FloatShellTarget,
  hideFloatShell,
  useFloatShellTarget,
} from "../world/floatShell";
import {
  ShareDriveGuard,
  type ShareDriveGate,
} from "../world/sharing/ShareDriveGuard";
import { FloatShellInput } from "./floatShellInput";
import type { PublishedShares } from "../world/sharing/sharePending";

const RESIZE_DEBOUNCE_MS = 150;
const TRANSPORT_LOST = "World's connection was lost; open the shell again";
const NOT_READY = "That host is not connected right now; try again";

type Phase =
  | { kind: "opening" }
  | { kind: "open"; created: boolean }
  | { kind: "closed"; reason: string };

function base64(bytes: Uint8Array): string {
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text);
}

function fromBase64(data: string): Uint8Array {
  const text = atob(data);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Loaded with `PopupOverlay`'s chunk and after TerminalView's, whose styles
 * carry xterm's (see App.tsx), so it adds no asset of its own.
 *
 * World's float shell on herdr-core, over whatever view is open: the
 * equivalent of the TUI's Herdr Float popup, which core has no notion of.
 * Hiding leaves the shell running for the next open; **End shell** ends it.
 */
export function FloatShellOverlay({
  terminalTheme,
  terminalFontFamily = TERMINAL_FONT_FAMILY,
  terminalFontScale,
  authority = floatShellAuthority,
  driveSource,
}: {
  terminalTheme: ITheme;
  terminalFontFamily?: string;
  terminalFontScale: number;
  /** Where Open again takes its authority; tests replace it. */
  authority?: FloatShellAuthority;
  /** Where a shared container's driving is published; tests replace it. */
  driveSource?: PublishedShares;
}) {
  const target = useFloatShellTarget();
  if (!target) return null;
  return (
    <FloatShellWindow
      // A new target (another room, or a reconnected core) is a new view.
      key={`${target.connectionId}:${target.generation}:${target.terminalId}`}
      target={target}
      authority={authority}
      terminalTheme={terminalTheme}
      terminalFontFamily={terminalFontFamily}
      terminalFontScale={terminalFontScale}
      driveSource={driveSource}
    />
  );
}

type FloatShellWindowProps = {
  target: FloatShellTarget;
  authority: FloatShellAuthority;
  terminalTheme: ITheme;
  terminalFontFamily: string;
  terminalFontScale: number;
  driveSource?: PublishedShares | undefined;
};

/**
 * The room's shell. In a shared container it takes keys only while this
 * World's person drives it (share-world D9): the view stays readable and
 * shows who drives; any other host's shell is unchanged.
 */
function FloatShellWindow(props: FloatShellWindowProps) {
  const [address, setAddress] = useState<string | null>(null);
  return (
    <ShareDriveGuard
      target={{
        connectionId: props.target.connectionId,
        // Unknown until Open answers: a shared shell stays closed till then.
        terminal: address,
        agent: false,
      }}
      {...(props.driveSource ? { source: props.driveSource } : {})}
    >
      {(gate) => (
        <FloatShellView {...props} gate={gate} onOpened={setAddress} />
      )}
    </ShareDriveGuard>
  );
}

function FloatShellView({
  target,
  authority,
  terminalTheme,
  terminalFontFamily,
  terminalFontScale,
  gate,
  onOpened,
}: FloatShellWindowProps & {
  gate: ShareDriveGate | null;
  /** The shell's core address, once it is open. */
  onOpened: (address: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const termRef = useRef<Terminal | null>(null);
  const streamRef = useRef<string | null>(null);
  /** The shell's core address, for the plan of what ends with it. */
  const addressRef = useRef<string | null>(null);
  // The first open uses the generation the person clicked; Open again takes
  // the connection's current one, and the service rechecks the room.
  const generationRef = useRef(target.generation);
  const [phase, setPhase] = useState<Phase>({ kind: "opening" });
  const [attempt, setAttempt] = useState(0);
  // A shared container's shell takes keys only from its driver, from the
  // very first key: the gate is read at the key, never after an effect.
  const notDriving = gate !== null && !gate.typing;
  const gateRef = useRef(gate);
  gateRef.current = gate;
  const [refused, setRefused] = useState("");

  useEffect(() => {
    if (termRef.current) termRef.current.options.theme = terminalTheme;
  }, [terminalTheme]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const returnFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const term = new Terminal({
      cursorBlink: true,
      fontFamily: terminalFontFamily,
      ...terminalFontOptions(isMobileLayout(), terminalFontScale),
      theme: terminalTheme,
      allowProposedApi: true,
      macOptionIsMeta: true,
      scrollback: 5000,
      disableStdin: gateRef.current !== null && !gateRef.current.typing,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(container);
    fit.fit();
    termRef.current = term;
    let disposed = false;
    let stream: string | null = null;
    /** This attempt's own state, read by callbacks React state can't reach. */
    let view: "opening" | "open" | "closed" = "opening";

    const input = new FloatShellInput(
      async (bytes) => {
        await bridge.call("world.float.input", {
          stream,
          data: base64(bytes),
        });
      },
      () => Boolean(stream) && !disposed,
      (error) =>
        store.notify({
          kind: "error",
          message: "Float shell input was not sent",
          detail: messageOf(error),
        }),
    );
    const encoder = new TextEncoder();
    /** Whether keys may go now; says why not when they may not. */
    const mayType = () => {
      const held = gateRef.current;
      if (held === null || held.typing) return true;
      setRefused(`Not sent: ${held.reason}`);
      return false;
    };
    const onData = term.onData((data) => {
      if (!stream || !mayType()) return;
      void input.push(encoder.encode(data));
    });
    const onBinary = term.onBinary((data) => {
      if (!stream || !mayType()) return;
      void input.push(Uint8Array.from(data, (c) => c.charCodeAt(0) & 0xff));
    });
    // The toggle that opened it hides it again, as in Herdr Float.
    term.attachCustomKeyEventHandler((event) => {
      if (event.type === "keydown" && pluginActionShortcut(event)) {
        event.preventDefault();
        hideFloatShell();
        return false;
      }
      // A key refused in a shared shell says so, even with input disabled.
      if (event.type === "keydown") mayType();
      return true;
    });

    const retire = () => {
      view = "closed";
      stream = null;
      streamRef.current = null;
      input.clear();
    };
    // The service leaves this socket's views when the socket closes, so a
    // lost connection (a phone resuming) ends this view: no push can say so.
    const offStatus = bridge.onStatus((status: ConnectionStatus) => {
      if (status === "connected" || disposed || view === "closed") return;
      retire();
      setPhase({ kind: "closed", reason: TRANSPORT_LOST });
    });

    const offControl = bridge.onControl((control: BridgeControlMsg) => {
      const push = control;
      if (!stream || push.stream !== stream) return;
      if (push.type === "float_output" && typeof push.data === "string") {
        // Bytes, not text: xterm joins a character split across pushes.
        term.write(fromBase64(push.data));
      } else if (push.type === "float_closed") {
        retire();
        if (push.ended) {
          // The shell itself ended (exit, or End shell): nothing to show.
          hideFloatShell();
          return;
        }
        setPhase({ kind: "closed", reason: push.reason ?? "Stream closed" });
      }
    });

    const dims = fit.proposeDimensions();
    bridge
      .call("world.float.open", {
        connection_id: target.connectionId,
        connection_generation: generationRef.current,
        terminal_id: target.terminalId,
        room: target.room,
        cols: dims?.cols ?? term.cols,
        rows: dims?.rows ?? term.rows,
      })
      .then((opened: { stream: string; address: string; created: boolean }) => {
        if (disposed || view === "closed") {
          void bridge
            .call("world.float.hide", { stream: opened.stream })
            .catch(() => {});
          return;
        }
        stream = opened.stream;
        streamRef.current = opened.stream;
        addressRef.current = opened.address;
        onOpened(opened.address);
        view = "open";
        setPhase({ kind: "open", created: opened.created });
        fit.fit();
        const settled = fit.proposeDimensions();
        if (
          settled &&
          dims &&
          (settled.cols !== dims.cols || settled.rows !== dims.rows)
        )
          void bridge
            .call("world.float.resize", { stream, ...settled })
            .catch(() => {});
        term.focus();
      })
      .catch((error: unknown) => {
        if (disposed || view === "closed") return;
        view = "closed";
        setPhase({ kind: "closed", reason: messageOf(error) });
      });

    let resizeTimer: ReturnType<typeof setTimeout> | null = null;
    const resizeObserver = new ResizeObserver(() => {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        fit.fit();
        const next = fit.proposeDimensions();
        if (!next || !stream) return;
        void bridge
          .call("world.float.resize", { stream, ...next })
          .catch(() => {});
      }, RESIZE_DEBOUNCE_MS);
    });
    resizeObserver.observe(container);
    term.focus();

    return () => {
      disposed = true;
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeObserver.disconnect();
      offControl();
      offStatus();
      onData.dispose();
      onBinary.dispose();
      // Hiding leaves the shell running; only this view goes.
      if (stream)
        void bridge.call("world.float.hide", { stream }).catch(() => {});
      stream = null;
      streamRef.current = null;
      term.dispose();
      termRef.current = null;
      if (returnFocus?.isConnected) returnFocus.focus();
    };
    // Theme updates in place; a font change applies to the next open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  useEffect(() => {
    if (termRef.current) termRef.current.options.disableStdin = notDriving;
    if (!notDriving) setRefused("");
  }, [notDriving, attempt]);

  /** Open again: the connection's current authority, never a retired one. */
  const reopen = () => {
    const generation = authority(target.connectionId);
    if (generation === null) {
      setPhase({ kind: "closed", reason: NOT_READY });
      return;
    }
    generationRef.current = generation;
    setPhase({ kind: "opening" });
    setAttempt((value) => value + 1);
  };

  /**
   * Core ends whatever was started in the shell with it (M7), so, as for
   * any core kill, everything that would end is named and confirmed first;
   * the service refuses if more would end now.
   */
  const endShell = async () => {
    const stream = streamRef.current;
    const address = addressRef.current;
    if (!stream || !address) return hideFloatShell();
    try {
      const plan = await coreKillPlan(
        {
          connectionId: target.connectionId,
          generation: generationRef.current,
        },
        { terminals: [address] },
      );
      if (
        plan.descendants.length &&
        !(await confirmCoreKill({
          title: "End shell",
          message: `End the shell of ${target.label}? What was started in it ends too.`,
          confirmLabel: "End shell",
          plan,
        }))
      )
        return;
      const result = (await bridge.call("world.float.stop", {
        stream,
        confirmation: coreKillConfirmation(plan),
      })) as { alsoEnded?: CoreAlsoEnded[] } | null;
      const alsoEnded = coreAlsoEndedText(result?.alsoEnded);
      if (alsoEnded)
        store.notify({
          kind: "error",
          message: "More ended than you confirmed",
          detail: alsoEnded,
        });
    } catch (error) {
      store.notify({
        kind: "error",
        message: "The float shell was not ended",
        detail: messageOf(error),
      });
    }
  };

  const title = `Shell · ${target.label}`;
  return (
    <div
      className="float-shell-backdrop"
      onPointerDown={(event) => {
        // Outside the window hides it; the shell keeps running.
        if (event.target === event.currentTarget) hideFloatShell();
      }}
    >
      <section
        className="float-shell-window"
        role="dialog"
        aria-label={title}
        data-phase={phase.kind}
      >
        <header className="float-shell-head">
          <span className="float-shell-title">{title}</span>
          {phase.kind === "opening" ? (
            <span className="float-shell-note">Opening…</span>
          ) : null}
          {phase.kind === "closed" ? (
            <button
              type="button"
              className="float-shell-action"
              onClick={reopen}
            >
              Open again
            </button>
          ) : null}
          <button
            type="button"
            className="float-shell-action"
            disabled={phase.kind !== "open"}
            title="End this room's shell and whatever runs in it"
            onClick={() => void endShell()}
          >
            <Power size={13} aria-hidden="true" />
            <span>End shell</span>
          </button>
          <button
            type="button"
            className="float-shell-hide"
            aria-label="Hide shell"
            title="Hide: the shell keeps running"
            onClick={hideFloatShell}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </header>
        {phase.kind === "closed" ? (
          <p className="float-shell-reason" role="status">
            {phase.reason}
          </p>
        ) : null}
        {gate?.bar}
        {refused && notDriving ? (
          <p className="float-shell-reason" role="status">
            {refused}
          </p>
        ) : null}
        <div ref={containerRef} className="float-shell-screen" />
      </section>
    </div>
  );
}
