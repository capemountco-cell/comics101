import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Brain,
  Coins,
  Camera,
  Download,
  KeyRound,
  Lock,
  LogOut,
  MoreHorizontal,
  PenLine,
  Phone,
  Pause,
  Play,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";

import { GlassSheet } from "@/components/GlassSheet";
import { WalletSheet } from "@/components/WalletSheet";
import { PhotoProgress } from "@/components/PhotoProgress";
import { PersonalSheet, type PersonalOrderInput } from "@/components/PersonalSheet";
import { CallScreen } from "@/components/CallScreen";
import { newProgress, nextAttempt, type ProgressState } from "@/lib/progress";
import { PhotoViewer } from "@/components/PhotoViewer";
import { ContactPhotoSheet } from "@/components/ContactPhotoSheet";
import type { VoicemailView } from "@/components/VoicemailList";
import {
  EMPTY_VOICEMAILS,
  afterCall,
  afterPurchase,
  bonusAvailable,
  deliverDue,
  whenLabel,
  type VoicemailState,
} from "@/lib/voicemail";
import { APP_NAME, character } from "@/lib/character";
import { base64ToBlob } from "@/lib/media";
import { CALLS_FREE, callCost } from "@/lib/coins";
import { drainSSE, isAboutUser, type ChatEvent, type ChatRequest } from "@/lib/companion";
import { DEFAULT_PERSONA, personaAge, personaAppearance, personaPersonality } from "@/lib/persona";
import {
  clearJustAdded,
  handleNeedCoins,
  openWalletSheet,
  refreshWallet,
  setBalance,
  useWallet,
  walletId,
} from "@/lib/wallet-client";
import {
  addMemories,
  addMessage,
  addPhoto,
  putPhoto,
  updateMessage,
  loadCustomization,
  blobToDataUrl,
  loadContactPhoto,
  saveContactPhoto,
  loadVoicemails,
  saveVoicemails,
  type Customization,
  clearPendingPhoto,
  loadPendingPhoto,
  savePendingPhoto,
  buildContext,
  ensureOpener,
  eraseVault,
  exportBackup,
  forgetMemory,
  importBackup,
  loadMemories,
  loadMessages,
  loadPhotos,
  ageConfirmed,
  inPatternVault,
  MAIN_CHAT,
  openChatId,
  openCurrentChat,
  openDeviceVault,
  requestPersistence,
  resetDeviceVault,
  UnreadableChatError,
  loadName,
  lockVault,
  loadSummary,
  saveSummary,
  type StoredMemory,
  type StoredMessage,
} from "@/lib/device";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: `${character.name} · ${APP_NAME}` },
      { name: "description", content: character.tagline },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ChatPage,
});

const LOGIN_TIP_KEY = "elena.loginTipDismissed";
const ASK_PHOTO = "send me a pic of what you're up to right now 📸";
const ASK_SIMILAR = "send me another one like that last pic 📸 same vibe, new pose";

/**
 * A locked photo's blurred preview: the server's few RGB pixels drawn on a canvas (the browser
 * smooths them when scaled up), or a plain gradient when there's no preview.
 */
async function previewBlob(rgbBase64: string, w: number, h: number): Promise<Blob> {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  const bin = rgbBase64 ? atob(rgbBase64) : "";
  if (ctx && bin.length === w * h * 3) {
    canvas.width = w;
    canvas.height = h;
    const img = ctx.createImageData(w, h);
    for (let i = 0, j = 0; i < w * h; i++, j += 3) {
      img.data[i * 4] = bin.charCodeAt(j);
      img.data[i * 4 + 1] = bin.charCodeAt(j + 1);
      img.data[i * 4 + 2] = bin.charCodeAt(j + 2);
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  } else if (ctx) {
    canvas.width = 2;
    canvas.height = 3;
    const g = ctx.createLinearGradient(0, 0, 2, 3);
    g.addColorStop(0, "#6b5a55");
    g.addColorStop(1, "#2a2a33");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 2, 3);
  }
  return new Promise((resolve) =>
    canvas.toBlob((b) => resolve(b ?? new Blob([], { type: "image/png" })), "image/png"),
  );
}

/** How long the personal-photo shortcut stays above the composer. */
const PERSONAL_HINT_MS = 60_000;

function ChatPage() {
  const navigate = useNavigate();
  const [userName, setUserName] = useState<string | null>(null);
  const [messages, setMessages] = useState<StoredMessage[]>([]);
  const [photoUrls, setPhotoUrls] = useState<Map<string, string>>(new Map());
  const [draft, setDraft] = useState("");
  const [photoPending, setPhotoPending] = useState(false);
  const [progress, setProgress] = useState<ProgressState | null>(null);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unreadable, setUnreadable] = useState(false);
  const [retryText, setRetryText] = useState<string | null>(null);
  const [retryPhoto, setRetryPhoto] = useState(false);
  // Tapping the camera right after she sent a photo asks first instead of sending straight away.
  const [confirmPhoto, setConfirmPhoto] = useState(false);
  // Her customized look for this chat (name, appearance, personality and reference portraits).
  const [custom, setCustom] = useState<Customization | null>(null);
  const customRef = useRef<Customization | null>(null);
  const name = custom?.persona.name ?? character.name;
  const [memOpen, setMemOpen] = useState(false);
  const [viewing, setViewing] = useState<string | null>(null);
  const [personalOpen, setPersonalOpen] = useState(false);
  // The personal-photo shortcut above the composer shows for the first minute of a visit,
  // then goes away (it stays in the "…" menu).
  const [personalHint, setPersonalHint] = useState(true);
  const [callOpen, setCallOpen] = useState(false);
  // Opened from a call in the chat: go straight to her voicemails (if she's left any).
  const [callToVoicemails, setCallToVoicemails] = useState(false);
  // Her contact photo: the id of one of her sent photos, and the picker for it.
  const [contactPhotoId, setContactPhotoId] = useState<string | null>(null);
  const [contactOpen, setContactOpen] = useState(false);
  // Her voicemails (scheduled after your first call; see lib/voicemail).
  const [voicemails, setVoicemails] = useState<VoicemailState>(EMPTY_VOICEMAILS);
  const voicemailsRef = useRef<VoicemailState>(EMPTY_VOICEMAILS);
  const [ordering, setOrdering] = useState(false);
  const closeViewer = useCallback(() => setViewing(null), []);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = useCallback((text: string, ms = 1400) => {
    setToast(text);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), ms);
  }, []);
  // Logged in = a pattern chat is open. The main chat needs no login.
  const [loggedIn, setLoggedIn] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const wallet = useWallet();
  // A photo waiting for coins: don't keep retrying it until coins are added.
  const coinBlocked = useRef(false);
  const [loginTip, setLoginTip] = useState(false);
  const copyMessage = useCallback(
    async (text: string) => {
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        // Older browsers or no permission: fall back to a hidden text field.
        const field = document.createElement("textarea");
        field.value = text;
        field.setAttribute("readonly", "");
        field.style.position = "fixed";
        field.style.opacity = "0";
        document.body.appendChild(field);
        field.select();
        document.execCommand("copy");
        field.remove();
      }
      showToast("Copied");
    },
    [showToast],
  );
  const [memories, setMemories] = useState<StoredMemory[]>([]);
  const [ready, setReady] = useState(false);
  const messagesRef = useRef<StoredMessage[]>([]);
  const bottomRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const push = useCallback((m: StoredMessage) => {
    messagesRef.current = [...messagesRef.current, m];
    setMessages(messagesRef.current);
  }, []);

  const loadAll = useCallback(async () => {
    setUserName(await loadName());
    const c = await loadCustomization();
    customRef.current = c;
    setCustom(c);
    setContactPhotoId(await loadContactPhoto());
    const vm = await loadVoicemails().catch(() => EMPTY_VOICEMAILS);
    voicemailsRef.current = vm;
    setVoicemails(vm);
    let msgs = await loadMessages();
    if (msgs.length === 0) msgs = [await ensureOpener(character.opener)];
    const photos = await loadPhotos();
    const urls = new Map<string, string>();
    for (const [id, photo] of photos) urls.set(id, URL.createObjectURL(photo.blob));
    messagesRef.current = msgs;
    setMessages(msgs);
    setPhotoUrls(urls);
    const inPattern = inPatternVault();
    setLoggedIn(inPattern);
    let tipDismissed = false;
    try {
      tipDismissed = localStorage.getItem(LOGIN_TIP_KEY) === "1";
    } catch {
      // ignore
    }
    setLoginTip(!inPattern && !tipDismissed && openChatId() === MAIN_CHAT);
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ageConfirmed()) {
      navigate({ to: "/welcome" });
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const openParam = params.get("open");
    // Each visit starts on Discover (Stripe returns and links into a chat skip it).
    let shown = true;
    try {
      shown = sessionStorage.getItem("elena.discoverShown") === "1";
    } catch {
      // ignore
    }
    if (!shown && !params.get("paid") && !openParam) {
      navigate({ to: "/discover", replace: true });
      return;
    }
    void requestPersistence();
    (async () => {
      // Reopen whatever chat was open in this tab (a pattern chat survives reloads until the tab
      // closes or it's locked); otherwise open the main chat.
      // Back from Stripe Checkout: add the coins before anything (like a waiting photo) runs.
      const paid = new URLSearchParams(window.location.search).get("paid");
      if (paid) {
        window.history.replaceState(null, "", "/");
        await refreshWallet(paid);
      } else {
        void refreshWallet();
      }
      await openCurrentChat();
      await loadAll();
      // From the Calls tab: open her call screen or her voicemails.
      if (openParam === "call" || openParam === "voicemails") {
        window.history.replaceState(null, "", "/");
        setCallToVoicemails(openParam === "voicemails");
        setCallOpen(true);
      }
      let justLoggedIn = false;
      try {
        justLoggedIn = sessionStorage.getItem("elena.justLoggedIn") === "1";
        sessionStorage.removeItem("elena.justLoggedIn");
      } catch {
        // ignore
      }
      if (justLoggedIn && inPatternVault())
        showToast("Logged in · your private chat is open", 2600);
    })().catch((err) => {
      if (err instanceof UnreadableChatError) setUnreadable(true);
      else setError("This browser blocked on-device storage, so nothing can be saved.");
    });
  }, [navigate, loadAll, showToast]);

  function logIn() {
    lockVault();
    navigate({ to: "/unlock" });
  }

  async function logOut() {
    lockVault();
    setMenuOpen(false);
    await openDeviceVault();
    await loadAll();
    showToast("Logged out · back to your main chat", 2400);
  }

  function dismissLoginTip() {
    setLoginTip(false);
    try {
      localStorage.setItem(LOGIN_TIP_KEY, "1");
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, draft, photoPending]);

  // She leaves voicemails while you're away: check when the chat opens and every minute after.
  useEffect(() => {
    if (!ready) return;
    const check = () => {
      const { state, added } = deliverDue(voicemailsRef.current, Date.now());
      if (!added) return;
      voicemailsRef.current = state;
      setVoicemails(state);
      void saveVoicemails(state).catch(() => {});
      showToast(
        added > 1 ? `${name} left you ${added} voicemails` : `${name} left you a voicemail`,
        2600,
      );
    };
    check();
    const t = setInterval(check, 60_000);
    return () => clearInterval(t);
  }, [ready, name, showToast]);

  // Hide the personal-photo shortcut a minute after the chat opens.
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => setPersonalHint(false), PERSONAL_HINT_MS);
    return () => clearTimeout(t);
  }, [ready]);

  const latestPhoto = [...messages].reverse().find((m) => m.photoId)?.photoId;
  const backdrop = latestPhoto ? photoUrls.get(latestPhoto) : null;
  const contactUrl = contactPhotoId ? photoUrls.get(contactPhotoId) : undefined;
  const contactUrlRef = useRef(contactUrl);
  contactUrlRef.current = contactUrl;
  /** Her contact photo, sent with photo requests so new photos keep the look you picked. */
  async function anchorPhoto(): Promise<string | undefined> {
    const url = contactUrlRef.current;
    if (!url) return undefined;
    try {
      return await blobToDataUrl(await (await fetch(url)).blob());
    } catch {
      return undefined;
    }
  }
  // Her picture: the contact photo you chose, else her custom portrait, else her latest photo.
  const avatarUrl =
    contactUrl ??
    (custom?.portraits[0] ? `data:image/jpeg;base64,${custom.portraits[0]}` : backdrop);

  /** Handles the photo part of a stream. Returns true once the photo (or a failure line) arrived. */
  async function handlePhotoEvent(e: ChatEvent): Promise<boolean> {
    if (e.type === "photo_progress") {
      setProgress((p) => nextAttempt(p, e.attempt, e.expectMs));
    } else if (e.type === "photo") {
      setProgress((p) => (p ? { ...p, done: true } : p));
      await new Promise((r) => setTimeout(r, 400));
      const photo = await addPhoto(base64ToBlob(e.base64, e.mime), e.caption);
      setPhotoUrls((m) => new Map(m).set(photo.id, URL.createObjectURL(photo.blob)));
      push(await addMessage({ role: "assistant", content: e.caption, photoId: photo.id }));
      await clearPendingPhoto();
      setPhotoPending(false);
      setProgress(null);
      void refreshWallet();
      return true;
    } else if (e.type === "photo_locked") {
      // Made but not paid for: show it blurred, with a button to unlock it.
      setProgress((p) => (p ? { ...p, done: true } : p));
      await new Promise((r) => setTimeout(r, 400));
      const photo = await addPhoto(await previewBlob(e.preview, e.w, e.h), e.caption);
      setPhotoUrls((m) => new Map(m).set(photo.id, URL.createObjectURL(photo.blob)));
      push(
        await addMessage({
          role: "assistant",
          content: e.caption,
          photoId: photo.id,
          locked: { token: e.token, cost: e.cost },
        }),
      );
      await clearPendingPhoto();
      setPhotoPending(false);
      setProgress(null);
      return true;
    } else if (e.type === "photo_note") {
      // Her apology when the photo isn't quite what was asked for.
      push(await addMessage({ role: "assistant", content: e.text }));
      return true;
    } else if (e.type === "need_coins") {
      // Not enough coins: keep the photo waiting and open the wallet.
      coinBlocked.current = true;
      setBalance(e.balance);
      openWalletSheet("photo", e.cost);
      setPhotoPending(false);
      setProgress(null);
      return true;
    } else if (e.type === "photo_failed") {
      if (e.reason) console.warn(`Photo failed: ${e.reason}`);
      if (e.notice) setError(e.notice);
      if (e.text) push(await addMessage({ role: "assistant", content: e.text }));
      await clearPendingPhoto();
      setPhotoPending(false);
      setProgress(null);
      return true;
    }
    return false;
  }

  /** A personal order: her photo holding a note with their name, plus a voice note (full tier). */
  async function orderPersonal(order: PersonalOrderInput) {
    if (ordering) return;
    setOrdering(true);
    setError(null);
    setPersonalOpen(false);
    push(
      await addMessage({
        role: "user",
        content: `✍️ Personal ${order.tier === "full" ? "photo + voice note" : "photo"} for ${order.name} · ${order.sceneLabel}${order.message ? ` · "${order.message}"` : ""}`,
      }),
    );
    setPhotoPending(true);
    setProgress(newProgress());
    let gotPhoto = false;
    try {
      const res = await fetch("/api/personal", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          tier: order.tier,
          name: order.name,
          sceneId: order.sceneId,
          customScene: order.customScene,
          message: order.message,
          persona: customRef.current?.persona ?? DEFAULT_PERSONA,
          voice: customRef.current?.voice,
          references: customRef.current?.portraits ?? [],
          anchor: await anchorPhoto(),
          walletId: walletId(),
        }),
      });
      if (!res.ok || !res.body) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setError(body.error ?? "Your order didn't go through. Try again.");
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const { events, rest } = drainSSE(buf + decoder.decode(value, { stream: true }));
        buf = rest;
        for (const raw of events) {
          const e = JSON.parse(raw) as ChatEvent;
          if (e.type === "photo_progress") {
            setProgress((p) => nextAttempt(p, e.attempt, e.expectMs));
          } else if (e.type === "photo") {
            gotPhoto = true;
            setProgress((p) => (p ? { ...p, done: true } : p));
            await new Promise((r) => setTimeout(r, 400));
            const photo = await addPhoto(base64ToBlob(e.base64, e.mime), e.caption);
            setPhotoUrls((m) => new Map(m).set(photo.id, URL.createObjectURL(photo.blob)));
            push(await addMessage({ role: "assistant", content: e.caption, photoId: photo.id }));
            setPhotoPending(false);
            setProgress(null);
          } else if (e.type === "voice") {
            const audio = await addPhoto(base64ToBlob(e.base64, e.mime), e.transcript);
            setPhotoUrls((m) => new Map(m).set(audio.id, URL.createObjectURL(audio.blob)));
            push(
              await addMessage({
                role: "assistant",
                content: `[voice note] ${e.transcript}`,
                audioId: audio.id,
              }),
            );
          } else if (e.type === "photo_note") {
            push(await addMessage({ role: "assistant", content: e.text }));
          } else if (e.type === "need_coins") {
            setBalance(e.balance);
            openWalletSheet("personal", e.cost);
          } else if (e.type === "photo_failed") {
            if (e.reason) console.warn(`Personal photo failed: ${e.reason}`);
            setError(e.notice ?? "Her personal photo didn't come out. Your coins are back.");
          } else if (e.type === "error") {
            setError(e.message);
          }
        }
      }
    } catch {
      setError(
        gotPhoto
          ? "The connection dropped before everything arrived."
          : "Your order didn't go through. Check your connection; unused coins come back.",
      );
    } finally {
      setOrdering(false);
      setPhotoPending(false);
      setProgress(null);
      void refreshWallet();
    }
  }

  /** What she knows from the texts, so the call sounds like the same girl and greets him by name. */
  async function callContext() {
    const persona = customRef.current?.persona ?? DEFAULT_PERSONA;
    const herName = persona.name || character.name;
    const summary = await loadSummary().catch(() => "");
    const memories = (await loadMemories().catch(() => [] as StoredMemory[]))
      .filter((m) => isAboutUser(m, [herName, character.name]))
      .sort((a, b) => b.importance - a.importance || b.createdAt - a.createdAt)
      .slice(0, 20)
      .map((m) => m.content);
    // The last few texts (not photos or calls), oldest first.
    const recent = messagesRef.current
      .filter((m) => m.content && !m.photoId && !m.audioId && !m.content.startsWith("📞"))
      .slice(-12)
      .map((m) => `${m.role === "user" ? "Him" : herName}: ${m.content.slice(0, 300)}`);
    return {
      context: { herName, userName: userName?.trim() ?? "", memories, summary, recent },
      variables: {
        her_name: herName,
        her_age: String(personaAge(persona)),
        her_look: personaAppearance(persona),
        her_personality: personaPersonality(persona),
      },
    };
  }

  /** A line in the chat after a call, so she remembers it happened. */
  async function saveCall(seconds: number, voiceName: string) {
    void updateVoicemails((v) => afterCall(v, Date.now()));
    const m = Math.floor(seconds / 60);
    const s = String(seconds % 60).padStart(2, "0");
    push(
      await addMessage({
        role: "assistant",
        content: `📞 Voice call · ${m}:${s} · ${callCost(seconds, wallet.prices.callPerMinute || undefined)} coins${CALLS_FREE ? " (free in preview)" : ""} (${voiceName} voice)`,
      }),
    );
  }

  /** Changes the voicemails and saves them. */
  async function updateVoicemails(change: (v: VoicemailState) => VoicemailState) {
    const next = change(voicemailsRef.current);
    if (next === voicemailsRef.current) return;
    voicemailsRef.current = next;
    setVoicemails(next);
    await saveVoicemails(next).catch(() => {});
  }

  /** Pays for one of her voicemails and records it. Returns its audio URL, or null. */
  async function unlockVoicemail(id: string): Promise<string | null> {
    const item = voicemailsRef.current.items.find((v) => v.id === id);
    if (!item) return null;
    if (item.audioId) return photoUrls.get(item.audioId) ?? null;
    try {
      const { context } = await callContext();
      const res = await fetch("/api/voicemail", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          walletId: wallet.walletId,
          context,
          when: whenLabel(item.at),
          voice: customRef.current?.voice,
          persona: customRef.current?.persona,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        error?: string;
        cost?: number;
        transcript?: string;
        seconds?: number;
        base64?: string;
        mime?: string;
      };
      if (res.status === 402) {
        openWalletSheet("voicemail", body.cost);
        return null;
      }
      if (!res.ok || !body.base64) {
        showToast(body.error ?? "Her voicemail won't play right now.", 2600);
        return null;
      }
      const stored = await addPhoto(
        base64ToBlob(body.base64, body.mime ?? "audio/mpeg"),
        `[voicemail: ${body.transcript ?? ""}]`,
      );
      const url = URL.createObjectURL(stored.blob);
      setPhotoUrls((m) => new Map(m).set(stored.id, url));
      await updateVoicemails((v) => ({
        ...v,
        items: v.items.map((x) =>
          x.id === id
            ? {
                ...x,
                audioId: stored.id,
                ...(body.transcript ? { transcript: body.transcript } : {}),
                seconds: body.seconds ?? x.seconds,
              }
            : x,
        ),
      }));
      return url;
    } catch {
      showToast("Her voicemail won't play right now. Check your connection.", 2600);
      return null;
    } finally {
      void refreshWallet();
    }
  }

  const resuming = useRef(false);

  /**
   * Finishes a photo she announced but that never arrived (Safari closed or backgrounded, or
   * the connection dropped). Retries a few times before offering a button.
   */
  const resumePhoto = useCallback(async () => {
    // Claimed before any await, so two triggers at once can't both send (and pay for) it.
    if (resuming.current) return;
    resuming.current = true;
    const pending = await loadPendingPhoto().catch(() => null);
    if (!pending) {
      resuming.current = false;
      return;
    }
    setError(null);
    setRetryText(null);
    setPhotoPending(true);
    setProgress(newProgress());
    try {
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          const res = await fetch("/api/photo", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              request: pending.request,
              history: pending.history,
              persona: customRef.current?.persona ?? DEFAULT_PERSONA,
              references: customRef.current?.portraits ?? [],
              anchor: await anchorPhoto(),
              walletId: walletId(),
            }),
          });
          if (!res.ok || !res.body) throw new TypeError(`Photo request failed (${res.status})`);
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buf = "";
          // After the photo, keep reading until "done": her apology (photo_note) may follow.
          let gotPhoto = false;
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            const { events, rest } = drainSSE(buf + decoder.decode(value, { stream: true }));
            buf = rest;
            for (const raw of events) {
              const e = JSON.parse(raw) as ChatEvent;
              if (gotPhoto && e.type === "done") return;
              if (await handlePhotoEvent(e)) {
                if (e.type !== "photo" && e.type !== "photo_locked") return;
                gotPhoto = true;
              }
            }
          }
          if (gotPhoto) return;
          throw new TypeError("Photo stream ended early");
        } catch {
          if (attempt < 3) await new Promise((r) => setTimeout(r, 1500 * attempt));
        }
      }
      setError("Her photo didn't come through.");
      setRetryPhoto(true);
    } finally {
      resuming.current = false;
      setPhotoPending(false);
      setProgress(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A locked photo waiting for a purchase, unlocked as soon as the coins arrive.
  const unlockAfterPurchase = useRef<string | null>(null);
  const [unlocking, setUnlocking] = useState<string | null>(null);
  const unlockPhoto = useCallback(async (messageId: string) => {
    const msg = messagesRef.current.find((m) => m.id === messageId);
    if (!msg?.locked || !msg.photoId) return;
    setUnlocking(messageId);
    setError(null);
    try {
      const res = await fetch("/api/photo-unlock", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          walletId: walletId(),
          token: msg.locked.token,
          cost: msg.locked.cost,
        }),
      });
      if (await handleNeedCoins(res, "photo")) {
        unlockAfterPurchase.current = messageId;
        return;
      }
      const body = (await res.json().catch(() => ({}))) as {
        base64?: string;
        mime?: string;
        balance?: number;
        error?: string;
      };
      if (!res.ok || !body.base64) {
        setError(body.error ?? "Couldn't unlock that photo. Try again.");
        return;
      }
      setBalance(body.balance ?? null);
      const blob = base64ToBlob(body.base64, body.mime ?? "image/jpeg");
      await putPhoto(msg.photoId, msg.createdAt, blob, msg.content);
      const { locked: _locked, ...unlocked } = msg;
      await updateMessage(unlocked);
      messagesRef.current = messagesRef.current.map((m) => (m.id === msg.id ? unlocked : m));
      setMessages(messagesRef.current);
      const photoId = msg.photoId;
      setPhotoUrls((m) => {
        const old = m.get(photoId);
        if (old) URL.revokeObjectURL(old);
        return new Map(m).set(photoId, URL.createObjectURL(blob));
      });
    } catch {
      setError("Couldn't unlock that photo. Check your connection.");
    } finally {
      setUnlocking(null);
    }
  }, []);

  // Coins arrived (a purchase): thank them and send the photo that was waiting.
  useEffect(() => {
    if (!wallet.justAdded || !ready) return;
    showToast(`${wallet.justAdded} coins added`, 2400);
    clearJustAdded();
    // Buying coins unlocks her 2 extra voicemails.
    const vm = afterPurchase(voicemailsRef.current, Date.now());
    if (vm !== voicemailsRef.current) {
      voicemailsRef.current = vm;
      setVoicemails(vm);
      void saveVoicemails(vm).catch(() => {});
    }
    coinBlocked.current = false;
    const toUnlock = unlockAfterPurchase.current;
    unlockAfterPurchase.current = null;
    if (toUnlock) void unlockPhoto(toUnlock);
    void resumePhoto();
  }, [wallet.justAdded, ready, showToast, resumePhoto, unlockPhoto]);

  // Coming back to the app (or reopening it) finishes any photo that was still being made.
  useEffect(() => {
    if (!ready) return;
    if (!coinBlocked.current) void resumePhoto();
    const onVisible = () => {
      if (document.visibilityState === "visible" && !coinBlocked.current) void resumePhoto();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [ready, resumePhoto]);

  async function send(text: string, opts: { resend?: boolean } = {}) {
    const trimmed = text.trim();
    if (!trimmed || sending || !ready) return;
    setConfirmPhoto(false);
    setError(null);
    setRetryText(null);
    setSending(true);
    setInput("");

    // A resend after a dropped connection reuses the message already in the chat.
    const all = messagesRef.current;
    const last = all.at(-1);
    const isResend = opts.resend && last?.role === "user" && last.content === trimmed;
    const before = isResend ? all.slice(0, -1) : all;
    const { history, toSummarize } = buildContext(before);
    if (!isResend) push(await addMessage({ role: "user", content: trimmed }));

    let reply = "";
    let replySaved = false;
    const saveReply = async () => {
      if (replySaved || !reply.trim()) return;
      replySaved = true;
      push(await addMessage({ role: "assistant", content: reply.trim() }));
      setDraft("");
    };

    try {
      const payload: ChatRequest = {
        message: trimmed,
        history,
        memories: (await loadMemories()).map(({ content, kind, importance }) => ({
          content,
          kind,
          importance,
        })),
        summary: await loadSummary(),
        userName,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        toSummarize: toSummarize.map(({ role, content }) => ({ role, content })),
        persona: custom?.persona ?? DEFAULT_PERSONA,
        ...(walletId() ? { walletId: walletId()! } : {}),
      };
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (await handleNeedCoins(res, "message")) {
        setError("You're out of coins for today's messages.");
        setRetryText(trimmed);
        return;
      }
      if (!res.ok || !res.body) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? `Request failed (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const { events, rest } = drainSSE(buf + decoder.decode(value, { stream: true }));
        buf = rest;
        for (const raw of events) {
          const e = JSON.parse(raw) as ChatEvent;
          if (e.type === "text") {
            reply += e.delta;
            setDraft(reply);
          } else if (e.type === "photo_pending") {
            await saveReply();
            if (e.request) {
              await savePendingPhoto({
                request: e.request,
                history: [
                  ...history,
                  { role: "user", content: trimmed },
                  ...(reply.trim() ? [{ role: "assistant" as const, content: reply.trim() }] : []),
                ],
                startedAt: Date.now(),
              });
            }
            setProgress(newProgress());
            setPhotoPending(true);
          } else if (await handlePhotoEvent(e)) {
            // photo or failure line handled
          } else if (e.type === "done") {
            await saveReply();
            setSending(false);
          } else if (e.type === "memories") {
            await addMemories(e.items);
          } else if (e.type === "summary") {
            await saveSummary(
              e.text,
              toSummarize.map((m) => m.id),
            );
          } else if (e.type === "error") {
            throw new Error(e.message);
          }
        }
      }
      await saveReply();
      if (wallet.enabled) void refreshWallet();
      if (await loadPendingPhoto()) setTimeout(() => void resumePhoto(), 0);
    } catch (err) {
      await saveReply();
      // The photo was announced but never arrived: finish it instead of showing an error.
      if (await loadPendingPhoto()) {
        setTimeout(() => void resumePhoto(), 0);
        return;
      }
      // Browsers report a dropped connection as e.g. "Load failed" / "Failed to fetch": never
      // show that; offer to try again instead.
      const message = err instanceof Error ? err.message : "";
      const dropped =
        err instanceof TypeError || /load failed|failed to fetch|network/i.test(message);
      if (dropped) {
        setError("Connection dropped while she was replying.");
        setRetryText(trimmed);
      } else {
        setError(message || "Something went wrong.");
      }
    } finally {
      setDraft("");
      setPhotoPending(false);
      setProgress(null);
      setSending(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void send(input);
  }

  async function openMemories() {
    setMemOpen(true);
    setMemories(await loadMemories());
  }

  async function backup() {
    const blob = await exportBackup();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${character.name.toLowerCase()}-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function restore(file: File) {
    try {
      await importBackup(file);
      setMemOpen(false);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't read that backup.");
    }
  }

  async function eraseAll() {
    if (
      !window.confirm(
        `Delete this chat? Every message, photo and memory in it will be removed from this device. This can't be undone.`,
      )
    )
      return;
    await eraseVault();
    setMemOpen(false);
    setMenuOpen(false);
    await openDeviceVault();
    await loadAll();
  }

  const visible = messages.filter((m) => m.photoId || m.audioId || m.content);
  // Every photo she has sent in this chat, oldest first, for the viewer's previous / next.
  const sentPhotoOptions = visible.flatMap((m) => {
    const url = m.photoId ? photoUrls.get(m.photoId) : undefined;
    return m.photoId && url ? [{ id: m.photoId, url }] : [];
  });
  const sentPhotos = sentPhotoOptions.map((p) => p.url);

  async function chooseContactPhoto(photoId: string | null) {
    setContactPhotoId(photoId);
    setContactOpen(false);
    showToast(
      photoId
        ? "Her contact photo ♡ new photos of her will match it"
        : "Back to her default picture",
      2400,
    );
    try {
      await saveContactPhoto(photoId);
    } catch {
      // Stays set for this visit even if it couldn't be saved.
    }
  }
  const aboutYou = memories.filter((m) => isAboutUser(m, [name, character.name]));
  const lastIsPhoto = !!visible.at(-1)?.photoId;
  const nickname = userName?.trim() || "babe";

  function askForPhoto() {
    if (lastIsPhoto) {
      setConfirmPhoto(true);
      requestAnimationFrame(() => bottomRef.current?.scrollIntoView({ behavior: "smooth" }));
      return;
    }
    void send(ASK_PHOTO);
  }

  function choosePhoto(text: string | null) {
    setConfirmPhoto(false);
    if (text) void send(text);
  }
  const typing = sending && !draft && !photoPending;

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden bg-[#0e0e0f] font-sans text-white">
      <header className="relative z-10 flex items-center gap-2 border-b border-[#222224] px-3.5 pb-3 pt-[max(1rem,env(safe-area-inset-top))]">
        <Link
          to="/chats"
          aria-label="Back to chats"
          className="grid size-9 shrink-0 place-items-center rounded-full text-white transition active:opacity-70"
        >
          <ChevronLeft className="size-6" strokeWidth={2.6} />
        </Link>
        <Link
          to="/settings"
          aria-label={`Customize ${name}`}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-full py-1 pr-2 text-white no-underline transition active:opacity-80"
        >
          <span aria-hidden className="relative size-[46px] shrink-0">
            <span className="grid size-[46px] place-items-center overflow-hidden rounded-xl bg-[#5a4034] text-base font-semibold">
              {avatarUrl ? (
                <img src={avatarUrl} alt="" className="size-full object-cover" />
              ) : (
                name[0]
              )}
            </span>
            {loggedIn ? (
              <span className="absolute -bottom-0.5 -right-0.5 grid size-[18px] place-items-center rounded-full border-2 border-[#0e0e0f] bg-white">
                <Lock className="size-2.5 text-black" strokeWidth={3.5} />
              </span>
            ) : (
              <span className="absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full bg-[#5fd39a] ring-2 ring-[#0e0e0f]" />
            )}
          </span>
          <span className="flex min-w-0 flex-col gap-0.5 leading-tight">
            <span className="truncate text-[17px] font-semibold tracking-tight">{name}</span>
            <span
              className={`truncate font-mono text-[11px] ${loggedIn && !sending ? "text-white/60" : "text-[#5fd39a]"}`}
            >
              {sending
                ? "typing…"
                : loggedIn
                  ? `Private chat${userName ? ` · ${userName}` : ""}`
                  : "online"}
            </span>
          </span>
        </Link>
        <button
          type="button"
          aria-label={`Call ${name}`}
          disabled={!ready}
          onClick={() => setCallOpen(true)}
          className="grid size-11 shrink-0 place-items-center rounded-xl border border-[#262628] bg-[#161617] text-white transition hover:bg-[#1d1d1f] active:scale-[0.94] disabled:opacity-50"
        >
          <Phone className="size-[18px]" strokeWidth={1.8} />
        </button>
        <button
          type="button"
          aria-label="More options"
          onClick={() => setMenuOpen(true)}
          className="grid size-11 shrink-0 place-items-center rounded-xl border border-[#262628] bg-[#161617] text-white/80 transition hover:bg-[#1d1d1f] active:scale-[0.94]"
        >
          <MoreHorizontal className="size-5" strokeWidth={2} />
        </button>
      </header>

      {loginTip && ready && (
        <div className="relative z-10 mx-3 mt-3 flex items-start gap-3 rounded-2xl border border-[#262628] bg-[#141415] py-3.5 pl-4 pr-2 backdrop-blur-2xl">
          <ShieldCheck className="mt-0.5 size-5 shrink-0 text-white/75" strokeWidth={1.8} />
          <button type="button" onClick={logIn} className="flex flex-1 flex-col gap-1 text-left">
            <span className="text-sm font-semibold">Keep your chats private</span>
            <span className="text-[13px] leading-snug text-white/65">
              Log in with a pattern to save a private chat only you can open. No email or password.
            </span>
          </button>
          <button
            type="button"
            aria-label="Dismiss"
            onClick={dismissLoginTip}
            className="-mt-1.5 grid size-9 shrink-0 place-items-center rounded-xl text-white/50 hover:text-white"
          >
            <X className="size-4" />
          </button>
        </div>
      )}

      {unreadable && (
        <div
          role="alert"
          className="relative z-10 mx-3 mt-4 rounded-3xl border border-[#262628] bg-[#141415] p-5 text-sm leading-relaxed text-white/80 backdrop-blur-2xl"
        >
          <p className="font-semibold text-white">Your saved chat couldn't be opened</p>
          <p className="mt-1">
            The messages are still on this device, but the key that unlocks them is missing (the
            browser may have cleared part of its storage). If you have a backup file, restore it
            below. Otherwise you can start over.
          </p>
          <button
            type="button"
            onClick={async () => {
              if (!window.confirm("Delete the unreadable messages and start a new chat?")) return;
              await resetDeviceVault();
              setUnreadable(false);
              await openDeviceVault();
              await loadAll();
            }}
            className="mt-4 h-11 rounded-xl bg-white px-5 font-semibold text-black"
          >
            Start a new chat
          </button>
          <label className="ml-2 inline-flex h-11 cursor-pointer items-center rounded-xl border border-[#2E2E31] px-5 font-semibold text-white">
            Restore a backup
            <input
              type="file"
              accept="application/json,.json"
              className="sr-only"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                try {
                  await resetDeviceVault();
                  await openDeviceVault();
                  await importBackup(f);
                  setUnreadable(false);
                  await loadAll();
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Couldn't read that backup.");
                }
              }}
            />
          </label>
        </div>
      )}

      <main className="relative z-10 flex-1 overflow-y-auto">
        <div className="mx-auto flex min-h-full max-w-2xl flex-col justify-end gap-2 px-4 pb-4 pt-6">
          {visible.map((m) => (
            <Bubble
              key={m.id}
              msg={m}
              photoUrl={m.photoId ? photoUrls.get(m.photoId) : undefined}
              audioUrl={m.audioId ? photoUrls.get(m.audioId) : undefined}
              onOpenPhoto={setViewing}
              onUnlock={unlockPhoto}
              unlocking={unlocking === m.id}
              onCopy={copyMessage}
              onOpenCall={() => {
                setCallToVoicemails(true);
                setCallOpen(true);
              }}
            />
          ))}
          {draft && (
            <Bubble msg={{ id: "draft", role: "assistant", content: draft, createdAt: 0 }} />
          )}
          {confirmPhoto && lastIsPhoto && !sending && (
            <div className="flex flex-col gap-2">
              <Bubble
                msg={{
                  id: "confirm-photo",
                  role: "assistant",
                  content: `you just saw a photo of me, ${nickname} 😘 want another one like it?`,
                  createdAt: 0,
                }}
              />
              <div role="group" aria-label="Another photo?" className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => choosePhoto(ASK_SIMILAR)}
                  className="h-11 rounded-xl bg-[#ededed] px-4 text-sm font-medium text-[#0e0e0f] active:scale-[0.97]"
                >
                  Yes, a similar one
                </button>
                <button
                  type="button"
                  onClick={() => choosePhoto(ASK_PHOTO)}
                  className="h-11 rounded-xl border border-[#2E2E31] bg-[#171718] px-4 text-sm font-semibold backdrop-blur-2xl active:scale-[0.97]"
                >
                  Something new
                </button>
                <button
                  type="button"
                  onClick={() => choosePhoto(null)}
                  className="h-11 rounded-xl px-3 text-sm font-semibold text-white/60 hover:text-white"
                >
                  Not now
                </button>
              </div>
            </div>
          )}
          {photoPending && <PhotoProgress state={progress ?? newProgress()} />}
          {typing && (
            <div
              aria-label={`${name} is typing`}
              className="flex w-fit gap-1 rounded-2xl rounded-bl-md border border-[#262628] bg-[#171718] px-4 py-3.5"
            >
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="size-[7px] animate-bounce rounded-full bg-white/60"
                  style={{ animationDelay: `${i * 150}ms` }}
                />
              ))}
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      </main>

      <footer className="relative z-10 px-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto max-w-2xl">
          {error && (
            <div
              role="alert"
              className="mb-2 flex items-center justify-between gap-3 px-2 text-sm text-red-300"
            >
              <span>{error}</span>
              {retryPhoto && (
                <button
                  type="button"
                  onClick={() => {
                    setRetryPhoto(false);
                    void resumePhoto();
                  }}
                  className="h-10 shrink-0 rounded-xl bg-white px-4 font-semibold text-black"
                >
                  Try again
                </button>
              )}
              {retryText && (
                <button
                  type="button"
                  onClick={() => void send(retryText, { resend: true })}
                  disabled={sending}
                  className="h-10 shrink-0 rounded-xl bg-white px-4 font-semibold text-black disabled:opacity-50"
                >
                  Try again
                </button>
              )}
            </div>
          )}
          {personalHint && (
            <div className="mb-2 flex justify-center px-1 animate-in fade-in">
              <button
                type="button"
                disabled={!ready || ordering}
                onClick={() => setPersonalOpen(true)}
                className="flex h-11 items-center gap-2 rounded-xl border border-[#262628] bg-[#161617] px-4 text-sm font-medium text-white/90 transition hover:bg-[#1d1d1f] active:scale-[0.97] disabled:opacity-50"
              >
                <PenLine className="size-4" strokeWidth={2} />
                Personal photo &amp; voice note
              </button>
            </div>
          )}
          <form
            onSubmit={onSubmit}
            className="flex items-center gap-1.5 rounded-2xl border border-[#2a2a2d] bg-[#161617] p-1.5"
          >
            <button
              type="button"
              aria-label="Ask for a photo"
              disabled={sending || !ready}
              onClick={askForPhoto}
              className="grid size-11 shrink-0 place-items-center rounded-xl text-white/70 transition hover:bg-[#1d1d1f] hover:text-white active:scale-[0.94] disabled:opacity-50"
            >
              <Camera className="size-5" strokeWidth={1.75} />
            </button>
            <label htmlFor="msg" className="sr-only">
              Message {name}
            </label>
            <input
              id="msg"
              value={input}
              maxLength={4000}
              autoComplete="off"
              onChange={(e) => setInput(e.target.value)}
              placeholder={`Message ${name}`}
              className="h-11 min-w-0 flex-1 bg-transparent px-1 text-base outline-none placeholder:text-white/40"
            />
            <button
              type="submit"
              disabled={sending || !input.trim() || !ready}
              className="flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-[#ededed] px-4 text-sm font-medium text-[#0e0e0f] transition hover:bg-white active:scale-[0.98] disabled:opacity-40"
            >
              Send
              <ArrowRight className="size-4" strokeWidth={2.25} />
            </button>
          </form>
        </div>
      </footer>

      <GlassSheet open={memOpen} onClose={() => setMemOpen(false)} labelledBy="mem-title">
        {/* Only what she remembers about you; her notes about herself stay hidden but in use. */}
        <div className="flex flex-col gap-1.5 pr-12">
          <span className="text-[11px] tracking-[0.25em] text-white/55">
            {aboutYou.length} {aboutYou.length === 1 ? "THING" : "THINGS"}
          </span>
          <h2 id="mem-title" className="text-2xl font-semibold tracking-tight">
            What {name} remembers about you
          </h2>
          <p className="text-sm leading-relaxed text-white/65">
            She picks these up from your chats. Everything stays only on this device
            {inPatternVault() ? ", locked with your pattern" : ""}.
          </p>
        </div>

        <ul className="-mx-1 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-1">
          {aboutYou.length === 0 && (
            <li className="text-sm text-white/50">Nothing yet. Keep talking.</li>
          )}
          {aboutYou.map((m) => (
            <li
              key={m.id}
              className="flex items-center gap-3 rounded-[18px] border border-[#262628] bg-[#171718] py-3 pl-3.5 pr-2"
            >
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="text-[11px] font-semibold tracking-[0.15em] text-white/50">
                  {m.kind.toUpperCase()}
                </span>
                <span className="text-[15px] leading-snug">{m.content}</span>
              </span>
              <button
                type="button"
                aria-label="Forget this"
                onClick={async () => {
                  await forgetMemory(m.id);
                  setMemories((ms) => ms.filter((x) => x.id !== m.id));
                }}
                className="grid size-11 shrink-0 place-items-center rounded-xl border border-red-500/25 bg-red-500/10 text-red-200 transition hover:bg-red-500/20"
              >
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
        </ul>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void backup()}
            className="flex h-12 items-center justify-center gap-2 rounded-xl border border-[#262628] bg-[#171718] text-sm font-semibold transition hover:bg-white/10"
          >
            <Download className="size-4" /> Back up
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex h-12 items-center justify-center gap-2 rounded-xl border border-[#262628] bg-[#171718] text-sm font-semibold transition hover:bg-white/10"
          >
            <Upload className="size-4" /> Restore
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void restore(f);
            }}
          />
        </div>
        <button
          type="button"
          onClick={() => void eraseAll()}
          className="h-11 rounded-xl text-sm font-semibold text-red-300 transition hover:bg-red-500/10"
        >
          Delete this chat
        </button>
      </GlassSheet>

      <GlassSheet open={menuOpen} onClose={() => setMenuOpen(false)} labelledBy="menu-title">
        <h2 id="menu-title" className="pr-12 text-lg font-semibold">
          {loggedIn ? "Private chat" : "Main chat"}
        </h2>
        <nav className="flex flex-col gap-1">
          {loggedIn ? (
            <button
              type="button"
              onClick={() => void logOut()}
              className="flex h-12 items-center gap-3 rounded-2xl px-3 text-left font-semibold hover:bg-[#171718]"
            >
              <LogOut className="size-5 text-white/75" strokeWidth={1.75} /> Log out
            </button>
          ) : (
            <button
              type="button"
              onClick={logIn}
              className="flex h-12 items-center gap-3 rounded-2xl px-3 text-left font-semibold hover:bg-[#171718]"
            >
              <KeyRound className="size-5 text-white/75" strokeWidth={1.75} /> Log in to a private
              chat
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              void openMemories();
            }}
            className="flex h-12 items-center gap-3 rounded-2xl px-3 text-left font-semibold hover:bg-[#171718]"
          >
            <Brain className="size-5 text-white/75" strokeWidth={1.75} /> What {name} remembers
          </button>
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              setPersonalOpen(true);
            }}
            className="flex h-12 items-center gap-3 rounded-2xl px-3 text-left font-semibold hover:bg-[#171718]"
          >
            <PenLine className="size-5 text-white/75" strokeWidth={1.75} /> Personal photo &amp;
            voice note
          </button>
          {wallet.enabled && (
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                openWalletSheet("browse");
              }}
              className="flex h-12 items-center gap-3 rounded-2xl px-3 text-left font-semibold hover:bg-[#171718]"
            >
              <Coins className="size-5 text-[#e9c46a]" strokeWidth={1.75} /> Coins
              <span className="ml-auto text-sm font-semibold text-white/60">{wallet.balance}</span>
            </button>
          )}
          <Link
            to="/settings"
            className="flex h-12 items-center gap-3 rounded-2xl px-3 font-semibold text-white no-underline hover:bg-[#171718]"
          >
            <Sparkles className="size-5 text-white/75" strokeWidth={1.75} /> Customize {name}
          </Link>
          <button
            type="button"
            onClick={() => void eraseAll()}
            className="flex h-12 items-center gap-3 rounded-2xl px-3 text-left font-semibold text-red-300 hover:bg-red-500/10"
          >
            <Trash2 className="size-5" strokeWidth={1.75} /> Delete this chat
          </button>
        </nav>
      </GlassSheet>

      {toast && (
        <div
          role="status"
          className="pointer-events-none fixed inset-x-0 top-[max(5rem,calc(env(safe-area-inset-top)+4rem))] z-[70] flex justify-center"
        >
          <span className="rounded-full bg-white px-4 py-2 text-sm font-semibold text-black shadow-lg">
            {toast}
          </span>
        </div>
      )}

      <CallScreen
        open={callOpen}
        onClose={() => {
          setCallOpen(false);
          setCallToVoicemails(false);
        }}
        startOnVoicemails={callToVoicemails}
        voicemailsStarted={voicemails.firstCallAt !== null}
        name={name}
        avatarUrl={avatarUrl}
        onChangePhoto={() => setContactOpen(true)}
        voicemails={voicemails.items.map((v): VoicemailView => ({
          ...v,
          url: v.audioId ? photoUrls.get(v.audioId) : undefined,
        }))}
        voicemailPrice={wallet.prices.voicemail || undefined}
        onUnlockVoicemail={unlockVoicemail}
        onHeardVoicemail={(id) =>
          void updateVoicemails((v) =>
            v.items.some((x) => x.id === id && !x.heard)
              ? { ...v, items: v.items.map((x) => (x.id === id ? { ...x, heard: true } : x)) }
              : v,
          )
        }
        onMoreVoicemails={
          wallet.payments && bonusAvailable(voicemails)
            ? () => openWalletSheet("voicemailMore")
            : undefined
        }
        walletId={wallet.walletId}
        context={callContext}
        herVoice={custom?.voice}
        persona={custom?.persona}
        onEnded={(seconds, voice) => void saveCall(seconds, voice.name)}
        perMinute={wallet.prices.callPerMinute || undefined}
        balance={wallet.enabled ? wallet.balance : null}
      />

      <WalletSheet name={name} />

      <PersonalSheet
        open={personalOpen}
        onClose={() => setPersonalOpen(false)}
        name={name}
        defaultName={userName}
        balance={wallet.balance}
        coinsEnabled={wallet.enabled}
        busy={ordering}
        onOrder={(o) => void orderPersonal(o)}
      />

      <ContactPhotoSheet
        open={contactOpen}
        onClose={() => setContactOpen(false)}
        name={name}
        photos={sentPhotoOptions}
        current={contactUrl ? contactPhotoId : null}
        onSave={(id) => void chooseContactPhoto(id)}
      />

      <PhotoViewer
        src={viewing}
        photos={sentPhotos}
        onNavigate={setViewing}
        contactSrc={contactUrl}
        onSetContact={(src) => {
          const hit = sentPhotoOptions.find((p) => p.url === src);
          if (hit) void chooseContactPhoto(hit.id);
        }}
        alt={`Photo from ${character.name}`}
        fileName={`${character.name.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.jpg`}
        onClose={closeViewer}
      />
    </div>
  );
}

function Bubble({
  msg,
  photoUrl,
  audioUrl,
  onOpenPhoto,
  onUnlock,
  unlocking = false,
  onCopy,
  onOpenCall,
}: {
  msg: StoredMessage;
  photoUrl?: string | undefined;
  audioUrl?: string | undefined;
  onOpenPhoto?: (url: string) => void;
  onUnlock?: (messageId: string) => void;
  unlocking?: boolean;
  onCopy?: (text: string) => void;
  onOpenCall?: () => void;
}) {
  const call = callLog(msg);
  if (call) {
    const body = (
      <>
        <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-[#1f2a22] text-[#5fd39a]">
          <Phone className="size-[18px]" strokeWidth={2.25} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-sm font-medium">Voice call</span>
          <span className="truncate font-mono text-[11px] text-white/55">
            {call.length}
            {call.voice ? ` · ${call.voice} voice` : ""}
          </span>
        </span>
        {onOpenCall && <ChevronRight className="size-5 shrink-0 text-white/40" />}
      </>
    );
    const cls =
      "flex w-64 max-w-[78%] items-center gap-3 rounded-2xl border border-[#262628] bg-[#171718] px-3.5 py-3 text-left";
    return onOpenCall ? (
      <button
        type="button"
        aria-label={`Voice call, ${call.length}. Open calls and voicemails`}
        onClick={onOpenCall}
        className={`${cls} transition active:scale-[0.98]`}
      >
        {body}
      </button>
    ) : (
      <div className={cls}>{body}</div>
    );
  }
  if (msg.audioId) {
    if (!audioUrl) return null;
    return <VoiceNote src={audioUrl} transcript={msg.content.replace(/^\[voice note\]\s*/, "")} />;
  }
  if (msg.photoId && msg.locked) {
    if (!photoUrl) return null;
    return (
      <div className="relative aspect-[2/3] w-56 overflow-hidden rounded-2xl rounded-bl-md border border-[#262628]">
        <img
          src={photoUrl}
          alt=""
          aria-hidden
          className="absolute inset-0 size-full scale-125 object-cover blur-xl"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/10 via-black/20 to-black/60" />
        <div className="absolute inset-0 flex flex-col items-center justify-end gap-3 p-4 text-center">
          <span className="grid size-10 place-items-center rounded-full bg-white/15 backdrop-blur">
            <Lock className="size-4 text-white" strokeWidth={2.5} />
          </span>
          <p className="text-[14px] font-medium leading-snug text-white">
            {character.name}&apos;s photo is ready
          </p>
          <button
            type="button"
            disabled={unlocking}
            onClick={() => onUnlock?.(msg.id)}
            className="w-full rounded-xl bg-white px-3 py-2.5 text-[15px] font-semibold text-black transition active:scale-[0.98] disabled:opacity-60"
          >
            {unlocking ? "Unlocking…" : `Unlock · ${msg.locked.cost} coins`}
          </button>
        </div>
      </div>
    );
  }
  if (msg.photoId) {
    if (!photoUrl) return null;
    return (
      <button
        type="button"
        aria-label={`Open photo from ${character.name}`}
        onClick={() => onOpenPhoto?.(photoUrl)}
        className="block w-56 overflow-hidden rounded-2xl rounded-bl-md border border-[#262628] text-left active:scale-[0.98]"
      >
        <img src={photoUrl} alt={`Photo from ${character.name}`} className="h-auto w-full" />
      </button>
    );
  }
  const mine = msg.role === "user";
  const className = `max-w-[78%] whitespace-pre-wrap px-3.5 py-2.5 text-left text-[15px] leading-snug ${
    mine
      ? "self-end rounded-2xl rounded-br-md bg-[#ededed] text-[#0e0e0f]"
      : "rounded-2xl rounded-bl-md border border-[#262628] bg-[#171718]"
  }`;
  if (!onCopy) return <div className={className}>{msg.content}</div>;
  // One tap copies the message.
  return (
    <button
      type="button"
      title="Tap to copy"
      onClick={() => onCopy(msg.content)}
      className={`${className} transition active:scale-[0.98] active:opacity-80`}
    >
      {msg.content}
    </button>
  );
}

/** A call in the chat ("📞 Voice call · 0:51 · … (Hope voice)"): its length and voice. */
function callLog(msg: StoredMessage): { length: string; voice: string } | null {
  if (msg.role !== "assistant") return null;
  const m = msg.content.match(/^📞 Voice call · (\d+:\d\d)(?:.*\((.+?) voice\))?/u);
  return m ? { length: m[1]!, voice: m[2] ?? "" } : null;
}

/** Her voice note: a play button, a progress bar and what she says. */
function VoiceNote({ src, transcript }: { src: string; transcript: string }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const toggle = () => {
    const a = audioRef.current;
    if (!a) return;
    if (a.paused) void a.play();
    else a.pause();
  };
  const secs = Math.round(duration);
  return (
    <div className="flex w-64 max-w-[78%] flex-col gap-2 rounded-2xl rounded-bl-md border border-[#262628] bg-[#171718] px-3 py-2.5">
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          aria-label={playing ? "Pause voice note" : "Play voice note"}
          onClick={toggle}
          className="grid size-10 shrink-0 place-items-center rounded-xl bg-white text-black active:scale-[0.94]"
        >
          {playing ? (
            <Pause className="size-4" fill="currentColor" />
          ) : (
            <Play className="size-4 translate-x-px" fill="currentColor" />
          )}
        </button>
        <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/15">
          <div className="h-full rounded-full bg-white" style={{ width: `${progress * 100}%` }} />
        </div>
        <span className="w-9 text-right font-mono text-[11px] tabular-nums text-white/55">
          {secs ? `0:${String(secs).padStart(2, "0")}` : "…"}
        </span>
      </div>
      <p className="text-[13px] leading-snug text-white/70">{transcript}</p>
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setProgress(0);
        }}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onTimeUpdate={(e) =>
          setProgress(
            e.currentTarget.duration ? e.currentTarget.currentTime / e.currentTarget.duration : 0,
          )
        }
      />
    </div>
  );
}
