export type ZynxMessage = { role: "system" | "user" | "assistant"; content: string };

const DEFAULT_BASE = "https://zynx.blueflutex.in";

export async function generateWithZynx(messages: ZynxMessage[], opts?: { baseUrl?: string; model?: string; timeoutMs?: number }) {
  const baseUrl = (opts?.baseUrl || DEFAULT_BASE).replace(/\/$/, "");
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), opts?.timeoutMs ?? 45000);
  try {
    const res = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ messages, ...(opts?.model ? { model: opts.model } : {}) }),
      signal: controller.signal,
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`Zynx API ${res.status}: ${text.slice(0, 300)}`);
    // Zynx returns SSE (data: {...}) lines.
    let content = "";
    let reasoning = "";
    let model = "";
    for (const line of text.split(/\r?\n/)) {
      if (!line.startsWith("data: ")) continue;
      const payload = line.slice(6).trim();
      if (!payload || payload === "[DONE]") continue;
      try {
        const j = JSON.parse(payload);
        model = model || j.model || "";
        const delta = j?.choices?.[0]?.delta || {};
        if (typeof delta.content === "string") content += delta.content;
        if (typeof delta.reasoning === "string") reasoning += delta.reasoning;
      } catch { /* ignore partial lines */ }
    }
    content = content.trim();
    if (!content) throw new Error("Zynx returned empty content");
    return { content, model: model || "unknown", reasoningChars: reasoning.length };
  } finally {
    clearTimeout(t);
  }
}
