"""RPC failures retain the server's reason without dumping the reply."""
import json
from pathlib import Path
import unittest
from unittest.mock import Mock
from world import World


class WorldTests(unittest.TestCase):
    def rpc_world(self, reply):
        world = World(Path('/synthetic/world'), Path('/synthetic/home'), {})
        world.ws = Mock()
        world.messages.add(dict(id='walk-1', **reply))
        return world

    def test_rpc_refusal_names_method_code_and_message(self):
        world = self.rpc_world(dict(error=dict(code='method_not_found', message='Unknown method: world.create'),
                                    private='synthetic-private-reply'))
        with self.assertRaises(AssertionError) as failure:
            world.rpc('world.create')
        self.assertEqual(str(failure.exception),
                         'world.create refused the request (method_not_found): Unknown method: world.create')
        self.assertNotIn('synthetic-private-reply', str(failure.exception))

    def test_rpc_refusal_without_optional_code_retains_message(self):
        world = self.rpc_world(dict(error=dict(message='Runtime connection changed')))
        with self.assertRaisesRegex(AssertionError, r'world.create refused the request \(no code\): Runtime connection changed'):
            world.rpc('world.create')

    def test_rpc_success_preserves_result_and_immutable_route(self):
        world = self.rpc_world(dict(result=dict(workspace_id='room')))
        self.assertEqual(world.rpc('workspace.create', dict(label='Walk'),
                                   dict(connection_id='tui', generation=3)), dict(workspace_id='room'))
        self.assertEqual(json.loads(world.ws.send.call_args.args[0]),
                         dict(id='walk-1', method='workspace.create', params=dict(label='Walk'),
                              connection_id='tui', connection_generation=3))


if __name__ == '__main__':
    unittest.main()
