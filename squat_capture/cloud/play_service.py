"""One server-owned game per configured community, isolated from real debt."""
import json
import secrets
from dataclasses import asdict

from squat_capture.cloud import play_ledger as ledger
from squat_capture.cloud.play_rules import REWARDS, Rules, require, reflect_block, reward_block


class PlayService:
    def __init__(self, community, rules=Rules(), rewards=REWARDS):
        self.owner = community.owner_id
        self.clock = community.clock
        self.day = community.day
        self.connection = community.store.connection
        self.rules = rules
        self.rewards = rewards
        with self.connection() as db:
            ledger.install(db)

    def catalog(self):
        with self.connection() as db:
            row = db.execute('SELECT round, paused, help_only FROM play_channels WHERE owner=?',
                             (self.owner,)).fetchone()
        state = dict(row) if row else dict(round=1, paused=False, help_only=False)
        return dict(state, rewards=[dict(id=key, name=r.name, price=r.price, change=r.change, clip=r.clip)
                                    for key, r in self.rewards.items()])

    def channel(self, db, now):
        db.execute('INSERT OR IGNORE INTO play_channels(owner,started) VALUES(?,?)', (self.owner, now))
        ledger.expire(db, self.owner, now, self.rules.cooldown_seconds)
        return db.execute('SELECT * FROM play_channels WHERE owner=?', (self.owner,)).fetchone()

    def contribution(self, db, viewer, row, now, invite_id):
        """Invoked inside the community transaction, after all rep checks and deduplication."""
        if viewer == self.owner:
            return
        ch = self.channel(db, now)
        if ch['paused']:
            return
        ledger.ensure_member(db, self.owner, viewer)
        allowance = self.rules.daily - ledger.earned(db, self.owner, viewer, row['day'])
        coins = min(row['amount'], max(0, allowance))
        invite = ledger.current(db, self.owner, viewer, ch['round'])
        if invite and invite['id']==invite_id and invite['status']=='active':
            progress = min(invite['target'], invite['progress'] + row['amount'])
            status = 'cleared' if progress == invite['target'] else 'active'
            db.execute('UPDATE play_invites SET progress=?,status=? WHERE id=?',
                       (progress, status, invite['id']))
            db.execute("""INSERT INTO play_steps(invite,contribution,reps) VALUES(?,?,?)""",
                       (invite['id'], row['id'], progress-invite['progress']))
        if coins:
            ledger.post(db, ch, viewer, row['day'], now, 'earn', str(row['id']), coins)

    def revoke(self, db, row, now):
        viewer = row['viewer_id']
        entry = db.execute("""SELECT coins FROM play_ledger WHERE owner=? AND viewer=?
                              AND kind='earn' AND source=?""",
                           (self.owner, viewer, str(row['id']))).fetchone()
        if entry:
            # Preserve spending history. An already-spent revoked credit offsets future earnings.
            ledger.post(db, self.channel(db, now), viewer, row['day'], now,
                        'revoke', str(row['id']), -entry['coins'])
        step = db.execute('SELECT * FROM play_steps WHERE contribution=?', (row['id'],)).fetchone()
        if step:
            db.execute("""UPDATE play_invites SET progress=progress-?,
                status=CASE WHEN status='cleared' THEN 'revoked' ELSE status END
                WHERE id=? AND owner=? AND viewer=?""", (step['reps'], step['invite'], self.owner, viewer))

    def participant(self, session):
        return session['role']=='viewer' and session['user_id'] != self.owner

    def host(self, session):
        return session['role']=='admin' and session['user_id']==self.owner

    def read(self, session, before=0):
        viewer = session['user_id']
        host = self.host(session)
        if not host and not self.participant(session):
            raise PermissionError()
        if type(before) is not int or not 0 <= before < 2**63:
            raise ValueError()
        with self.connection() as db:
            now = self.clock()
            ch, member = ledger.snapshot(db, self.owner, None if host else viewer, now, self.rules.cooldown_seconds)
            require(ch, 'Community owner unavailable.')
            base = {k:ch[k] for k in ('round','balance','paused','help_only')}
            base.update(cost=self.rules.cost, target=self.rules.target, limit=self.rules.limit)
            if host:
                roster = db.execute("""SELECT m.handle,u.login,m.next_invite,i.id,i.status,i.progress,i.target,i.expires
                    FROM play_members m JOIN users u ON u.id=m.viewer
                    LEFT JOIN play_invites i ON i.rowid=(SELECT MAX(rowid) FROM play_invites
                        WHERE owner=m.owner AND viewer=m.viewer AND round=?)
                    WHERE m.owner=? AND m.joined=1 ORDER BY u.login COLLATE NOCASE""",
                    (ch['round'], self.owner)).fetchall()
                return dict(base, energy=ledger.available(db, ch, self.rules),
                            roster=[dict(r) for r in roster], role='host')
            invite = ledger.current(db, self.owner, viewer, ch['round'])
            rewards = [dict(asdict(item), id=key, reason=reward_block(ch, member, item, self.rules, invite))
                       for key, item in self.rewards.items()]
            return dict(base, role='viewer', joined=bool(member['joined']), coins=member['coins'],
                        daily=self.rules.daily, earned=ledger.earned(db,self.owner,viewer,self.day(now)),
                        invite=dict(invite) if invite else None, rewards=rewards,
                        reflect_reason=reflect_block(ch, member, self.rules),
                        history=ledger.history(db,self.owner,viewer,before))

    def command(self, session, *, request_id, action, subject, round_id, expected_price=None):
        actor = session['user_id']
        host = self.host(session)
        if not host and not self.participant(session):
            raise PermissionError()
        if not all(type(v) is str and len(v)<=80 for v in (request_id,action,subject)) or not request_id:
            raise ValueError()
        if type(round_id) is not int:
            raise ValueError()
        if expected_price is not None and (action != 'redeem' or type(expected_price) is not int):
            raise ValueError()
        values = [session['role'],action,subject,round_id]
        if expected_price is not None:
            values.append(expected_price)
        signature = json.dumps(values)
        with self.connection() as db:
            db.execute('BEGIN IMMEDIATE')
            if not db.execute('SELECT 1 FROM users WHERE id=?', (actor,)).fetchone():
                raise PermissionError()
            require(db.execute('SELECT 1 FROM users WHERE id=?', (self.owner,)).fetchone(),
                    'Community owner unavailable.')
            prior = db.execute('SELECT command,result FROM play_requests WHERE owner=? AND actor=? AND request_id=?',
                               (self.owner, actor, request_id)).fetchone()
            if prior:
                require(prior['command']==signature, 'Request already used for another action.')
                return json.loads(prior['result'])
            now = self.clock()
            ch = self.channel(db, now)
            require(ch['round']==round_id, 'This round has ended. Refresh Play.')
            if expected_price is not None:
                reward = self.rewards.get(subject)
                require(reward and reward.price == expected_price, 'Reward changed. Review it again.')
            if host:
                result = self.host_action(db, ch, action, subject, now)
            else:
                member = ledger.ensure_member(db, self.owner, actor)
                result = self.viewer_action(db, ch, member, action, subject, request_id, now)
            receipt = dict(result or {}, request_id=request_id)
            db.execute('INSERT INTO play_requests VALUES(?,?,?,?,?)',
                       (self.owner, actor, request_id, signature, json.dumps(receipt)))
            return receipt

    def host_action(self, db, ch, action, subject, now):
        if action == 'cancel':
            cancelled = db.execute("""UPDATE play_invites SET status='cancelled'
                WHERE id=? AND owner=? AND round=? AND status='invited'""", (subject,self.owner,ch['round']))
            require(cancelled.rowcount, 'Invitation is no longer pending.')
            return
        if action == 'invite':
            member = db.execute('SELECT * FROM play_members WHERE owner=? AND handle=? AND joined=1',
                                (self.owner,subject)).fetchone()
            require(member and member['next_invite']<=now and not ch['paused'], 'Volunteer unavailable.')
            current = ledger.current(db,self.owner,member['viewer'],ch['round'])
            require(not current or current['status'] not in ('active','invited'), 'Challenge already open.')
            require(ledger.available(db,ch,self.rules)>=self.rules.cost, 'Not enough available energy.')
            invite = secrets.token_urlsafe(18)
            db.execute("""INSERT INTO play_invites(id,owner,viewer,round,expires,status,target)
                          VALUES(?,?,?,?,?,'invited',?)""",
                       (invite,self.owner,member['viewer'],ch['round'],now+self.rules.invite_seconds,self.rules.target))
            return {'invite':invite}
        if subject:
            raise ValueError()
        if action == 'round':
            db.execute("""UPDATE play_invites SET status='ended'
                          WHERE owner=? AND status IN ('invited','active')""",(self.owner,))
            db.execute("""UPDATE play_members SET joined=0,reflected=0,added=0,forgiven=0,next_invite=0
                          WHERE owner=?""",(self.owner,))
            db.execute("""UPDATE play_channels SET round=round+1,started=?,energy_used=0,paused=0
                          WHERE owner=?""",(now,self.owner))
        elif action in ('pause','resume'):
            db.execute('UPDATE play_channels SET paused=? WHERE owner=?',(action=='pause',self.owner))
            if action=='pause':
                db.execute("UPDATE play_invites SET status='cancelled' WHERE owner=? AND status='invited'",(self.owner,))
        elif action in ('help','both'):
            db.execute('UPDATE play_channels SET help_only=? WHERE owner=?',(action=='help',self.owner))
        else:
            raise PermissionError()

    def viewer_action(self, db, ch, member, action, subject, request_id, now):
        uid = member['viewer']
        key = (self.owner, uid)
        invite = ledger.current(db,*key,ch['round'])
        if action=='leave' and not subject:
            require(member['joined'], 'You have already left this round.')
            db.execute("""UPDATE play_invites SET status='left' WHERE owner=? AND viewer=?
                          AND status IN ('invited','active')""",key)
            db.execute('UPDATE play_members SET joined=0,next_invite=? WHERE owner=? AND viewer=?',
                       (now+self.rules.cooldown_seconds,*key))
            return
        require(not ch['paused'], 'Play is paused.')
        if action=='join' and not subject:
            require(not member['joined'], 'Already joined.')
            db.execute('UPDATE play_members SET joined=1 WHERE owner=? AND viewer=?',key)
            return
        if action=='redeem':
            item = self.rewards.get(subject)
            if not item:
                raise ValueError()
            reason = reward_block(ch,member,item,self.rules,invite)
            require(not reason, reason)
            ledger.post(db,ch,uid,self.day(now),now,'redeem:'+subject,request_id,-item.price,item.change)
            return {'clip':item.clip, 'change':item.change}
        if action not in ('accept','skip','reflect'):
            raise PermissionError()
        require(invite and invite['id']==subject and invite['status']=='invited' and member['joined'],
                'This invitation is no longer available.')
        if action=='skip':
            status='skipped'
            db.execute('UPDATE play_members SET next_invite=? WHERE owner=? AND viewer=?',
                       (now+self.rules.cooldown_seconds,*key))
        else:
            require(ledger.energy(db,ch,self.rules)>=self.rules.cost, 'Not enough energy.')
            if action=='reflect':
                reason = reflect_block(ch,member,self.rules)
                require(not reason,reason)
                ledger.post(db,ch,uid,self.day(now),now,'reflect',subject,change=invite['target'])
                db.execute('UPDATE play_members SET reflected=1 WHERE owner=? AND viewer=?',key)
                status='reflected'
            else:
                status='active'
            db.execute('UPDATE play_channels SET energy_used=energy_used+? WHERE owner=?',
                       (self.rules.cost,self.owner))
        db.execute('UPDATE play_invites SET status=? WHERE id=?',(status,subject))
