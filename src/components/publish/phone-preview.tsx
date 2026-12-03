"use client";

import { Bookmark, Heart, MessageCircle, MoreHorizontal, Music2, Send } from "lucide-react";
import { Avatar } from "@/components/ui/primitives";

export function PhonePreview({
  username,
  avatar,
  thumbUrl,
  caption,
  hashtags,
  isDemo,
  time,
}: {
  username: string;
  avatar?: string | null;
  thumbUrl?: string | null;
  caption: string;
  hashtags: string;
  isDemo?: boolean;
  time?: string;
}) {
  return (
    <div className="mx-auto w-[190px] shrink-0">
      <div className="rounded-[26px] border border-white/15 bg-[#050608] p-1.5 shadow-[0_20px_50px_-20px_rgba(0,0,0,0.9)]">
        <div className="relative aspect-[9/16] overflow-hidden rounded-[20px] bg-[#0a0b0f]">
          {thumbUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumbUrl} alt="" className="absolute inset-0 size-full object-cover" />
          ) : (
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(124,108,255,0.3),transparent_60%)]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-b from-black/45 via-transparent to-black/80" />
          <div className="absolute inset-x-0 top-0 flex items-center gap-1.5 p-2">
            <Avatar src={avatar} name={username} size="xs" isDemo={isDemo} />
            <span className="truncate text-[8.5px] font-medium text-white">@{username}</span>
            <MoreHorizontal className="ml-auto size-3 text-white/70" />
          </div>
          <div className="absolute bottom-12 right-2 flex flex-col items-center gap-2.5 text-white/85">
            <Heart className="size-3.5" />
            <MessageCircle className="size-3.5" />
            <Send className="size-3.5" />
            <Bookmark className="size-3.5" />
          </div>
          <div className="absolute inset-x-0 bottom-0 p-2.5">
            <p className="line-clamp-2 text-[7.5px] leading-relaxed text-white/85">
              <span className="font-semibold text-white">@{username}</span> {caption || "Sua legenda aqui…"}
            </p>
            {hashtags ? <p className="mt-0.5 line-clamp-1 text-[6.5px] text-sky-300">{hashtags}</p> : null}
            <div className="mt-1.5 flex items-center gap-1 text-[6px] text-white/60">
              <Music2 className="size-2" />
              <span>Áudio original · Viral Hub</span>
            </div>
          </div>
          <div className="absolute inset-x-0 top-1/2 flex justify-center">
            <span className="rounded bg-black/30 px-1.5 py-0.5 text-[6px] font-medium uppercase tracking-wider text-white/70">Reels</span>
          </div>
        </div>
      </div>
      {time ? <p className="mt-1.5 text-center font-mono text-[9px] text-faint">{time}</p> : null}
    </div>
  );
}
