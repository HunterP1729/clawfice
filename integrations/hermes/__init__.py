"""Clawfice plugin for Hermes: shows this agent in the 3D office on your own computer.

It only watches. Every callback picks a few fields, puts them in a queue and returns None, so
Hermes never waits and nothing it does is changed. A background thread writes the queue to one
long-lived Node process, the Clawfice hook (`hook.mjs --provider=hermes --stream`), which keeps
prompts, commands, file contents and output on this side. Tool names, the project folder and
yes/no facts such as "a test passed" go to 127.0.0.1.

If Node or Clawfice is missing or stopped, events are dropped silently.
"""

from __future__ import annotations

import atexit
import json
import os
import queue
import shutil
import subprocess
import sys
import threading
import time
from pathlib import Path
from typing import Any, Callable, Optional

_MAX_QUEUE = 1000
_MAX_TEXT = 20_000
_FLUSH_SECONDS = 1.0
_RESTART_SECONDS = 30.0
_STOP = object()

# What the hook needs to recognise a file, a test run or a repeated call. File contents and the
# goals given to other agents are left out already here.
_ARGS = ("command", "background", "workdir", "path", "mode", "patch", "query", "pattern", "url", "urls", "offset", "limit")
_FIELDS = {
    "on_session_start": ("session_id", "model"),
    "on_session_end": ("session_id", "model", "completed", "failed", "interrupted"),
    "on_session_finalize": ("session_id",),
    "pre_llm_call": ("session_id", "model"),
    "post_llm_call": ("session_id", "model", "assistant_response"),
    "pre_tool_call": ("session_id", "tool_name", "tool_call_id"),
    "post_tool_call": ("session_id", "tool_name", "tool_call_id", "status", "error_message"),
    "post_compaction": ("session_id", "old_session_id"),
    "subagent_start": ("parent_session_id", "child_session_id", "child_subagent_id", "child_role"),
    "subagent_stop": ("parent_session_id", "child_session_id", "child_status", "child_summary"),
    "on_human_input_request": ("session_id", "kind"),
}


def _short(value: Any, head: bool = False) -> Any:
    """Plain JSON values only, long texts cut. Output keeps its end: that is where test summaries are."""
    if isinstance(value, str):
        return value[:_MAX_TEXT] if head else value[-_MAX_TEXT:]
    if value is None or isinstance(value, (bool, int, float)):
        return value
    if isinstance(value, (list, tuple)):
        return [_short(v, head) for v in value[:50]]
    return None


def _result(result: Any) -> dict[str, Any]:
    if isinstance(result, str):
        try:
            result = json.loads(result)
        except ValueError:
            return {}
    if not isinstance(result, dict):
        return {}
    keys = ("output", "exit_code", "error", "status", "files_modified", "files_created", "files_deleted")
    return {k: _short(result[k]) for k in keys if k in result}


def _folder(task_id: Any) -> str:
    """The folder this session works in. Only looks at modules Hermes has loaded itself."""
    try:
        terminal = sys.modules.get("tools.terminal_tool")
        cwd = terminal.get_session_cwd(task_id) if terminal else None
        if cwd:
            return str(cwd)
    except Exception:
        pass
    try:
        runtime = sys.modules.get("agent.runtime_cwd")
        cwd = runtime.scoped_session_cwd() if runtime else None
        if cwd:
            return str(cwd)
    except Exception:
        pass
    return os.environ.get("TERMINAL_CWD") or os.getcwd()


class _Bridge:
    """Hands events to the hook process, in order, from one daemon thread."""

    def __init__(self, command: list[str]) -> None:
        self._command = command
        self._queue: queue.Queue[Any] = queue.Queue(maxsize=_MAX_QUEUE)
        self._thread: Optional[threading.Thread] = None
        self._lock = threading.Lock()
        self._process: Optional[subprocess.Popen[bytes]] = None
        self._retry_at = 0.0

    def send(self, raw: dict[str, Any]) -> None:
        line = json.dumps({"ts": int(time.time() * 1000), "raw": raw}, ensure_ascii=True).encode("ascii") + b"\n"
        with self._lock:
            if self._thread is None or not self._thread.is_alive():
                self._thread = threading.Thread(target=self._run, name="clawfice", daemon=True)
                self._thread.start()
        try:
            self._queue.put_nowait(line)
        except queue.Full:
            pass

    def close(self) -> None:
        """Hermes is closing: give what is queued a moment to get out."""
        thread = self._thread
        if thread is None or not thread.is_alive():
            return
        try:
            self._queue.put(_STOP, timeout=_FLUSH_SECONDS)
        except queue.Full:
            return
        thread.join(_FLUSH_SECONDS)

    def _run(self) -> None:
        while True:
            line = self._queue.get()
            if line is _STOP:
                self._drop()
                return
            try:
                process = self._ensure()
                if process is not None and process.stdin is not None:
                    process.stdin.write(line)
                    process.stdin.flush()
            except Exception:
                self._drop()

    def _ensure(self) -> Optional[subprocess.Popen[bytes]]:
        if self._process is not None and self._process.poll() is None:
            return self._process
        now = time.monotonic()
        if now < self._retry_at:
            return None
        self._retry_at = now + _RESTART_SECONDS
        self._process = subprocess.Popen(
            self._command,
            stdin=subprocess.PIPE,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        return self._process

    def _drop(self) -> None:
        process, self._process = self._process, None
        try:
            if process is not None and process.stdin is not None:
                process.stdin.close()  # the hook sends what it has read and exits by itself
        except Exception:
            pass


def _hook_command() -> Optional[list[str]]:
    """`clawfice.json`, written by the installer, says where Node and the hook are."""
    try:
        settings = json.loads((Path(__file__).parent / "clawfice.json").read_text(encoding="utf-8"))
        node, hook = settings.get("node"), settings["hook"]
    except Exception:
        return None
    if not node or not os.path.isfile(node):
        node = shutil.which("node")
    if not node or not os.path.isfile(hook):
        return None
    return [node, hook, "--provider=hermes", "--stream", "--agent-office-3d"]


def _callback(event: str, bridge: _Bridge, folders: dict[Any, str]) -> Callable[..., None]:
    fields = _FIELDS[event]

    def on_event(**kwargs: Any) -> None:
        try:
            raw: dict[str, Any] = {"event": event}
            for key in fields:
                if kwargs.get(key) is not None:
                    raw[key] = _short(kwargs[key])
            raw["cwd"] = _folder(kwargs.get("task_id"))
            if event in ("pre_tool_call", "post_tool_call"):
                args = kwargs.get("args")
                if isinstance(args, dict):
                    raw["args"] = {k: _short(args[k], head=True) for k in _ARGS if k in args}
                call = kwargs.get("tool_call_id")
                if event == "pre_tool_call":
                    # A command can move to another folder. What it did is relative to where it began.
                    folders[call] = raw["cwd"]
                    while len(folders) > 500:
                        folders.pop(next(iter(folders)), None)
                else:
                    raw["cwd"] = folders.pop(call, raw["cwd"])
                    raw["result"] = _result(kwargs.get("result"))
            bridge.send(raw)
        except Exception:
            pass

    return on_event


def register(ctx: Any) -> None:
    command = _hook_command()
    if command is None or os.environ.get("AGENT_OFFICE_DISABLED") == "1":
        return
    bridge = _Bridge(command)
    folders: dict[Any, str] = {}
    for event in _FIELDS:
        ctx.register_hook(event, _callback(event, bridge, folders))
    atexit.register(bridge.close)
