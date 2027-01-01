"""Only known dashboard pages share the broadcaster session and page policies."""
CONSOLE_PATHS = frozenset({
    '/', '/leaderboard', '/history', '/history/recap', '/history/wrapped', '/streamlabs',
    # Old bookmarks still load the console to translate their query and fragment.
    '/dashboard', '/dashboard/history', '/dashboard/history/wrapped',
    '/dashboard/history/leaderboard', '/dashboard/streamlabs',
})
SETTINGS_PATHS = frozenset({
    '/account', '/dashboard/settings', '/dashboard/settings/live-events',
    '/dashboard/settings/rewards', '/dashboard/settings/donations', '/dashboard/settings/privacy',
})
DASHBOARD_PATHS = CONSOLE_PATHS | SETTINGS_PATHS
