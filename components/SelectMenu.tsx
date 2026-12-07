"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

export interface SelectMenuOption {
  value: string;
  label: string;
  badge?: string;
}

interface SelectMenuProps {
  value: string;
  options: SelectMenuOption[];
  onChange: (value: string) => void;
  prefix?: string;
  align?: "left" | "right";
  className?: string;
  menuWidthClass?: string;
  ariaLabel?: string;
}

export function SelectMenu({
  value,
  options,
  onChange,
  prefix,
  align = "left",
  className = "",
  menuWidthClass = "min-w-full w-max max-w-xs",
  ariaLabel,
}: SelectMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const activeOption = options.find((o) => o.value === value) ?? options[0];

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex h-8 w-full items-center justify-between gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
      >
        <span className="truncate">
          {prefix && (
            <span className="mr-1 text-[var(--text-muted)]">{prefix}</span>
          )}
          <span>{activeOption?.label ?? value}</span>
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] transition-transform ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div
          className={`absolute top-9 z-40 ${
            align === "right" ? "right-0" : "left-0"
          } ${menuWidthClass} max-h-64 overflow-y-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 shadow-xl`}
        >
          <div className="flex flex-col gap-0.5">
            {options.map((opt) => {
              const selected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors ${
                    selected
                      ? "bg-[var(--sel-bg)] text-[var(--sel-fg)] font-semibold"
                      : "text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <Check
                      className={`h-3.5 w-3.5 shrink-0 ${
                        selected ? "opacity-100" : "opacity-0"
                      }`}
                    />
                    <span className="truncate">{opt.label}</span>
                  </span>
                  {opt.badge && (
                    <span
                      className={`shrink-0 font-mono text-[0.6875rem] ${
                        selected
                          ? "text-[var(--sel-muted)]"
                          : "text-[var(--text-muted)]"
                      }`}
                    >
                      {opt.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
