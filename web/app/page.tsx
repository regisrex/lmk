"use client";

import { useEffect, useRef, useState } from "react";

type Status = "idle" | "connecting" | "connected" | "error";

const INSTALL_COMMAND = "curl -s https://raw.githubusercontent.com/regisrex/lmk/main/install.sh | sudo bash";
const TERMINAL_DEMO = `$ lmk about -- docker build -t api .

👀 Watching process

PID:
43122

Notification code:

48291

Waiting for completion...

✅ Process completed
Exit code: 0`;

function urlBase64ToUint8Array(base64Url: string): Uint8Array {
  const padding = "=".repeat((4 - (base64Url.length % 4)) % 4);
  const base64 = (base64Url + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

function GitHubIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.03 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
    </svg>
  );
}

function PairModal({ onClose }: { onClose: () => void }) {
  const [code, setCode] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [message, setMessage] = useState("");
  const [command, setCommand] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  async function submit(fullCode: string) {
    setStatus("connecting");
    setMessage("");

    try {
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
        throw new Error("This browser doesn't support push notifications.");
      }

      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        throw new Error("Notification permission was not granted.");
      }

      const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      if (!publicKey) {
        throw new Error("Server is missing its VAPID public key.");
      }

      const registration = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
      });

      const res = await fetch("/api/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: fullCode, subscription: subscription.toJSON() }),
      });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Could not connect.");
      }

      setCommand(data.command || "");
      setStatus("connected");
    } catch (err) {
      setStatus("error");
      setMessage(err instanceof Error ? err.message : "Something went wrong.");
    }
  }

  function onCodeChange(value: string) {
    const digits = value.replace(/\D/g, "").slice(0, 5);
    setCode(digits);
    if (digits.length === 5 && status !== "connecting") {
      submit(digits);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="modal-close" onClick={onClose} aria-label="Close">
          ×
        </button>

        {status === "connected" ? (
          <div className="modal-connected">
            <p className="big">✅ Connected</p>
            <p>You will receive notifications for:</p>
            {command && <p className="command">{command}</p>}
          </div>
        ) : (
          <>
            <input
              ref={inputRef}
              className="code-input"
              inputMode="numeric"
              pattern="[0-9]{5}"
              maxLength={5}
              placeholder="00000"
              value={code}
              disabled={status === "connecting"}
              onChange={(e) => onCodeChange(e.target.value)}
              autoFocus
            />
            {status === "connecting" && <p className="subtitle">Connecting…</p>}
            {status === "error" && <p className="error">{message}</p>}
          </>
        )}
      </div>
    </div>
  );
}

export default function Home() {
  const [copied, setCopied] = useState(false);
  const [pairOpen, setPairOpen] = useState(false);

  async function copyInstallCommand() {
    await navigator.clipboard.writeText(INSTALL_COMMAND);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <main className="landing">
      <div className="brand">
        <span className="brand-icon">👀</span> lmk
      </div>

      <section className="hero">
        <h1>
          Get notified the moment your command <span className="muted">finishes</span>.
        </h1>
        <p className="subtitle">
          lmk watches a command you run and pushes a notification to your phone when it&apos;s
          done — no accounts, no app install, just a five-digit code.
        </p>
        <div className="cta-row">
          <button type="button" className="btn btn-primary" onClick={copyInstallCommand}>
            {copied ? "Copied!" : "Copy install command"}
          </button>
          <a
            className="btn btn-secondary"
            href="https://github.com/regisrex/lmk"
            target="_blank"
            rel="noopener noreferrer"
          >
            <GitHubIcon /> View on GitHub
          </a>
        </div>
      </section>

      <section className="features">
        <p className="section-label">Features</p>
        <ul>
          <li>
            <strong>Any command</strong>: <code>lmk about -- &lt;command&gt;</code> wraps and
            watches anything you run.
          </li>
          <li>
            <strong>Real exit codes</strong>: spawns your command directly, so you get the actual
            exit code — not a guess.
          </li>
          <li>
            <strong>No accounts</strong>: pair your phone with a temporary five-digit code.
            Nothing to sign up for.
          </li>
          <li>
            <strong>Push notifications</strong>: heartbeats and completion land straight on your
            phone via Web Push.
          </li>
          <li>
            <strong>Cross-platform</strong>: prebuilt binaries for macOS and Linux, amd64 and
            arm64.
          </li>
        </ul>
      </section>

      <section className="terminal-mockup" aria-hidden="true">
        <div className="terminal-window">
          <div className="terminal-bar">
            <span className="dot dot-red" />
            <span className="dot dot-yellow" />
            <span className="dot dot-green" />
            <span className="terminal-title">terminal — lmk</span>
          </div>
          <pre className="terminal-body">{TERMINAL_DEMO}</pre>
        </div>
      </section>

      <section className="pairing">
        <p className="section-label">Pair your phone</p>
        <button type="button" className="btn btn-primary" onClick={() => setPairOpen(true)}>
          Enter pairing code
        </button>
      </section>

      {pairOpen && <PairModal onClose={() => setPairOpen(false)} />}
    </main>
  );
}
