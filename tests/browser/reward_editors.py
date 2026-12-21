"""Contract test for the two settings renderers against the same isolated server."""
from unittest.mock import patch

from squat_capture.cloud import server


def check_reward_editors(context, origin, db):
    before = db.profile('11')['owed']
    login = db.login({'user_id':'11', 'login':'preview_cat'},
                     {'access_token':'LOCAL-ONLY', 'scopes':['channel:read:redemptions']})
    context.add_cookies([dict(name='sc_session', value=login, url=origin)])
    baseline = dict(db.rules('11'), trigger_mode='both', gift_reps=3, gift_unit=1, gift_enabled=True,
                    bits_unit=500, bits_reps=10, bits_enabled=True, bits_bundle_enabled=True,
                    bits_bundle_unit=1000, bits_bundle_reps=30,
                    bonuses=[dict(kind='gift', unit=5, reps=2, enabled=True)])
    payloads = []
    for built in (True, False):
        db.save_rules('11', baseline)
        entry = server.REACT_ENTRY if built else server.REACT_ENTRY.with_name('missing-build.js')
        with patch.object(server, 'REACT_ENTRY', entry):
            page = context.new_page()
            errors, reads, saves = [], [], []
            page.on('pageerror', lambda error: errors.append(str(error)))

            def read(route):
                reads.append(route.request.method)
                if len(reads) == 1:
                    route.abort()
                else:
                    route.continue_()

            def save(route):
                saves.append(route.request.post_data_json)
                if len(saves) == 1:
                    route.abort()
                else:
                    route.continue_()

            page.route(origin + '/api/rewards', read)
            page.route(origin + '/api/rules', save)
            page.goto(origin + '/dashboard/settings/rewards', wait_until='domcontentloaded')
            assert page.evaluate("document.body.hasAttribute('data-legacy-rewards')") != built
            page.wait_for_function("() => document.querySelector('#giftReps')?.value === '3'")
            assert page.title() == 'Exerfries · Reward rules'
            assert page.locator('.tip-name .tip-connect').first.inner_text() == 'Connecting…'
            page.locator('#manageLinks').click()
            page.wait_for_function("() => document.querySelector('#rewardPicker')?.options.length > 1")
            assert reads == ['GET', 'GET'], reads
            page.locator('#giftReps').fill('4')
            page.locator('#previewKind').select_option('gift')
            page.locator('#previewQuantity').fill('5')
            assert page.locator('#previewTotal').inner_text() == '+22 squats'
            page.locator('#saveRules').click()
            page.locator('#rulesMessage').get_by_text('confirm the save', exact=False).wait_for()
            assert db.rules('11')['gift_reps'] == 3 and len(saves) == 1
            assert page.locator('#giftReps').input_value() == '4'
            with page.expect_response('**/api/me') as refresh, page.expect_response('**/api/rules') as result:
                page.locator('#saveRules').click()
            assert result.value.ok, result.value.status
            refresh.value.finished()
            assert len(saves) == 2 and saves[0] == saves[1]
            assert db.rules('11')['gift_reps'] == 4
            assert db.rules('11')['bonuses'] == [dict(kind='bits', unit=1000, reps=10, enabled=True),
                                                  *baseline['bonuses']]
            assert not errors, errors
            payloads.append(saves[0])
            page.close()
    assert payloads[0] == payloads[1], [k for k in payloads[0].keys() | payloads[1].keys()
                                       if payloads[0].get(k) != payloads[1].get(k)]
    assert db.profile('11')['owed'] == before
    print('Built and unbuilt rewards agree on previews, retry, failed saves and payloads')
