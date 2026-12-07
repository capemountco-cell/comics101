import { Link } from "@tanstack/react-router";

/** The bottom tab bar of the Discover-style screens (light, playful). */
export function TabBar({
  active,
  dot,
}: {
  active: "discover" | "chats" | "calls" | "likes" | "me";
  dot?: boolean;
}) {
  const c = (k: string) => (k === active ? "#111" : "#B9B6C6");
  return (
    <nav
      aria-label="Main"
      className="grid grid-cols-5 px-2 pt-3"
      // Icons sit centred in the bar: the home indicator's inset is mostly empty space already.
      style={{ paddingBottom: "max(12px, calc(env(safe-area-inset-bottom) - 10px))" }}
    >
      <Link
        to="/discover"
        aria-label="Discover"
        aria-current={active === "discover" ? "page" : undefined}
        className="grid h-12 place-items-center"
      >
        {/* Female/male symbol, drawn heavy with a solid arrowhead to match the filled icons. */}
        <svg width="30" height="30" viewBox="0 0 24 24" aria-hidden="true">
          <g
            fill="none"
            stroke={c("discover")}
            strokeWidth="3.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="10" cy="12" r="4.6" />
            <path d="M10 16.6v5.4M6.8 19.6h6.4M13.4 8.6l4.4-4.4" />
          </g>
          <path d="M14.2 1.6h7.2a1 1 0 0 1 1 1v7.2z" fill={c("discover")} />
        </svg>
      </Link>
      <Link
        to="/calls"
        aria-label="Calls and voicemails"
        aria-current={active === "calls" ? "page" : undefined}
        className="grid h-12 place-items-center"
      >
        <svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M6.6 3.5 9 3l2 4.6-2 1.6a12 12 0 0 0 5.8 5.8l1.6-2 4.6 2-.5 2.4c-.2 1.1-1.2 1.9-2.3 1.8C10.6 18.7 5.3 13.4 4.8 5.8c-.1-1.1.7-2.1 1.8-2.3z"
            fill={c("calls")}
          />
        </svg>
      </Link>
      <Link
        to="/chats"
        aria-label="Chats"
        aria-current={active === "chats" ? "page" : undefined}
        className="relative grid h-12 place-items-center"
      >
        <svg width="30" height="30" viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M12 3c5 0 9 3.4 9 7.6s-4 7.6-9 7.6c-1 0-2-.1-2.9-.4L4.5 20l1.2-3.7C4 15 3 12.9 3 10.6 3 6.4 7 3 12 3z"
            fill={c("chats")}
          />
        </svg>
        {dot && <span className="absolute top-1.5 right-6 h-2.5 w-2.5 rounded-full bg-[#E556B4]" />}
      </Link>
      <Link
        to="/likes"
        aria-label="Likes"
        aria-current={active === "likes" ? "page" : undefined}
        className="grid h-12 place-items-center"
      >
        <svg width="30" height="30" viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M12 21C5 16.2 2 12.8 2 8.6 2 5.5 4.4 3 7.4 3c1.9 0 3.5 1 4.6 2.6C13.1 4 14.7 3 16.6 3 19.6 3 22 5.5 22 8.6c0 4.2-3 7.6-10 12.4z"
            fill={c("likes")}
          />
        </svg>
      </Link>
      <Link
        to="/settings"
        aria-label="Customize her"
        aria-current={active === "me" ? "page" : undefined}
        className="grid h-12 place-items-center"
      >
        <svg
          width="28"
          height="28"
          viewBox="0 0 24 24"
          fill="none"
          stroke={c("me")}
          strokeWidth="2.6"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M4 6h9M19 6h1M4 12h3M13 12h7M4 18h11M21 18h-1" />
          <circle cx="16" cy="6" r="2.6" fill={c("me")} />
          <circle cx="10" cy="12" r="2.6" fill={c("me")} />
          <circle cx="18" cy="18" r="2.6" fill={c("me")} />
        </svg>
      </Link>
    </nav>
  );
}

/** The page shell of the light screens. */
export function LightScreen({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="mx-auto flex h-[100dvh] max-w-[480px] flex-col overflow-hidden bg-[#EEEDF6] text-[#111]"
      style={{ fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif" }}
    >
      {children}
    </div>
  );
}

/** The coin gauge in the header: taps open the wallet in Me. */
export function CoinChip({ balance }: { balance: number }) {
  return (
    <Link
      to="/settings"
      aria-label={`Coins: ${balance}`}
      className="flex h-10 items-center gap-1.5 rounded-full bg-white px-3.5 text-sm font-extrabold text-[#4F7A0B] shadow-[0_2px_8px_rgba(40,20,90,.08)]"
    >
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
        <circle cx="8" cy="8" r="7" fill="#7CB518" />
        <circle cx="8" cy="8" r="3.5" fill="none" stroke="#fff" strokeWidth="1.6" />
      </svg>
      {balance}
    </Link>
  );
}

export function ScreenHeader({ title, right }: { title: string; right?: React.ReactNode }) {
  return (
    <header
      className="flex items-center gap-3 px-4 pt-[18px] pb-3"
      style={{ paddingTop: "max(18px, env(safe-area-inset-top))" }}
    >
      <h1 className="m-0 flex-1 text-[30px] font-extrabold tracking-tight">{title}</h1>
      {right}
    </header>
  );
}
