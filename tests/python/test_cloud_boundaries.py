"""Dependency contracts for the cloud reward and reporting features."""
import ast
from pathlib import Path
import unittest

CLOUD = Path(__file__).resolve().parents[2] / 'squat_capture' / 'cloud'


def module_path(name):
    match, = CLOUD.rglob(name + '.py')
    return match


def cloud_module(name):
    return '.'.join(module_path(name).relative_to(CLOUD.parent.parent).with_suffix('').parts)


def source(name):
    return ast.parse(module_path(name).read_text(encoding='utf-8'))


def dependencies(name):
    return imports(source(name))


def imports(tree):
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            yield from (alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom):
            module = node.module or ''
            if node.level:
                raise AssertionError('Use absolute imports for package boundary checks')
            yield module
            yield from (module + '.' + alias.name for alias in node.names)


class CloudBoundaries(unittest.TestCase):
    def test_read_side_does_not_own_event_writes_or_public_file_policy(self):
        for name in ('overlay_signals', 'overlay_repository', 'account_snapshot', 'public_board_routes', 'asset_routes'):
            self.assertFalse(set(dependencies(name)) & {
                cloud_module(dep) for dep in
                ('store', 'event_repository', 'event_settlement', 'core_actions', 'server', 'read_routes')})
        self.assertFalse(set(dependencies('read_routes')) & {
            cloud_module(dep) for dep in
            ('transfer', 'studio_schema', 'account_snapshot', 'leaderboard', 'overlay_signals')})

    def test_repositories_do_not_depend_on_the_store_facade(self):
        for name in ('account_repository', 'listener_repository', 'overlay_repository',
                     'event_repository', 'reward_repository', 'leaderboard_repository'):
            with self.subTest(module=name):
                self.assertNotIn('squat_capture.cloud.store', set(dependencies(name)))

    def test_domain_and_reward_commands_are_storage_independent(self):
        for name in ('reward_rates', 'bonus_rules', 'debt_rules', 'event_settlement', 'subscription_rules',
                     'activity', 'receipt_identity', 'leaderboard', 'read_routes', 'account_snapshot',
                     'asset_routes', 'public_board_routes'):
            with self.subTest(module=name):
                for module in dependencies(name):
                    self.assertNotIn(module.split('.')[-1], {
                        'sqlite3', 'reward_repository', 'server', 'donations',
                        'http_handler', 'read_routes', 'core_actions'})
                    if name != 'read_routes':
                        self.assertNotIn(module.split('.')[-1], {'store', 'activity_queries', 'leaderboard_repository'})
                tree = source(name)
                for node in ast.walk(tree):
                    if isinstance(node, ast.Attribute):
                        self.assertNotIn(node.attr, {'execute', 'executemany', 'executescript', 'cipher'})

    def test_workers_and_history_do_not_calculate_rewards(self):
        self.assertNotIn('squat_capture.cloud.rewards.rules.bonus_rules', set(dependencies('activity_records')))
        self.assertNotIn('squat_capture.shared.support.support_events', set(dependencies('donations')))
        self.assertNotIn('squat_capture.cloud.rewards.rules.debt_rules', set(dependencies('donation_workers')))
        tree = source('donation_workers')
        for node in ast.walk(tree):
            if isinstance(node, ast.Attribute):
                self.assertNotIn(node.attr, {'execute', 'executemany', 'cipher', 'store'})

    def test_activity_and_leaderboard_only_share_lower_level_modules(self):
        for name in ('activity', 'leaderboard', 'activity_records', 'receipt_queries', 'ranking', 'year_in_review', 'activity_queries'):
            with self.subTest(module=name):
                self.assertFalse(set(dependencies(name)) & {
                    'squat_capture.cloud.reports.activity.activity', 'squat_capture.cloud.reports.leaderboard.leaderboard'})

    def test_shared_and_cloud_do_not_initialize_local_services(self):
        for folder in (CLOUD, CLOUD.parent / 'shared'):
            for path in folder.rglob('*.py'):
                with self.subTest(module=path):
                    for dep in imports(ast.parse(path.read_text(encoding='utf-8'))):
                        self.assertFalse(dep.startswith(('squat_capture.local.', 'squat_capture.twitch_eventsub_listener')), dep)
                        if folder != CLOUD:
                            self.assertFalse(dep.startswith('squat_capture.cloud'), dep)
