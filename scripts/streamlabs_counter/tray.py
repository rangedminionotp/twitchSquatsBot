"""Windows notification icon. All Tk commands go through the controller queue."""
from threading import Thread


class Tray:
    def __init__(self, messages, image):
        self.messages = messages
        self.image = image
        self.icon = None
        self.ready = False
        self.closed = False
        self.thread = None
        self.status = "Camera off"
        self.stoppable = False

    def start(self):
        self.thread = Thread(target=self._run, daemon=True)
        self.thread.start()

    def _run(self):
        try:
            from PIL import Image
            from pystray import Icon, Menu, MenuItem
            with Image.open(self.image) as src:
                image = src.convert("RGBA")

            def item(label, action, **options):
                return MenuItem(label, lambda: self.messages.put(("tray", action)), **options)

            self.icon = Icon("ExerfriesCounter", image, "Exerfries · Camera off", Menu(
                MenuItem(lambda _: "Counter running" if self.stoppable else "Camera off", None, enabled=False),
                item("Show counter", "show", default=True),
                item("Pre-stream check", "check"),
                item("Open test mode", "test", enabled=lambda _: not self.stoppable),
                item("Stop counting", "stop", enabled=lambda _: self.stoppable),
                Menu.SEPARATOR,
                item("Open dashboard", "dashboard"),
                item("Check for updates", "update"),
                item("Quit", "quit"),
            ))
            self.icon.run(setup=self._setup)
        except Exception:
            self.ready = False
        finally:
            if not self.closed:
                self.ready = False
                self.messages.put(("tray", "unavailable"))

    def _setup(self, icon):
        try:
            if self.closed:
                icon.stop()
                return
            icon.visible = True
            self.ready = True
            self.messages.put(("tray", "ready"))
        except Exception:
            self.messages.put(("tray", "unavailable"))

    def update(self, status, stoppable):
        if not self.ready or (status, stoppable) == (self.status, self.stoppable):
            return
        changed = self.stoppable != stoppable
        self.status, self.stoppable = status, stoppable
        try:
            self.icon.title = "Exerfries · " + status[:90]
            if changed:
                self.icon.update_menu()
        except Exception:
            self.ready = False
            self.messages.put(("tray", "unavailable"))

    def close(self):
        self.closed = True
        if self.icon:
            self.icon.stop()
        if self.thread:
            self.thread.join(2)
