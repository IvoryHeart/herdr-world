"""Published README install and running baseline upgrade; disposable native CI only."""
import importlib.util
import json
import os
from pathlib import Path
import platform
import re
import socket
import sys
import tempfile

spec = importlib.util.spec_from_file_location(
    'channel_upgrade', Path(__file__).with_name('release-channel-upgrade.py'))
channel = importlib.util.module_from_spec(spec)
spec.loader.exec_module(channel)

TAP = 'ivoryheart/tap'
FORMULAS = [TAP + '/herdr-world', TAP + '/herdr-world-rc']


def readme_install(path):
    text = path.read_text()
    match = re.search(r'<!-- homebrew-install -->\s*```bash\n(.*?)\n\s*```', text, re.S)
    assert match, 'README Homebrew install block missing'
    return '\n'.join(line.strip() for line in match[1].splitlines())


def require_fresh_trust(env):
    trust = json.loads(channel.run(['brew', 'trust', '--json=v1'], env).stdout)
    assert TAP not in trust['taps'] and not set(FORMULAS) & set(trust['formulae']), 'tap or formulas already trusted; requires fresh runner'


def main(disposable):
    assert disposable, 'requires --disposable-host on a fresh native runner'
    home = Path.home()
    channel.service_guard(home, True)
    env = {key: value for key, value in os.environ.items()
           if not key.startswith(('HERDR_', 'HC_'))}
    # Do not inherit an opt-out that would make trust acceptance meaningless.
    env.pop('HOMEBREW_NO_REQUIRE_TAP_TRUST', None)
    env.update(HERDR_WORLD_SKIP_HERDR='1', HERDR_WORLD_SKIP_INTEGRATIONS='1',
               OPEN_BROWSER='0', HOMEBREW_NO_AUTO_UPDATE='1', HOMEBREW_NO_INSTALL_CLEANUP='1')
    channel.run(['brew', 'update'], env, timeout=600)
    print(channel.run(['brew', '--version'], env).stdout.strip())
    require_fresh_trust(env)
    installed = channel.run(['brew', 'list', '--formula'], env).stdout.splitlines()
    assert not {'herdr-world', 'herdr-world-rc'} & set(installed), 'requires no installed World formula'
    channel.run(['bash', '-euc', readme_install(Path('README.md'))], env, timeout=600)
    trust = json.loads(channel.run(['brew', 'trust', '--json=v1'], env).stdout)
    assert TAP not in trust['taps'] and set(FORMULAS) <= set(trust['formulae']), 'README must trust only the required formulas, not the whole tap'
    prefix = channel.run(['brew', '--prefix'], env).stdout.strip()
    world = Path(prefix) / 'opt/herdr-world/bin/herdr-world'
    identity = channel.run([world, '--version'], env).stdout.strip()
    match = re.fullmatch(r'herdr-world (\d+\.\d+\.\d+)', identity)
    assert match, 'published stable version missing'
    version = match[1]
    channel.run(['brew', 'test', 'IvoryHeart/tap/herdr-world'], env)
    print(f'PASS fresh README install: {identity}; individual stable/RC trust only')
    linux = platform.system() == 'Linux'
    config = home / '.config/herdr-world/herdr-world.env'
    config.parent.mkdir(parents=True, exist_ok=True)
    try:
        with tempfile.TemporaryDirectory(prefix='brew-published-') as temporary:
            with socket.socket() as listener:
                listener.bind(('127.0.0.1', 0))
                port = listener.getsockname()[1]
            assert port not in (8787, 8788)
            channel.homebrew_upgrade(version, 'v0.3.7', Path(temporary), config, port, env, linux, 'IvoryHeart/tap')
        print(f'PASS published 0.3.7 → {version}: served version, saved data, cleanup and service restart')
    finally:
        config.unlink(missing_ok=True)
        channel.run(['brew', 'uninstall', '--force', 'IvoryHeart/tap/herdr-world'], env, check=False)


if __name__ == '__main__':
    main('--disposable-host' in sys.argv)
