"""The documented trust decision and native acceptance, without a package manager."""
import importlib.util
import json
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location(
    'brew_install', Path(__file__).resolve().parents[1] / 'check-homebrew-install.py')
install = importlib.util.module_from_spec(spec)
spec.loader.exec_module(install)


class InstallTests(unittest.TestCase):
    def test_readme_trusts_both_formulas_before_install_without_trusting_tap(self):
        script = install.readme_install(Path('README.md'))
        trusted = set()
        for line in script.splitlines():
            args = line.split()
            if args[:3] == ['brew', 'trust', '--formula']:
                trusted.update(name.lower() for name in args[3:])
            else:
                self.assertEqual(args, ['brew', 'install', 'IvoryHeart/tap/herdr-world'])
                self.assertEqual(trusted, {'ivoryheart/tap/herdr-world', 'ivoryheart/tap/herdr-world-rc'})
        self.assertEqual(len(script.splitlines()), 2)
        deployment = Path('docs/DEPLOYMENT.md').read_text()
        self.assertIn(script, deployment, 'both published install recipes must agree')

    def test_acceptance_uses_readme_then_real_shared_upgrade_helper(self):
        commands = []
        trust = {'taps': [], 'formulae': [], 'casks': [], 'commands': []}
        def run(argv, env=None, **kwargs):
            commands.append([str(arg) for arg in argv])
            self.assertNotIn('HOMEBREW_NO_REQUIRE_TAP_TRUST', env)
            if argv[:2] == ['bash', '-euc']:
                self.assertEqual(argv[2], install.readme_install(Path('README.md')))
                trust['formulae'] = ['ivoryheart/tap/herdr-world', 'ivoryheart/tap/herdr-world-rc']
            output = ''
            if argv[:2] == ['brew', 'trust']:
                output = json.dumps(trust)
            elif argv == ['brew', '--prefix']:
                output = '/synthetic/brew'
            elif argv[-1] == '--version' and argv[0] != 'brew':
                output = 'herdr-world 0.4.0\n'
            return SimpleNamespace(stdout=output, returncode=0)
        with tempfile.TemporaryDirectory() as directory, \
                patch.dict(install.os.environ, {'HOMEBREW_NO_REQUIRE_TAP_TRUST': '1'}), \
                patch.object(install.channel, 'run', side_effect=run), \
                patch.object(install.channel, 'service_guard'), \
                patch.object(install.channel, 'homebrew_upgrade') as upgrade, \
                patch.object(install, 'prepare_tap'), \
                patch.object(install.Path, 'home', return_value=Path(directory)):
            install.main(True)
        self.assertEqual(upgrade.call_count, 1)
        args = upgrade.call_args.args
        self.assertEqual(args[:2], ('0.4.0', 'v0.3.7'))
        self.assertEqual(args[-1], 'IvoryHeart/tap')
        self.assertIn(['brew', 'test', 'IvoryHeart/tap/herdr-world'], commands)

    def test_local_tap_uses_source_bytes_and_retains_both_conflicting_formulas(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / 'Formula').mkdir()
            (root / 'formula.rb').write_text('class HerdrWorld < Formula\nconflicts_with "herdr-world-rc"\nurl "file:///synthetic/archive"\n')
            with patch.object(install.channel, 'source_baseline', return_value=root) as source, \
                    patch.object(install.channel, 'run', return_value=SimpleNamespace(stdout=str(root))) as run:
                install.prepare_tap({})
            self.assertEqual(source.call_count, 1)
            self.assertEqual(run.call_args_list[0].args[0], ['brew', 'tap-new', '--no-git', 'ivoryheart/tap'])
            self.assertIn('class HerdrWorld <', (root / 'Formula/herdr-world.rb').read_text())
            self.assertIn('class HerdrWorldRc <', (root / 'Formula/herdr-world-rc.rb').read_text())
            self.assertIn('conflicts_with "herdr-world"', (root / 'Formula/herdr-world-rc.rb').read_text())

    def test_existing_tap_trust_is_refused_and_live_hosts_are_guarded(self):
        with self.assertRaisesRegex(AssertionError, 'disposable'):
            install.main(False)
        with patch.object(install.channel, 'run', return_value=SimpleNamespace(stdout=json.dumps({
                'taps': ['ivoryheart/tap'], 'formulae': [], 'casks': [], 'commands': []}))):
            with self.assertRaisesRegex(AssertionError, 'already trusted'):
                install.require_fresh_trust({})


if __name__ == '__main__':
    unittest.main()
