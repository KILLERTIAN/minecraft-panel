"use client";

import { useEffect, useState, useRef } from "react";
import { AlertTriangle, Loader2, Trash2, X } from "lucide-react";
import { cleanModName, matchesDeleteConfirmation } from "@/lib/mod-utils";

export interface ModTarget {
  filename: string;
  sizeBytes: number;
  enabled: boolean;
}

interface DeleteModModalProps {
  isOpen: boolean;
  mod: ModTarget | null;
  isDeleting: boolean;
  error?: string | null;
  onClose: () => void;
  onConfirm: () => void;
}

export default function DeleteModModal({
  isOpen,
  mod,
  isDeleting,
  error,
  onClose,
  onConfirm,
}: DeleteModModalProps) {
  const [typedFilename, setTypedFilename] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setTypedFilename("");
      // Small timeout to allow element to render before focusing
      const timer = setTimeout(() => {
        inputRef.current?.focus();
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [isOpen, mod?.filename]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && isOpen && !isDeleting) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isDeleting, onClose]);

  if (!isOpen || !mod) return null;

  const isConfirmed = matchesDeleteConfirmation(typedFilename, mod.filename);
  const displayName = cleanModName(mod.filename);

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 150,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "16px",
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-mod-title"
    >
      {/* Backdrop */}
      <div
        style={{
          position: "fixed",
          inset: 0,
          background: "rgba(4, 7, 14, 0.78)",
          backdropFilter: "blur(6px)",
          WebkitBackdropFilter: "blur(6px)",
        }}
        onClick={() => {
          if (!isDeleting) onClose();
        }}
      />

      {/* Modal Card */}
      <div
        className="card"
        style={{
          width: "100%",
          maxWidth: 480,
          position: "relative",
          zIndex: 1,
          background: "var(--bg-elev)",
          border: "1px solid var(--border-bright)",
          boxShadow: "0 16px 40px rgba(0, 0, 0, 0.6)",
          padding: 24,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, marginBottom: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: "var(--radius-sm)",
                background: "var(--danger-glow)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--danger)",
                flexShrink: 0,
              }}
            >
              <Trash2 size={18} />
            </div>
            <div>
              <h2
                id="delete-mod-title"
                style={{ fontSize: 17, fontWeight: 700, color: "var(--text)", letterSpacing: "-0.2px" }}
              >
                Delete Mod
              </h2>
              <div style={{ fontSize: 13, color: "var(--text-dim)", marginTop: 2 }}>
                Confirm permanent removal from server
              </div>
            </div>
          </div>
          <button
            type="button"
            className="btn-icon"
            onClick={onClose}
            disabled={isDeleting}
            style={{ width: 32, height: 32, padding: 6 }}
            aria-label="Close modal"
          >
            <X size={16} />
          </button>
        </div>

        {/* Mod details */}
        <div
          style={{
            background: "var(--bg-elev2)",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius-sm)",
            padding: "12px 14px",
            marginBottom: 16,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 4 }}>
            <span style={{ fontWeight: 700, fontSize: 14, color: "var(--text)" }}>{displayName}</span>
            <span className={`badge ${mod.enabled ? "badge-online" : "badge-offline"}`} style={{ fontSize: 11, padding: "2px 8px" }}>
              <span className="dot" />
              {mod.enabled ? "Active" : "Disabled"}
            </span>
          </div>
          <div
            style={{
              fontFamily: "var(--mono)",
              fontSize: 12,
              color: "var(--text-dim)",
              wordBreak: "break-all",
            }}
          >
            {mod.filename}
          </div>
        </div>

        {/* Warning Callout */}
        <div
          style={{
            background: "rgba(244, 100, 95, 0.08)",
            border: "1px solid rgba(244, 100, 95, 0.22)",
            borderRadius: "var(--radius-sm)",
            padding: "12px 14px",
            marginBottom: 18,
            display: "flex",
            alignItems: "flex-start",
            gap: 10,
          }}
        >
          <AlertTriangle size={17} color="var(--danger)" style={{ flexShrink: 0, marginTop: 2 }} />
          <div style={{ fontSize: 12.5, lineHeight: 1.55, color: "var(--text)" }}>
            <div>
              <strong>Warning:</strong> Deleting a mod may break the Minecraft server or prevent it from starting if worlds or other mods depend on it.
            </div>
            <div style={{ color: "var(--text-mid)", marginTop: 6 }}>
              The mod file will be removed from disk immediately, but it may remain loaded in server memory until the Minecraft server is restarted.
            </div>
          </div>
        </div>

        {/* Confirmation Input */}
        <div style={{ marginBottom: 20 }}>
          <label
            htmlFor="confirm-filename-input"
            style={{
              display: "block",
              fontSize: 12,
              fontWeight: 600,
              color: "var(--text-mid)",
              marginBottom: 8,
            }}
          >
            To confirm, type the exact filename{" "}
            <code
              style={{
                fontFamily: "var(--mono)",
                color: "var(--text)",
                background: "var(--bg-elev2)",
                padding: "2px 6px",
                borderRadius: 4,
                userSelect: "all",
              }}
            >
              {mod.filename}
            </code>
            :
          </label>
          <input
            id="confirm-filename-input"
            ref={inputRef}
            type="text"
            value={typedFilename}
            onChange={(e) => setTypedFilename(e.target.value)}
            placeholder={mod.filename}
            disabled={isDeleting}
            autoComplete="off"
            spellCheck="false"
            style={{
              fontFamily: "var(--mono)",
              fontSize: 13,
            }}
          />
        </div>

        {/* Error message */}
        {error && (
          <div
            style={{
              color: "var(--danger)",
              fontSize: 13,
              marginBottom: 16,
              display: "flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <AlertTriangle size={14} style={{ flexShrink: 0 }} />
            <span>{error}</span>
          </div>
        )}

        {/* Actions */}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
          <button
            type="button"
            className="btn-ghost"
            onClick={onClose}
            disabled={isDeleting}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn-danger"
            onClick={onConfirm}
            disabled={!isConfirmed || isDeleting}
          >
            {isDeleting ? (
              <Loader2 size={15} style={{ animation: "spin 0.8s linear infinite" }} />
            ) : (
              <Trash2 size={15} />
            )}
            {isDeleting ? "Deleting…" : "Delete Mod"}
          </button>
        </div>
      </div>
    </div>
  );
}
