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
  const files: { name: string; content: string }[] = [];

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const lower = entry.name.toLowerCase();
    if (!lower.endsWith(".csv") && !lower.endsWith(".txt")) continue;
    const content = await fs.readFile(
      /*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ targetDir, entry.name),
      "utf-8"
    );
    files.push({ name: entry.name, content });
  }

  return NextResponse.json({
    folderName: "PR041226",
    files,
  });
}
