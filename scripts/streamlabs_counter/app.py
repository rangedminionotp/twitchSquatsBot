"""Windows camera controller. Local until paired and enabled by the broadcaster."""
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

from .session import demo, monitor
from .sync import pair

SETTINGS = Path(os.environ["LOCALAPPDATA"]) / "Exerfries" / "streamlabs-test.json"
RUN_KEY = r"Software\Microsoft\Windows\CurrentVersion\Run"
DEVICE = SETTINGS.with_name("desktop.device")
APP = "Exerfries Windows Counter"
STARTUP_KEY = "Exerfries Camera Test"  # Preserve the previous Run value on upgrades.


def launch_command():
    args = [sys.executable] if getattr(sys, "frozen", False) else [
        str(Path(sys.executable).with_name("pythonw.exe")), str(Path(sys.argv[0]).resolve())]
    return subprocess.list2cmdline([*args, "--login"])


def starts_at_login():
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_KEY) as key:
            return winreg.QueryValueEx(key, STARTUP_KEY)[0] == launch_command()
    except FileNotFoundError:
        return False


def set_login(on):
    with winreg.CreateKeyEx(winreg.HKEY_CURRENT_USER, RUN_KEY, 0, winreg.KEY_SET_VALUE) as key:
        if on:
            winreg.SetValueEx(key, STARTUP_KEY, 0, winreg.REG_SZ, launch_command())
        elif starts_at_login():
            winreg.DeleteValue(key, STARTUP_KEY)


def saved_camera():
    try:
        choice = json.loads(SETTINGS.read_text(encoding="utf-8"))
        if all(isinstance(choice[key], str) and choice[key] for key in ("id", "name")):
            return choice["id"], choice["name"]
    except (OSError, ValueError, TypeError, KeyError):
        pass


def worker(job, messages, camera):
    try:
        camera.run_worker(job)
    except Exception as exc:
        messages.put(("error", f"{type(exc).__name__} · {str(exc)[:150]}"))
    finally:
        messages.put(("idle", None))


def can_auto_start():
    return DEVICE.is_file() and starts_at_login() and bool(saved_camera())


def cat_frames(root):
    from PIL import Image, ImageSequence, ImageTk
    assets = Path(__file__).resolve().parents[2] / "static/cloud"
    with Image.open(assets / "lift-rep.webp") as source:
        frames = []
        for frame in ImageSequence.Iterator(source):
            rgba = frame.convert("RGBA").resize((128, 112), Image.Resampling.NEAREST)
            frames.append((ImageTk.PhotoImage(rgba, master=root), frame.info.get("duration", 60)))
        return frames


def self_test():
    import asyncio
    from types import SimpleNamespace
    # No camera, credentials, registry writes or network in the hardware-free check.
    run(None, False, SimpleNamespace(run_worker=lambda job: asyncio.run(job())), verify=True)


def run(model, login, camera, *, verify=False):
    if login and not can_auto_start():
        return
    kernel = ctypes.windll.kernel32
    kernel.CreateMutexW.restype = ctypes.c_void_p
    mutex = kernel.CreateMutexW(None, False, None if verify else r"Local\ExerfriesCameraTest")
    if not mutex or kernel.GetLastError() == 183:
        if not login:
            messagebox.showinfo(APP, "Check the Exerfries window already on your taskbar.")
        return

    root = tk.Tk()
    if verify:
        root.withdraw()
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
    startup = tk.BooleanVar(value=False if verify else starts_at_login())
    count = tk.StringVar(value="0")
    mode = tk.StringVar(value="live" if login else "test")
    explanation = tk.StringVar()
    status = tk.StringVar(value="Choose the same camera you use in Streamlabs.")

    def label(row, text, size=10, color=white, weight="normal", **kwargs):
        tk.Label(root, text=text, font=("Segoe UI", size, weight), bg=bg, fg=color,
                 anchor="w", justify="left", **kwargs).grid(row=row, columnspan=2, sticky="ew")

    label(0, "EXERFRIES     /     WINDOWS", 10, purple, "bold")
    label(1, "Streamlabs auto count", 19, weight="bold", pady=6)
    tabs = tk.Frame(root, bg=bg)
    tabs.grid(row=2, columnspan=2, sticky="ew", pady=(6, 8))
    modes = []
    for i, (value, title) in enumerate((("test", "Test mode"), ("live", "Live counter"))):
        tabs.columnconfigure(i, weight=1, uniform="mode")
        item = tk.Radiobutton(tabs, text=title, value=value, indicatoron=False, variable=mode,
                              command=lambda: update_mode(reset=True), bg="#24212d", fg=white,
                              font=("Segoe UI", 10, "bold"), activebackground="#40324f",
                              activeforeground=white, selectcolor="#503b70", relief="flat",
                              offrelief="flat", borderwidth=0, pady=7, cursor="hand2")
        item.grid(row=0, column=i, sticky="ew", padx=1)
        modes.append(item)
    chooser = ttk.Combobox(root, state="readonly", width=37, font=("Segoe UI", 10))
    chooser.grid(row=3, column=0, sticky="ew", pady=6, padx=(0, 10))
    display = tk.Frame(root, bg="#24202f", padx=20, pady=6)
    display.grid(row=4, columnspan=2, sticky="ew", pady=(8, 0))
    display.columnconfigure(0, weight=1)
    frames = cat_frames(root)
    cycles = []
    cat = tk.Label(display, bg=display["bg"], image=frames[0][0])
    cat.grid(row=0, column=1, rowspan=2)
    caption = tk.Label(display, bg=display["bg"], fg=muted, font=("Segoe UI", 10))
    caption.grid(row=0, column=0, sticky="sw")
    tk.Label(display, textvariable=count, font=("Segoe UI", 38, "bold"),
             bg=display["bg"], fg=purple).grid(row=1, column=0, sticky="nw")
    animation = None

    def animate(index=0):
        nonlocal animation
        if animation is not None:
            root.after_cancel(animation)
        animation = None
        image, delay = frames[index % len(frames)]
        cat.configure(image=image)
        if index < len(frames):
            animation = root.after(delay, animate, index + 1)
        elif verify and int(count.get()):
            cycles.append(int(count.get()))
            if len(cycles) == 2:
                root.after(200, close)

    label(6, "", 11, textvariable=status, wraplength=410, height=2)
    label(8, "", 10, muted, textvariable=explanation, wraplength=410, height=2, pady=4)
    sync_status = tk.StringVar(value="Local test only")
    label(10, "", 10, purple, textvariable=sync_status)

    def update_mode(reset=False):
        linked = verify or DEVICE.exists()
        test = mode.get() == "test"
        if reset:
            count.set("0")
            animate(len(frames))
            status.set("Choose a camera." if chooser.current() < 0 else "Camera off · Ready")
        if not linked and not test:
            status.set("Pair this PC to use the live counter.")
        sync_status.set("Paired · Camera off" if linked else "Not paired")
        link.configure(text="Forget PC" if linked else "Pair PC")
        caption.configure(text="Test reps" if test else "Local reps")
        explanation.set("Local only · No changes to squats owed, History or Overlay."
                        if test else "Waits for Streamlabs, Twitch live and dashboard permission. Live reps can reduce squats owed.")
        action.configure(text="Start camera test" if test else "Start counter",
                         state="normal" if chooser.current() >= 0 and (test or linked) else "disabled")
        if test:
            preview.grid()
            action.grid_configure(columnspan=1)
        else:
            preview.grid_remove()
            action.grid_configure(columnspan=2)
        if test:
            auto.grid_remove()
        else:
            auto.grid()
        auto.configure(state="normal" if startup.get() or (linked and chooser.current() >= 0) else "disabled")

    def link_pc():
        if DEVICE.exists():
            if not messagebox.askyesno(APP, "Remove this PC’s local pairing and turn off launch at sign-in?"):
                return
            if starts_at_login():
                set_login(False)
                startup.set(False)
            DEVICE.unlink()
            mode.set("test")
            update_mode(reset=True)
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

    def launch(job, stoppable=False):
        nonlocal active
        active = True
        chooser.configure(state="disabled")
        refresh.configure(state="disabled")
        link.configure(state="disabled")
        for control in [*modes, preview, auto]:
            control.configure(state="disabled")
        action.configure(state="normal" if stoppable else "disabled")
        Thread(target=worker, args=(job, messages, camera), daemon=True).start()

    async def scan():
        messages.put(("devices", await camera.cameras()))

    def rescan():
        status.set("Looking for cameras…")
        action.configure(state="disabled")
        launch(scan)

    def toggle_login():
        try:
            if startup.get():
                if not DEVICE.is_file() or chooser.current() < 0:
                    raise ValueError("Pair this PC and select a camera first.")
                save_choice()
            set_login(startup.get())
        except (OSError, ValueError) as exc:
            startup.set(starts_at_login())
            messagebox.showerror(APP, str(exc))

    def save_choice():
        device, name = choices[chooser.current()]
        SETTINGS.parent.mkdir(parents=True, exist_ok=True)
        SETTINGS.write_text(json.dumps({"id": device, "name": name}), encoding="utf-8")

    def toggle(simulate=False):
        if active:
            stop.set()
            action.configure(state="disabled")
            status.set("Stopping…")
            return
        live = mode.get() == "live"
        if simulate and live:
            return
        if not simulate:
            if chooser.current() < 0 or (live and not DEVICE.is_file()):
                return
            device = choices[chooser.current()][0]
            if live:
                try:
                    save_choice()
                except OSError as exc:
                    messagebox.showerror(APP, str(exc))
                    return
        stop.clear()
        action.configure(text="Stop counter" if live else "Stop test")
        count.set("0")
        animate(len(frames))
        status.set("Waiting for Streamlabs Desktop" if live else "Starting local test…")
        sync_status.set("Checking live permission…" if live else
                        "Simulation · Camera off" if simulate else "Test mode · Offline")

        async def run_session():
            def report(text, reps):
                messages.put(("progress", (text, reps)))
            if simulate:
                await demo(stop.is_set, report)
                if stop.is_set():
                    messages.put(("error", "Demo stopped · Camera off"))
                return
            await monitor(live=live, credential_path=DEVICE, camera=camera, device=device,
                          model=model, stopped=stop.is_set, report=report,
                          status=lambda msg: messages.put(("sync", msg)))

        launch(run_session, stoppable=True)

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
        elif len(choices) == 1:
            chooser.current(0)
        status.set("Camera off · Ready" if chooser.current() >= 0 else "Select a camera or try the demo.")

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
                if data[1] > int(count.get()):
                    animate()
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
                for control in [*modes, preview]:
                    control.configure(state="normal")
                update_mode()
        root.after(100, poll)

    refresh = ttk.Button(root, text="Refresh", command=rescan)
    refresh.grid(row=3, column=1)
    action = tk.Button(root, text="Start test", command=toggle, bg=purple, fg=bg, relief="flat",
                       font=("Segoe UI", 11, "bold"), pady=8, cursor="hand2")
    action.grid(row=7, columnspan=2, sticky="ew")
    preview = ttk.Button(root, text="Try 2 reps", command=lambda: toggle(simulate=True))
    preview.grid(row=7, column=1, sticky="nsew", padx=(10, 0))
    auto = tk.Checkbutton(root, text="Launch live counter at Windows sign-in",
                          variable=startup, command=toggle_login, bg=bg, fg=white, selectcolor=bg,
                          activebackground=bg, activeforeground=purple, font=("Segoe UI", 10))
    auto.grid(row=9, columnspan=2, sticky="w", pady=(0, 6))
    chooser.bind("<<ComboboxSelected>>", lambda _: update_mode(reset=True))
    root.protocol("WM_DELETE_WINDOW", close)
    update_mode()
    if verify:
        root.after(8000, close)
        root.after(10, preview.invoke)
    elif login:
        select([])
        toggle()
        root.iconify()
    else:
        rescan()
    poll()
    root.mainloop()
    if verify and (cycles != [1, 2] or active):
        raise RuntimeError("Offline counter animation test failed")
