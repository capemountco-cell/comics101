// Her voices (ElevenLabs), shared by the web app, the iOS app's server and omegle-voice.
// Elena (the default, card 1 in Discover) keeps Hope, her call voice. Each of the other 11
// women in Discover gets one of these by her place in the deck, and keeps it once you match.
// omegle-voice holds the same list: only these ids are ever spoken.

export type HerVoice = { id: string; name: string };

/** Her default voice: "Hope - Smooth talker". */
export const DEFAULT_VOICE_ID = "WAhoMTNdLdMoq1j3wf3I";

export const VOICES: readonly HerVoice[] = [
  { id: DEFAULT_VOICE_ID, name: "Hope" },
  { id: "DFsSziEcElk6CchtHxRP", name: "Olivia" },
  { id: "ufIE5LzEQaxC6o6nZyLw", name: "Veda Sky" },
  { id: "k3aBLZ4CYlclaAsNbEhg", name: "Lucy" },
  { id: "J0KADMibqki6Kui5EyUc", name: "Elaris" },
  { id: "GKlIQpeVNfxqaJenySVM", name: "Malu" },
  { id: "0yXycMpRwL4LTPiuVlTR", name: "Claudia" },
  { id: "uO2qImlncuC6UpLz8UZU", name: "Chanel" },
  { id: "cgSgspJ2msm6clMCkdW9", name: "Jessica" },
  { id: "Bu3JFEroXe3V5IJVBj3d", name: "Violet" },
  { id: "Mq1xODcoHXXzYXUO0ImV", name: "Kaylee" },
  { id: "MYaUHY9dHqSH3OMyhKwN", name: "Julie" },
];

/** A voice id from the list, or undefined (her default) for anything else. */
export function parseVoice(raw: unknown): string | undefined {
  return typeof raw === "string" && VOICES.some((v) => v.id === raw) ? raw : undefined;
}

export const voiceName = (id: string | undefined) =>
  VOICES.find((v) => v.id === id)?.name ?? "Hope";
