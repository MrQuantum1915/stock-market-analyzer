import JSZip from "jszip";
import type { RawBhavcopyFile } from "./parser";

const SUPPORTED_EXTENSIONS = [".csv"];

export interface BhavcopyBundleInput {
  folderLabel: string;
  files: RawBhavcopyFile[];
}

function isSupportedName(name: string): boolean {
  const lower = name.split("/").pop()?.toLowerCase() ?? name.toLowerCase();
  if (!SUPPORTED_EXTENSIONS.some((ext) => lower.endsWith(ext))) return false;
  // Skip corporate actions (bc*) — focus on market CSVs & delivery CSV
  if (/^bc\d{8}\.csv$/.test(lower)) return false;
  return true;
}

function extractDateKey(filename: string): string | null {
  const base = filename.split("/").pop()?.toLowerCase() ?? "";
  const m8 = base.match(
    /(?:sec_bhavdata_full_?|pd|pr|gl|hl|bh|tt|etf|sme|mcap|corpbond)(\d{2})(\d{2})(\d{4})\./
  );
  if (m8) return `${m8[3]}-${m8[2]}-${m8[1]}`;
  const m6 = filename.match(/pr(\d{2})(\d{2})(\d{2})/i);
  if (m6) return `20${m6[3]}-${m6[2]}-${m6[1]}`;
  return null;
}

function groupLooseFilesByDateOrFolder(
  files: { rawName: string; relativePath: string; content: string }[],
  fallbackLabel: string
): BhavcopyBundleInput[] {
  if (files.length === 0) return [];
  const groups = new Map<string, { label: string; files: RawBhavcopyFile[] }>();

  for (const f of files) {
    const dateKey = extractDateKey(f.relativePath) ?? extractDateKey(f.rawName);
    const pathParts = f.relativePath.split("/").filter(Boolean);
    const parentFolder =
      pathParts.length >= 2 ? pathParts[pathParts.length - 2] : fallbackLabel;
    const key = dateKey ?? parentFolder;
    const label =
      pathParts.length >= 2
        ? parentFolder
        : dateKey
          ? `PR ${dateKey}`
          : fallbackLabel;

    let bucket = groups.get(key);
    if (!bucket) {
      bucket = { label, files: [] };
      groups.set(key, bucket);
    }
    bucket.files.push({ name: f.rawName, content: f.content });
  }

  return Array.from(groups.values())
    .filter((g) => g.files.some((f) => f.name.toLowerCase().endsWith(".csv")))
    .map((g) => ({ folderLabel: g.label, files: g.files }));
}

export async function extractBundlesFromUpload(
  fileList: FileList | File[]
): Promise<BhavcopyBundleInput[]> {
  const items = Array.from(fileList);
  const bundles: BhavcopyBundleInput[] = [];
  const looseFiles: { rawName: string; relativePath: string; content: string }[] = [];

  for (const file of items) {
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    if (file.name.toLowerCase().endsWith(".zip")) {
      const zip = await JSZip.loadAsync(await file.arrayBuffer());
      const zipLabel = file.name.replace(/\.zip$/i, "");
      const zipEntries: { rawName: string; relativePath: string; content: string }[] = [];
      for (const entry of Object.values(zip.files)) {
        if (entry.dir || !isSupportedName(entry.name)) continue;
        const content = await entry.async("string");
        zipEntries.push({
          rawName: entry.name,
          relativePath: `${zipLabel}/${entry.name}`,
          content,
        });
      }
      const grouped = groupLooseFilesByDateOrFolder(zipEntries, zipLabel);
      if (grouped.length > 0) {
        bundles.push(...grouped);
      } else if (zipEntries.length > 0) {
        bundles.push({
          folderLabel: zipLabel,
          files: zipEntries.map((e) => ({ name: e.rawName, content: e.content })),
        });
      }
    } else if (isSupportedName(file.name)) {
      const content = await file.text();
      looseFiles.push({
        rawName: file.name,
        relativePath: rel,
        content,
      });
    }
  }

  if (looseFiles.length > 0) {
    bundles.push(...groupLooseFilesByDateOrFolder(looseFiles, "Uploaded Files"));
  }

  return bundles;
}

export async function extractBundlesFromDataTransfer(
  dataTransfer: DataTransfer
): Promise<BhavcopyBundleInput[]> {
  const collectedFiles: { file: File; path: string }[] = [];

  async function readEntry(entry: FileSystemEntry, prefix = ""): Promise<void> {
    if (entry.isFile) {
      const fileEntry = entry as FileSystemFileEntry;
      await new Promise<void>((resolve) => {
        fileEntry.file(
          (file) => {
            collectedFiles.push({
              file,
              path: prefix ? `${prefix}/${file.name}` : file.name,
            });
            resolve();
          },
          () => resolve()
        );
      });
    } else if (entry.isDirectory) {
      const dirEntry = entry as FileSystemDirectoryEntry;
      const nextPrefix = prefix ? `${prefix}/${dirEntry.name}` : dirEntry.name;
      const reader = dirEntry.createReader();
      await new Promise<void>((resolve) => {
        const readBatch = () => {
          reader.readEntries(
            async (entries) => {
              if (entries.length === 0) {
                resolve();
                return;
              }
              for (const child of entries) {
                await readEntry(child, nextPrefix);
              }
              readBatch();
            },
            () => resolve()
          );
        };
        readBatch();
      });
    }
  }

  const dtItems = Array.from(dataTransfer.items ?? []);
  const entries = dtItems
    .map((item) => item.webkitGetAsEntry?.())
    .filter((e): e is FileSystemEntry => Boolean(e));

  if (entries.length > 0) {
    for (const entry of entries) {
      await readEntry(entry);
    }
    const bundles: BhavcopyBundleInput[] = [];
    const loose: { rawName: string; relativePath: string; content: string }[] = [];

    for (const item of collectedFiles) {
      if (item.file.name.toLowerCase().endsWith(".zip")) {
        const zipBundles = await extractBundlesFromUpload([item.file]);
        bundles.push(...zipBundles);
      } else if (isSupportedName(item.file.name)) {
        const content = await item.file.text();
        loose.push({
          rawName: item.file.name,
          relativePath: item.path,
          content,
        });
      }
    }

    if (loose.length > 0) {
      bundles.push(...groupLooseFilesByDateOrFolder(loose, "Dropped Folder"));
    }
    return bundles;
  }

  return extractBundlesFromUpload(dataTransfer.files);
}
