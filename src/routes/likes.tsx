import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { CoinChip, LightScreen, ScreenHeader, TabBar } from "@/components/discover/TabBar";
import { APP_NAME } from "@/lib/character";
import { listChats, type ChatRow } from "@/lib/chat-list";
import { ageConfirmed, switchChat } from "@/lib/device";
import { cardTags } from "@/lib/discover";
import { personaAge } from "@/lib/persona";
import { refreshWallet, useWallet } from "@/lib/wallet-client";

export const Route = createFileRoute("/likes")({
  head: () => ({
    meta: [{ title: `Likes · ${APP_NAME}` }, { name: "robots", content: "noindex" }],
  }),
  component: LikesPage,
});

function LikesPage() {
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

  return (
    <LightScreen>
      <ScreenHeader
        title="Likes"
        right={wallet.enabled ? <CoinChip balance={wallet.balance} /> : null}
      />
      <div className="flex-1 overflow-y-auto px-4 pb-4">
        <p className="mt-0 mb-3 text-sm text-[#5B5670]">
          Everyone you've matched with. Tap to chat.
        </p>
        <div className="grid grid-cols-2 gap-3">
          {rows?.map((r) => {
            const [, tag] = cardTags(r.persona); // her location, never her ethnicity
            return (
              <button
                key={r.id}
                onClick={() => void switchChat(r.id).then(() => navigate({ to: "/" }))}
                className="relative aspect-[3/4] overflow-hidden rounded-[22px] border-0 bg-[#C9C4DE] p-0 text-left text-white shadow-[0_6px_18px_rgba(40,20,90,.12)]"
              >
                {r.portrait && (
                  <img
                    src={r.portrait}
                    alt=""
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                )}
                <span className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/60 to-transparent" />
                <span className="absolute bottom-3 left-3 right-3">
                  <span className="block text-lg font-extrabold">
                    {r.persona.name}, {personaAge(r.persona)}
                  </span>
                  <span className="mt-1 inline-block rounded-lg bg-[#2F8CF0] px-2 py-0.5 text-[11px] font-bold">
                    {tag}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        {rows && rows.length <= 1 && (
          <button
            onClick={() => navigate({ to: "/discover" })}
            className="mt-5 h-12 w-full rounded-full border-0 bg-[#7B2FF2] text-[15px] font-extrabold text-white"
          >
            Swipe on Discover
          </button>
        )}
      </div>
      <TabBar active="likes" />
    </LightScreen>
  );
}
