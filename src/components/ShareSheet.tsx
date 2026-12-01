"use client";

import { useMemo, useState } from "react";
import type { Activity } from "@/lib/domain/types";
import { inviteMessage, shareText, type InviteTone } from "@/lib/social/invite";
import { Segmented, Sheet, toast } from "./ui";

/** Share via the device share sheet or clipboard. Nothing is sent automatically. */
export function ShareSheet({ open, onClose, activity, when }: { open: boolean; onClose: () => void; activity: Activity; when?: string }) {
  const [tone, setTone] = useState<InviteTone>("casual");
  const url = typeof window !== "undefined" ? `${window.location.origin}/activity/${encodeURIComponent(activity.id)}` : "";
  const msg = useMemo(() => inviteMessage(activity, { tone, when }), [activity, tone, when]);
  const [text, setText] = useState(msg);
  const [touched, setTouched] = useState(false);
  const value = touched ? text : msg;

  async function share() {
    const data = { title: activity.name, text: value, url };
    try {
      if (navigator.share) {
        await navigator.share(data);
        return;
      }
    } catch {
      /* cancelled — fall back to copy */
    }
    await copy();
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(`${value}\n${url}`);
      toast("Copied to clipboard");
    } catch {
      toast("Couldn't copy — select the text instead");
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Share or invite">
      <div className="space-y-4">
        <p className="text-sm text-muted">Weekend never contacts anyone for you — this just prepares a message you can send yourself.</p>
        <Segmented
          label="Message style"
          value={tone}
          onChange={(t) => {
            setTone(t);
            setTouched(false);
          }}
          options={[
            { value: "casual", label: "Casual" },
            { value: "keen", label: "Keen" },
            { value: "group", label: "Group chat" },
          ]}
        />
        <textarea
          className="input min-h-[120px]"
          value={value}
          onChange={(e) => {
            setText(e.target.value);
            setTouched(true);
          }}
          aria-label="Invitation message"
        />
        <div className="text-xs text-muted">{shareText(activity)}</div>
        <div className="flex flex-wrap justify-end gap-2">
          <button className="btn-ghost" onClick={copy}>
            Copy
          </button>
          <button className="btn-primary" onClick={share}>
            Share…
          </button>
        </div>
      </div>
    </Sheet>
  );
}
