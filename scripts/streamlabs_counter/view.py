"""The Windows counter's Tk view. No device, network or account access."""
import math
import os
from pathlib import Path
import random
import tkinter as tk
from tkinter import ttk

from PIL import Image, ImageDraw, ImageFont, ImageTk

BG, PANEL, BORDER = "#131217", "#222129", "#3b3846"
WHITE, MUTED, LILAC, GREEN = "#faf8ff", "#bfbbc9", "#ceb5ff", "#85e3b9"
INK = "#21162f"
STATUS_HEIGHT = 60


def font(size=14, bold=False):
    return ("Segoe UI Semibold" if bold else "Segoe UI", -size)


def theme(root):
    """Keep native buttons, keyboard navigation and focus, with rounded Tk skins."""
    style = ttk.Style(root)
    style.theme_use("clam")
    style.configure(".", background=BG, foreground=WHITE, font=font())
    style.configure("TCombobox", arrowsize=15, padding=(10, 8), arrowcolor=LILAC,
                    bordercolor=BORDER, lightcolor=PANEL, darkcolor=PANEL,
                    fieldbackground=PANEL, foreground=WHITE, background=PANEL)
    style.map("TCombobox", **{k: [("readonly", PANEL)] for k in (
        "fieldbackground", "selectbackground", "background", "lightcolor", "darkcolor")},
        bordercolor=[("focus", LILAC), ("active", "#78668d")],
        foreground=[("disabled", MUTED)], selectforeground=[("readonly", WHITE)])
    for key, val in dict(background=PANEL, foreground=WHITE, selectBackground="#514068",
                         selectForeground=WHITE, font=font(), borderWidth=0).items():
        root.option_add("*TCombobox*Listbox." + key, val)
    root.skins = []

    def skin(fill, outline):
        image = Image.new("RGBA", (40, 40))
        ImageDraw.Draw(image).rounded_rectangle((1, 1, 38, 38), 14, fill, outline, 2)
        photo = ImageTk.PhotoImage(image.resize((20, 20), Image.Resampling.LANCZOS), master=root)
        root.skins.append(photo)
        return photo

    for name, fill, hover, edge, ink in [
        ("Primary", LILAC, "#decbff", LILAC, INK),
        ("Secondary", PANEL, "#312e3c", BORDER, WHITE),
        ("Tab", PANEL, "#322f3d", PANEL, MUTED),
        ("Selected", "#49385f", "#54426c", "#65517e", WHITE),
        ("Tool", BG, PANEL, BG, MUTED),
        ("Paired", BG, PANEL, BG, GREEN),
        ("Danger", PANEL, "#442b38", BORDER, "#ffa9b8"),
    ]:
        element = name + ".surface"
        style.element_create(element, "image", skin(fill, edge),
                             ("disabled", skin(fill if name == "Selected" else PANEL, PANEL)),
                             ("focus", skin(hover, "#f8efff")), ("active", skin(hover, hover)),
                             border=9, sticky="nsew")
        key = name + ".TButton"
        style.layout(key, [(element, dict(sticky="nsew", children=[
            ("Button.padding", dict(sticky="nsew", children=[
                ("Button.label", dict(sticky="nsew"))]))]))])
        backing = PANEL if name in ("Tab", "Selected") else BG
        style.configure(key, anchor="center", foreground=ink, background=backing, padding=0, width=1,
                        font=font(15 if name == "Primary" else 14, True))
        style.map(key, background=[("disabled", backing), ("active", backing)],
                  foreground=[("disabled", "#9891aa")])

    # Windows includes this icon font. Labels remain usable on stripped-down images.
    root.icons = {}
    path = Path(os.environ.get("WINDIR", r"C:\Windows")) / "Fonts/segmdl2.ttf"
    try:
        face = ImageFont.truetype(str(path), 48)
    except OSError:
        return
    for key, glyph in dict(settings="\ue713", refresh="\ue72c", camera="\ue714",
                           stop="\ue71a", play="\ue768", dry="\ue7f4", check="\ue9d5",
                           hide="\ue896").items():
        image = Image.new("RGBA", (60, 60))
        draw = ImageDraw.Draw(image)
        x, y, r, b = draw.textbbox((0, 0), glyph, font=face)
        color = INK if key in ("camera", "stop") else LILAC
        draw.text(((60-r-x)//2, (60-b-y)//2), glyph, fill=color, font=face)
        small = image.resize((19, 19), Image.Resampling.LANCZOS)
        dim = Image.new("RGBA", small.size, "#9891aa")
        dim.putalpha(small.getchannel("A"))
        root.icons[key] = (ImageTk.PhotoImage(small, master=root), "disabled",
                           ImageTk.PhotoImage(dim, master=root))


def button(parent, label, command, style="Secondary", icon=None, compound="left", **kw):
    image = parent.winfo_toplevel().icons.get(icon)
    return ttk.Button(parent, text=label, image=image or "", compound=compound, command=command,
                      cursor="hand2", style=style+".TButton", **kw)


def landscape(width, height):
    """A small pixel dusk sky, with a dark left edge for the rep count."""
    rng = random.Random(41)
    w, h = width // 2, height // 2
    img = Image.new("RGB", (w, h))
    draw = ImageDraw.Draw(img)
    for y in range(h):
        t = y/h
        draw.line((0, y, w, y), (54+int(112*t), 32+int(51*t), 94+int(83*t)))
    for _ in range(55):
        x, y = rng.randrange(w), rng.randrange(h*2//3)
        draw.point((x, y), "#bca1ea")
    for x, y in [(88, 14), (121, 25), (192, 12), (102, 44), (74, 32)]:
        draw.line((x-1, y, x+1, y), "#f1d6ff")
        draw.line((x, y-1, x, y+1), "#f1d6ff")
    for level, color in enumerate(["#784d9c", "#523675", "#35234e", "#281c3c"]):
        for x in range(w):
            y = h - 22 + 6*level + (8-level)*math.cos(x/13+level*2) + 2*math.sin(x/4) + rng.random()*2
            draw.line((x, int(y), x, h), color)
    veil = Image.new("L", (w, h))
    shade = ImageDraw.Draw(veil)
    for x in range(w):
        shade.line((x, 0, x, h), max(15, int(230-240*(x/w)**1.5)))
    img.paste("#221b33", (0, 0, w, h), veil)
    img = img.resize((width, height), Image.Resampling.NEAREST)
    mask = Image.new("L", img.size)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, width-1, height+12), 13, fill=255)
    img.putalpha(mask)
    return img


def dialog(root, title):
    top = tk.Toplevel(root, bg=BG, padx=20, pady=18)
    top.icons = root.icons
    top.title(title)
    top.transient(root)
    top.resizable(False, False)
    top.bind("<Escape>", lambda _: top.destroy())
    return top


class CounterView:
    def __init__(self, root, frames, startup, *, change_mode, refresh, toggle,
                 pair, login, check, update, export):
        self.root = root
        theme(root)
        root.configure(bg=BG, padx=22, pady=16)
        root.resizable(False, False)
        width = 408
        root.columnconfigure(0, minsize=width)
        self.settings = dialog(root, "Counter settings")
        self.settings.withdraw()
        self.settings.protocol("WM_DELETE_WINDOW", self.settings.withdraw)
        self.settings.bind("<Escape>", lambda _: self.settings.withdraw())
        self.settings.columnconfigure(0, minsize=300)
        tk.Label(self.settings, text="Counter settings", font=font(20, True),
                 bg=BG, fg=WHITE).grid(row=0, sticky="w", pady=(0, 14))
        self.pair_info = tk.Label(self.settings, bg=BG, fg=MUTED, font=font())
        self.pair_info.grid(row=1, sticky="w")
        self.link = button(self.settings, "Pair PC", pair)
        self.link.grid(row=2, sticky="ew", ipady=4, pady=(8, 14))
        self.updates = button(self.settings, "Check for updates", update)
        self.updates.grid(row=3, sticky="ew", ipady=4)
        self.export = button(self.settings, "Export diagnostics", export)
        self.export.grid(row=4, sticky="ew", ipady=4, pady=(10, 6))
        tk.Label(self.settings, text="Local file only · No images or account details",
                 font=font(13), bg=BG, fg=MUTED).grid(row=5, sticky="w")
        button(self.settings, "Done", self.settings.withdraw, "Primary").grid(
            row=6, sticky="ew", ipady=4, pady=(20, 0))

        def row(index, height, gap=0, color=BG):
            frame = tk.Frame(root, bg=color, width=width, height=height)
            frame.grid(row=index, sticky="ew", pady=(gap, 0))
            frame.grid_propagate(False)
            frame.columnconfigure(0, weight=1)
            frame.rowconfigure(0, weight=1)
            return frame

        header = row(0, 36)
        tk.Label(header, text="Streamlabs auto count", font=font(23, True), fg=WHITE,
                 bg=BG).grid(row=0, column=0, sticky="w")
        self.pairing = button(header, "Pair PC", self.show_settings, "Tool", width=10)
        self.pairing.grid(row=0, column=1, sticky="ns")
        button(header, "Settings", self.show_settings, "Tool", "settings",
               compound="none" if "settings" in root.icons else "left", width=4).grid(
                   row=0, column=2, sticky="nsew")
        tabs = row(1, 42, 14, PANEL)
        self.modes = []
        for i, (value, title) in enumerate((("test", "Test mode"), ("live", "Live counter"))):
            tabs.columnconfigure(i, weight=1, uniform="tabs")
            item = button(tabs, title, lambda v=value: change_mode(v), "Tab")
            item.grid(row=0, column=i, sticky="nsew", padx=3, pady=3)
            self.modes.append(item)

        self.art = tk.Canvas(root, width=width, height=148, highlightthickness=0, bg=BG)
        self.art.grid(row=2, pady=(16, 0))
        self.sky = ImageTk.PhotoImage(landscape(width, 148), master=root)
        self.art.create_image(0, 0, image=self.sky, anchor="nw")
        self.cat = self.art.create_image(width-87, 76, image=frames[0][0])
        self.caption = self.art.create_text(22, 31, anchor="w", font=font(16, True), fill="#e1d1f7")
        self.number = self.art.create_text(20, 87, text="0", anchor="w", font=font(76, True), fill=WHITE)

        self.result = row(3, STATUS_HEIGHT, color="#24202f")
        self.result_label = tk.Label(self.result, font=font(14, True), bg=self.result["bg"],
                                     fg=WHITE, anchor="w", justify="left", wraplength=378)
        self.result_label.grid(row=0, column=0, sticky="ew", padx=18)
        self.detail = tk.Label(self.result, bg=self.result["bg"], fg=MUTED, font=font(13),
                               wraplength=370, anchor="w", justify="left")
        self.detail.grid(row=1, column=0, sticky="ew", padx=18, pady=(0, 5))
        self.detail.grid_remove()

        camera = row(5, 40, 16)
        self.chooser = ttk.Combobox(camera, state="readonly", font=font(14), width=1)
        self.chooser.grid(row=0, column=0, sticky="nsew", padx=(0, 8))
        self.refresh = button(camera, " Refresh", refresh, icon="refresh", width=10)
        self.refresh.grid(row=0, column=1, sticky="ns")
        self.action = button(root, "Start camera test", toggle, "Primary", "camera")
        self.action.grid(row=6, sticky="ew", pady=(10, 0), ipady=5)
        self.simulations = row(7, 41, 10)
        for i in (0, 1):
            self.simulations.columnconfigure(i, weight=1, uniform="demo")
        self.preview = button(self.simulations, " Try 2 reps", lambda: toggle(simulate=True), icon="play")
        self.preview.grid(row=0, column=0, sticky="nsew", padx=(0, 5))
        self.rehearse = button(self.simulations, " Dry Run", lambda: toggle(simulate=True, rehearsal=True), icon="dry")
        self.rehearse.grid(row=0, column=1, sticky="nsew", padx=(5, 0))
        self.auto = tk.Checkbutton(root, text=" Launch live counter at Windows sign-in",
                                   variable=startup, command=login, bg=BG, fg=WHITE, selectcolor=PANEL,
                                   activebackground=BG, activeforeground=LILAC, font=font())
        self.auto.grid(row=7, sticky="w", pady=(10, 0), ipady=7)
        self.note = tk.Label(root, bg=BG, fg=MUTED, font=font(13), justify="center", wraplength=width-8)
        self.note.grid(row=8, sticky="ew", pady=(12, 14))
        tk.Frame(root, bg=BORDER, height=1).grid(row=9, sticky="ew")
        tools = row(10, 35, 9)
        button(tools, " Pre-stream check", check, "Tool", "check", width=19).grid(
            row=0, column=0, sticky="nsw")
        self.hide = button(tools, " Hide to tray", root.withdraw, "Tool", "hide", width=14, state="disabled")
        self.hide.grid(row=0, column=1, sticky="nse")

    def show_settings(self):
        self.settings.deiconify()
        self.settings.lift()
        self.settings.focus_set()

    def set_mode(self, test, linked):
        for index, tab in enumerate(self.modes):
            tab.configure(style="Selected.TButton" if index == int(not test) else "Tab.TButton")
        self.pairing.configure(text="●  Paired" if linked else "Pair PC",
                               style="Paired.TButton" if linked else "Secondary.TButton")
        self.pair_info.configure(text="This PC is paired." if linked else "This PC is not paired.")
        self.link.configure(text="Forget PC" if linked else "Pair PC",
                            style="Danger.TButton" if linked else "Primary.TButton")
        self.art.itemconfigure(self.caption, text="Test reps" if test else "Local reps")
        self.note.configure(text="Local only  ·  No changes to squats owed, history or overlay."
                            if test else "Live reps can reduce squats owed when sync is enabled.")
        if test:
            self.auto.grid_remove()
            self.simulations.grid()
        else:
            self.simulations.grid_remove()
            self.auto.grid()

    def set_count(self, count):
        self.art.itemconfigure(self.number, text=count, font=font(76 if len(count) < 5 else 54, True))

    def set_status(self, message, color=WHITE):
        if self.result_label["text"] == message and self.result_label["fg"] == color:
            return
        self.result_label.configure(text=message, fg=color)
        self.resize_status()

    def resize_status(self):
        height = self.result_label.winfo_reqheight() + 10
        if self.detail["text"]:
            height += self.detail.winfo_reqheight()
        self.result.configure(height=max(STATUS_HEIGHT, height))

    def set_detail(self, text):
        if self.detail["text"] == text:
            return
        self.detail.configure(text=text)
        if text:
            self.detail.grid()
        else:
            self.detail.grid_remove()
        self.resize_status()

    def set_action(self, label, enabled, running=False):
        image = self.root.icons.get("stop" if running else "camera")
        self.action.configure(text="  " + label, image=image or "", state="normal" if enabled else "disabled")
