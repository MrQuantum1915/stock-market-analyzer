"use client";

import { useRef, useState } from "react";
import { FileArchive, FolderUp, Trash2, Upload, X } from "lucide-react";
import { useAppContext } from "./Providers";

export function UploadModal() {
  const {
    uploadOpen,
    setUploadOpen,
    sessions,
    activeDate,
    setActiveDate,
    deleteDate,
    clearAll,
    importFiles,
    importDrop,
    loadSample,
    loading,
    error,
  } = useAppContext();

  const unifiedFileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

  if (!uploadOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      onClick={() => setUploadOpen(false)}
    >
      <div
        className="w-full max-w-xl rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
          <div>
            <h2 className="text-[0.9375rem] font-semibold text-[var(--text-primary)]">
              Import Bhavcopy Data
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Select multiple ZIP archives, a PR folder, or a parent folder of daily PR directories.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setUploadOpen(false)}
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-col gap-4 p-4">
          {/* Unified Batch Dropzone & Selection Menu */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              if (e.dataTransfer) void importDrop(e.dataTransfer);
            }}
            className={`flex flex-col items-center justify-center rounded-md border border-dashed px-4 py-5 text-center transition-colors ${
              dragging
                ? "border-[var(--accent)] bg-[var(--accent-bg)]"
                : "border-[var(--border-strong)] bg-[var(--bg-canvas)]"
            }`}
          >
            <Upload className="h-5 w-5 text-[var(--text-secondary)]" />
            <div className="mt-2 text-[0.8125rem] font-medium text-[var(--text-primary)]">
              Drop PR folders, multiple .zip archives, or .csv files here
            </div>
            <div className="mt-0.5 text-xs text-[var(--text-muted)]">
              Files are grouped automatically by NSE trade date into multi-day history
            </div>

            <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                disabled={loading}
                onClick={() => unifiedFileInputRef.current?.click()}
                className="flex items-center gap-1.5 rounded-md bg-[var(--text-primary)] px-3 py-1.5 text-xs font-medium text-[var(--bg-surface)] transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                <FileArchive className="h-3.5 w-3.5" />
                <span>Select Multi-ZIP / CSVs</span>
              </button>

              <button
                type="button"
                disabled={loading}
                onClick={() => folderInputRef.current?.click()}
                className="flex items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-muted)] disabled:opacity-50"
              >
                <FolderUp className="h-3.5 w-3.5" />
                <span>Select Folder(s)</span>
              </button>

              <button
                type="button"
                disabled={loading}
                onClick={() => void loadSample()}
                className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] disabled:opacity-50"
              >
                Load PR041226
              </button>
            </div>
          </div>

          <input
            ref={unifiedFileInputRef}
            type="file"
            multiple
            accept=".zip,.csv,.txt"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) {
                void importFiles(e.target.files);
                e.target.value = "";
              }
            }}
          />

          <input
            ref={folderInputRef}
            type="file"
            multiple
            webkitdirectory=""
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) {
                void importFiles(e.target.files);
                e.target.value = "";
              }
            }}
          />

          {error && (
            <div className="rounded-md border border-[var(--bear)]/30 bg-[var(--bear-bg)] px-3 py-2 text-[12px] text-[var(--bear)]">
              {error}
            </div>
          )}

          {/* Stored Trading Sessions */}
          <div>
            <div className="mb-2 flex items-center justify-between text-[11px]">
              <span className="font-medium uppercase tracking-wider text-[var(--text-muted)]">
                Loaded Sessions ({sessions.length})
              </span>
              {sessions.length > 0 && (
                <button
                  type="button"
                  onClick={() => void clearAll()}
                  className="font-medium text-[var(--bear)] hover:underline"
                >
                  Clear All
                </button>
              )}
            </div>

            {sessions.length === 0 ? (
              <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 text-center text-[12px] text-[var(--text-muted)]">
                No trading sessions stored yet.
              </div>
            ) : (
              <div className="max-h-48 overflow-y-auto rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] divide-y divide-[var(--border-subtle)]">
                {sessions.map((s) => {
                  const isActive = s.tradeDate === activeDate;
                  return (
                    <div
                      key={s.tradeDate}
                      className={`flex items-center justify-between px-3 py-2 text-xs ${
                        isActive ? "bg-[var(--sel-bg)] text-[var(--sel-fg)]" : ""
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setActiveDate(s.tradeDate);
                          setUploadOpen(false);
                        }}
                        className="flex flex-1 items-center gap-3 text-left"
                      >
                        <span
                          className={`font-mono font-semibold ${
                            isActive ? "text-[var(--sel-fg)]" : "text-[var(--text-primary)]"
                          }`}
                        >
                          {s.displayDate}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 font-mono text-[0.6875rem] ${
                            isActive
                              ? "border border-current/25 text-[var(--sel-fg)]"
                              : "bg-[var(--bg-muted)] text-[var(--text-secondary)]"
                          }`}
                        >
                          {s.folderLabel}
                        </span>
                        <span
                          className={`text-[0.6875rem] ${
                            isActive ? "text-[var(--sel-muted)]" : "text-[var(--text-muted)]"
                          }`}
                        >
                          {s.summary.totalSecurities.toLocaleString("en-IN")} rows
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteDate(s.tradeDate)}
                        className={`rounded p-1 hover:text-[var(--bear)] ${
                          isActive
                            ? "text-[var(--sel-muted)]"
                            : "text-[var(--text-muted)] hover:bg-[var(--bg-muted)]"
                        }`}
                        title="Remove session"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
