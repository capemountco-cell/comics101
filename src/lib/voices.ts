// Her voice (ElevenLabs), shared by the web app, the iOS app's server and omegle-voice.
// Every woman, call, voicemail and voice note speaks in this one voice: "Hope - Smooth talker".
// omegle-voice speaks only this id, whatever an older app asks for.

export type HerVoice = { id: string; name: string };

/** Her only voice: "Hope - Smooth talker". */
export const DEFAULT_VOICE_ID = "WAhoMTNdLdMoq1j3wf3I";

export const VOICES: readonly HerVoice[] = [{ id: DEFAULT_VOICE_ID, name: "Hope" }];

/** Always her one voice: any other id (from an older app or saved match) is ignored. */
export function parseVoice(_raw: unknown): string | undefined {
  return undefined;
}

export const voiceName = (_id?: string | undefined) => "Hope";
