import { useState } from "react";
import { CheckIcon, CopyIcon } from "./icons";

/**
 * Write text to the clipboard. Embedded panes can refuse the async API, so fall
 * back to a hidden textarea and execCommand.
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  if (!text || typeof document === "undefined") return false;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    try {
      return document.execCommand("copy");
    } catch {
      return false;
    } finally {
      area.remove();
    }
  }
}

export function CopyButton({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    if (await copyToClipboard(code)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };
  return (
    <button
      type="button"
      className="cb-copy"
      data-copied={copied ? "true" : undefined}
      onClick={copy}
      aria-label="Copy code"
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
    </button>
  );
}
