import "./chatLoading.css";

/**
 * Chat's loading state, drawn where the messages will appear (#1847): three
 * quiet placeholder bubbles, the way a conversation's first lines sit, and
 * no text over anything else. The Inspector's own loading frame and a window
 * still deciding whether Chat can open show the same placeholders, so an
 * agent's window looks the same from its first frame.
 */
export function ChatLoadingMessages() {
  return (
    <div
      className="chat-loading"
      role="status"
      aria-label="Loading conversation"
    >
      <span className="chat-loading-bubble is-them" />
      <span className="chat-loading-bubble is-you" />
      <span className="chat-loading-bubble is-them is-long" />
    </div>
  );
}

/** Chat's frame before it can read: placeholders and a disabled composer. */
export function ChatLoadingFrame() {
  return (
    <div className="chat-loading-frame" aria-busy="true">
      <ChatLoadingMessages />
      <div className="chat-loading-composer" aria-hidden="true">
        <span>Message</span>
      </div>
    </div>
  );
}
