"""Check local control actions with intercepted requests and a disposable cloud channel."""
from pathlib import Path
from urllib.parse import urlsplit
import re

from playwright.sync_api import expect


def check_live_control(context, origin):
    errors = []
    cloud = context.new_page()
    cloud.on('pageerror', lambda error: errors.append(str(error)))
    cloud.goto(origin + '/', wait_until='domcontentloaded')
    target = cloud.locator('button#setTarget')
    target.click()
    field = cloud.locator('#setTargetInput')
    field.fill('13')
    field.press('Escape')
    expect(target).to_be_focused()
    target.click()
    field.fill('14')
    field.press('Enter')
    expect(target).to_have_text('14')
    # Hotkeys deliberately ignore keystrokes while the editor button has focus.
    cloud.keyboard.press('f')
    expect(cloud.locator('#focusMode')).to_have_attribute('aria-pressed', 'false')
    cloud.locator('#liveTitle').click()
    cloud.keyboard.press('f')
    expect(cloud.locator('#focusMode')).to_have_attribute('aria-pressed', 'true')
    cloud.keyboard.press('Escape')
    expect(cloud.locator('#focusMode')).to_have_attribute('aria-pressed', 'false')
    expect(target).to_have_text('14')
    cloud.close()

    local = context.new_page()
    local.on('pageerror', lambda error: errors.append(str(error)))
    actions = []
    queue = {'active': True, 'items': [
        {'id': 42, 'done': 1, 'target': 10, 'can_undo_rep': True},
        {'id': 43, 'viewer': 'Next', 'title': 'Queued set', 'target': 8},
    ]}

    def serve(route):
        path = urlsplit(route.request.url).path
        if path == '/control/react':
            route.fulfill(content_type='text/html', body=(
                '<div id="react-root" data-surface="dev-console"></div>'
                '<script type="module" src="/app.js"></script>'))
        elif path == '/app.js' or re.fullmatch(r'/chunks/[\w-]+\.js', path):
            route.fulfill(path=Path('frontend/dist') / path.lstrip('/'), content_type='text/javascript')
        elif path == '/api/queue':
            if route.request.method == 'POST':
                actions.append(route.request.post_data_json)
            route.fulfill(json=queue)
        elif path.startswith('/api/'):
            route.fulfill(json={})
        else:
            route.abort()

    local.route('**/*', lambda route: serve(route) if route.request.url.startswith(origin + '/') else route.abort())
    local.goto(origin + '/control/react', wait_until='domcontentloaded')
    expect(local.locator('#queueItems')).to_contain_text('Next')
    for key in ['ArrowRight', 'ArrowLeft', 'Space']:
        with local.expect_response(lambda res: res.request.method == 'POST'):
            local.keyboard.press(key)
        expect(local.locator('#repPlus')).to_be_enabled()
    size = local.locator('.queue-sidebar input')
    size.fill('12')
    with local.expect_response(lambda res: res.request.method == 'POST'):
        size.press('Enter')
    expect(size).to_be_enabled()
    assert actions == [
        {'action': 'rep', 'item_id': 42, 'delta': 1},
        {'action': 'rep', 'item_id': 42, 'delta': -1},
        {'action': 'pause'},
        {'action': 'add', 'target': 12},
    ], actions
    local.close()
    assert not errors, errors
    print('Cloud target and focus, local shortcuts and queued set passed')
