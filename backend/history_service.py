"""Internal assignment-history projection with its own local datastore."""
import hmac
import json
import os
from pathlib import Path

from flask import Flask, jsonify, request
from sqlalchemy import URL, create_engine, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.pool import NullPool


def setting(name):
    secret_file = os.getenv(f'{name}_FILE')
    return Path(secret_file).read_text().removesuffix('\n') if secret_file else os.getenv(name)


def create_app(database_path=None, token=None):
    database_url = setting('HISTORY_DATABASE_URL') if database_path is None else None
    if not database_url:
        database_path = database_path or os.environ['HISTORY_DATABASE_PATH']
        database_url = URL.create('sqlite', database=str(database_path))
    token = token or setting('HISTORY_SERVICE_TOKEN')
    if not token:
        raise ValueError('HISTORY_SERVICE_TOKEN must be set')

    app = Flask(__name__)
    engine_options = {'poolclass': NullPool} if database_path is not None else {}
    engine = create_engine(database_url, pool_pre_ping=True, **engine_options)
    with engine.begin() as connection:
        connection.execute(text('''
            CREATE TABLE IF NOT EXISTS asset_history (
                asset_id INTEGER PRIMARY KEY,
                event_id INTEGER NOT NULL,
                history TEXT
            )
        '''))

    @app.get('/healthz')
    def health():
        return {'status': 'ok'}

    @app.get('/readyz')
    def readiness():
        try:
            with engine.connect() as connection:
                connection.execute(text('SELECT 1 FROM asset_history LIMIT 1'))
        except SQLAlchemyError:
            return {'status': 'unavailable'}, 503
        return {'status': 'ready'}

    @app.before_request
    def verify_service_token():
        if request.path.startswith('/internal/'):
            provided = request.headers.get('Authorization', '').encode()
            if not hmac.compare_digest(provided, f'Bearer {token}'.encode()):
                return {'error': 'Unauthorized'}, 401

    @app.post('/internal/history/events')
    def apply_event():
        event = request.get_json(silent=True)
        if (not isinstance(event, dict) or type(event.get('asset_id')) is not int
                or type(event.get('event_id')) is not int or 'history' not in event
                or (event['history'] is not None and not isinstance(event['history'], list))):
            return {'error': 'Invalid history event'}, 400

        history = event['history']
        with engine.begin() as connection:
            connection.execute(text('''
                INSERT INTO asset_history (asset_id, event_id, history)
                VALUES (:asset_id, :event_id, :history)
                ON CONFLICT (asset_id) DO UPDATE SET
                    event_id = excluded.event_id, history = excluded.history
                WHERE excluded.event_id > asset_history.event_id
            '''), {
                'asset_id': event['asset_id'],
                'event_id': event['event_id'],
                'history': json.dumps(history) if history is not None else None,
            })
        return '', 204

    @app.get('/internal/history/assets/<int:asset_id>')
    def read_history(asset_id):
        with engine.connect() as connection:
            row = connection.execute(
                text('SELECT event_id, history FROM asset_history WHERE asset_id = :asset_id'),
                {'asset_id': asset_id},
            ).fetchone()
        if row is None or row[1] is None:
            return {'error': 'History unavailable'}, 404
        return jsonify(json.loads(row[1])), 200, {'X-History-Event-ID': str(row[0])}

    return app
