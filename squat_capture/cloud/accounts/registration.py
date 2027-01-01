"""Admission for verified Twitch broadcasters, independent of viewer access."""


class RegistrationDenied(Exception):
    pass


class Registration:
    def __init__(self, settings, store):
        self.store = store
        self.owner = settings.community_owner_id if settings.public_registration else None
        self.invited = settings.broadcaster_ids
        self.development = settings.development

    def check(self, uid, *, registered, accepting):
        if self.development or uid in self.invited:
            return
        if self.owner and (registered or accepting):
            return
        raise RegistrationDenied()

    def status(self):
        if self.owner:
            return 'open' if self.store.registration_open() else 'paused'
        return 'open' if self.development else 'invite-only'

    def controls(self, uid):
        if self.owner and uid == self.owner:
            return {'public_registration': self.store.registration_open()}
        return {}

    def update(self, uid, enabled):
        if not self.owner or uid != self.owner:
            raise RegistrationDenied()
        if not isinstance(enabled, bool):
            raise ValueError('Expected a boolean')
        self.store.set_registration_open(enabled)
        return {'public_registration': enabled}
