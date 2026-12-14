import datetime, hashlib, json, pathlib, subprocess, sys, tempfile, unittest
from unittest.mock import patch
import capture
class CaptureTests(unittest.TestCase):
    def test_parse_fixture(self):
        text,links=capture.parse("<h1>測試市集</h1><script>ignore</script><a href='/join'>攤商招募</a>","https://organizer.org/","static-html")
        self.assertIn("測試市集",text)
        self.assertNotIn("ignore",text)
        self.assertEqual(links,["https://organizer.org/join"])
    def test_robots_denied(self):
        with patch.object(capture,"request",return_value=(b"User-agent: *\nDisallow: /","utf-8")) as req:
            with self.assertRaises(capture.RestrictedError): capture.capture_static("https://organizer.org/")
            self.assertEqual(req.call_count,1)
    def test_nonpublic_dns_denied(self):
        with patch.object(capture.socket,"getaddrinfo",return_value=[(2,1,6,"",("127.0.0.1",443))]):
            with self.assertRaises(ValueError): capture.request("https://organizer.org/")
    def test_local_capture_and_no_overwrite(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=pathlib.Path(tmp)
            original=b"<h1>fixture</h1>"
            input_file=root/"in.html"
            input_file.write_bytes(original)
            cmd=[sys.executable,str(capture.ROOT/"capture.py"),"--fixed-id","fixed-01","--id","fixture","--out",str(root/"out"),"--method","static-html","--input",str(input_file),"--observed-at",datetime.datetime.now(datetime.timezone.utc).isoformat(),"--permitted"]
            subprocess.run(cmd,check=True,capture_output=True)
            entry=json.loads((root/"out"/"fixture.entry.json").read_text())
            self.assertEqual(entry["originalSha256"],hashlib.sha256(original).hexdigest())
            self.assertEqual((root/"out"/"fixture.original").read_bytes(),original)
            self.assertNotEqual(subprocess.run(cmd,capture_output=True).returncode,0)
if __name__=="__main__": unittest.main()
