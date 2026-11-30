import { useEffect, useRef, useState, type FormEvent } from "react";
import type { ChatMessageDto } from "@fitcheck/shared";
import { api, errorMessage } from "../lib/api";
import { useRealtime } from "../context/RealtimeContext";
import { useToast } from "../context/ToastContext";
import { clockTime } from "../lib/format";

const SUGGESTIONS = ["My neck feels stiff", "I'm feeling stressed", "How can I avoid eye strain?", "Any tip for right now?"];

export function ChatPage() {
  const { socket, connected } = useRealtime();
  const toast = useToast();
  const [messages, setMessages] = useState<ChatMessageDto[]>([]);
  const [text, setText] = useState("");
  const [pending, setPending] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.chatHistory().then(setMessages).catch((err) => toast("error", "Couldn't load the chat", errorMessage(err)));
  }, [toast]);

  useEffect(() => {
    if (!socket) return;
    return socket.subscribe((m) => {
      if (m.type === "chat.pending") setPending(true);
      if (m.type === "chat.reply") {
        setPending(false);
        setMessages((prev) => (prev.some((x) => x.id === m.message.id) ? prev : [...prev, m.message]));
      }
      if (m.type === "chat.error") {
        setPending(false);
        toast("error", "Assistant", m.error);
      }
    });
  }, [socket, toast]);

  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [messages, pending]);

  function send(value: string) {
    const trimmed = value.trim();
    if (!trimmed || !socket) return;
    if (!socket.send({ type: "chat", text: trimmed })) {
      toast("error", "Not connected", "Reconnecting to the server. Try again in a moment.");
      return;
    }
    setMessages((prev) => [...prev, { id: `local-${Date.now()}`, role: "user", content: trimmed, createdAt: new Date().toISOString() }]);
    setText("");
    setPending(true);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    send(text);
  }

  function tip() {
    if (socket?.send({ type: "tip", reason: "manual" })) setPending(true);
  }

  async function clear() {
    try {
      await api.clearChat();
      setMessages([]);
    } catch (err) {
      toast("error", "Couldn't clear the chat", errorMessage(err));
    }
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Wellness Assistant</h1>
          <p className="muted">Tips based on your mood, session time and posture.</p>
        </div>
        <div className="row">
          <button className="btn" onClick={tip} disabled={!connected || pending}>
            Give me a tip
          </button>
          {messages.length > 0 && (
            <button className="btn btn-ghost" onClick={() => void clear()}>
              Clear history
            </button>
          )}
        </div>
      </div>
      <div className="card chat-card">
        <div className="chat-log" ref={logRef} aria-live="polite">
          {messages.length === 0 && !pending && (
            <div className="chat-empty">
              <p>Ask anything about posture, breaks, eye strain or how you feel. Examples:</p>
              <div className="chips">
                {SUGGESTIONS.map((s) => (
                  <button key={s} className="chip" onClick={() => send(s)} disabled={!connected}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}
          {messages.map((m) => (
            <div key={m.id} className={`bubble bubble-${m.role}`}>
              <div className="bubble-head">
                <strong>{m.role === "user" ? "You" : "Assistant"}</strong>
                <span className="bubble-time">{clockTime(m.createdAt)}</span>
              </div>
              <p>{m.content}</p>
            </div>
          ))}
          {pending && <p className="muted small">Assistant is typing...</p>}
        </div>
        <form className="chat-input" onSubmit={submit}>
          <input
            value={text}
            maxLength={1000}
            onChange={(e) => setText(e.target.value)}
            placeholder={connected ? "Type a message..." : "Connecting..."}
            disabled={!connected}
            aria-label="Message"
          />
          <button className="btn btn-primary" disabled={!connected || !text.trim()}>
            Send
          </button>
        </form>
        <p className="muted small disclaimer">The assistant gives general wellness tips, not medical advice. Messages are stored encrypted.</p>
      </div>
    </div>
  );
}
