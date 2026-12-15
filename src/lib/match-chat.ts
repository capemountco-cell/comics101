// A Discover match's chat must show her, not Elena: her name, portrait, voice and opener.
// Chats opened from Chats, Likes or Calls (or made before this was saved on open) can be missing
// her profile, so the chat screen fills it in from her liked card whenever a match chat opens.
import { character } from "./character";
import {
  ensureOpener,
  loadCustomization,
  loadMessages,
  MAIN_CHAT,
  openChatId,
  saveCustomization,
  type Customization,
} from "./device";
import { legacyMatchOpener, matchOpener } from "./discover-client";
import { getCard } from "./discover-store";

/** Makes sure the open match chat has her profile and her own opener. Returns her profile. */
export async function ensureMatchProfile(): Promise<Customization | null> {
  const id = openChatId();
  let custom = await loadCustomization();
  if (id === MAIN_CHAT) return custom;
  if (!custom) {
    const card = await getCard(id).catch(() => undefined);
    if (!card) return null;
    custom = {
      persona: card.persona,
      portraits: card.portrait ? [card.portrait] : [],
      ...(card.voice ? { voice: card.voice } : {}),
    };
    await saveCustomization(custom);
  }
  const msgs = await loadMessages();
  const opener = msgs.find((m) => m.id === "opener");
  if (
    msgs.length === 0 ||
    opener?.content === character.opener ||
    opener?.content === legacyMatchOpener(custom.persona)
  )
    await ensureOpener(matchOpener(custom.persona));
  return custom;
}
