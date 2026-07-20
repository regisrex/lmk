use anyhow::{bail, Context, Result};
use clap::{Parser, Subcommand};
use serde::{Deserialize, Serialize};
use std::process::Stdio;
use std::time::Duration;
use sysinfo::{Pid, ProcessesToUpdate, System};
use tokio::process::Command;
use tokio::time::MissedTickBehavior;

#[derive(Parser)]
#[command(name = "lmk", version, about = "Let Me Know — get notified when a long-running command finishes")]
struct Cli {
    #[command(subcommand)]
    command: Cmd,
}

#[derive(Subcommand)]
enum Cmd {
    /// Spawn a command, watch it, and notify when it finishes
    About {
        /// lmk backend URL
        #[arg(long, default_value = "https://lmk.regiis.dev")]
        server: String,
        /// how often to send heartbeats (e.g. "30s", "10m", "1h")
        #[arg(long, default_value = "10m")]
        interval: String,
        /// the command to run, e.g. `lmk about -- docker build -t api .`
        #[arg(trailing_var_arg = true, allow_hyphen_values = true, num_args = 1..)]
        command: Vec<String>,
    },
    /// Print the lmk version
    Version,
}

fn parse_duration(s: &str) -> Result<Duration> {
    let s = s.trim();
    if s.len() < 2 {
        bail!("invalid duration '{s}' — expected e.g. '30s', '10m', '1h'");
    }
    let (num, unit) = s.split_at(s.len() - 1);
    let value: u64 = num
        .parse()
        .with_context(|| format!("invalid duration '{s}' — expected e.g. '30s', '10m', '1h'"))?;
    let secs = match unit {
        "s" => value,
        "m" => value * 60,
        "h" => value * 3600,
        _ => bail!("invalid duration '{s}' — unit must be s, m, or h"),
    };
    Ok(Duration::from_secs(secs))
}

#[derive(Serialize)]
struct CreateSessionRequest<'a> {
    pid: u32,
    command: &'a str,
    hostname: &'a str,
}

#[derive(Deserialize)]
struct CreateSessionResponse {
    code: String,
}

#[derive(Serialize)]
struct EventRequest<'a> {
    code: &'a str,
    event: &'a str,
    #[serde(skip_serializing_if = "Option::is_none")]
    cpu: Option<f32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    memory: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none", rename = "exitCode")]
    exit_code: Option<i32>,
}

#[tokio::main]
async fn main() -> Result<()> {
    let cli = Cli::parse();
    match cli.command {
        Cmd::Version => {
            println!("lmk {}", env!("CARGO_PKG_VERSION"));
            Ok(())
        }
        Cmd::About { server, interval, command } => run_about(server, interval, command).await,
    }
}

const SHELLS: &[&str] = &["bash", "sh", "zsh", "dash", "ksh", "fish"];
const SHELL_BUILTINS: &[&str] = &["cd", "export", "source", "alias", "unset", "exit", "eval"];
const SHELL_METACHARACTERS: &[&str] = &["&&", "||", "|", ";", ">", "<"];

/// lmk spawns `program` directly (no shell), so shell builtins and shell syntax
/// don't do what they'd do at an interactive prompt. Warn instead of silently
/// "succeeding" at nothing (e.g. macOS ships a standalone `/usr/bin/cd` that's a
/// no-op outside a shell) or failing with a confusing ENOENT. Skip the check
/// entirely if `program` is itself a shell — e.g. `lmk about -- bash -c "..."`
/// is exactly the correct way to run shell syntax, not a mistake to warn about.
fn warn_if_needs_a_shell(command_parts: &[String]) {
    let program = &command_parts[0];
    let joined = command_parts.join(" ");
    if SHELLS.contains(&program.as_str()) {
        return;
    }
    let needs_shell = SHELL_BUILTINS.contains(&program.as_str())
        || command_parts
            .iter()
            .any(|part| SHELL_METACHARACTERS.contains(&part.as_str()) || part.contains(' '));

    if needs_shell {
        eprintln!(
            "warning: lmk runs '{program}' directly, not through a shell — shell builtins (like cd) and operators (&&, |, ;, ...) won't behave as expected."
        );
        eprintln!("         to run this as a shell command instead: lmk about -- bash -c \"{joined}\"\n");
    }
}

async fn run_about(server: String, interval: String, command_parts: Vec<String>) -> Result<()> {
    let interval = parse_duration(&interval)?;
    warn_if_needs_a_shell(&command_parts);
    let program = &command_parts[0];
    let args = &command_parts[1..];

    let mut child = Command::new(program)
        .args(args)
        .stdin(Stdio::inherit())
        .stdout(Stdio::inherit())
        .stderr(Stdio::inherit())
        .spawn()
        .with_context(|| {
            if program.contains(' ') {
                format!(
                    "failed to start '{program}' — this looks like a whole shell command that got passed as one quoted argument. Pass each word separately (lmk about docker ps), or run it through a shell (lmk about -- bash -c \"{program}\")"
                )
            } else {
                format!("failed to start '{program}'")
            }
        })?;

    let pid = child.id().context("spawned process has no pid")?;
    let command_str = command_parts.join(" ");
    let hostname = System::host_name().unwrap_or_else(|| "unknown".to_string());

    let client = reqwest::Client::new();
    let create_resp = client
        .post(format!("{server}/api/session"))
        .json(&CreateSessionRequest {
            pid,
            command: &command_str,
            hostname: &hostname,
        })
        .send()
        .await
        .context("failed to reach lmk server")?
        .error_for_status()
        .context("lmk server rejected session creation")?
        .json::<CreateSessionResponse>()
        .await
        .context("unexpected response from lmk server")?;

    let code = create_resp.code;

    println!("👀 Watching process\n");
    println!("PID:\n{pid}\n");
    println!("Command:\n{command_str}\n");
    println!("Notification code:\n\n{code}\n");
    println!("Open:\n{server}\n");
    println!("Waiting for completion...\n");

    let mut sys = System::new();
    let sys_pid = Pid::from_u32(pid);
    let mut ticker = tokio::time::interval(interval);
    ticker.set_missed_tick_behavior(MissedTickBehavior::Delay);
    ticker.tick().await; // first tick fires immediately; skip so we don't heartbeat at t=0

    let status = loop {
        tokio::select! {
            _ = ticker.tick() => {
                sys.refresh_processes(ProcessesToUpdate::Some(&[sys_pid]), true);
                let (cpu, memory) = match sys.process(sys_pid) {
                    Some(p) => (Some(p.cpu_usage()), Some(p.memory())),
                    None => (None, None),
                };
                if let Err(e) = send_event(&client, &server, &code, "heartbeat", cpu, memory, None).await {
                    eprintln!("warning: failed to send heartbeat: {e}");
                }
            }
            result = child.wait() => {
                break result.context("failed to wait on child process")?;
            }
        }
    };

    let exit_code = status.code();

    #[cfg(unix)]
    let signal = {
        use std::os::unix::process::ExitStatusExt;
        status.signal()
    };
    #[cfg(not(unix))]
    let signal: Option<i32> = None;

    let event_name = if exit_code.is_some() { "completed" } else { "failed" };
    if let Err(e) = send_event(&client, &server, &code, event_name, None, None, exit_code).await {
        eprintln!("warning: failed to send completion event: {e}");
    }

    match exit_code {
        Some(0) => println!("✅ Process completed\n\nExit code:\n0"),
        Some(code) => println!("❌ Process completed\n\nExit code:\n{code}"),
        None => println!(
            "❌ Process was terminated by signal {}",
            signal.map(|s| s.to_string()).unwrap_or_else(|| "unknown".to_string())
        ),
    }

    std::process::exit(exit_code.unwrap_or(1));
}

async fn send_event(
    client: &reqwest::Client,
    server: &str,
    code: &str,
    event: &str,
    cpu: Option<f32>,
    memory: Option<u64>,
    exit_code: Option<i32>,
) -> Result<()> {
    client
        .post(format!("{server}/api/event"))
        .json(&EventRequest {
            code,
            event,
            cpu,
            memory,
            exit_code,
        })
        .send()
        .await?
        .error_for_status()?;
    Ok(())
}
