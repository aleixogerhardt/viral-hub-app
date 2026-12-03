export interface AiRequest {
  tool: "caption" | "hashtags" | "titles" | "variations";
  topic: string;
  tone: string;
  category?: string;
  accountUsername?: string;
  count: number;
}

export interface AiResult {
  provider: "openai" | "template";
  model?: string;
  items: string[];
  notice?: string;
}

export function aiStatus(): { configured: boolean; provider: string; model: string } {
  return {
    configured: !!process.env.OPENAI_API_KEY,
    provider: process.env.OPENAI_BASE_URL || "https://api.openai.com/v1",
    model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
  };
}

const SYSTEM_PROMPT = `Você é um assistente de social media para Instagram.
Regras obrigatórias:
- Responda em português do Brasil.
- Nunca prometa viralização, alcance ou visualizações garantidas.
- Não invente fatos, números, pesquisas ou fontes.
- Escreva textos naturais, sem excesso de emojis e sem clickbait enganoso.
- Respeite o limite de 2.200 caracteres para legendas.
- Retorne SOMENTE um JSON válido no formato {"items":[{"text":"..."}]} com exatamente a quantidade pedida.`;

function toolInstruction(req: AiRequest): string {
  const base = `Tema/vídeo: ${req.topic}\nTom: ${req.tone}\nCategoria: ${req.category || "não informada"}\nConta: ${req.accountUsername ? "@" + req.accountUsername : "não informada"}`;
  switch (req.tool) {
    case "caption":
      return `${base}\nCrie ${req.count} legendas originais com gancho inicial, contexto e chamada para interação. Hashtags não devem estar incluídas.`;
    case "hashtags":
      return `${base}\nSugira ${req.count} conjuntos de hashtags relevantes (entre 8 e 15 por conjunto), evitando as genéricas demais e termos enganosos. Cada conjunto é um item.`;
    case "titles":
      return `${base}\nCrie ${req.count} títulos curtos (máx. 70 caracteres) para a capa/legenda.`;
    case "variations":
      return `${base}\nCrie ${req.count} variações de legenda adaptando o mesmo conteúdo para públicos/contas diferentes, sem copiar umas às outras.`;
  }
}

export async function generateSuggestions(req: AiRequest): Promise<AiResult> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return {
      provider: "template",
      items: templateSuggestions(req),
      notice: "Nenhum provedor de IA está configurado. As sugestões abaixo foram geradas por modelos de texto locais (sem IA externa).",
    };
  }
  try {
    const base = (process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "");
    const response = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
        temperature: 0.8,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: toolInstruction(req) },
        ],
      }),
      signal: AbortSignal.timeout(45_000),
    });
    if (!response.ok) {
      const detail = (await response.text().catch(() => "")).slice(0, 200);
      throw new Error(`Provedor de IA retornou HTTP ${response.status}. ${detail}`);
    }
    const json = (await response.json()) as { choices?: { message?: { content?: string } }[] };
    const content = json.choices?.[0]?.message?.content || "";
    const match = content.match(/\{[\s\S]*\}/);
    const items: string[] = [];
    if (match) {
      try {
        const parsed = JSON.parse(match[0]) as { items?: { text?: string }[] };
        for (const item of parsed.items || []) {
          if (typeof item.text === "string" && item.text.trim()) items.push(item.text.trim().slice(0, 2400));
        }
      } catch {
        /* tenta o formato por linhas abaixo */
      }
    }
    if (!items.length) {
      for (const line of content.split("\n")) {
        const clean = line.replace(/^\s*[-*\d.)]+\s*/, "").trim();
        if (clean) items.push(clean.slice(0, 2400));
      }
    }
    if (!items.length) throw new Error("A IA não retornou sugestões utilizáveis.");
    return { provider: "openai", model: process.env.OPENAI_MODEL || "gpt-4.1-mini", items: items.slice(0, req.count) };
  } catch (error) {
    return {
      provider: "template",
      items: templateSuggestions(req),
      notice: `Não foi possível usar o provedor de IA (${error instanceof Error ? error.message : "erro desconhecido"}). Exibindo sugestões locais.`,
    };
  }
}

function slug(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2)
    .slice(0, 4)
    .join("");
}

function templateSuggestions(req: AiRequest): string[] {
  const topic = req.topic.trim().replace(/\s+/g, " ");
  const topicShort = topic.length > 90 ? `${topic.slice(0, 87)}...` : topic;
  const account = req.accountUsername ? `@${req.accountUsername}` : "por aqui";
  const category = req.category || "conteúdo";
  const hooks: Record<string, string[]> = {
    engajador: [
      `Você já tinha visto isso? ${topicShort}`,
      `Para quando você precisar de uma pausa: ${topicShort}`,
      `Salve para não perder: ${topicShort}`,
    ],
    informativo: [
      `Entenda em poucos segundos: ${topicShort}`,
      `O que você precisa saber sobre ${topicShort.toLowerCase()}`,
      `Um resumo rápido: ${topicShort}`,
    ],
    divertido: [
      `Só rindo mesmo: ${topicShort}`,
      `Aquele momento em que ${topicShort.toLowerCase()}`,
      `Se você também faz isso, esse vídeo é para você.`,
    ],
    inspirador: [
      `Um lembrete para o seu dia: ${topicShort}`,
      `Às vezes, o que falta é só dar o próximo passo.`,
      `Guarde esta ideia: ${topicShort}`,
    ],
    direto: [
      `${topicShort}.`,
      `Direto ao ponto: ${topicShort}`,
      `Confira: ${topicShort}`,
    ],
  };
  const base = hooks[req.tone] || hooks.engajador;
  const tags = ["conteudo", "instagram", category.toLowerCase().replace(/\s+/g, ""), slug(topic)]
    .filter(Boolean)
    .map((t) => `#${t.replace(/#/g, "")}`);
  switch (req.tool) {
    case "caption":
      return base.slice(0, req.count).map(
        (h, i) => `${h}\n\n${i === 0 ? `Conteúdo selecionado para ${account}.` : "Compartilhe com quem precisa ver isso."}\n\nComenta aqui embaixo o que você achou.`,
      );
    case "hashtags":
      return Array.from({ length: req.count }, (_, i) =>
        [...new Set([...tags.slice(0, 3), `conteudo${i + 1}`, "reels", "entretenimento", "curiosidades", "paraVoce", "explorar", "brasil"])]
          .map((t) => `#${t}`)
          .join(" "),
      );
    case "titles":
      return [
        `Isso vai te surpreender`,
        `Vale a pena ver até o final`,
        `${category}: uma pausa no seu dia`,
        `Você já sabia disso?`,
        `Simples e direto`,
      ].slice(0, req.count);
    case "variations":
      return base.slice(0, req.count).map((h, i) => `${h}\n\nVersão ${i + 1} para ${account}. Ajuste o texto ao tom do perfil antes de publicar.`);
  }
}
