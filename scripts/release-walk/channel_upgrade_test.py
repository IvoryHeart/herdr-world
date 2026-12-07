"""Exercise channel ordering without starting a service or package manager."""
import contextlib
import importlib.util
import io
import json
from pathlib import Path
import sqlite3
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

spec = importlib.util.spec_from_file_location(
    'channel_upgrade', Path(__file__).resolve().parents[1] / 'release-channel-upgrade.py')
channel = importlib.util.module_from_spec(spec)
spec.loader.exec_module(channel)


class ChannelUpgradeTests(unittest.TestCase):
    def test_each_upgrade_starts_with_baseline_data_and_checks_the_served_candidate(self):
        for system in ('Linux', 'Darwin'):
            for version in ('0.4.0', '0.3.9-rc.1'):
                with self.subTest(system=system, version=version), tempfile.TemporaryDirectory() as directory:
                    self.exercise_channels(Path(directory), system, version)

    def exercise_channels(self, root, system, version):
        baseline = '0.3.7'
        package = 'herdr-world-rc' if '-rc.' in version else 'herdr-world'
        home, tap, prefix = root / 'home', root / 'tap', root / 'brew'
        formula = tap / 'Formula' / (package + '.rb')
        formula.parent.mkdir(parents=True)
        formula.write_text(f'class HerdrWorldRc < Formula\nversion "{version}"\n')
        brew_world = prefix / 'opt' / package / 'bin/herdr-world'
        brew_world.parent.mkdir(parents=True)
        config = home / '.config/herdr-world/herdr-world.env'
        definition = (home / '.config/systemd/user/herdr-world.service' if system == 'Linux'
                      else home / 'Library/LaunchAgents/dev.herdr-world.plist')
        observations, commands = [], []
        running = None

        def run(argv, env=None, **kwargs):
            nonlocal running
            args = [str(arg) for arg in argv]
            commands.append(args)
            output = ''
            if args[0] == 'sh':
                binary = Path(env['HERDR_WORLD_INSTALL_DIR']) / 'herdr-world'
                binary.parent.mkdir(parents=True, exist_ok=True)
                binary.write_text(env['HERDR_WORLD_VERSION'])
                if running is not None:
                    running = env['HERDR_WORLD_VERSION']
            elif args[:2] == ['brew', '--repository']:
                output = str(tap)
            elif args == ['brew', '--prefix']:
                output = str(prefix)
            elif args[:2] == ['brew', 'install']:
                brew_world.write_text(baseline)
            elif args[:2] == ['brew', 'upgrade']:
                self.assertIn(f'version "{version}"', formula.read_text())
                brew_world.write_text(version)
                running = version
            elif args[0] == 'git' and 'log' in args:
                output = 'synthetic-commit\n'
            elif args[0] == 'git' and 'show' in args:
                output = f'class HerdrWorld < Formula\nversion "{baseline}"\n'
            elif args[1:] in (['service', 'install'], ['service', 'restart']):
                running = Path(args[0]).read_text()
                definition.parent.mkdir(parents=True, exist_ok=True)
                definition.write_text('ExecStart=' + args[0])
            elif args[1:] == ['service', 'uninstall']:
                running = None
            return SimpleNamespace(stdout=output, returncode=0)

        def health(base, expected):
            self.assertEqual(running, expected, 'must check served, not on-disk, version')
            values = dict(line.split('=', 1) for line in config.read_text().splitlines())
            state = Path(values['HERDR_WORLD_DATA_DIR'])
            # The published baseline refuses a candidate's newer SQLite schema.
            # Simulate that boundary while executing the real fixture ordering.
            supported = 16 if expected == baseline else 19
            with sqlite3.connect(state / 'world.sqlite') as db:
                previous = db.execute('PRAGMA user_version').fetchone()[0]
                self.assertLessEqual(previous, supported, 'fixture downgraded candidate data')
                db.execute(f'PRAGMA user_version={supported}')
            self.assertEqual((state / 'release-upgrade-sentinel').read_text(), 'preserve user data')
            self.assertTrue(json.loads((state / 'settings.json').read_text())['custom']['channelUpgrade'])
            observations.append((expected, state))

        with patch.object(channel.Path, 'home', return_value=home), \
                patch.object(channel.platform, 'system', return_value=system), \
                patch.object(channel, 'service_guard'), patch.object(channel, 'run', side_effect=run), \
                patch.object(channel, 'health', side_effect=health), \
                patch.object(channel.http.server, 'ThreadingHTTPServer', return_value=Mock(server_port=1234)), \
                patch.object(channel.threading, 'Thread'), \
                patch.object(channel, 'launchd_exit_watch', side_effect=lambda _: contextlib.nullcontext(lambda: None)), \
                patch.object(sys, 'argv', ['channel', '--disposable-host']), \
                contextlib.redirect_stdout(io.StringIO()):
            channel.main(version, 'v' + baseline)
        self.assertEqual([item[0] for item in observations],
                         [version, baseline, version, baseline, version, version])
        fresh, installer, brew = [observations[i][1] for i in (0, 1, 3)]
        self.assertEqual(len({fresh, installer, brew}), 3)
        self.assertEqual([item[1] for item in observations],
                         [fresh, installer, installer, brew, brew, brew])
        self.assertTrue(any(args[:2] == ['brew', 'upgrade'] for args in commands))
        self.assertTrue(any(args[:2] == ['brew', 'cleanup'] for args in commands))
        self.assertIn(f'version "{version}"', formula.read_text(), 'restore the candidate formula after the upgrade')
        self.assertIsNone(running, 'the shared upgrade helper must stop its service')


if __name__ == '__main__':
    unittest.main()
