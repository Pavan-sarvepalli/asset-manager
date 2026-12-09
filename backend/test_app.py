import os
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from werkzeug.serving import make_server

from history_service import create_app
from unittest.mock import patch

with patch.dict(os.environ, {
    'DATABASE_URL': 'sqlite:///:memory:',
    'SECRET_KEY': 'test-only-session-key',
    'SESSION_COOKIE_SECURE': 'false',
}):
    from app import AssetHistory, HistoryOutbox, User, app, db


class AssetWorkflowTest(unittest.TestCase):
    def setUp(self):
        with app.app_context():
            db.create_all()
            staff = User(username='smoke-staff', role='staff')
            staff.set_password('test-only-password')
            db.session.add(staff)
            db.session.commit()
        self.client = app.test_client()

    def tearDown(self):
        with app.app_context():
            db.session.remove()
            db.drop_all()

    def test_authenticated_assignment_history(self):
        self.assertEqual(self.client.get('/healthz').status_code, 200)
        self.assertEqual(self.client.get('/readyz').status_code, 200)
        self.assertEqual(self.client.get('/api/assets').status_code, 401)
        login = self.client.post('/api/login', json={
            'username': 'smoke-staff', 'password': 'test-only-password',
        })
        self.assertEqual(login.status_code, 200)
        self.assertEqual(self.client.get('/api/users').status_code, 403)
        asset = self.client.post('/api/assets', json={'name': 'Smoke asset'})
        self.assertEqual(asset.status_code, 201)
        asset_url = f"/api/assets/{asset.json['id']}"
        assigned = self.client.post(f'{asset_url}/assign', json={'user_name': 'First user'})
        self.assertEqual(assigned.status_code, 200)
        edited = self.client.put(asset_url, json={'current_user': 'Second user'})
        self.assertEqual(edited.status_code, 200)
        history = self.client.get(f'{asset_url}/history')
        self.assertEqual([row['user_name'] for row in history.json], ['Second user', 'First user'])
        self.assertIsNone(history.json[0]['returned_date'])
        self.assertIsNotNone(history.json[1]['returned_date'])

    def test_history_service_delivery_retry_and_delete(self):
        self.client.post('/api/login', json={
            'username': 'smoke-staff', 'password': 'test-only-password',
        })
        asset = self.client.post('/api/assets', json={'name': 'Replay asset'})
        asset_id = asset.json['id']
        asset_url = f'/api/assets/{asset_id}'
        for assignee in ['First user', 'Second user']:
            self.assertEqual(self.client.post(
                f'{asset_url}/assign', json={'user_name': assignee},
            ).status_code, 200)

        legacy_id = self.client.post('/api/assets', json={'name': 'Legacy asset', 'current_user': 'Legacy assignee'}).json['id']
        with app.app_context():
            db.session.add(AssetHistory(asset_id=legacy_id, user_name='Legacy assignee'))
            db.session.commit()
        runner = app.test_cli_runner()
        for count in [1, 0]:
            result = runner.invoke(args=['backfill-history'])
            self.assertEqual(result.exit_code, 0, result.output)
            self.assertIn(f'Queued {count}', result.output)

        with TemporaryDirectory() as directory:
            history = create_app(Path(directory) / 'history.db', 'test-token')
            service = history.test_client()
            headers = {'Authorization': 'Bearer test-token'}
            projection_url = f'/internal/history/assets/{asset_id}'
            self.assertEqual(service.get(projection_url).status_code, 401)
            with app.app_context():
                first = HistoryOutbox.query.order_by(HistoryOutbox.id).first()
                old_event = {'event_id': first.id, 'asset_id': asset_id, 'history': first.history}
            with make_server('127.0.0.1', 0, history) as server:
                thread = Thread(target=server.serve_forever, daemon=True)
                thread.start()
                try:
                    with patch.dict(os.environ, {
                        'HISTORY_SERVICE_URL': f'http://127.0.0.1:{server.server_port}',
                        'HISTORY_SERVICE_TOKEN': 'wrong-token',
                    }):
                        result = app.test_cli_runner().invoke(args=['deliver-history'])
                        self.assertNotEqual(result.exit_code, 0)
                    with app.app_context():
                        self.assertEqual(HistoryOutbox.query.filter_by(delivered_at=None).count(), 3)

                    with patch.dict(os.environ, {
                        'HISTORY_SERVICE_URL': f'http://127.0.0.1:{server.server_port}',
                        'HISTORY_SERVICE_TOKEN': 'test-token',
                    }):
                        result = app.test_cli_runner().invoke(args=['deliver-history'])
                        self.assertEqual(result.exit_code, 0, result.output)
                        with app.app_context():
                            self.assertEqual(HistoryOutbox.query.filter_by(delivered_at=None).count(), 0)
                        result = runner.invoke(args=['compare-history'])
                        self.assertEqual(result.exit_code, 0, result.output)
                        self.assertIn('Compared 2 asset histories', result.output)
                        expected = self.client.get(f'{asset_url}/history').json
                        self.assertEqual(service.get(projection_url, headers=headers).json, expected)
                        for _ in range(2):
                            self.assertEqual(service.post(
                                '/internal/history/events', json=old_event, headers=headers,
                            ).status_code, 204)
                        self.assertEqual(service.get(projection_url, headers=headers).json, expected)

                        with patch.dict(os.environ, {'HISTORY_SERVICE_READS': 'true'}):
                            with patch('app.history_snapshot', side_effect=AssertionError('Unexpected fallback')):
                                self.assertEqual(self.client.get(f'{asset_url}/history').json, expected)
                            with patch.dict(os.environ, {'HISTORY_SERVICE_TOKEN': 'wrong-token'}):
                                self.assertEqual(self.client.get(f'{asset_url}/history').json, expected)
                            self.assertEqual(self.client.post(
                                f'{asset_url}/assign', json={'user_name': 'Pending assignee'},
                            ).status_code, 200)
                            current = self.client.get(f'{asset_url}/history').json
                            self.assertEqual(current[0]['user_name'], 'Pending assignee')
                            self.assertEqual(service.get(projection_url, headers=headers).json, expected)
                        with patch.dict(os.environ, {'HISTORY_SERVICE_READS': 'required'}):
                            self.assertEqual(self.client.get(f'{asset_url}/history').status_code, 503)
                            result = runner.invoke(args=['deliver-history'])
                            self.assertEqual(result.exit_code, 0, result.output)
                            self.assertEqual(self.client.get(f'{asset_url}/history').json, current)

                        self.assertEqual(self.client.delete(asset_url).status_code, 200)
                        result = app.test_cli_runner().invoke(args=['deliver-history'])
                        self.assertEqual(result.exit_code, 0, result.output)
                        self.assertEqual(service.get(projection_url, headers=headers).status_code, 404)
                        service.post('/internal/history/events', json=old_event, headers=headers)
                        self.assertEqual(service.get(projection_url, headers=headers).status_code, 404)

                        # Replace only the disposable projection with an empty database.
                        database_path = Path(directory) / 'history.db'
                        database_path.rename(Path(directory) / 'history-before-recovery.db')
                        create_app(database_path, 'test-token')
                        self.assertEqual(service.get(
                            f'/internal/history/assets/{legacy_id}', headers=headers,
                        ).status_code, 404)

                        for _ in range(2):
                            replay = runner.invoke(args=['replay-history'])
                            self.assertEqual(replay.exit_code, 0, replay.output)
                            self.assertIn('Replayed 2 latest history snapshots', replay.output)
                        result = runner.invoke(args=['compare-history'])
                        self.assertEqual(result.exit_code, 0, result.output)
                        self.assertEqual(service.get(projection_url, headers=headers).status_code, 404)
                        service.post('/internal/history/events', json=old_event, headers=headers)
                        self.assertEqual(service.get(projection_url, headers=headers).status_code, 404)

                        legacy_url = f'/api/assets/{legacy_id}'
                        with patch.dict(os.environ, {'HISTORY_OUTBOX_WRITES': 'true'}):
                            self.assertEqual(self.client.post(
                                f'{legacy_url}/assign', json={'user_name': 'New assignee'},
                            ).status_code, 200)
                            self.assertEqual(self.client.get(f'{legacy_url}/history').status_code, 503)
                            self.assertEqual(self.client.put(
                                legacy_url, json={'current_user': 'Edited assignee'},
                            ).status_code, 200)
                            self.assertEqual(self.client.put(
                                legacy_url, json={'status': 'Available'},
                            ).status_code, 200)
                            result = runner.invoke(args=['deliver-history'])
                            self.assertEqual(result.exit_code, 0, result.output)
                            history = self.client.get(f'{legacy_url}/history').json
                            self.assertEqual(
                                [row['user_name'] for row in history],
                                ['Edited assignee', 'New assignee', 'Legacy assignee'],
                            )
                            self.assertTrue(all(row['returned_date'] for row in history))
                            self.assertEqual(runner.invoke(args=['compare-history']).exit_code, 0)
                        with app.app_context():
                            legacy_rows = AssetHistory.query.filter_by(asset_id=legacy_id).all()
                            self.assertEqual(len(legacy_rows), 1)
                            self.assertIsNone(legacy_rows[0].returned_date)
                finally:
                    server.shutdown()
                    thread.join()
