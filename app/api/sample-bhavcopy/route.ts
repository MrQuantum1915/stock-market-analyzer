import { promises as fs } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";

export async function GET(request: Request) {
  void request.url;

  const candidateDirs = [
    path.resolve(/*turbopackIgnore: true*/ process.cwd(), "PR041226"),
    path.resolve(/*turbopackIgnore: true*/ process.cwd(), "stock-market-analyzer/PR041226"),
    path.resolve(/*turbopackIgnore: true*/ process.cwd(), "../PR041226"),
  ];

  let targetDir: string | null = null;
  for (const dir of candidateDirs) {
    try {
      const stat = await fs.stat(/*turbopackIgnore: true*/ dir);
      if (stat.isDirectory()) {
        targetDir = dir;
        break;
      }
    } catch {
      // ignore missing path
    }
  }

  if (!targetDir) {
    return NextResponse.json(
      { error: "Sample folder PR041226 not found on server." },
      { status: 404 }
    );
  }

  const entries = await fs.readdir(/*turbopackIgnore: true*/ targetDir, {
    withFileTypes: true,
  });

  const csvNames = entries
    .filter((e) => e.isFile() && e.name.toLowerCase().endsWith(".csv"))
    .map((e) => e.name);
  const hasPd = csvNames.some((n) => n.toLowerCase().startsWith("pd"));

  const files: { name: string; content: string }[] = [];
  for (const name of csvNames) {
    const lower = name.toLowerCase();
    // Skip corporate actions (bc*) and redundant legacy pr* when pd* is present
    if (/^bc\d{8}\.csv$/.test(lower)) continue;
    if (hasPd && /^pr\d{8}\.csv$/.test(lower)) continue;
    const content = await fs.readFile(
      /*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ targetDir, name),
      "utf-8"
    );
    files.push({ name, content });
  }

  return NextResponse.json({
    folderName: "PR041226",
    files,
  });
}
