import { useState } from "react";
import {
  CHAT_NATIVE_SENDS_DEFAULT,
  type ChatNativeSends,
} from "../../../../shared/worldShares";
import {
  setChatNativeSends,
  useStoredChatNativeSends,
} from "./chatSendsCommand";
import "./chatShares.css";

const OPTIONS: { value: ChatNativeSends; label: string; detail: string }[] = [
  {
    value: "wait",
    label: "Wait for Share to Chat",
    detail:
      "Chat shows a card for each file an agent sends; it appears in Chat when you choose Share to Chat.",
  },
  {
    value: "chat",
    label: "Show in Chat",
    detail:
      "A file sent by an agent World verified appears in Chat right away, shown in place. A send World cannot verify still waits for Share to Chat.",
  },
];

/**
 * Settings → Agents → Files your agents send (#1983). It shows World's
 * stored choice and changes it through a World command; every browser
 * follows World's next publication.
 */
export default function ChatSendsPage() {
  const stored = useStoredChatNativeSends();
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const shown = stored ?? CHAT_NATIVE_SENDS_DEFAULT;
  const choose = async (value: ChatNativeSends) => {
    if (value === shown || saving) return;
    setSaving(true);
    setMessage(null);
    setMessage(await setChatNativeSends(stored, value));
    setSaving(false);
  };
  return (
    <div className="chat-sends-settings">
      <p className="chat-sends-hint">
        When an agent sends you a file through its harness, Chat can show it
        right away or wait until you share it.
      </p>
      <div role="radiogroup" aria-label="Files your agents send">
        {OPTIONS.map((option) => (
          <label key={option.value} className="chat-sends-option">
            <input
              type="radio"
              name="chat-native-sends"
              value={option.value}
              checked={shown === option.value}
              disabled={saving}
              onChange={() => void choose(option.value)}
            />
            <span>
              {option.label}
              <span className="chat-sends-hint"> {option.detail}</span>
            </span>
          </label>
        ))}
      </div>
      {message ? (
        <p className="chat-sends-error" role="alert">
          {message}
        </p>
      ) : null}
    </div>
  );
}
