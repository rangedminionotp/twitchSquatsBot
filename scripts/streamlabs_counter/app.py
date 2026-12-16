"""Windows camera controller. Local until paired and enabled by the broadcaster."""
import asyncio
import ctypes
import json
import os
from pathlib import Path
from queue import SimpleQueue
import subprocess
import sys
from threading import Event, Thread
import tkinter as tk
from tkinter import messagebox, simpledialog, ttk
import winreg

import winrt.runtime

from .camera import cameras, shared_reader, Pose
from .watcher import streamlabs_running, watch
from .sync import credentials, pair, Sync

SETTINGS = Path(os.environ["LOCALAPPDATA"]) / "Exerfries" / "streamlabs-test.json"
RUN_KEY = r"Software\Microsoft\Windows\CurrentVersion\Run"
DEVICE = SETTINGS.with_name("desktop.device")
APP = "Exerfries Camera Test"


def launch_command():
    args = [sys.executable] if getattr(sys, "frozen", False) else [
        str(Path(sys.executable).with_name("pythonw.exe")), str(Path(sys.argv[0]).resolve())]
    return subprocess.list2cmdline([*args, "--login"])


def starts_at_login():
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_KEY) as key:
            return winreg.QueryValueEx(key, APP)[0] == launch_command()
    except FileNotFoundError:
        return False


def set_login(on):
    with winreg.CreateKeyEx(winreg.HKEY_CURRENT_USER, RUN_KEY, 0, winreg.KEY_SET_VALUE) as key:
        if on:
            winreg.SetValueEx(key, APP, 0, winreg.REG_SZ, launch_command())
        elif starts_at_login():
            winreg.DeleteValue(key, APP)


def saved_camera():
    try:
        choice = json.loads(SETTINGS.read_text(encoding="utf-8"))
        if all(isinstance(choice[key], str) and choice[key] for key in ("id", "name")):
            return choice["id"], choice["name"]
    except (OSError, ValueError, TypeError, KeyError):
        pass


def worker(job, messages):
    try:
        winrt.runtime.init_apartment(winrt.runtime.MTA)
        try:
            asyncio.run(job())
        finally:
            winrt.runtime.uninit_apartment()
    except Exception as exc:
        messages.put(("error", f"{type(exc).__name__} · {str(exc)[:150]}"))
    finally:
        messages.put(("idle", None))


def run(model, login):
    if login and not (starts_at_login() and saved_camera()):
        return
    kernel = ctypes.windll.kernel32
    kernel.CreateMutexW.restype = ctypes.c_void_p
    mutex = kernel.CreateMutexW(None, False, r"Local\ExerfriesCameraTest")
    if not mutex or kernel.GetLastError() == 183:
        if not login:
            messagebox.showinfo(APP, "Check the Exerfries Camera Test window already on your taskbar.")
        return

    root = tk.Tk()
    root.title(APP)
    bg, white, muted, purple = "#16141d", "#faf8ff", "#c3bfd2", "#cbb4ff"
    root.configure(bg=bg, padx=24, pady=20)
    root.resizable(False, False)
    root.columnconfigure(0, weight=1)
    messages = SimpleQueue()
    stop = Event()
    choices = []
    active = False
    closing = False
    startup = tk.BooleanVar(value=starts_at_login())
    count = tk.StringVar(value="0")
    status = tk.StringVar(value="Choose the same camera you use in Streamlabs.")

    def label(row, text, size=10, color=white, weight="normal", **kwargs):
        tk.Label(root, text=text, font=("Segoe UI", size, weight), bg=bg, fg=color,
                 anchor="w", justify="left", **kwargs).grid(row=row, columnspan=2, sticky="ew")

    label(0, "EXERFRIES     /     WINDOWS", 10, purple, "bold")
    label(1, "Streamlabs auto count", 19, weight="bold", pady=6)
    label(2, "Camera", color=muted)
    chooser = ttk.Combobox(root, state="readonly", width=37, font=("Segoe UI", 10))
    chooser.grid(row=3, column=0, sticky="ew", pady=6, padx=(0, 10))
    label(4, "Local reps", color=muted, pady=5)
    label(5, "", 38, purple, "bold", textvariable=count)
    label(6, "", 11, textvariable=status, wraplength=410, height=3)
    label(9, "Paired: waits for Twitch live and sync permission.\nUnpaired: local test while Streamlabs is open, even off air.",
          10, muted, pady=10)
    sync_status = tk.StringVar(value="Local test only")
    label(10, "", 10, purple, textvariable=sync_status)

    def update_mode():
        linked = DEVICE.exists()
        sync_status.set("Paired · Check sync in Streamlabs setup" if linked else "Local test only")
        link.configure(text="Forget PC" if linked else "Pair PC")
        action.configure(text="Start counter" if linked else "Start test")

    def link_pc():
        if DEVICE.exists():
            DEVICE.unlink()
            update_mode()
            return
        code = simpledialog.askstring(APP, "Enter the code from Exerfries → Streamlabs → Auto count", show="*")
        if code:
            try:
                name = pair(DEVICE, code)
                update_mode()
                sync_status.set(f"@{name} · Enable live sync on the dashboard")
            except (OSError, ValueError, KeyError):
                messagebox.showerror(APP, "Pairing failed. Check the code and connection.")

    link = ttk.Button(root, text="Pair PC", command=link_pc)
    link.grid(row=11, columnspan=2, sticky="w", pady=(8,0))

    def launch(job):
        nonlocal active
        active = True
        chooser.configure(state="disabled")
        refresh.configure(state="disabled")
        link.configure(state="disabled")
        Thread(target=worker, args=(job, messages), daemon=True).start()

    async def scan():
        messages.put(("devices", await cameras()))

    def rescan():
        status.set("Looking for cameras…")
        action.configure(state="disabled")
        launch(scan)

    def toggle_login():
        try:
            if startup.get() and not saved_camera():
                raise ValueError("Start a camera test first to save your camera selection.")
            set_login(startup.get())
        except (OSError, ValueError) as exc:
            startup.set(starts_at_login())
            messagebox.showerror(APP, str(exc))

    def toggle():
        if active:
            stop.set()
            action.configure(state="disabled")
            status.set("Stopping…")
            return
        if chooser.current() < 0:
            return
        device, name = choices[chooser.current()]
        try:
            SETTINGS.parent.mkdir(parents=True, exist_ok=True)
            SETTINGS.write_text(json.dumps({"id": device, "name": name}), encoding="utf-8")
        except OSError as exc:
            messagebox.showerror(APP, str(exc))
            return
        stop.clear()
        action.configure(text="Stop counter")
        count.set("0")
        status.set("Waiting for Streamlabs Desktop")
        auto.configure(state="normal")

        async def monitor():
            def report(text, reps):
                messages.put(("progress", (text, reps)))
            sync = None
            if DEVICE.exists():
                account = credentials(DEVICE)
                sync = Sync(account['token'], lambda msg: messages.put(('sync', '@'+account['login']+' · '+msg)))
            try:
                await watch(device, stop.is_set, report, streamlabs_running, shared_reader, lambda: Pose(model),
                            emit=sync.event if sync else lambda event: None, gate=sync)
            finally:
                if sync:
                    sync.event('stop')
                    await asyncio.to_thread(sync.thread.join, 8)

        launch(monitor)

    def select(devices):
        nonlocal choices
        saved = saved_camera()
        choices = list(devices)
        if saved and not any(d[0] == saved[0] for d in choices):
            choices.append(saved)
        chooser.configure(values=[f"{i+1}. {d[1]}" for i, d in enumerate(choices)])
        chooser.set("")
        if saved:
            chooser.current(next(i for i, d in enumerate(choices) if d[0] == saved[0]))
        status.set("Start the counter to watch for Streamlabs." if choices else "No camera found. Connect a camera and refresh.")

    def close():
        nonlocal closing
        closing = True
        stop.set()
        if active:
            status.set("Releasing camera…")
        else:
            root.destroy()

    def poll():
        nonlocal active
        while not messages.empty():
            kind, data = messages.get()
            if kind == "devices":
                select(data)
            elif kind == "progress":
                status.set(data[0])
                count.set(str(data[1]))
            elif kind == "error":
                status.set(data)
            elif kind == "sync":
                sync_status.set(data)
            elif kind == "idle":
                active = False
                if closing:
                    root.destroy()
                    return
                chooser.configure(state="readonly")
                refresh.configure(state="normal")
                link.configure(state="normal")
                update_mode()
                action.configure(state="normal" if chooser.current() >= 0 else "disabled")
        root.after(100, poll)

    refresh = ttk.Button(root, text="Refresh", command=rescan)
    refresh.grid(row=3, column=1)
    action = tk.Button(root, text="Start test", command=toggle, bg=purple, fg=bg, relief="flat",
                       font=("Segoe UI", 11, "bold"), pady=8, cursor="hand2")
    action.grid(row=7, columnspan=2, sticky="ew")
    auto = tk.Checkbutton(root, text="Launch at Windows sign-in and watch for Streamlabs",
                          variable=startup, command=toggle_login, bg=bg, fg=white, selectcolor=bg,
                          activebackground=bg, activeforeground=purple, font=("Segoe UI", 10))
    auto.grid(row=8, columnspan=2, sticky="w", pady=(12, 0))
    if not saved_camera() and not startup.get():
        auto.configure(state="disabled")
    chooser.bind("<<ComboboxSelected>>", lambda _: action.configure(state="normal"))
    root.protocol("WM_DELETE_WINDOW", close)
    update_mode()
    if login:
        select([])
        toggle()
        root.iconify()
    else:
        rescan()
    poll()
    root.mainloop()
