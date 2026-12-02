"""Run on an authorised local workstation with Python Playwright and Chromium installed."""
from pathlib import Path
from tempfile import TemporaryDirectory
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
from playwright.sync_api import sync_playwright
import json, hashlib
root=Path(__file__).resolve().parents[1]
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=str(root)))
Thread(target=server.serve_forever,daemon=True).start()
checks=[]
try:
    with TemporaryDirectory() as tmp, sync_playwright() as p:
        browser=p.chromium.launch(headless=True)
        print('Chromium',browser.version)
        page=browser.new_page(accept_downloads=True)
        page.goto(f'http://127.0.0.1:{server.server_port}/tests/fiscal-integrity-browser.html')
        page.wait_for_function('window.qa !== undefined')
        assert page.evaluate('window.qa.fiscalSHA256("abc")')==hashlib.sha256(b'abc').hexdigest()
        checks.append('WebCrypto SHA-256')
        for ext in ('csv','json','xml','xlsx'):
            page.select_option('#format',ext)
            with page.expect_download() as d: page.click('#export')
            f=Path(tmp)/d.value.suggested_filename; d.value.save_as(f)
            with page.expect_download() as d: page.click('#manifest')
            m=Path(tmp)/d.value.suggested_filename; d.value.save_as(m)
            proof=json.loads(m.read_text())
            assert proof['sha256']==hashlib.sha256(f.read_bytes()).hexdigest() and proof['byte_length']==f.stat().st_size
            checks.append(ext+' download hash')
            page.set_input_files('#file',str(f)); page.set_input_files('#proof',str(m)); page.click('#verify')
            page.wait_for_function('document.querySelector("#result").textContent==="OK"')
            checks.append(ext+' upload original')
            altered=Path(tmp)/('altered.'+ext); b=bytearray(f.read_bytes()); b[-1]^=1; altered.write_bytes(b)
            page.set_input_files('#file',str(altered));page.click('#verify')
            page.wait_for_function('document.querySelector("#result").textContent==="DIVERGENTE"')
            checks.append(ext+' altered rejected')
        bad=Path(tmp)/'bad.json';bad.write_text('{"algorithm":"MD5"}')
        page.set_input_files('#proof',str(bad));page.click('#verify')
        page.wait_for_function('document.querySelector("#result").textContent==="INVALIDO"')
        checks.append('Invalid manifest rejected')
        browser.close()
finally:
    server.shutdown()
print('\n'.join('PASS '+c for c in checks));print(f'{len(checks)}/{len(checks)} passed')
