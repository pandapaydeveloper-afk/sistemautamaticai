export interface OutboundWhatsAppResult {
  ok: boolean;
  channel: "evolution" | "whatsapp_cloud" | "none";
  status?: number;
  detail?: string;
  sentMessageId?: string | null;
}

export function toWhatsAppFormatting(text: string): string {
  // Convierte **negrita** Markdown a *negrita* de WhatsApp
  return text.replace(/\*\*([^*]+)\*\*/g, "*$1*");
}

export function getEvolutionApiConfig(instanceOverride?: string) {
  const url = (process.env.EVOLUTION_API_URL?.trim() ?? "").replace(/\/+$/, "");
  const apiKey = process.env.EVOLUTION_API_KEY?.trim() ?? "";
  const instance =
    process.env.EVOLUTION_INSTANCE?.trim() || instanceOverride?.trim() || "";
  return { url, apiKey, instance };
}

export async function sendEvolutionWhatsAppText(params: {
  url: string;
  apiKey: string;
  instance: string;
  to: string;
  body: string;
}): Promise<OutboundWhatsAppResult> {
  if (!params.url || !params.apiKey || !params.instance || !params.to) {
    return {
      ok: false,
      channel: "none",
      detail: "Faltan variables EVOLUTION_API_URL/KEY/INSTANCE",
    };
  }
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    const res = await fetch(
      `${params.url}/message/sendText/${encodeURIComponent(params.instance)}`,
      {
        method: "POST",
        headers: {
          apikey: params.apiKey,
          "Content-Type": "application/json",
        },
        signal: controller.signal,
        body: JSON.stringify({
          number: params.to.replace(/\D/g, ""),
          text: toWhatsAppFormatting(params.body),
        }),
      },
    );
    clearTimeout(timeout);
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      console.error("[Evolution Send Error]", res.status, detail);
      return { ok: false, channel: "evolution", status: res.status, detail };
    }
    const payload = (await res.json().catch(() => null)) as {
      key?: { id?: string };
    } | null;
    const sentId = payload?.key?.id ? `evo:${payload.key.id}` : null;
    return {
      ok: true,
      channel: "evolution",
      status: res.status,
      sentMessageId: sentId,
    };
  } catch (err) {
    console.error("[Evolution Send Exception]", err);
    return { ok: false, channel: "evolution", detail: String(err) };
  }
}

export async function sendWhatsAppCloudText(params: {
  waToken?: string;
  waPhoneId?: string;
  to: string;
  body: string;
}): Promise<OutboundWhatsAppResult> {
  if (!params.waToken || !params.waPhoneId || !params.to) {
    return { ok: false, channel: "none", detail: "WhatsApp Cloud API no configurada" };
  }
  try {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${params.waPhoneId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${params.waToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: params.to.replace(/\D/g, ""),
          text: { body: toWhatsAppFormatting(params.body) },
        }),
      },
    );
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      console.error("[WhatsApp Reply HTTP Error]", res.status, detail);
      return { ok: false, channel: "whatsapp_cloud", status: res.status, detail };
    }
    const data = (await res.json().catch(() => null)) as {
      messages?: Array<{ id?: string }>;
    } | null;
    const sentId = data?.messages?.[0]?.id ? `wa:${data.messages[0].id}` : null;
    return {
      ok: true,
      channel: "whatsapp_cloud",
      status: res.status,
      sentMessageId: sentId,
    };
  } catch (err) {
    console.error("[WhatsApp Reply Error]", err);
    return { ok: false, channel: "whatsapp_cloud", detail: String(err) };
  }
}

/**
 * Envía un mensaje de WhatsApp usando Evolution API si está configurado,
 * o WhatsApp Cloud API como alternativa.
 */
export async function sendOutboundWhatsAppText(params: {
  to: string;
  body: string;
  instanceOverride?: string;
}): Promise<OutboundWhatsAppResult> {
  const evo = getEvolutionApiConfig(params.instanceOverride);
  if (evo.url && evo.apiKey && evo.instance) {
    const res = await sendEvolutionWhatsAppText({
      ...evo,
      to: params.to,
      body: params.body,
    });
    if (res.ok) return res;
    const waToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
    const waPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
    if (waToken && waPhoneId) {
      return sendWhatsAppCloudText({
        waToken,
        waPhoneId,
        to: params.to,
        body: params.body,
      });
    }
    return res;
  }

  const waToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const waPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  if (waToken && waPhoneId) {
    return sendWhatsAppCloudText({
      waToken,
      waPhoneId,
      to: params.to,
      body: params.body,
    });
  }

  return {
    ok: false,
    channel: "none",
    detail:
      "WhatsApp no está vinculado todavía (falta Evolution API o WhatsApp Cloud API).",
  };
}
