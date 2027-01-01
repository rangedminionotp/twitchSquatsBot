"""Publish local challenge transitions and their confirmed counter snapshots."""


def active(popup_job, soft_lock_result, counters, overlay, default_target):
    locked = bool(soft_lock_result and soft_lock_result.get("locked"))
    queued_target = (
        popup_job.get("queue_squat_target")
        or popup_job.get("session_squats_accepted")
        or popup_job.get("squat_target")
        or default_target
    )
    stats = counters.snapshot()
    return overlay.publish(
        {
            "status": "active",
            "locked": locked,
            "user_login": popup_job.get("user_login"),
            "user_name": popup_job.get("user_name"),
            "reward_title": popup_job.get("reward_title"),
            "squat_count": 0,
            "squat_target": queued_target,
            "message": "Redeem received. Squat challenge started.",
            "session_squats_accepted": popup_job.get("session_squats_accepted"),
            "max_session_squats": popup_job.get("max_session_squats"),
            "remaining_session_squats": popup_job.get("remaining_session_squats"),
            "owed_squats": stats["owed_squats"],
            "completed_squats": stats["completed_squats"],
        }
    )


def progress(progress_payload, popup, counters, overlay, default_target, is_locked):
    status = progress_payload.get("status") or "active"
    locked = status == "active" and is_locked()
    reported_target = progress_payload.get("squat_target", default_target)
    try:
        squat_target = max(int(reported_target), int(popup.session_squats_accepted))
    except (TypeError, ValueError):
        squat_target = popup.session_squats_accepted or default_target
    progress_state = popup.record_progress(progress_payload, squat_target)
    stats = counters.record_count(
        progress_payload.get("capture_session_id"),
        progress_state["squat_count"],
    )

    return overlay.publish(
        {
            "status": status,
            "locked": locked,
            "user_login": progress_payload.get("user_login"),
            "user_name": progress_payload.get("user_name"),
            "reward_title": progress_payload.get("reward_title"),
            "squat_count": progress_state["squat_count"],
            "squat_target": progress_state["squat_target"],
            "message": "Squat progress updated.",
            "progress_updated_at": progress_state["progress_updated_at"],
            "owed_squats": stats["owed_squats"],
            "completed_squats": stats["completed_squats"],
        }
    )


def skipped(reason, user_login, reward_title, overlay):
    return overlay.publish(
        {
            "status": "skipped",
            "locked": False,
            "user_login": user_login,
            "user_name": user_login,
            "reward_title": reward_title,
            "squat_count": 0,
            "squat_target": 0,
            "message": f"Redeem skipped: {reason}",
        }
    )
