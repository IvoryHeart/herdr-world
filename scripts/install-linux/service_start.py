"""Explicit-start recovery against real systemd in the disposable Linux fixture."""
import hashlib
import json
from pathlib import Path
import queue
import re
import shutil
import socket
import subprocess
import threading
import urllib.request

UNIT = 'herdr-world.service'


def wait_start(action, run, boot=False):
    # Save the journal cursor before changing the service. Reading after this
    # cursor cannot lose a fast startup and needs no readiness polling.
    if boot:
        position = ['--boot']
    else:
        journal = run('journalctl', '--user', '-n', '1', '--show-cursor', '--no-pager')
        cursor = re.search(r'-- cursor: (.+)', journal)
        assert cursor, 'user journal did not provide a startup cursor'
        position = ['--after-cursor=' + cursor[1]]
    action()
    stream = subprocess.Popen(['journalctl', '--user', '-u', UNIT, *position,
                               '--follow', '--output=cat'], stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                              text=True)
    events = queue.Queue()

    def read():
        for line in stream.stdout:
            if 'listening url=' in line:
                events.put(line)
        events.put(None)
    threading.Thread(target=read, daemon=True).start()
    try:
        assert events.get(timeout=60), 'service exited without a listening event'
    finally:
        stream.terminate()
        stream.wait(timeout=10)
        stream.stdout.close()


def health(home, config, version):
    env_file = home / '.config/herdr-world/herdr-world.env'
    values = dict(line.split('=', 1) for line in env_file.read_text().splitlines() if '=' in line and not line.startswith('#'))
    token = (Path(values['HERDR_WORLD_DATA_DIR']) / 'auth-token').read_text().strip()
    base = 'http://' + values['HOST'] + ':' + values['PORT']
    request = urllib.request.Request(base + '/api/login', data=json.dumps({'password': token}).encode(),
                                     headers={'Content-Type': 'application/json', 'Origin': base})
    with urllib.request.urlopen(request, timeout=15) as response:
        cookie = response.headers['Set-Cookie'].split(';')[0]
    with urllib.request.urlopen(urllib.request.Request(base + '/api/health', headers={'Cookie': cookie}), timeout=15) as response:
        result = json.load(response)
    assert result['version'] == version, result
    return hashlib.sha256(token.encode()).hexdigest()


def service_start(install, run, config, home, step, reboot=False):
    definition = home / '.config/systemd/user' / UNIT
    environment = home / '.config/herdr-world/herdr-world.env'
    previous = home / 'previous-world'
    if reboot:
        with step('explicit service start after container reboot'):
            boot = subprocess.run(['systemctl', '--user', 'is-system-running', '--wait'],
                                  text=True, capture_output=True, timeout=90)
            assert boot.stdout.strip() in ('running', 'degraded'), boot.stdout + boot.stderr
            run('systemctl', '--user', 'is-active', UNIT)
            wait_start(lambda: None, run, boot=True)
            assert health(home, config, config['version']) == (home / 'service-token-hash').read_text()
        with step('rollback executable starts from candidate definition'):
            before = definition.read_bytes()
            # Roll back only the executable, proving the new definition is
            # understood by the actual published previous release.
            run('systemctl', '--user', 'stop', UNIT)
            shutil.copy2(previous, home / '.local/bin/herdr-world')
            wait_start(lambda: run('systemctl', '--user', 'start', UNIT), run)
            assert definition.read_bytes() == before
            assert health(home, config, config['baseline']) == (home / 'service-token-hash').read_text()
        return
    with step('baseline installed with bare generated start'):
        with socket.socket() as listener:
            listener.bind(('127.0.0.1', 0))
            port = listener.getsockname()[1]
        environment.parent.mkdir(parents=True, exist_ok=True)
        environment.write_text(f'HOST=127.0.0.1\nPORT={port}\nHERDR_WORLD_PIN=654321\n'
                               f'HERDR_WORLD_DATA_DIR={home}/.local/share/herdr-world\n')
        wait_start(lambda: install(baseline=True), run)
        shutil.copy2(home / '.local/bin/herdr-world', previous)
        assert ' service run' not in definition.read_text(), 'baseline is no longer a bare-start release'
        bare_definition = definition.read_bytes()
        token_hash = health(home, config, config['baseline'])
        (home / 'service-token-hash').write_text(token_hash)
        settings = environment.read_bytes()
    with step('installer update migrates start and preserves address and sign-in'):
        wait_start(install, run)
        assert ' service run /dev/null' in definition.read_text()
        assert environment.read_bytes() == settings
        assert health(home, config, config['version']) == token_hash
        assert json.loads(run('herdr-world', 'service', 'status', '--json'))['startMode'] == 'service-run'
    with step('binary-only update repairs the generated start on supervisor restart'):
        # Reproduce the in-app updater's boundary: replace only the binary,
        # then exit the old main process. No installer/finalization may migrate it.
        executable = home / '.local/bin/herdr-world'
        candidate = home / 'candidate-world'
        shutil.copy2(executable, candidate)
        run('systemctl', '--user', 'stop', UNIT)
        shutil.copy2(previous, executable)
        definition.write_bytes(bare_definition)
        run('systemctl', '--user', 'daemon-reload')
        wait_start(lambda: run('systemctl', '--user', 'start', UNIT), run)
        assert health(home, config, config['baseline']) == token_hash
        candidate.replace(executable)
        wait_start(lambda: run('systemctl', '--user', 'kill', '--kill-who=main', '--signal=TERM', UNIT), run)
        assert health(home, config, config['version']) == token_hash
        assert environment.read_bytes() == settings
        assert json.loads(run('herdr-world', 'service', 'status', '--json'))['startMode'] == 'service-run'
        assert 'service run /dev/null' in run('systemctl', '--user', 'show', UNIT, '--property=ExecStart')
    with step('native restart uses explicit start'):
        wait_start(lambda: run('herdr-world', 'service', 'restart'), run)
        assert health(home, config, config['version']) == token_hash
    with step('edited marked definition survives update with actionable diagnostics'):
        edited = definition.read_text().replace(' service run /dev/null', '') + '\n# operator edit\n'
        definition.write_text(edited)
        install()
        assert definition.read_text() == edited
        status = json.loads(run('herdr-world', 'service', 'status', '--json'))
        assert status['startMode'] == 'bare' and 'ExecStart=' in status['migrationHint'], status
        doctor = subprocess.run(['herdr-world', 'doctor', '--json'], text=True, capture_output=True, timeout=90)
        diagnostic = next(check for check in json.loads(doctor.stdout)['checks'] if check['name'] == 'Service start')
        assert diagnostic['status'] == 'warn' and 'service run /dev/null' in diagnostic['hint'], diagnostic
        # Return to the exact original generated template for the reboot case.
        definition.write_text(edited.removesuffix('\n# operator edit\n'))
        wait_start(install, run)
