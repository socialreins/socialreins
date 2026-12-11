"use client";

import { useId, useState, type ReactNode } from "react";
import { isFailure, problemText } from "@/components/team-ui";
import { setTelegramInbox, telegramMessages, type Connection } from "@/lib/connections";

// A Telegram chat's inbox switch, inside its settings dialog. Off for a new chat: Telegram sends brain what people write to
// the bot and the comments in the channel's discussion group, from the moment it is on (Telegram keeps no history).
export function TelegramInboxSettings({ connection: c, canManage, onSaved }: { connection: Connection; canManage: boolean; onSaved: (c: Connection) => void }) {
  const id = useId();
  const [on, setOn] = useState(c.telegram_inbox === true);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ReactNode>(null);

  async function flip(next: boolean) {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    const r = await setTelegramInbox(c.id, next);
    setBusy(false);
    if (isFailure(r)) return setProblem(r === "invalid_token" ? "Telegram no longer accepts the bot's token. Connect the chat again with Reconnect below." : (telegramMessages[r] ?? problemText(r)));
    setOn(r.enabled);
    onSaved({ ...c, telegram_inbox: r.enabled });
  }

  return (
    <div className="grid gap-2" role="group" aria-labelledby={`${id}-title`}>
      <p id={`${id}-title`} className="font-bold">
        Telegram inbox
      </p>
      <p id={`${id}-note`} className="text-sm text-ink-soft">
        New messages to the bot and comments in the channel&apos;s discussion group arrive in your inbox from the moment this is on, and you can reply and react to them. Telegram keeps no history, so nothing older appears. For reactions the bot must be an
        administrator of the group.
      </p>
      <label className="flex items-center gap-2">
        <input type="checkbox" role="switch" checked={on} disabled={!canManage || busy} aria-describedby={`${id}-note`} onChange={(e) => flip(e.target.checked)} />
        {busy ? "Saving..." : "Read this chat's inbox"}
      </label>
      {problem && (
        <p role="alert" className="waitlist-error">
          {problem}
        </p>
      )}
    </div>
  );
}
