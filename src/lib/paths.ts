import fs from "node:fs";
import path from "node:path";

export function dataDir(): string {
  return process.env.VIRAL_HUB_DATA_DIR
    ? path.resolve(process.env.VIRAL_HUB_DATA_DIR)
    : path.join(process.cwd(), ".data");
}

export function dataPath(...parts: string[]): string {
  return path.join(dataDir(), ...parts);
}

export function ensureDataDirs(): void {
  for (const dir of [dataDir(), dataPath("uploads"), dataPath("thumbs"), dataPath("tmp")]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function resolveInside(base: string, relative: string): string {
  const resolved = path.resolve(base, relative);
  const root = path.resolve(base);
  if (resolved !== root && !resolved.startsWith(root + path.sep)) {
    throw new Error("Caminho de arquivo inválido.");
  }
  return resolved;
}

export function deleteQuietly(filePath: string): void {
  try {
    fs.rmSync(filePath, { force: true });
  } catch {
    /* arquivo já removido */
  }
}
