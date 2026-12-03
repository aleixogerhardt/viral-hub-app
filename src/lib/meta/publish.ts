import { graphRequest } from "./graph";

export interface ReelContainerResult {
  id: string;
}

export interface ContainerStatus {
  status_code: "EXPIRED" | "ERROR" | "FINISHED" | "IN_PROGRESS" | "PUBLISHED";
  status: string;
  id?: string;
}

export async function createReelContainer(
  igUserId: string,
  token: string,
  input: { videoUrl: string; caption: string; coverUrl?: string | null },
): Promise<ReelContainerResult> {
  const body: Record<string, unknown> = {
    media_type: "REELS",
    video_url: input.videoUrl,
    caption: input.caption,
    share_to_feed: true,
  };
  if (input.coverUrl) body.cover_url = input.coverUrl;
  try {
    return await graphRequest<ReelContainerResult>(`${igUserId}/media`, { token, method: "POST", body });
  } catch (error) {
    const message = error instanceof Error ? error.message.toLowerCase() : "";
    if (input.coverUrl && message.includes("cover_url")) {
      delete body.cover_url;
      return graphRequest<ReelContainerResult>(`${igUserId}/media`, { token, method: "POST", body });
    }
    throw error;
  }
}

export async function getContainerStatus(containerId: string, token: string): Promise<ContainerStatus> {
  return graphRequest<ContainerStatus>(containerId, {
    token,
    body: { fields: "status_code,status" },
  });
}

export async function publishContainer(igUserId: string, token: string, containerId: string): Promise<{ id: string }> {
  return graphRequest<{ id: string }>(`${igUserId}/media_publish`, {
    token,
    method: "POST",
    body: { creation_id: containerId },
  });
}

export async function getMediaPermalink(mediaId: string, token: string): Promise<string | null> {
  try {
    const res = await graphRequest<{ permalink?: string }>(mediaId, { token, body: { fields: "permalink" } });
    return res.permalink || null;
  } catch {
    return null;
  }
}

export interface MediaInsights {
  views: number | null;
  reach: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saved: number | null;
  interactions: number | null;
  unavailable: string[];
  raw: Record<string, unknown>;
}

const INSIGHT_METRICS = ["views", "plays", "reach", "likes", "comments", "shares", "saved"] as const;

/**
 * Busca insights reais. Métricas não suportadas pela API/tipo de mídia ficam null
 * e são listadas em `unavailable` — nunca são inventadas.
 */
export async function getMediaInsights(mediaId: string, token: string): Promise<MediaInsights> {
  const result: MediaInsights = {
    views: null,
    reach: null,
    likes: null,
    comments: null,
    shares: null,
    saved: null,
    interactions: null,
    unavailable: [],
    raw: {},
  };

  try {
    const base = await graphRequest<{ like_count?: number; comments_count?: number; permalink?: string }>(mediaId, {
      token,
      body: { fields: "like_count,comments_count,permalink" },
    });
    if (typeof base.like_count === "number") result.likes = base.like_count;
    if (typeof base.comments_count === "number") result.comments = base.comments_count;
    result.raw.media = base;
  } catch {
    result.unavailable.push("likes", "comments");
  }

  for (const metric of INSIGHT_METRICS) {
    if (metric === "likes" && result.likes !== null) continue;
    if (metric === "comments" && result.comments !== null) continue;
    if (metric === "plays" && result.views !== null) continue;
    try {
      const data = await graphRequest<{ data?: { name: string; values?: { value?: number }[] }[] }>(`${mediaId}/insights`, {
        token,
        body: { metric },
      });
      const item = data.data?.[0];
      const value = item?.values?.length ? item.values[item.values.length - 1]?.value : undefined;
      if (typeof value !== "number") {
        result.unavailable.push(metric);
        continue;
      }
      result.raw[metric] = item;
      if (metric === "views" || metric === "plays") result.views = value;
      else if (metric === "saved") result.saved = value;
      else if (metric === "shares") result.shares = value;
      else if (metric === "reach") result.reach = value;
      else if (metric === "likes") result.likes = value;
      else if (metric === "comments") result.comments = value;
    } catch {
      result.unavailable.push(metric);
    }
  }

  const parts = [result.likes, result.comments, result.shares, result.saved].filter((v): v is number => typeof v === "number");
  if (parts.length) result.interactions = parts.reduce((a, b) => a + b, 0);

  return result;
}

export async function getAccountProfile(
  igUserId: string,
  token: string,
): Promise<{ followers_count?: number; media_count?: number; username?: string; profile_picture_url?: string }> {
  return graphRequest(igUserId, {
    token,
    body: { fields: "followers_count,media_count,username,profile_picture_url" },
  });
}

export interface RecentMediaItem {
  id: string;
  timestamp?: string;
  permalink?: string;
}

export async function getRecentMedia(igUserId: string, token: string, limit = 10): Promise<RecentMediaItem[]> {
  const res = await graphRequest<{ data?: RecentMediaItem[] }>(`${igUserId}/media`, {
    token,
    body: { fields: "id,timestamp,permalink", limit },
  });
  return res.data || [];
}
