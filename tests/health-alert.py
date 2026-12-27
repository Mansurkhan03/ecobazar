import json
import os
import subprocess
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

alerts = []
status = 503
failed = 0
events = {}


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == '/api/health':
            self.send_response(status)
            body = {'status': 'ok'}
        else:
            assert self.path == '/api/metrics'
            assert self.headers['X-Metrics-Token'] == 'test'
            self.send_response(200)
            body = dict(events=events,database=True, mailer=True, checkout=dict(attempts=10, failures=failed))
        self.end_headers()
        self.wfile.write(json.dumps(body).encode())

    def do_POST(self):
        alerts.append(json.loads(self.rfile.read(int(self.headers['Content-Length'])))['text'])
        self.send_response(204)
        self.end_headers()


with tempfile.TemporaryDirectory() as state, HTTPServer(('127.0.0.1', 0), Handler) as server:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    host = 'http://127.0.0.1:' + str(server.server_port)
    env = dict(PATH=os.environ['PATH'], ALERT_STATE_DIR=state, METRICS_TOKEN='test',
               PRODUCTION_HEALTH_URL=host+'/api/health', ALERT_WEBHOOK_URL=host+'/hook',
               CHECKOUT_ERROR_THRESHOLD='0.2')

    def check(expected, *args):
        assert subprocess.run(['bin/health-alert', *args], env=env).returncode == expected

    check(1)
    check(1)
    assert len(alerts) == 1 and 'unreachable' in alerts[0]
    status = 200
    failed = 2
    check(1)
    check(1)
    assert len(alerts) == 2 and '2/10' in alerts[1]
    failed = 1
    check(0)
    check(0)
    assert len(alerts) == 3 and 'recovered' in alerts[-1]
    check(0, '--external')
    check(0, '--test')
    assert len(alerts) == 4
    for kind, threshold in [('server',5),('slow',10),('vue',20)]:
        events[kind] = threshold - 1
        check(0)
        events[kind] += 1
        check(1)
        check(1)
        events.clear()
        check(0)
        assert 'recovered' in alerts[-1]
    assert len(alerts) == 10
    server.shutdown()
    print('Verified outage, checkout threshold, cooldown, recovery and test delivery.')
