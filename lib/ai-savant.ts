// Pinned on purpose: "subq-savant-latest" may point to another version.
export const savantModel = "subq-savant-1.5";
const api = "https://api.subq.ai/v1";
export type AiPart = { text: string } | { inlineData: { mimeType: string; data: string } };

/**
 * Asks SubQ Savant and answers in the shape of a Gemini response, so both providers share the evaluation.
 * Savant cannot process audio or open links; callers keep those with Whisper and Gemini.
 */
export async function askSavant({ key, send, system, parts, signal }: {
  key: string; send: typeof fetch; system?: string; parts: AiPart[]; signal: AbortSignal;
}): Promise<Response> {
  const headers = { Authorization: `Bearer ${key}` };
  const uploaded = new Map<string, string>();
  const ask = () => send(`${api}/chat/completions`, {
    method: "POST", signal, headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({
      // Reasoning cannot be switched off; "low" is the fastest level. It shares max_tokens with the answer.
      model: savantModel, reasoning_effort: "low", max_tokens: 32_000,
      messages: [
        { role: "system", content: `${system ? system + "\n" : ""}Antworte ausschließlich mit dem JSON-Objekt, ohne weiteren Text.` },
        { role: "user", content: parts.map(part => {
          if ("text" in part) return { type: "text", text: part.text };
          const { mimeType, data } = part.inlineData;
          if (mimeType !== "application/pdf") return { type: "image_url", image_url: { url: `data:${mimeType};base64,${data}` } };
          const id = uploaded.get(data);
          return { type: "file", file: id ? { file_id: id } : { filename: "rezept.pdf", file_data: data } };
        }) },
      ],
    }),
  });
  try {
    let response = await ask();
    if (response.status === 400) {
      const failure = await response.json().catch(() => null) as { error?: { code?: string } } | null;
      if (failure?.error?.code !== "document_source_unsupported") return Response.json({}, { status: 400 });
      // With zero data retention PDFs are only accepted as uploads. They are deleted right after the answer.
      for (const part of parts) if ("inlineData" in part && part.inlineData.mimeType === "application/pdf" && !uploaded.has(part.inlineData.data)) {
        const form = new FormData();
        form.set("purpose", "assistants");
        form.set("file", new Blob([Uint8Array.from(atob(part.inlineData.data), char => char.charCodeAt(0))], { type: "application/pdf" }), "rezept.pdf");
        const upload = await send(`${api}/files`, { method: "POST", signal, headers, body: form });
        if (!upload.ok) return Response.json({}, { status: upload.status });
        let file = await upload.json() as { id: string; status?: string };
        uploaded.set(part.inlineData.data, file.id);
        while (file.status === "uploaded") {
          await new Promise(resolve => setTimeout(resolve, 1000));
          const check = await send(`${api}/files/${file.id}`, { signal, headers });
          if (!check.ok) return Response.json({}, { status: 502 });
          file = await check.json() as typeof file;
        }
        if (file.status === "error") return Response.json({}, { status: 400 });
      }
      response = await ask();
    }
    if (!response.ok) return Response.json({}, { status: response.status });
    const result = await response.json() as { choices?: { message?: { content?: string | null } }[] };
    const text = result.choices?.[0]?.message?.content;
    return text ? Response.json({ candidates: [{ content: { parts: [{ text }] } }] }) : Response.json({}, { status: 502 });
  } finally {
    await Promise.all([...uploaded.values()].map(id =>
      send(`${api}/files/${id}`, { method: "DELETE", headers, signal: AbortSignal.timeout(10_000) })
        .then(response => { if (!response.ok) console.error("Savant-Datei nicht gelöscht", response.status); })
        .catch(() => console.error("Savant-Datei nicht gelöscht"))));
  }
}
