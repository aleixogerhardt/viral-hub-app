"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import {
  Archive,
  CheckCircle2,
  Clapperboard,
  Clock,
  FolderPlus,
  HardDrive,
  ImagePlus,
  MoreHorizontal,
  Play,
  Plus,
  Search,
  Send,
  Trash2,
  Upload,
  X,
  Pencil,
  RotateCcw,
  AlertTriangle,
  Film,
  Loader2,
} from "lucide-react";
import type { Category, VideoWithMeta } from "@/lib/types";
import { Badge, DemoBadge, EmptyState, PageHeader, ProgressBar, Skeleton, Tabs } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Label, Select } from "@/components/ui/form";
import { ConfirmDialog, Modal } from "@/components/ui/modal";
import { apiFetch, uploadVideo, uploadVideoThumbnail } from "@/lib/client-api";
import { useToast } from "@/components/providers/toast";
import { formatBytes, formatDuration } from "@/lib/format";
import { formatDate } from "@/lib/time";
import { cn } from "@/lib/utils";

type CategoryWithCount = Category & { video_count: number };

interface VideosResponse {
  items: VideoWithMeta[];
  total: number;
}

const COLORS = ["#8b5cf6", "#7c6cff", "#3b82f6", "#14b8a6", "#22c55e", "#f59e0b", "#f97316", "#ec4899", "#ef4444", "#94a3b8"];

export function LibraryView() {
  const [archived, setArchived] = useState(false);
  const { data, error, isLoading, mutate } = useSWR<VideosResponse>(`/api/videos?limit=300${archived ? "&archived=1" : ""}`);
  const { data: categoryData, mutate: mutateCategories } = useSWR<{ categories: CategoryWithCount[] }>("/api/categories");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [status, setStatus] = useState("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [uploadOpen, setUploadOpen] = useState(false);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [editVideo, setEditVideo] = useState<VideoWithMeta | null>(null);
  const [playVideo, setPlayVideo] = useState<VideoWithMeta | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<VideoWithMeta | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkCategoryOpen, setBulkCategoryOpen] = useState(false);
  const [bulkCategoryId, setBulkCategoryId] = useState<string | null>(null);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [coverBusy, setCoverBusy] = useState(false);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const coverTargetRef = useRef<VideoWithMeta | null>(null);
  const { toast } = useToast();

  const categories = categoryData?.categories || [];
  const videos = data?.items || [];

  const filtered = useMemo(() => {
    let list = videos;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter((v) => v.title.toLowerCase().includes(q) || v.original_name.toLowerCase().includes(q));
    }
    if (category !== "all") list = list.filter((v) => v.category_id === category);
    if (status === "unused") list = list.filter((v) => v.publication_count === 0 && v.status !== "archived");
    if (status === "published") list = list.filter((v) => v.publication_count > 0 && v.status !== "archived");
    if (status === "archived") list = list.filter((v) => v.status === "archived");
    return list;
  }, [videos, search, category, status]);

  const selectedVideos = videos.filter((v) => selected.has(v.id));
  const totalSize = videos.filter((v) => v.status !== "archived").reduce((acc, v) => acc + v.size_bytes, 0);
  const totalDuration = videos.filter((v) => v.status !== "archived").reduce((acc, v) => acc + (v.duration_sec || 0), 0);
  const usedCount = videos.filter((v) => v.publication_count > 0).length;
  const allSelected = filtered.length > 0 && filtered.every((v) => selected.has(v.id));

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allSelected) filtered.forEach((v) => next.delete(v.id));
      else filtered.forEach((v) => next.add(v.id));
      return next;
    });
  }

  async function updateVideo(id: string, patch: { title?: string; category_id?: string | null }) {
    setBusy(true);
    try {
      await apiFetch(`/api/videos/${id}`, { method: "PATCH", body: JSON.stringify(patch) });
      toast({ title: "Vídeo atualizado", variant: "success" });
      setEditVideo(null);
      mutate();
      mutateCategories();
    } catch (error) {
      toast({ title: "Falha ao atualizar", description: error instanceof Error ? error.message : undefined, variant: "error" });
    } finally {
      setBusy(false);
    }
  }

  function pickCover(video: VideoWithMeta) {
    coverTargetRef.current = video;
    coverInputRef.current?.click();
  }

  async function handleCoverFile(file: File) {
    const target = coverTargetRef.current;
    if (!target) return;
    setCoverBusy(true);
    try {
      const result = await uploadVideoThumbnail(target.id, file);
      toast({
        title: "Capa atualizada",
        description: "A nova imagem será usada como capa do Reel.",
        variant: "success",
      });
      mutate();
      setPlayVideo((prev) => (prev && prev.id === target.id ? { ...prev, thumb_key: result.video.thumb_key } : prev));
    } catch (error) {
      toast({
        title: "Falha ao trocar a capa",
        description: error instanceof Error ? error.message : undefined,
        variant: "error",
      });
    } finally {
      setCoverBusy(false);
      coverTargetRef.current = null;
    }
  }

  async function removeVideo() {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await apiFetch(`/api/videos/${deleteTarget.id}`, { method: "DELETE" });
      toast({ title: "Vídeo removido", description: "Se havia histórico, o vídeo foi arquivado para preservar os registros.", variant: "success" });
      setDeleteTarget(null);
      setPlayVideo(null);
      mutate();
      mutateCategories();
    } catch (error) {
      toast({ title: "Falha ao remover", description: error instanceof Error ? error.message : undefined, variant: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function bulkAction(action: "archive" | "restore" | "delete" | "categorize", categoryId?: string | null) {
    setBusy(true);
    try {
      const result = await apiFetch<{ affected: number; skipped: number }>("/api/videos/bulk", {
        method: "POST",
        body: JSON.stringify({ ids: [...selected], action, category_id: categoryId }),
      });
      toast({
        title: "Operação concluída",
        description: `${result.affected} vídeo(s) atualizado(s)${result.skipped ? `, ${result.skipped} ignorado(s)` : ""}.`,
        variant: "success",
      });
      setSelected(new Set());
      setBulkDeleteOpen(false);
      setBulkCategoryOpen(false);
      mutate();
      mutateCategories();
    } catch (error) {
      toast({ title: "Falha na operação", description: error instanceof Error ? error.message : undefined, variant: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Biblioteca"
        title="Biblioteca de vídeos"
        description="Um acervo central para todos os Reels. Envie, organize por categoria, reproduza e selecione vídeos para distribuir em várias contas."
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => setCategoryOpen(true)}>
              <FolderPlus className="size-3.5" />
              Categorias
            </Button>
            <Button variant="primary" size="sm" onClick={() => setUploadOpen(true)}>
              <Upload className="size-3.5" />
              Enviar vídeos
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {[
          { label: "Vídeos ativos", value: videos.filter((v) => v.status !== "archived").length, icon: Film },
          { label: "Já utilizados", value: usedCount, icon: Send },
          { label: "Armazenamento", value: formatBytes(totalSize), icon: HardDrive },
          { label: "Duração total", value: formatDuration(totalDuration), icon: Clock },
        ].map((stat) => (
          <div key={stat.label} className="card flex items-center gap-3 px-3.5 py-3">
            <span className="flex size-8 items-center justify-center rounded-lg border border-line bg-white/[0.025] text-faint">
              <stat.icon className="size-3.5" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-[9.5px] text-faint">{stat.label}</p>
              <p className="font-mono text-sm text-ink">{stat.value}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1 sm:w-56 sm:flex-none">
            <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-faint" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar vídeos" className="h-8.5 pl-8 text-xs" />
          </div>
          <Select value={category} onChange={(e) => setCategory(e.target.value)} className="h-8.5 w-auto min-w-[150px] text-xs">
            <option value="all">Todas as categorias</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name} ({cat.video_count})
              </option>
            ))}
          </Select>
          <Tabs
            value={status}
            onChange={setStatus}
            options={[
              { value: "all", label: "Todos" },
              { value: "unused", label: "Não usados" },
              { value: "published", label: "Usados" },
              { value: "archived", label: "Arquivados" },
            ]}
          />
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setArchived((v) => !v)}
            className={cn(
              "flex h-8.5 items-center gap-1.5 rounded-lg border px-2.5 text-[10.5px] transition",
              archived ? "border-accent/30 bg-accent/10 text-accent-strong" : "border-line text-faint hover:text-muted",
            )}
          >
            <Archive className="size-3" />
            {archived ? "Ocultar arquivados" : "Incluir arquivados"}
          </button>
          {filtered.length > 0 ? (
            <button type="button" onClick={toggleAll} className="flex h-8.5 items-center gap-1.5 rounded-lg border border-line px-2.5 text-[10.5px] text-muted transition hover:border-line-strong hover:text-ink">
              {allSelected ? <X className="size-3" /> : <CheckCircle2 className="size-3" />}
              {allSelected ? "Limpar" : "Selecionar"}
            </button>
          ) : null}
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="aspect-[9/13] rounded-xl" />
          ))}
        </div>
      ) : error ? (
        <EmptyState icon={AlertTriangle} title="Não foi possível carregar a biblioteca" description={error.message} />
      ) : filtered.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={Clapperboard}
            title={videos.length === 0 ? "Sua biblioteca está vazia" : "Nenhum vídeo encontrado"}
            description={
              videos.length === 0
                ? "Envie arquivos MP4 ou MOV (H.264). A plataforma extrai duração, resolução e miniatura automaticamente."
                : "Ajuste a busca, categoria ou filtro de status."
            }
            action={
              videos.length === 0 ? (
                <Button variant="primary" size="sm" onClick={() => setUploadOpen(true)}>
                  <Upload className="size-3.5" /> Enviar primeiros vídeos
                </Button>
              ) : (
                <Button variant="outline" size="sm" onClick={() => { setSearch(""); setCategory("all"); setStatus("all"); }}>
                  Limpar filtros
                </Button>
              )
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
          {filtered.map((video) => (
            <article
              key={video.id}
              className={cn(
                "group overflow-hidden rounded-xl border border-line bg-surface transition hover:border-line-strong",
                selected.has(video.id) && "border-accent/40 ring-1 ring-accent/20",
              )}
            >
              <div className="relative aspect-[9/12] cursor-pointer bg-[#08090d]" onClick={() => setPlayVideo(video)}>
                {video.thumb_key ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/api/media/thumb/${video.id}`} alt={video.title} loading="lazy" className="size-full object-cover transition duration-500 group-hover:scale-[1.03]" />
                ) : (
                  <div className="flex size-full items-center justify-center bg-[radial-gradient(circle_at_30%_20%,rgba(124,108,255,0.2),transparent_60%)]">
                    <Film className="size-7 text-faint" />
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/0 to-black/25" />
                <div className="absolute left-2 top-2 flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                  <span className="rounded-md bg-black/55 p-1 backdrop-blur">
                    <Checkbox checked={selected.has(video.id)} onChange={() => toggle(video.id)} />
                  </span>
                  {video.is_demo ? <DemoBadge compact /> : null}
                  {video.status === "archived" ? <Badge tone="neutral">Arquivado</Badge> : null}
                </div>
                <div className="absolute right-2 top-2" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={() => setOpenMenu(openMenu === video.id ? null : video.id)}
                    className="rounded-md bg-black/45 p-1.5 text-white/70 backdrop-blur transition hover:bg-black/70 hover:text-white"
                    aria-label="Ações do vídeo"
                  >
                    <MoreHorizontal className="size-3.5" />
                  </button>
                  {openMenu === video.id ? (
                    <>
                      <div className="fixed inset-0 z-30" onClick={() => setOpenMenu(null)} />
                      <div className="absolute right-0 z-40 mt-1 w-40 rounded-lg border border-line-strong bg-overlay py-1 shadow-2xl">
                        <button type="button" onClick={() => { setPlayVideo(video); setOpenMenu(null); }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-[11px] text-muted hover:bg-white/5 hover:text-ink">
                          <Play className="size-3" /> Reproduzir
                        </button>
                        <button type="button" onClick={() => { setEditVideo(video); setOpenMenu(null); }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-[11px] text-muted hover:bg-white/5 hover:text-ink">
                          <Pencil className="size-3" /> Editar
                        </button>
                        <button type="button" onClick={() => { pickCover(video); setOpenMenu(null); }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-[11px] text-muted hover:bg-white/5 hover:text-ink">
                          <ImagePlus className="size-3" /> Trocar capa
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            setOpenMenu(null);
                            await bulkActionSingle(video, video.status === "archived" ? "restore" : "archive");
                          }}
                          className="flex w-full items-center gap-2 px-3 py-2 text-left text-[11px] text-muted hover:bg-white/5 hover:text-ink"
                        >
                          {video.status === "archived" ? <RotateCcw className="size-3" /> : <Archive className="size-3" />}
                          {video.status === "archived" ? "Restaurar" : "Arquivar"}
                        </button>
                        <div className="my-1 h-px bg-line" />
                        <button type="button" onClick={() => { setDeleteTarget(video); setOpenMenu(null); }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-[11px] text-danger hover:bg-danger/10">
                          <Trash2 className="size-3" /> Excluir
                        </button>
                      </div>
                    </>
                  ) : null}
                </div>
                <div className="absolute inset-0 flex items-center justify-center opacity-0 transition group-hover:opacity-100" onClick={() => setPlayVideo(video)}>
                  <span className="flex size-10 items-center justify-center rounded-full border border-white/20 bg-black/50 text-white backdrop-blur">
                    <Play className="ml-0.5 size-4" fill="currentColor" />
                  </span>
                </div>
                <div className="absolute bottom-2 left-2 flex items-center gap-1">
                  <span className="rounded bg-black/60 px-1.5 py-0.5 font-mono text-[9px] text-white/90">{formatDuration(video.duration_sec)}</span>
                  {video.width && video.height ? <span className="rounded bg-black/60 px-1.5 py-0.5 font-mono text-[9px] text-white/60">{video.height}p</span> : null}
                </div>
              </div>
              <div className="p-2.5">
                <p className="truncate text-[11.5px] font-medium text-ink" title={video.title}>{video.title}</p>
                <div className="mt-1 flex items-center justify-between gap-2">
                  {video.category_name ? (
                    <span className="flex min-w-0 items-center gap-1 text-[9.5px] text-faint">
                      <span className="size-1.5 shrink-0 rounded-full" style={{ background: video.category_color || "#8b5cf6" }} />
                      <span className="truncate">{video.category_name}</span>
                    </span>
                  ) : (
                    <span className="text-[9.5px] text-faint">Sem categoria</span>
                  )}
                  <span className="shrink-0 text-[9px] text-faint">{video.publication_count > 0 ? `${video.publication_count} pub.` : formatBytes(video.size_bytes)}</span>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {selectedVideos.length > 0 ? (
        <div className="fixed inset-x-0 bottom-4 z-40 flex justify-center px-4">
          <div className="flex w-full max-w-3xl flex-wrap items-center gap-2 rounded-xl border border-line-strong bg-overlay/95 p-2.5 shadow-[0_20px_60px_-15px_rgba(0,0,0,0.9)] backdrop-blur-xl">
            <span className="px-1 text-xs text-muted"><strong className="text-ink">{selectedVideos.length}</strong> vídeo(s)</span>
            <div className="flex flex-1 flex-wrap items-center justify-end gap-1.5">
              <Button variant="ghost" size="sm" onClick={() => setBulkCategoryOpen(true)}>
                <FolderPlus className="size-3.5" /> Categorizar
              </Button>
              <Button variant="ghost" size="sm" onClick={() => bulkAction("archive")}>
                <Archive className="size-3.5" /> Arquivar
              </Button>
              <Button variant="ghost" size="sm" className="text-danger hover:bg-danger/10 hover:text-danger" onClick={() => setBulkDeleteOpen(true)}>
                <Trash2 className="size-3.5" /> Excluir
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>Limpar</Button>
              <Link href={`/publish?videos=${selectedVideos.map((v) => v.id).join(",")}`}>
                <Button variant="primary" size="sm">
                  <Send className="size-3.5" /> Publicar selecionados
                </Button>
              </Link>
            </div>
          </div>
        </div>
      ) : null}

      <UploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        categories={categories}
        onFinished={() => {
          mutate();
          mutateCategories();
        }}
      />

      <CategoryModal
        open={categoryOpen}
        onClose={() => setCategoryOpen(false)}
        categories={categories}
        onChanged={() => {
          mutate();
          mutateCategories();
        }}
      />

      <EditVideoModal video={editVideo} categories={categories} onClose={() => setEditVideo(null)} onSave={updateVideo} busy={busy} />

      <Modal
        open={!!playVideo}
        onClose={() => setPlayVideo(null)}
        title={playVideo?.title}
        description={playVideo ? `${playVideo.width || "?"}×${playVideo.height || "?"} · ${formatDuration(playVideo.duration_sec)} · ${formatBytes(playVideo.size_bytes)}` : undefined}
        size="lg"
      >
        {playVideo ? (
          <div className="grid gap-4 p-4 sm:grid-cols-[220px_1fr] sm:p-5">
            <div className="overflow-hidden rounded-lg border border-line bg-black">
              {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
              <video src={`/api/media/video/${playVideo.id}`} controls playsInline className="aspect-[9/16] w-full object-contain" poster={playVideo.thumb_key ? `/api/media/thumb/${playVideo.id}` : undefined} />
            </div>
            <div className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {playVideo.category_name ? (
                  <Badge tone="neutral" dot>{playVideo.category_name}</Badge>
                ) : (
                  <Badge tone="neutral">Sem categoria</Badge>
                )}
                {playVideo.is_demo ? <DemoBadge /> : null}
                {playVideo.status === "archived" ? <Badge tone="warning">Arquivado</Badge> : <Badge tone="success">Disponível</Badge>}
              </div>
              <div className="rounded-lg border border-line bg-[#090b0f] p-3">
                <dl className="grid grid-cols-2 gap-y-2 text-[10.5px]">
                  <dt className="text-faint">Adicionado</dt>
                  <dd className="text-right text-muted">{formatDate(playVideo.created_at)}</dd>
                  <dt className="text-faint">Arquivo</dt>
                  <dd className="truncate text-right text-muted">{playVideo.original_name}</dd>
                  <dt className="text-faint">Publicações</dt>
                  <dd className="text-right text-muted">{playVideo.publication_count}</dd>
                  <dt className="text-faint">Última publicação</dt>
                  <dd className="text-right text-muted">{playVideo.last_published_at ? formatDate(playVideo.last_published_at) : "—"}</dd>
                </dl>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" size="sm" onClick={() => { setEditVideo(playVideo); setPlayVideo(null); }}>
                  <Pencil className="size-3.5" /> Editar
                </Button>
                <Button variant="secondary" size="sm" onClick={() => pickCover(playVideo)} disabled={coverBusy}>
                  {coverBusy ? <Loader2 className="size-3.5 animate-spin" /> : <ImagePlus className="size-3.5" />} Trocar capa
                </Button>
                <Link href={`/publish?videos=${playVideo.id}`}>
                  <Button variant="primary" size="sm"><Send className="size-3.5" /> Publicar este vídeo</Button>
                </Link>
                <Button variant="danger" size="sm" onClick={() => setDeleteTarget(playVideo)}>
                  <Trash2 className="size-3.5" /> Excluir
                </Button>
              </div>
              <p className="text-[9.5px] leading-relaxed text-faint">
                O vídeo é servido apenas para usuários autenticados. Para publicação real, a Meta recebe uma URL pública assinada e temporária.
              </p>
            </div>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={removeVideo}
        loading={busy}
        title={`Excluir "${deleteTarget?.title || ""}"?`}
        description="Se o vídeo já tiver publicações, ele será arquivado para preservar o histórico. Caso contrário, o arquivo será removido do servidor."
        destructive
        confirmLabel="Excluir"
      />

      <ConfirmDialog
        open={bulkDeleteOpen}
        onClose={() => setBulkDeleteOpen(false)}
        onConfirm={() => bulkAction("delete")}
        loading={busy}
        title={`Excluir ${selected.size} vídeo(s)?`}
        description="Vídeos com histórico serão arquivados; os demais serão removidos do servidor."
        destructive
        confirmLabel="Excluir selecionados"
      />

      <Modal
        open={bulkCategoryOpen}
        onClose={() => setBulkCategoryOpen(false)}
        title="Categorizar selecionados"
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setBulkCategoryOpen(false)}>Cancelar</Button>
            <Button
              variant="primary"
              disabled={bulkCategoryId === null}
              onClick={() => bulkAction("categorize", bulkCategoryId === "" ? null : bulkCategoryId)}
              loading={busy}
            >
              Aplicar
            </Button>
          </div>
        }
      >
        <div className="space-y-2 px-5 py-4">
          <div className="grid grid-cols-2 gap-1.5">
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setBulkCategoryId(cat.id)}
                className={cn(
                  "flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-[11px] transition",
                  bulkCategoryId === cat.id ? "border-accent/50 bg-accent/10 text-ink" : "border-line text-muted hover:border-line-strong",
                )}
              >
                <span className="size-2 rounded-full" style={{ background: cat.color }} />
                {cat.name}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => setBulkCategoryId("")} className={cn("mt-1 w-full rounded-lg border px-2.5 py-2 text-left text-[11px]", bulkCategoryId === "" ? "border-accent/50 bg-accent/10 text-ink" : "border-line text-muted")}>
            Remover categoria
          </button>
        </div>
      </Modal>

      <input
        ref={coverInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleCoverFile(file);
          e.target.value = "";
        }}
      />
    </div>
  );

  async function bulkActionSingle(video: VideoWithMeta, action: "archive" | "restore") {
    try {
      await apiFetch("/api/videos/bulk", { method: "POST", body: JSON.stringify({ ids: [video.id], action }) });
      mutate();
      mutateCategories();
      toast({ title: action === "archive" ? "Vídeo arquivado" : "Vídeo restaurado", variant: "success" });
    } catch (error) {
      toast({ title: "Falha na operação", description: error instanceof Error ? error.message : undefined, variant: "error" });
    }
  }
}

/* ─── Upload ────────────────────────────────────────────────────────────── */

interface UploadItem {
  file: File;
  progress: number;
  status: "queued" | "uploading" | "done" | "error";
  error?: string;
}

function UploadModal({
  open,
  onClose,
  categories,
  onFinished,
}: {
  open: boolean;
  onClose: () => void;
  categories: CategoryWithCount[];
  onFinished: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<UploadItem[]>([]);
  const [categoryId, setCategoryId] = useState("");
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const { toast } = useToast();

  function addFiles(files: FileList | File[]) {
    const accepted = Array.from(files).filter((file) => {
      const ok = ["video/mp4", "video/quicktime", "video/x-m4v"].includes(file.type) || /\.(mp4|mov|m4v)$/i.test(file.name);
      if (!ok) toast({ title: `Formato não aceito: ${file.name}`, description: "Use MP4, MOV ou M4V.", variant: "warning" });
      return ok;
    });
    setItems((prev) => [...prev, ...accepted.map((file) => ({ file, progress: 0, status: "queued" as const }))]);
  }

  async function start() {
    if (!items.length || uploading) return;
    setUploading(true);
    let success = 0;
    const queue = [...items];
    for (let i = 0; i < queue.length; i++) {
      if (queue[i].status === "done") continue;
      setItems((prev) => prev.map((item, index) => (index === i ? { ...item, status: "uploading", progress: 1 } : item)));
      try {
        await uploadVideo(queue[i].file, {
          categoryId: categoryId || null,
          onProgress: (percent) =>
            setItems((prev) => prev.map((item, index) => (index === i ? { ...item, progress: percent } : item))),
        });
        success++;
        setItems((prev) => prev.map((item, index) => (index === i ? { ...item, status: "done", progress: 100 } : item)));
      } catch (error) {
        setItems((prev) =>
          prev.map((item, index) => (index === i ? { ...item, status: "error", error: error instanceof Error ? error.message : "Falha" } : item)),
        );
      }
    }
    setUploading(false);
    onFinished();
    if (success > 0) toast({ title: `${success} vídeo(s) enviados`, description: "Miniaturas e metadados foram gerados.", variant: "success" });
    if (success === items.filter((i) => i.status !== "error").length) {
      setTimeout(() => {
        setItems([]);
        onClose();
      }, 1200);
    }
  }

  function close() {
    if (uploading) return;
    setItems([]);
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title="Enviar vídeos"
      description="MP4, MOV ou M4V · vídeo H.264/HEVC · até 200 MB por arquivo. A Meta exige MP4 H.264/AAC para publicação."
      size="lg"
      footer={
        <div className="flex items-center justify-between gap-2">
          <p className="hidden text-[10px] text-faint sm:block">Os arquivos ficam em armazenamento privado local.</p>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={close} disabled={uploading}>Cancelar</Button>
            <Button variant="primary" onClick={start} loading={uploading} disabled={!items.length || items.every((i) => i.status === "done")}>
              <Upload className="size-3.5" />
              {uploading ? "Enviando…" : `Enviar ${items.length || ""}`}
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4 px-5 py-4 sm:px-6">
        <div
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); if (e.dataTransfer.files) addFiles(e.dataTransfer.files); }}
          onClick={() => inputRef.current?.click()}
          className={cn(
            "flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-6 py-10 text-center transition",
            dragging ? "border-accent/60 bg-accent/[0.06]" : "border-line-strong bg-[#090b0f] hover:border-accent/30 hover:bg-white/[0.015]",
          )}
        >
          <span className="flex size-11 items-center justify-center rounded-xl border border-line-strong bg-white/[0.03]">
            <Upload className="size-5 text-muted" />
          </span>
          <p className="mt-3 text-sm font-medium text-ink">Arraste vídeos ou clique para selecionar</p>
          <p className="mt-1 text-[10.5px] text-faint">Você pode enviar vários arquivos de uma vez</p>
          <input
            ref={inputRef}
            type="file"
            accept="video/mp4,video/quicktime,video/x-m4v,.mp4,.mov,.m4v"
            multiple
            className="hidden"
            onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = ""; }}
          />
        </div>

        <Field label="Categoria para os novos vídeos" hint="opcional">
          <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">Sem categoria</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>{cat.name}</option>
            ))}
          </Select>
        </Field>

        {items.length > 0 ? (
          <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
            {items.map((item, index) => (
              <div key={`${item.file.name}-${index}`} className="rounded-lg border border-line bg-[#090b0f] p-2.5">
                <div className="flex items-center gap-2">
                  <Film className="size-3.5 shrink-0 text-faint" />
                  <p className="min-w-0 flex-1 truncate text-[11px] text-ink">{item.file.name}</p>
                  <span className="shrink-0 text-[9px] text-faint">{formatBytes(item.file.size)}</span>
                  {item.status === "queued" && !uploading ? (
                    <button type="button" onClick={() => setItems((prev) => prev.filter((_, i) => i !== index))} className="text-faint hover:text-danger"><X className="size-3.5" /></button>
                  ) : null}
                  {item.status === "done" ? <CheckCircle2 className="size-3.5 shrink-0 text-success" /> : null}
                  {item.status === "uploading" ? <Loader2 className="size-3.5 shrink-0 animate-spin text-accent" /> : null}
                </div>
                {item.status === "uploading" || item.status === "done" ? <ProgressBar value={item.progress} className="mt-2 h-1" /> : null}
                {item.status === "error" ? <p className="mt-1 text-[10px] text-danger">{item.error}</p> : null}
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </Modal>
  );
}

/* ─── Categorias ────────────────────────────────────────────────────────── */

function CategoryModal({
  open,
  onClose,
  categories,
  onChanged,
}: {
  open: boolean;
  onClose: () => void;
  categories: CategoryWithCount[];
  onChanged: () => void;
}) {
  const [name, setName] = useState("");
  const [color, setColor] = useState(COLORS[0]);
  const [busy, setBusy] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const { toast } = useToast();

  async function create() {
    if (name.trim().length < 2) return;
    setBusy(true);
    try {
      await apiFetch("/api/categories", { method: "POST", body: JSON.stringify({ name: name.trim(), color }) });
      setName("");
      onChanged();
      toast({ title: "Categoria criada", variant: "success" });
    } catch (error) {
      toast({ title: "Falha ao criar categoria", description: error instanceof Error ? error.message : undefined, variant: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setBusy(true);
    try {
      await apiFetch(`/api/categories/${id}`, { method: "DELETE" });
      setDeleteId(null);
      onChanged();
      toast({ title: "Categoria removida", description: "Os vídeos permanecem sem categoria.", variant: "success" });
    } catch (error) {
      toast({ title: "Falha ao remover", description: error instanceof Error ? error.message : undefined, variant: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Categorias da biblioteca" description="Organize o conteúdo por nicho. Categorias padrão não podem ser excluídas." size="md"
      footer={<div className="flex justify-end"><Button variant="secondary" size="sm" onClick={onClose}>Concluir</Button></div>}
    >
      <div className="space-y-4 px-5 py-4 sm:px-6">
        <div className="space-y-2">
          <div className="flex items-center justify-between"><Label>Criar categoria</Label></div>
          <div className="flex gap-2">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Esportes" onKeyDown={(e) => e.key === "Enter" && create()} />
            <Button variant="primary" onClick={create} loading={busy} disabled={name.trim().length < 2}><Plus className="size-3.5" /> Criar</Button>
          </div>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {COLORS.map((c) => (
              <button key={c} type="button" onClick={() => setColor(c)} aria-label={`Cor ${c}`} className={cn("size-5 rounded-full border-2 transition", color === c ? "border-white" : "border-transparent")} style={{ background: c }} />
            ))}
          </div>
        </div>
        <div className="divide-y divide-line rounded-lg border border-line bg-[#090b0f]">
          {categories.map((cat) => (
            <div key={cat.id} className="flex items-center gap-2.5 px-3 py-2">
              <span className="size-2 rounded-full" style={{ background: cat.color }} />
              <div className="min-w-0 flex-1">
                <p className="text-[11.5px] text-ink">{cat.name}</p>
                <p className="text-[9px] text-faint">{cat.video_count} vídeo(s) · {cat.is_system ? "padrão" : "personalizada"}</p>
              </div>
              {!cat.is_system ? (
                deleteId === cat.id ? (
                  <div className="flex items-center gap-1">
                    <Button variant="ghost" size="xs" onClick={() => setDeleteId(null)}>Cancelar</Button>
                    <Button variant="danger" size="xs" onClick={() => remove(cat.id)} loading={busy}>Excluir</Button>
                  </div>
                ) : (
                  <button type="button" onClick={() => setDeleteId(cat.id)} className="p-1 text-faint hover:text-danger"><Trash2 className="size-3.5" /></button>
                )
              ) : (
                <Badge tone="neutral">sistema</Badge>
              )}
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}

/* ─── Editar ────────────────────────────────────────────────────────────── */

function EditVideoModal({
  video,
  categories,
  onClose,
  onSave,
  busy,
}: {
  video: VideoWithMeta | null;
  categories: CategoryWithCount[];
  onClose: () => void;
  onSave: (id: string, patch: { title?: string; category_id?: string | null }) => void;
  busy: boolean;
}) {
  const [title, setTitle] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [initialized, setInitialized] = useState<string | null>(null);

  if (video && initialized !== video.id) {
    setInitialized(video.id);
    setTitle(video.title);
    setCategoryId(video.category_id || "");
  }

  return (
    <Modal
      open={!!video}
      onClose={onClose}
      title="Editar vídeo"
      size="sm"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button variant="primary" loading={busy} onClick={() => video && onSave(video.id, { title: title.trim(), category_id: categoryId || null })} disabled={!title.trim()}>
            Salvar
          </Button>
        </div>
      }
    >
      {video ? (
        <div className="space-y-3 px-5 py-4">
          <Field label="Nome do vídeo">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} />
          </Field>
          <Field label="Categoria">
            <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">Sem categoria</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>{cat.name}</option>
              ))}
            </Select>
          </Field>
          <div className="rounded-lg border border-line bg-[#090b0f] p-2.5 text-[10px] text-faint">
            <p className="truncate">Arquivo: {video.original_name}</p>
            <p className="mt-0.5">{video.width || "?"}×{video.height || "?"} · {formatDuration(video.duration_sec)} · {formatBytes(video.size_bytes)}</p>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
