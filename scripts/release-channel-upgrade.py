"""Disposable native channel acceptance. Uses the exact candidate archives/formula."""
import functools
import http.cookiejar
import http.server
import json
import hashlib
import os
from pathlib import Path
import platform
import socket
import shutil
import sys
import tempfile
import threading
import urllib.request
from urllib.parse import unquote
import time

sys.path.insert(0, str(Path(__file__).parent / 'release-walk'))
from processes import run
from world import PASSWORD
from service import service_guard, launchd_exit_watch


def health(base, version):
    # The manager starts asynchronously. Retry readiness within a hard deadline;
    # require the served build identity, not the new on-disk binary's version.
    deadline = time.monotonic() + 60
    while time.monotonic() < deadline:
        try:
            jar = http.cookiejar.CookieJar()
            client = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
            login = urllib.request.Request(base + '/api/login', data=json.dumps({'password': PASSWORD}).encode(), headers={'Content-Type': 'application/json', 'Origin': base})
            with client.open(login, timeout=2) as response: assert response.status == 200
            with client.open(base + '/api/health', timeout=2) as response:
                if json.load(response).get('version') == version: return
        except (OSError, ValueError):
            pass
        threading.Event().wait(.2)
    raise AssertionError('running service did not answer on version ' + version)


def uninstall(world, env, linux):
    if linux:
        run([world, 'service', 'uninstall'], env)
    else:
        printed = run(['launchctl', 'print', f'gui/{os.getuid()}/dev.herdr-world'], env).stdout
        with launchd_exit_watch(printed) as stopped:
            run([world, 'service', 'uninstall'], env)
            stopped()


def prepare_state(root, config, port):
    # Each journey starts independently. Running a candidate first migrates its
    # database beyond the published baseline; that would test a downgrade.
    root.mkdir(mode=0o700)
    state = root / 'data'
    state.mkdir(mode=0o700)
    marker = state / 'release-upgrade-sentinel'
    marker.write_text('preserve user data')
    settings = state / 'settings.json'
    settings.write_text(json.dumps(dict(version=1, title_suffix='Channel upgrade fixture', repositories={}, workspace_auto_sync={}, custom={'channelUpgrade': True})))
    settings.chmod(0o600)
    config.write_text(f'HOST=127.0.0.1\nPORT={port}\nOPEN_BROWSER=0\nHERDR_WORLD_PASSWORD={PASSWORD}\nHERDR_WORLD_DATA_DIR={state}\nHERDR_WORLD_SKIP_HERDR=1\nHERDR_SOCKET_PATH={root / "absent-control.sock"}\nHERDR_CLIENT_SOCKET_PATH={root / "absent-render.sock"}\n')
    config.chmod(0o600)
    return marker, settings


def npm_packages(source, root, version, target, env):
    # Use production staging/packing; this runner only needs its native archive.
    run(['bun', source / 'scripts/stage-npm-release.ts', version, source / 'dist', target], env)
    packs = root / 'npm-packs'
    packs.mkdir()
    for name in (target, 'launcher'):
        run(['npm', 'pack', source / 'dist/npm' / name, '--pack-destination', packs, '--silent'], env)
    return [packs / f'ivoryheart-herdr-world-{target}-{version}.tgz',
            packs / f'ivoryheart-herdr-world-{version}.tgz']


def enabled(world, definition, env, linux):
    assert definition.is_file(), 'automatic setup did not register a user service'
    if linux:
        run(['systemctl', '--user', 'is-enabled', 'herdr-world.service'], env)
    else:
        assert '<key>RunAtLoad</key>' in definition.read_text(), 'LaunchAgent does not start at login'
    run([world, 'service', 'status'], env)


def channel_handler(registry, *args, **kwargs):
    class Handler(http.server.SimpleHTTPRequestHandler):
        def do_GET(self):
            entry = registry.get(unquote(self.path).split('?', 1)[0])
            if entry is None:
                return super().do_GET()
            self.send_response(200)
            self.send_header('Content-Type', 'application/json' if isinstance(entry, bytes) else 'application/octet-stream')
            self.send_header('Content-Length', str(len(entry) if isinstance(entry, bytes) else entry.stat().st_size))
            self.end_headers()
            if isinstance(entry, bytes):
                self.wfile.write(entry)
            else:
                with entry.open('rb') as package:
                    shutil.copyfileobj(package, self.wfile)
    return Handler(*args, **kwargs)


def source_baseline(tag, target, env):
    directory = Path.cwd() / '.agents/ci-baselines' / tag / target
    run(['bun', Path(__file__).parent / 'ci-source-package.ts', tag, target, directory], env, timeout=1200)
    return directory


def homebrew_upgrade(version, baseline, root, config, port, env, linux, tap):
    base = f'http://127.0.0.1:{port}'
    home = Path.home()
    definition = (home / '.config/systemd/user/herdr-world.service' if linux
                  else home / 'Library/LaunchAgents/dev.herdr-world.plist')
    marker, settings = prepare_state(root / 'homebrew', config, port)
    # The release's own formula plus the previous release's formula,
    # on the same tap, exercises brew upgrade (not reinstall).
    package = 'herdr-world-rc' if '-rc.' in version else 'herdr-world'
    run(['brew', 'uninstall', '--force', f'{tap}/{package}'], env)
    tap_root = Path(run(['brew', '--repository', tap], env).stdout.strip())
    formula = tap_root / 'Formula' / (package + '.rb')
    candidate = formula.read_text()
    target = ('linux' if linux else 'darwin') + '-' + ('arm64' if platform.machine() in ('arm64', 'aarch64') else 'x64')
    baseline_dir = source_baseline(baseline, target, env)
    old = (baseline_dir / 'formula.rb').read_text()
    if package == 'herdr-world-rc':
        old = old.replace('class HerdrWorld <', 'class HerdrWorldRc <').replace('conflicts_with "herdr-world-rc"', 'conflicts_with "herdr-world"')
    world = Path(run(['brew', '--prefix'], env).stdout.strip()) / 'opt' / package / 'bin/herdr-world'
    completed = False
    try:
        formula.write_text(old)
        run(['brew', 'install', '--formula', f'{tap}/{package}'], env, timeout=600)
        # Previous binary writes the old version-pinned definition. This
        # explicitly proves migration of the 0.3.7 escape as well as opt.
        run([world, 'service', 'install'], env)
        health(base, baseline.removeprefix('v'))
        formula.write_text(candidate)
        run(['brew', 'upgrade', '--formula', f'{tap}/{package}'], env, timeout=600)
        health(base, version)
        assert '/Cellar/' not in definition.read_text(), 'service pins a versioned Homebrew keg'
        run(['brew', 'cleanup', f'{tap}/{package}'], env, timeout=180)
        # Restart after the old keg is gone, proving the persisted path.
        run([world, 'service', 'restart'], env)
        health(base, version)
        assert marker.read_text() == 'preserve user data' and json.loads(settings.read_text())['custom']['channelUpgrade'], 'Homebrew upgrade lost data'
        completed = True
    finally:
        try:
            if completed:
                uninstall(world, env, linux)
            else:
                run([world, 'service', 'uninstall'], env, check=False)
        finally:
            formula.write_text(candidate)


def main(version, baseline):
    assert '--disposable-host' in sys.argv, 'requires a disposable native runner'
    home = Path.home()
    service_guard(home, True)
    linux = platform.system() == 'Linux'
    config = home / '.config/herdr-world/herdr-world.env'
    definition = (home / '.config/systemd/user/herdr-world.service' if linux
                  else home / 'Library/LaunchAgents/dev.herdr-world.plist')
    target = ('linux' if linux else 'darwin') + '-' + ('arm64' if platform.machine() in ('arm64', 'aarch64') else 'x64')
    source = Path.cwd()
    env = {key: value for key, value in os.environ.items() if not key.startswith(('HERDR_', 'HC_'))}
    env.update(HERDR_WORLD_SKIP_HERDR='1', HERDR_WORLD_SKIP_INTEGRATIONS='1', OPEN_BROWSER='0', HOMEBREW_NO_AUTO_UPDATE='1', HOMEBREW_NO_INSTALL_CLEANUP='1')
    config.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='channel-upgrade-') as temporary:
        root = Path(temporary)
        with socket.socket() as listener:
            listener.bind(('127.0.0.1', 0))
            port = listener.getsockname()[1]
        assert port not in (8787, 8788)
        base = f'http://127.0.0.1:{port}'
        prepare_state(root / 'fresh', config, port)
        # Serve candidate bytes to the production installer. Only transport changes.
        registry = {}
        server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(channel_handler, registry, directory=str(source / 'dist')))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        installed = None
        try:
            install_dir = root / 'bin'
            world = install_dir / 'herdr-world'
            installer_env = {**env, 'HERDR_WORLD_INSTALL_DIR': str(install_dir), 'HERDR_WORLD_VERSION': version,
                             'HERDR_WORLD_RELEASE_BASE_URL': f'http://127.0.0.1:{server.server_port}'}
            run(['sh', source / 'scripts/install-herdr-world.sh'], installer_env, timeout=300)
            installed = world
            health(base, version)
            enabled(world, definition, env, linux)
            uninstall(world, env, linux)
            world.unlink()
            marker, settings = prepare_state(root / 'installer', config, port)
            baseline_dir = source_baseline(baseline, target, env)
            for file in baseline_dir.glob('*.tar.xz*'):
                registry['/' + file.name] = file
            installer_env['HERDR_WORLD_VERSION'] = baseline.removeprefix('v')
            run(['sh', source / 'scripts/install-herdr-world.sh'], installer_env, timeout=300)
            run([world, 'service', 'install'], env)
            health(base, baseline.removeprefix('v'))
            installer_env.update(HERDR_WORLD_VERSION=version, HERDR_WORLD_RELEASE_BASE_URL=f'http://127.0.0.1:{server.server_port}')
            run(['sh', source / 'scripts/install-herdr-world.sh'], installer_env, timeout=300)
            health(base, version)
            assert marker.read_text() == 'preserve user data' and json.loads(settings.read_text())['custom']['channelUpgrade'], 'installer upgrade lost data'
            uninstall(world, env, linux)
            # Fresh Homebrew uses the documented wrapper in the user's terminal;
            # bare brew upgrade below must work without that wrapper.
            marker, settings = prepare_state(root / 'brew-fresh', config, port)
            package = 'herdr-world-rc' if '-rc.' in version else 'herdr-world'
            tap = 'herdrworld/release-smoke'
            run(['brew', 'uninstall', '--force', f'{tap}/{package}'], env)
            run(['brew', 'install', '--formula', f'{tap}/{package}'], env, timeout=600)
            world = Path(run(['brew', '--prefix'], env).stdout.strip()) / 'opt' / package / 'bin/herdr-world'
            installed = world
            run([world, 'service', 'install', '--automatic'], env)
            health(base, version)
            enabled(world, definition, env, linux)
            uninstall(world, env, linux)
            homebrew_upgrade(version, baseline, root, config, port, env, linux, tap)
            baseline_source = baseline_dir / 'source'
            baseline_packs = root / 'baseline-packs'
            baseline_packs.mkdir()
            old_packages = npm_packages(baseline_source, baseline_packs, baseline.removeprefix('v'), target, env)
            packages = npm_packages(source, root, version, target, env)
            # Only npm registry transport changes: install the untouched launcher
            # alone, so its payload stays nested exactly as on a published install.
            package_name = '@ivoryheart/herdr-world-' + target
            versions = {}
            for package_source, package_version, native_pack in [(baseline_source, baseline.removeprefix('v'), old_packages[0]), (source, version, packages[0])]:
                native_manifest = json.loads((package_source / 'dist/npm' / target / 'package.json').read_text())
                native_manifest['dist'] = dict(tarball=f'http://127.0.0.1:{server.server_port}/npm-{package_version}.tgz',
                                               shasum=hashlib.sha1(native_pack.read_bytes()).hexdigest())
                versions[package_version] = native_manifest
                registry['/npm-' + package_version + '.tgz'] = native_pack
            registry['/' + package_name] = json.dumps({'name': package_name, 'dist-tags': {'latest': version}, 'versions': versions}).encode()
            for fresh in (True, False):
                name = 'npm-fresh' if fresh else 'npm-upgrade'
                marker, settings = prepare_state(root / name, config, port)
                prefix = root / (name + '-prefix')
                world = prefix / 'bin/herdr-world'
                npm = ['npm', 'install', '--global', '--prefix', prefix, '--foreground-scripts', '--no-audit', '--no-fund']
                if not fresh:
                    run([*npm, '--registry', f'http://127.0.0.1:{server.server_port}', old_packages[1]], env, timeout=300)
                    installed = world
                    run([world, 'service', 'install'], env)
                    health(base, baseline.removeprefix('v'))
                run([*npm, '--registry', f'http://127.0.0.1:{server.server_port}', packages[1]], env, timeout=300)
                installed = world
                # No manual start/restart after the candidate npm installation.
                health(base, version)
                enabled(world, definition, env, linux)
                assert marker.read_text() == 'preserve user data' and json.loads(settings.read_text())['custom']['channelUpgrade'], 'npm upgrade lost data'
                # The persisted definition must also restart onto the candidate.
                run([world, 'service', 'restart'], env)
                health(base, version)
                uninstall(world, env, linux)
            print('PASS fresh standalone/Homebrew/npm and running channel upgrades: installed served version, preserved data, enabled service')
        finally:
            if installed:
                run([installed, 'service', 'uninstall'], env, check=False)
            config.unlink(missing_ok=True)
            server.shutdown()
            server.server_close()


if __name__ == '__main__':
    try:
        main(sys.argv[1], sys.argv[2])
    except Exception as error:
        print('FAIL channel upgrade: ' + str(error), file=sys.stderr)
        raise SystemExit(1)
