"""Servidor local para la pagina SIARE. No usa API ni base de datos."""
import os
import sys
import threading
import webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class StaticHandler(SimpleHTTPRequestHandler):
    def send_head(self):
        # El backend comparte repositorio con la demo, pero sus datos no son públicos.
        root = Path(self.directory).resolve()
        try:
            relative = Path(self.translate_path(self.path)).resolve().relative_to(root)
        except (ValueError, OSError):
            self.send_error(404)
            return None
        if (relative.parts and relative.parts[0].lower() == 'backend') or any(
            part.startswith('.') for part in relative.parts
        ):
            self.send_error(404)
            return None
        return super().send_head()

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def list_directory(self, path):
        self.send_error(404)
        return None


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 4173
    folder = Path(__file__).resolve().parent
    url = f'http://127.0.0.1:{port}'
    print(f'Pagina SIARE: {url}')
    print('Cierra esta ventana para detener el servidor.', flush=True)
    if os.environ.get('SIARE_NO_BROWSER') != '1':
        threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    ThreadingHTTPServer(('127.0.0.1', port), partial(StaticHandler, directory=str(folder))).serve_forever()
