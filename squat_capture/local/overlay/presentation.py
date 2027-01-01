from squat_capture.shared.web.control_panel import render_refresh_page


def html_escape(value):
    return (
        str(value)
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
        .replace("'", "&#x27;")
    )


def render_overlay(state, page_background, state_path):
    status = state.get("status") or "idle"
    viewer = state.get("user_name") or state.get("user_login") or "No active viewer"
    reward = state.get("reward_title") or "squat redeem"
    squat_count = int(state.get("squat_count") or 0)
    squat_target = int(state.get("squat_target") or 0)
    percent = min(100, round(squat_count / squat_target * 100)) if squat_target > 0 else 0

    if status == "complete":
        pill = "Unlocked"
        pill_class = "pill complete"
        message = f"{viewer}'s challenge is complete."
        footer_status = "Complete"
    elif status == "active":
        pill = "Locked" if state.get("locked") else "Active"
        pill_class = "pill"
        message = f"{viewer} redeemed {reward}."
        footer_status = "In Progress"
    elif status == "skipped":
        pill = "Skipped"
        pill_class = "pill"
        message = state.get("message") or "Redeem skipped."
        footer_status = "Skipped"
    else:
        pill = "Waiting"
        pill_class = "pill"
        message = "Waiting for a channel point redeem..."
        footer_status = "Idle"

    visible_class = "visible"
    return render_refresh_page({
        "page_background": html_escape(page_background),
        "percent": percent,
        "visible_class": visible_class,
        "pill_class": pill_class,
        "squat_count": squat_count,
        "squat_target": squat_target,
        "OVERLAY_STATE_PATH": state_path,
        "html_escape(pill)": html_escape(pill),
        "html_escape(message)": html_escape(message),
        "html_escape(viewer)": html_escape(viewer),
        "html_escape(footer_status)": html_escape(footer_status),
    })
