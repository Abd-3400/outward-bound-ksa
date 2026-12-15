import "server-only";
/**
 * Messaging and calling providers.
 *
 * Simulation mode (the default) never contacts anyone: messages and calls are only written to
 * the in-app log, and the simulator screen plays the participant's side.
 *
 * Real providers plug in through environment variables:
 *   WhatsApp — Meta WhatsApp Cloud API: WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID (+ webhook vars, see README)
 *   Voice    — any AI voice-agent service reachable over HTTP: VOICE_AGENT_URL, VOICE_AGENT_KEY
 */

export interface Btn { id: string; title: string }
export interface OutMessage {
  to: string; // digits only, international format (9665XXXXXXXX)
  body: string;
  buttons?: Btn[];
  list?: { button: string; rows: Btn[] };
  /** Approved WhatsApp template for business-initiated messages (needed outside the 24-hour window). */
  template?: { name: string; lang: string; params: string[]; buttonPayloads?: string[] };
}
export interface WhatsAppProvider { name: string; simulated: boolean; send(m: OutMessage): Promise<{ id: string }> }

export class ProviderError extends Error {}

const simulatedWhatsApp: WhatsAppProvider = {
  name: "simulation",
  simulated: true,
  async send() {
    return { id: `sim-${crypto.randomUUID()}` };
  },
};

const GRAPH = "https://graph.facebook.com/v21.0";

/** Template params may not contain new lines or long runs of spaces. */
const clean = (s: string) => s.replace(/\s*\n+\s*/g, " • ").replace(/\s{4,}/g, "   ").slice(0, 1000) || "—";

function metaWhatsApp(): WhatsAppProvider {
  const token = process.env.WHATSAPP_TOKEN;
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  return {
    name: "meta",
    simulated: false,
    async send(m) {
      if (!token || !phoneId) throw new ProviderError("واتساب غير مُعدّ: WHATSAPP_TOKEN و WHATSAPP_PHONE_NUMBER_ID مطلوبان");
      let payload: Record<string, unknown>;
      if (m.template) {
        const components: unknown[] = [{ type: "body", parameters: m.template.params.map((t) => ({ type: "text", text: clean(t) })) }];
        (m.template.buttonPayloads ?? []).forEach((p, i) =>
          components.push({ type: "button", sub_type: "quick_reply", index: String(i), parameters: [{ type: "payload", payload: p }] }),
        );
        payload = { type: "template", template: { name: m.template.name, language: { code: m.template.lang }, components } };
      } else if (m.buttons?.length) {
        payload = {
          type: "interactive",
          interactive: { type: "button", body: { text: m.body.slice(0, 1024) }, action: { buttons: m.buttons.slice(0, 3).map((b) => ({ type: "reply", reply: { id: b.id, title: b.title.slice(0, 20) } })) } },
        };
      } else if (m.list?.rows.length) {
        payload = {
          type: "interactive",
          interactive: {
            type: "list", body: { text: m.body.slice(0, 1024) },
            action: { button: m.list.button.slice(0, 20), sections: [{ title: "الخيارات", rows: m.list.rows.slice(0, 10).map((r) => ({ id: r.id, title: r.title.slice(0, 24) })) }] },
          },
        };
      } else {
        payload = { type: "text", text: { body: m.body.slice(0, 4096), preview_url: true } };
      }
      const res = await fetch(`${GRAPH}/${phoneId}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to: m.to, ...payload }),
      });
      const json = (await res.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message?: string } };
      if (!res.ok || !json.messages?.[0]?.id) throw new ProviderError(json.error?.message || `WhatsApp HTTP ${res.status}`);
      return { id: json.messages[0].id };
    },
  };
}

export function whatsapp(simulation: boolean): WhatsAppProvider {
  return simulation ? simulatedWhatsApp : metaWhatsApp();
}

/**
 * Body variables, in order ({{1}}, {{2}} …), for each approved template. Create the templates in
 * Meta with exactly these variables (see README → "WhatsApp templates").
 */
export const WA_TEMPLATE_PARAMS: Record<string, { params: string[]; buttons?: string[] }> = {
  invitation: { params: ["name", "course", "date", "bus_time", "meeting_point"], buttons: ["rsvp_yes", "rsvp_no", "rsvp_question"] },
  reminder1: { params: ["name", "course", "days_left", "date", "bus_time", "meeting_point", "map_link", "packing_list", "camp_rules", "emergency_contact"] },
  reminder2: { params: ["name", "course", "bus_time", "meeting_point", "map_link"], buttons: ["final_confirm", "rsvp_no", "rsvp_question"] },
  family_update: { params: ["name", "course", "emergency_contact"] },
  report_link: { params: ["name", "course", "report_link"] },
  feedback: { params: ["name", "course", "feedback_link"] },
  pre_assessment: { params: ["name", "course", "assessment_link"] },
  followup: { params: ["name", "course", "followup_link"] },
};

// ------------------------------------------------------------------ Voice
export interface CallRequest {
  callId: string;
  to: string;
  firstMessage: string;
  instructions: string;
  callbackUrl: string;
  metadata: Record<string, string>;
}
export interface VoiceProvider { name: string; simulated: boolean; start(r: CallRequest): Promise<{ id: string }> }

const simulatedVoice: VoiceProvider = {
  name: "simulation",
  simulated: true,
  async start() {
    return { id: `simcall-${crypto.randomUUID()}` };
  },
};

/**
 * Generic HTTP voice agent (Twilio + an AI agent, Vapi, Retell, …). We POST the call request;
 * the service places the call, runs the conversation in Arabic and POSTs the result to
 * /api/voice/webhook (see README → "Automated calls").
 */
function httpVoice(): VoiceProvider {
  return {
    name: "http-agent",
    simulated: false,
    async start(r) {
      const url = process.env.VOICE_AGENT_URL;
      if (!url) throw new ProviderError("الاتصال الآلي غير مُعدّ: VOICE_AGENT_URL مطلوب");
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(process.env.VOICE_AGENT_KEY ? { Authorization: `Bearer ${process.env.VOICE_AGENT_KEY}` } : {}) },
        body: JSON.stringify({
          call_id: r.callId, to: `+${r.to}`, language: "ar-SA", first_message: r.firstMessage, instructions: r.instructions,
          callback_url: r.callbackUrl, metadata: r.metadata,
          outcomes: ["confirmed", "declined", "question", "wants_human", "no_answer", "failed"],
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { id?: string; call_id?: string; error?: string };
      if (!res.ok) throw new ProviderError(json.error || `Voice HTTP ${res.status}`);
      return { id: json.id || json.call_id || r.callId };
    },
  };
}

export function voice(simulation: boolean): VoiceProvider {
  return simulation ? simulatedVoice : httpVoice();
}
