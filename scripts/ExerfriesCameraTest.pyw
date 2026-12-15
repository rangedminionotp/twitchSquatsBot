"""Double-click entry point for a local Windows Python installation."""
import sys
import traceback
from streamlabs_test import main

if __name__ == "__main__":
    try:
        main()
    except Exception:
        if "--self-test" in sys.argv:
            raise
        from tkinter import messagebox
        messagebox.showerror("Exerfries Camera Test", traceback.format_exc())
