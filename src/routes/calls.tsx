import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { CoinChip, LightScreen, ScreenHeader, TabBar } from "@/components/discover/TabBar";
import { APP_NAME } from "@/lib/character";
import { listChats, type ChatRow } from "@/lib/chat-list";
import { ageConfirmed, switchChat } from "@/lib/device";
import { voiceName } from "@/lib/voices";
import { refreshWallet, useWallet } from "@/lib/wallet-client";
import { Avatar } from "./chats";

export const Route = createFileRoute("/calls")({
  head: () => ({
    meta: [{ title: `Calls · ${APP_NAME}` }, { name: "robots", content: "noindex" }],
  }),
  component: CallsPage,
});

function CallsPage() {
  const navigate = useNavigate();
  const wallet = useWallet();
  const [rows, setRows] = useState<ChatRow[] | null>(null);

  useEffect(() => {
    if (!ageConfirmed()) {
      navigate({ to: "/welcome" });
      return;
    }
    void refreshWallet();
    listChats()
      .then(setRows)
      .catch(() => setRows([]));
  }, [navigate]);

  async function go(id: string, open: "call" | "voicemails") {
    await switchChat(id);
    navigate({ to: "/", search: { open } as never });
  }

  return (
    <LightScreen>
      <ScreenHeader
        title="Calls"
        right={wallet.enabled ? <CoinChip balance={wallet.balance} /> : null}
      />
      <div className="flex-1 overflow-y-auto px-4 pb-4">
        <p className="mt-0 mb-3 text-sm text-[#5B5670]">
          Call her in her own voice, or hear the voicemails she left you.
        </p>
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {rows?.map((r) => (
            <li
              key={r.id}
              className="flex items-center gap-3 rounded-[20px] bg-white p-3 shadow-[0_2px_8px_rgba(40,20,90,.06)]"
            >
              <Avatar row={r} size={52} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-base font-extrabold">{r.persona.name}</span>
                <span className="block text-xs font-semibold text-[#8A86A0]">
                  {voiceName(r.voice)} voice
                </span>
              </span>
              <button
                onClick={() => void go(r.id, "voicemails")}
                aria-label={`${r.persona.name}'s voicemails`}
                className="grid h-11 w-11 place-items-center rounded-full border-0 bg-[#F3EEFF]"
              >
                <svg
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#7B2FF2"
                  strokeWidth="2.2"
                  aria-hidden="true"
                >
                  <circle cx="6.5" cy="12" r="3.5" />
                  <circle cx="17.5" cy="12" r="3.5" />
                  <path d="M6.5 15.5h11" />
                </svg>
              </button>
              <button
                onClick={() => void go(r.id, "call")}
                aria-label={`Call ${r.persona.name}`}
                className="grid h-11 w-11 place-items-center rounded-full border-0 bg-[#2F8CF0]"
              >
                <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    d="M6.6 3.5 9 3l2 4.6-2 1.6a12 12 0 0 0 5.8 5.8l1.6-2 4.6 2-.5 2.4c-.2 1.1-1.2 1.9-2.3 1.8C10.6 18.7 5.3 13.4 4.8 5.8c-.1-1.1.7-2.1 1.8-2.3z"
                    fill="#fff"
                  />
                </svg>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <TabBar active="calls" />
    </LightScreen>
  );
}
