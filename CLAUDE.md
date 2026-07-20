Use simple understandable code, don't necessarily comment and do not co-author yourself. 

# LMK (Let Me Know)

## Technical Design & Implementation Specification

## 1. Overview

**LMK (Let Me Know)** is a lightweight developer utility that allows users to receive remote notifications about long-running processes running on their machines.

The primary use case:

> "I started a long-running command. I don't want to keep watching the terminal. Let me know when it finishes."

Example:

```bash
lmk about 43122
```

LMK monitors the process locally, periodically reports status, and sends notifications to a user's phone through a simple temporary pairing code.

The design prioritizes:

* No account creation
* No mobile application installation
* No App Store dependency
* Simple installation
* Temporary notification sessions
* Developer-friendly CLI experience

---

# 2. User Experience

## Starting a Watch Session

A user starts LMK by providing a process ID:

```bash
lmk about 43122
```

LMK detects:

* Process name
* Command
* Runtime
* Resource usage

Example output:

```
👀 Watching process

PID:
43122

Command:
docker build -t api .

Notification code:

48291

Open:
https://lmk.app

Waiting for completion...
```

---

## Phone Setup

The user opens:

```
https://lmk.app
```

They enter:

```
48291
```

The web application asks for notification permission.

After approval:

```
✅ Connected

You will receive notifications for:

docker build -t api .
```

---

# 3. Core Concept

LMK uses temporary notification channels.

The process:

```
Computer
   |
   |
   | creates watch session
   |
   v

Central LMK Service

48291
   |
   |
   v

User Phone Notification
```

The 5-digit code is the temporary identifier connecting:

* A local process
* A phone notification subscription

---

# 4. Architecture

```
                     Phone Browser
                          |
                          |
                    Web Push API
                          |
                          |
                    LMK Backend
                          |
              +-----------+-----------+
              |
          PostgreSQL


User Machine

       |
       |
    lmk CLI
       |
       |
 Process Watcher
       |
       |
 HTTPS Events
```

---

# 5. Components

## 5.1 LMK CLI

Written in Rust.

Responsibilities:

* Accept PID input
* Inspect process
* Monitor process lifecycle
* Send heartbeat events
* Report completion
* Generate terminal output

Example:

```bash
lmk about <pid>
```

---

## 5.2 LMK Backend

Responsibilities:

* Create temporary watch sessions
* Generate notification codes
* Receive process events
* Store phone subscriptions
* Deliver notifications

Technology:

* Rust Axum API
* PostgreSQL
* Web Push

---

## 5.3 LMK Web App

A Progressive Web App (PWA).

Responsibilities:

* Accept notification code
* Request browser notification permission
* Register push subscription
* Receive notifications

No App Store deployment required.

---

# 6. CLI Design

## Commands

### Watch Process

```bash
lmk about <PID>
```

Example:

```bash
lmk about 43122
```

---

### Configure Interval

Default:

```
10 minutes
```

Custom:

```bash
lmk about 43122 --interval 5m
```

---

### Version

```bash
lmk version
```

---

# 7. Process Monitoring

LMK does not manage processes.

It only observes existing processes.

Example:

```
docker build
      |
      |
    PID 43122

LMK watches PID 43122
```

The process lifecycle:

```
RUNNING
   |
   |
HEARTBEATS
   |
   |
EXIT
   |
   |
NOTIFICATION
```

---

# 8. Rust Implementation

## Workspace Structure

```
lmk/

├── Cargo.toml

├── crates/

│
├── lmk-cli/
│
├── lmk-core/
│
├── lmk-agent/
│
└── lmk-server/
```

---

# 9. Rust Libraries

## CLI

```
clap
tokio
reqwest
serde
sysinfo
anyhow
chrono
```

Purpose:

| Library | Purpose            |
| ------- | ------------------ |
| clap    | Command parsing    |
| tokio   | Async runtime      |
| reqwest | HTTP requests      |
| sysinfo | Process monitoring |
| serde   | Serialization      |
| chrono  | Time tracking      |

---

## Backend

```
axum
sqlx
tokio
serde
uuid
web-push
```

---

# 10. Process Watcher Logic

Pseudo implementation:

```rust
loop {

    if process_exists(pid) {

        every_10_minutes {

            send_heartbeat();

        }

    } else {

        send_completion();

        exit();

    }

}
```

---

# 11. Process Events

Events:

```rust
enum ProcessEvent {

    Started,

    Heartbeat {
        cpu: f32,
        memory: u64
    },

    Completed {
        exit_code: i32
    },

    Failed

}
```

---

# 12. Backend API

## Create Watch Session

Endpoint:

```
POST /api/session
```

Request:

```json
{
  "pid":43122,
  "command":"docker build .",
  "hostname":"developer-machine"
}
```

Response:

```json
{
  "code":"48291"
}
```

---

## Send Process Event

Endpoint:

```
POST /api/event
```

Example:

```json
{
 "code":"48291",
 "event":"heartbeat",
 "cpu":72,
 "memory":"1.4GB"
}
```

---

## Register Phone

Endpoint:

```
POST /api/register
```

Example:

```json
{
 "code":"48291",
 "subscription":{}
}
```

---

# 13. Database Design

## Sessions

```sql
CREATE TABLE sessions (

id UUID PRIMARY KEY,

code VARCHAR(5) UNIQUE,

pid INTEGER,

command TEXT,

hostname TEXT,

status TEXT,

created_at TIMESTAMP,

expires_at TIMESTAMP

);
```

---

## Push Subscriptions

```sql
CREATE TABLE subscriptions (

id UUID PRIMARY KEY,

session_id UUID,

endpoint TEXT,

auth TEXT,

p256dh TEXT

);
```

---

# 14. Notification Flow

## Heartbeat

LMK detects:

```
PID still running
```

Sends:

```
heartbeat event
```

Backend sends:

```
🔄 Process still running

docker build

Runtime:
20 minutes

CPU:
75%
```

---

## Completion

LMK detects:

```
PID exited
```

Sends:

```
completed event
```

Backend sends:

```
✅ Process completed

Exit code:
0

Runtime:
42 minutes
```

---

# 15. Temporary Code System

Codes are:

```
00000 - 99999
```

Example:

```
48291
```

Rules:

* Code expires after inactivity
* Code expires after process completion
* Rate limit code attempts

Future improvement:

```
Visible code:
48291

Internal secret:
48291:a8fj39dk
```

---

# 16. Deployment Strategy

## Installation Method

LMK will initially use a ZeroTier-style installation script.

User installs with:

```bash
curl -s https://install.lmk.dev | sudo bash
```

or:

```bash
curl -s https://raw.githubusercontent.com/lmk-dev/lmk/main/install.sh | sudo bash
```

---

# 17. Installation Script

Responsibilities:

1. Detect OS
2. Detect architecture
3. Download correct binary
4. Install binary
5. Verify installation

Example:

```
Linux amd64
        |
        |
Download:
lmk-linux-amd64

        |
        |
Install:

/usr/local/bin/lmk
```

---

# 18. GitHub Releases

Release artifacts:

```
lmk-linux-amd64

lmk-linux-arm64

lmk-macos-amd64

lmk-macos-arm64
```

The installer downloads these files.

---

# 19. CI/CD Pipeline

On release:

```
git tag v1.0.0

        |

GitHub Actions

        |

Build binaries

        |

Create GitHub Release

        |

Upload artifacts
```

---

# 20. Security Considerations

Initial version:

* HTTPS only
* Expiring codes
* Rate limiting
* Temporary sessions

Later:

* Authentication
* Signed events
* User accounts
* Team sharing

---

# 21. MVP Development Roadmap

## Phase 1 — CLI

Build:

* Rust CLI
* PID monitoring
* Process metadata
* Local output

---

## Phase 2 — Backend

Build:

* Session creation
* Code generation
* Event ingestion
* Database storage

---

## Phase 3 — Notifications

Build:

* PWA
* Web Push
* Notification delivery

---

## Phase 4 — Distribution

Build:

* GitHub releases
* Install script
* Auto updates

---

# 22. Final Product Vision

LMK should feel like a native Unix utility:

```
lmk about <pid>
```

One command.

One temporary channel.

One notification stream.

No accounts.

No configuration.

No unnecessary complexity.

The user starts a process, walks away, and LMK tells them when they need to come back.

```

This document should be enough for an implementation agent to start building the MVP directly. You can later split it into `README.md`, `ARCHITECTURE.md`, and `ROADMAP.md` as the project grows.
```
