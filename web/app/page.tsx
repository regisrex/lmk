"use client";

import { useState, type FormEvent } from "react";

type Status = "idle" | "connecting" | "connected" | "error";

function urlBase64ToUint8Array(base64Url: string): Uint8Array {
  const padding = "=".repeat((4 - (base64Url.length % 4)) % 4);
  const base64 = (base64Url + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

export default function Home() {
  const [code, setCode] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [message, setMessage] = useState("");
  const [command, setCommand] = useState("");

  async function connect(event: FormEvent) {
    event.preventDefault();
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
        body: JSON.stringify({ code, subscription: subscription.toJSON() }),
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

  return (
    <main className="pair">
      <h1>LMK</h1>
      <p className="subtitle">Enter the code shown in your terminal.</p>

      {status === "connected" ? (
        <div className="card">
          <p className="big">✅ Connected</p>
          <p>You will receive notifications for:</p>
          {command && <p className="command">{command}</p>}
        </div>
      ) : (
        <form className="card" onSubmit={connect}>
          <input
            className="code-input"
            inputMode="numeric"
            pattern="[0-9]{5}"
            maxLength={5}
            placeholder="00000"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 5))}
            required
          />
          <button type="submit" disabled={status === "connecting" || code.length !== 5}>
            {status === "connecting" ? "Connecting…" : "Enable notifications"}
          </button>
          {status === "error" && <p className="error">{message}</p>}
        </form>
      )}
    </main>
  );
}
