import { z } from "zod";

const isoDate = z.string().datetime({ offset: true });
const dayKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida");
const timeHHmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Horário inválido");

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Informe seu nome").max(80),
  email: z.string().trim().toLowerCase().email("E-mail inválido").max(200),
  password: z
    .string()
    .min(10, "A senha precisa ter ao menos 10 caracteres")
    .max(200)
    .regex(/[A-Za-zÀ-ÿ]/, "Inclua uma letra")
    .regex(/\d/, "Inclua um número"),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("E-mail inválido"),
  password: z.string().min(1, "Informe a senha").max(200),
});

export const profileSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  onboarding_completed: z.boolean().optional(),
});

export const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(10).max(200).regex(/[A-Za-zÀ-ÿ]/).regex(/\d/),
});

export const settingsSchema = z.object({
  posting_limit_24h: z.number().int().min(1).max(50).optional(),
  min_interval_minutes: z.number().int().min(5).max(720).optional(),
  default_hashtags: z.string().max(1000).optional(),
  timezone: z.literal("America/Sao_Paulo").optional(),
});

export const categorySchema = z.object({
  name: z.string().trim().min(2, "Nome muito curto").max(40),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});

export const videoUpdateSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  category_id: z.string().uuid().nullable().optional(),
});

export const videoBulkSchema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(200),
  action: z.enum(["delete", "archive", "restore", "categorize"]),
  category_id: z.string().uuid().nullable().optional(),
});

export const accountUpdateSchema = z.object({
  display_name: z.string().trim().min(1).max(80).optional(),
});

export const publicationItemSchema = z.object({
  videoId: z.string().uuid(),
  accountId: z.string().uuid(),
  caption: z.string().max(2200),
  hashtags: z.string().max(600),
  scheduledAt: isoDate,
});

export const publicationBatchSchema = z.object({
  items: z.array(publicationItemSchema).min(1).max(200),
  demoConfirmed: z.boolean().optional(),
});

export const publicationPatchSchema = z
  .object({
    scheduledAt: isoDate.optional(),
    caption: z.string().max(2200).optional(),
    hashtags: z.string().max(600).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "Nada para atualizar" });

export const planSchema = z.object({
  name: z.string().trim().min(2).max(60),
  accountIds: z.array(z.string().uuid()).min(1).max(50),
  categoryId: z.string().uuid().nullable().optional(),
  videosPerDay: z.number().int().min(1).max(50),
  times: z.array(timeHHmm).min(1).max(24),
  weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
  startDate: dayKey,
  endDate: dayKey.nullable().optional(),
  includeUsed: z.boolean().default(false),
  baseCaption: z.string().max(2200).default(""),
  hashtags: z.string().max(600).default(""),
  active: z.boolean().default(true),
});

export const planGenerateSchema = z.object({
  days: z.number().int().min(1).max(31).default(7),
});

export const aiRequestSchema = z.object({
  tool: z.enum(["caption", "hashtags", "titles", "variations"]),
  topic: z.string().trim().min(2, "Descreva o vídeo").max(800),
  tone: z.enum(["engajador", "informativo", "divertido", "inspirador", "direto"]).default("engajador"),
  category: z.string().max(60).optional(),
  accountUsername: z.string().max(60).optional(),
  count: z.number().int().min(1).max(5).default(3),
});

export const retrySchema = z.object({
  mode: z.enum(["retry", "requeue"]).default("retry"),
});

export const notificationReadSchema = z.object({
  ids: z.array(z.string().uuid()).max(200).optional(),
  all: z.boolean().optional(),
});

export const syncAnalyticsSchema = z.object({
  accountId: z.string().uuid().optional(),
});

export const cronSchema = z.object({
  limit: z.number().int().min(1).max(50).optional(),
});
