"""La demo estática no debe publicar archivos privados del backend."""
import threading
import unittest
from functools import partial
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
from pathlib import Path

from server import StaticHandler


class PrivateFilesTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        root = Path(__file__).resolve().parent
        cls.server = ThreadingHTTPServer(('127.0.0.1', 0), partial(StaticHandler, directory=str(root)))
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()

    def request_status(self, method, path):
        connection = HTTPConnection(*self.server.server_address)
        try:
            connection.request(method, path)
            response = connection.getresponse()
            response.read()
            return response.status
        finally:
            connection.close()

    def test_backend_and_git_are_private(self):
        for path in ['/backend/package.json', '/backend/data/recursos.json', '/backend/.env',
                     '/%62ackend/package.json', '/app/../backend/package.json', '/.git/config']:
            for method in ['GET', 'HEAD']:
                with self.subTest(method=method, path=path):
                    self.assertEqual(self.request_status(method, path), 404)

    def test_public_page_still_works(self):
        for path in ['/', '/index.html', '/app.js', '/calendar.css']:
            with self.subTest(path=path):
                self.assertEqual(self.request_status('GET', path), 200)


if __name__ == '__main__':
    unittest.main()
