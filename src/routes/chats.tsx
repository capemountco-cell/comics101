import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { CoinChip, LightScreen, ScreenHeader, TabBar } from "@/components/discover/TabBar";
import { APP_NAME } from "@/lib/character";
import { isUnread, listChats, preview, when, type ChatRow } from "@/lib/chat-list";
import { ageConfirmed, switchChat } from "@/lib/device";
import { personaAge } from "@/lib/persona";
import { refreshWallet, useWallet } from "@/lib/wallet-client";

export const Route = createFileRoute("/chats")({
  head: () => ({
    meta: [{ title: `Chats · ${APP_NAME}` }, { name: "robots", content: "noindex" }],
  }),
  component: ChatsPage,
});

function ChatsPage() {
  const navigate = useNavigate();
  const wallet = useWallet();
  const [rows, setRows] = useState<ChatRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!ageConfirmed()) {
      navigate({ to: "/welcome" });
      return;
    }
    void refreshWallet();
    listChats()
      .then(setRows)
      .catch(() => setError("Your chats couldn't be read on this device."));
  }, [navigate]);

  async function open(id: string) {
    try {
      await switchChat(id);
      navigate({ to: "/" });
    } catch {
      setError("That chat couldn't open on this device.");
    }
  }

  const matches = rows?.filter((r) => !r.last) ?? [];
  const talking = rows?.filter((r) => r.last) ?? [];

  return (
    <LightScreen>
      <ScreenHeader
        title="Chats"
        right={wallet.enabled ? <CoinChip balance={wallet.balance} /> : null}
      />
      <div className="flex-1 overflow-y-auto px-4 pb-4">
        {error && <p className="text-sm font-semibold text-[#B4236F]">{error}</p>}
        {matches.length > 0 && (
          <>
            <div className="mb-2 text-xs font-extrabold tracking-[.06em] text-[#5B5670] uppercase">
              New matches
            </div>
            <div className="-mx-4 mb-4 flex gap-3 overflow-x-auto px-4 pb-1">
              {matches.map((r) => (
                <button
                  key={r.id}
                  onClick={() => void open(r.id)}
                  className="flex w-[84px] shrink-0 flex-col items-center gap-1.5 border-0 bg-transparent p-0"
                >
                  <Avatar row={r} size={80} ring />
                  <span className="max-w-full truncate text-[13px] font-bold">
                    {r.persona.name}
                  </span>
                </button>
              ))}
            </div>
          </>
        )}
        <div className="mb-2 text-xs font-extrabold tracking-[.06em] text-[#5B5670] uppercase">
          Messages
        </div>
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {talking.map((r) => {
            const unread = isUnread(r);
            return (
              <li key={r.id}>
                <button
                  onClick={() => void open(r.id)}
                  className="flex w-full items-center gap-3 rounded-[20px] border-0 bg-white p-3 text-left shadow-[0_2px_8px_rgba(40,20,90,.06)]"
                >
                  <Avatar row={r} size={56} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2">
                      <span className="flex-1 truncate text-base font-extrabold">
                        {r.persona.name}, {personaAge(r.persona)}
                      </span>
                      <span className="shrink-0 text-xs font-semibold text-[#8A86A0]">
                        {when(r.last?.createdAt)}
                      </span>
                    </span>
                    <span className="mt-0.5 flex items-center gap-2">
                      <span
                        className={`min-w-0 flex-1 truncate text-sm ${unread ? "font-bold text-[#111]" : "text-[#5B5670]"}`}
                      >
                        {preview(r.last)}
                      </span>
                      {unread && (
                        <span
                          aria-label="New message"
                          className="size-2.5 shrink-0 rounded-full bg-[#7B2FF2]"
                        />
                      )}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {rows && rows.length === 1 && (
          <button
            onClick={() => navigate({ to: "/discover" })}
            className="mt-5 h-12 w-full rounded-full border-0 bg-[#7B2FF2] text-[15px] font-extrabold text-white"
          >
            Find more matches on Discover
          </button>
        )}
      </div>
      <TabBar active="chats" />
    </LightScreen>
  );
}

// The ring is drawn inside her size (border + gap), so a scrolling row can't clip it.
export function Avatar({ row, size, ring }: { row: ChatRow; size: number; ring?: boolean }) {
  return (
    <span
      className={`block shrink-0 rounded-full ${ring ? "border-[3px] border-[#E556B4] p-[3px]" : ""}`}
      style={{ width: size, height: size }}
    >
      <span className="grid size-full place-items-center overflow-hidden rounded-full bg-[#C9C4DE] text-xl font-extrabold text-white">
        {row.portrait ? (
          <img src={row.portrait} alt="" className="block size-full object-cover" />
        ) : (
          row.persona.name.slice(0, 1)
        )}
      </span>
    </span>
  );
}
