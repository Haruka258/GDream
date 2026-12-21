import http.server, re, subprocess, os, sys, webbrowser
from pathlib import Path
os.chdir(Path(__file__).resolve().parent)
allowed = re.compile(r'/bd/(api/(songs/all\.5\.json|bands/all\.1\.json|charts/\d+/(easy|normal|hard|expert|special)\.json|upload/file/[a-f0-9]{40}|post/details\?id=\d+)|assets/jp/(sound/bgm\d+_rip/bgm\d+\.mp3|musicjacket/musicjacket\d+_rip/[\w.-]+\.png))')
recruit_data = re.compile(r'/bd/api/(gacha/(all\.3|[1-9][0-9]{0,6})|cards/(all\.3|[1-9][0-9]{0,6})|characters/main\.2)\.json')
class Handler(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        preview = re.fullmatch(r'(/bd/assets/jp/sound/bgm\d+_rip/bgm\d+\.mp3)\?preview=(\d{1,7})-(\d{1,7})',self.path)
        options = []
        if preview:
            self.path = preview[1]
            start, end = int(preview[2]), int(preview[3])
            if not 0 <= start <= end < 1310720:
                return self.send_error(416)
            options = ['--range',f'{start}-{end}']
        if not allowed.fullmatch(self.path) and not recruit_data.fullmatch(self.path):
            target = Path(self.translate_path(self.path)).resolve()
            if (self.path.startswith('/bd/') or not target.is_relative_to(Path.cwd())
                or any(p.startswith('.') for p in target.relative_to(Path.cwd()).parts)
                or (target.is_dir() and target != Path.cwd())):
                return self.send_error(404)
            return super().do_GET()
        path = self.path[4:]
        kind = 'application/json' if path.startswith('api/') and not path.startswith('api/upload/') else self.guess_type(path)
        proc = subprocess.run(['curl','-q','-fsS','--max-time','35',*options,'https://bestdori.com/'+path],stdout=subprocess.PIPE)
        data = proc.stdout
        if proc.returncode or not data or data.lstrip().startswith(b'<'):
            return self.send_error(502)
        if preview and len(data)>end-start+1:
            data = data[start:end+1]
        self.send_response(200)
        self.send_header('Content-Type',kind)
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Content-Length',str(len(data)))
        self.send_header('Cache-Control','private, max-age=60')
        self.end_headers()
        self.wfile.write(data)
if __name__ == '__main__':
    print('http://127.0.0.1:8765')
    with http.server.ThreadingHTTPServer(('127.0.0.1',8765),Handler) as server:
        if '--open' in sys.argv:
            webbrowser.open('http://127.0.0.1:8765/')
        server.serve_forever()

