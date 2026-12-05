"""The frozen launch negative control uses only its historical protocol."""
import contextlib
import io
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import MagicMock, patch
from journeys import room
from main import negative_control


class HistoricalTests(unittest.TestCase):
    def exercise_control(self, wait_error='agent never started', screen='WALK_CONTINUATION>', started=False):
        fixture = MagicMock(tools=Path('/synthetic/tools'), env={'HC_SESSION': 'walk-isolated'})
        fixture.telemetry.items = []
        fixture.__enter__.return_value = fixture
        world = MagicMock(home=Path('/synthetic/home'))
        world.__enter__.return_value = world
        fixture.world.return_value = world
        connection = dict(connection_id='tui', generation=3)
        world.ready.return_value = connection

        def rpc(method, params=None, route=None):
            self.assertEqual(route, connection, 'historical writes must retain their own generation')
            if method == 'workspace.create':
                self.assertEqual(params['cwd'], str(world.home))
                return dict(workspace=dict(workspace_id='room'))
            self.assertEqual(method, 'launcher.start')
            self.assertEqual(params['workspace_id'], 'room')
            self.assertEqual(params['kind'], 'claude')
            return dict(pane_id='pane')

        world.rpc.side_effect = rpc
        if not started:
            fixture.telemetry.wait.side_effect = AssertionError(wait_error)
        with patch('main.run', return_value=SimpleNamespace(stdout=screen)), \
                patch('main.digest', return_value='a' * 64), contextlib.redirect_stdout(io.StringIO()):
            result = negative_control(Path('/synthetic/old-world'), fixture)
        self.assertEqual(result['reason'], 'agent never started')
        fixture.telemetry.wait.assert_called_once()
        self.assertEqual(fixture.telemetry.wait.call_args.kwargs['timeout'], 15)
        return world

    def test_old_release_reaches_original_launch_failure_using_its_own_routes(self):
        world = self.exercise_control()
        self.assertEqual([call.args[0] for call in world.rpc.call_args_list], ['workspace.create', 'launcher.start'])

    def test_unrelated_failure_or_missing_shell_continuation_never_counts_as_proof(self):
        for kwargs, reason in ((dict(wait_error='runtime disconnected'), 'failed before the agent-start boundary'),
                               (dict(screen='ordinary shell'), 'did not reproduce shell command truncation'),
                               (dict(started=True), 'unexpectedly started the agent')):
            with self.subTest(kwargs=kwargs), self.assertRaisesRegex(AssertionError, reason):
                self.exercise_control(**kwargs)

    def test_candidate_rooms_still_require_world_create_on_both_runtimes(self):
        for runtime in ('herdr', 'herdr-core'):
            world = MagicMock(home=Path('/synthetic/home'))
            world.rpc.return_value = dict(created=dict(workspace_id='room'))
            connection = dict(connection_id=runtime, generation=4)
            self.assertEqual(room(world, connection, runtime), 'room')
            call = world.rpc.call_args
            self.assertEqual(call.args[0], 'world.create')
            self.assertEqual(call.args[1]['connection_id'], runtime)
            self.assertEqual(call.args[1]['connection_generation'], 4)


if __name__ == '__main__':
    unittest.main()
