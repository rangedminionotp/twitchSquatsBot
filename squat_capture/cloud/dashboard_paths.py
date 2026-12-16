"""Only known dashboard pages share the broadcaster session and page policies."""
CONSOLE_PATHS = frozenset({
    '/dashboard', '/dashboard/history', '/dashboard/history/wrapped',
    '/dashboard/history/leaderboard', '/dashboard/streamlabs',
})
SETTINGS_PATHS = frozenset({
    '/account', '/dashboard/settings', '/dashboard/settings/live-events',
    '/dashboard/settings/rewards', '/dashboard/settings/donations', '/dashboard/settings/privacy',
})
DASHBOARD_PATHS = CONSOLE_PATHS | SETTINGS_PATHS
