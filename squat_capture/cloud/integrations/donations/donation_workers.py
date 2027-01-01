"""Manage provider connections independently of donation storage and settlement."""
import logging
import threading

from squat_capture.cloud.rewards.rules.bonus_rules import PROVIDERS
from squat_capture.shared.support.support_events import SupportService, SUPPORT_DEFAULTS

REFRESH_SECONDS = 15
logger = logging.getLogger(__name__)


class TenantSupport(SupportService):
    def __init__(self, repository, uid, source, revision, values):
        config = dict(SUPPORT_DEFAULTS)
        for key, value in values.items():
            config[source + '_' + key] = str(int(value)) if key == 'enabled' else str(value)
        super().__init__(config, None, lambda *_: None)
        self.repository = repository
        self.uid = uid
        self.source = source
        self.revision = revision

    def add(self, source, event_id, amount=1, currency=None, *, viewer=None):
        if source == self.source:
            self.repository.receive(self.uid, source, self.revision, event_id, amount, currency, viewer=viewer)

    def close(self):
        with self._lock:
            for _, stop in self._workers.values():
                stop.set()


class DonationWorkers:
    def __init__(self, repository):
        self.repository = repository
        self.workers = {}
        self.failed = set()
        self.stopping = threading.Event()
        self.thread = None
        self.refresh_lock = threading.Lock()
        self.lock = threading.Lock()
        # Track disabled revisions too. Never cache decrypted settings for them.
        self.revisions = {}

    def _remove(self, key):
        self.revisions.pop(key, None)
        with self.lock:
            previous = self.workers.pop(key, None)
        if previous:
            previous.close()

    def _refresh(self, key, revision):
        if self.revisions.get(key) == revision:
            return
        self._remove(key)
        config = self.repository.decode_config(revision)
        if config['enabled']:
            uid, source = key
            worker = TenantSupport(self.repository, uid, source, revision, config)
            try:
                worker.start()
            except Exception:
                worker.close()
                raise
            with self.lock:
                self.workers[key] = worker
        self.revisions[key] = revision

    def tick(self):
        # Serialize refreshes without making status readers wait for SQLite or sockets.
        with self.refresh_lock:
            if self.stopping.is_set():
                return
            snapshot = self.repository.worker_revisions()
            for key in self.revisions.keys() - snapshot.keys():
                self._remove(key)
            failed = set()
            for key, revision in snapshot.items():
                try:
                    self._refresh(key, revision)
                except Exception:
                    # Do not cache a failed revision or log the provider exception.
                    failed.add(key)
            if failed and failed != self.failed:
                logger.warning('Donation connections pending retry: %d', len(failed))
            with self.lock:
                self.failed = failed

    def status(self, uid):
        with self.lock:
            result = {}
            for source in PROVIDERS:
                key = (uid, source)
                if key in self.workers:
                    result[source] = self.workers[key].status[source]
                elif key in self.failed:
                    result[source] = 'Disconnected / retrying'
                else:
                    result[source] = 'Disabled / awaiting sync'
            return result

    def start(self):
        def run():
            while not self.stopping.is_set():
                try:
                    self.tick()
                except Exception:
                    # Provider exceptions can contain tokens and private URLs.
                    logger.warning('Donation connection refresh failed. Retrying next cycle.')
                self.stopping.wait(REFRESH_SECONDS)
        self.thread = threading.Thread(target=run, daemon=True, name='cloud-donations')
        self.thread.start()

    def stop(self):
        self.stopping.set()
        if self.thread:
            self.thread.join(timeout=2)
        with self.refresh_lock:
            for key in tuple(self.revisions):
                self._remove(key)
            with self.lock:
                self.failed.clear()
