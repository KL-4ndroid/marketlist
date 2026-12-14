"""Manual, local-only capture helper. No publishing or automatic link traversal."""
import argparse, datetime, hashlib, os, html.parser, http.client, ipaddress, json, pathlib, socket, ssl, subprocess, urllib.parse, urllib.robotparser
ROOT = pathlib.Path(__file__).resolve().parent
CONFIG = json.loads((ROOT / "sources.json").read_text(encoding="utf-8"))
LIMIT = 2 * 1024 * 1024
AGENT = "MarketDaysResearch"
class Parser(html.parser.HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.text, self.links, self.skip = [], [], 0
    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style", "noscript", "template"):
            self.skip += 1
        if tag == "a" and not self.skip:
            href = dict(attrs).get("href")
            if href: self.links.append(href)
        if tag in ("p","div","br","li","h1","h2","h3","tr"): self.text.append("\n")
    def handle_endtag(self, tag):
        if tag in ("script", "style", "noscript", "template") and self.skip: self.skip -= 1
    def handle_data(self, text):
        if not self.skip: self.text.append(text)
def fixed_url(sid):
    return next(s["url"] for s in CONFIG["sources"] if s["id"] == sid)
def now():
    return datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8))).isoformat()
def safe_url(url):
    p = urllib.parse.urlsplit(url)
    if p.scheme != "https" or not p.hostname or "." not in p.hostname or p.username or p.password or p.port not in (None,443) or "\\" in url or any(c.isspace() for c in url):
        raise ValueError("HTTPS public hostname required")
    return p
def read_bounded(path):
    with open(path,"rb") as f:
        data=f.read(LIMIT+1)
    if len(data)>LIMIT: raise ValueError("artifact too large")
    return data
class RestrictedError(ValueError): pass
def request(url):
    p=safe_url(url)
    addresses=socket.getaddrinfo(p.hostname,443,type=socket.SOCK_STREAM)
    if not addresses or any(not ipaddress.ip_address(a[4][0]).is_global for a in addresses):
        raise ValueError("non-public address")
    ip=addresses[0][4][0]
    # Pin the checked DNS address; TLS still authenticates original hostname.
    connection=http.client.HTTPSConnection(p.hostname,443,timeout=12,context=ssl.create_default_context())
    connection._create_connection=lambda addr, timeout=None, source_address=None: socket.create_connection((ip,443),timeout,source_address)
    try:
        connection.request("GET",urllib.parse.urlunsplit(("","",p.path or "/",p.query,"")),headers={"User-Agent":AGENT,"Accept":"text/html,text/plain","Accept-Encoding":"identity"})
        response=connection.getresponse()
        if response.status!=200:
            kind=RestrictedError if response.status in (401,403,429) or 300<=response.status<400 else ValueError
            raise kind("HTTP "+str(response.status)+"; no redirects or retries")
        content_type=response.getheader("Content-Type","").lower()
        if not any(t in content_type for t in ("text/html","text/plain","application/xhtml+xml")): raise ValueError("unsupported content type")
        if response.getheader("Content-Encoding","identity")!="identity": raise ValueError("encoded response not supported")
        data=response.read(LIMIT+1)
        if len(data)>LIMIT: raise ValueError("response too large")
        charset=response.headers.get_content_charset() or "utf-8"
        return data,charset
    finally:
        connection.close()
def capture_static(url):
    p=safe_url(url)
    try:
        robots,charset=request("https://"+p.netloc+"/robots.txt")
        robots=robots.decode(charset,errors="strict")
    except Exception as exc:
        raise RestrictedError("robots.txt unavailable; operator review required") from exc
    policy=urllib.robotparser.RobotFileParser()
    policy.parse(robots.splitlines())
    # Conservative: missing or ambiguous robots rules require operator review.
    if not policy.can_fetch(AGENT,url): raise RestrictedError("robots.txt disallows access")
    import time
    time.sleep(max(2,policy.crawl_delay(AGENT) or 0,policy.crawl_delay("*") or 0))
    return request(url)
def parse(html,url,method):
    p=Parser();p.feed(html)
    text="".join(p.text)
    if method=="scrapling":
        from scrapling import Selector
        page=Selector(html)
        links=page.css("a::attr(href)").getall()
    else: links=p.links
    return text,[urllib.parse.urljoin(url,str(h)) for h in links[:100] if str(h)]
def main():
    os.umask(0o077)
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--url");ap.add_argument("--fixed-id");ap.add_argument("--id",required=True);ap.add_argument("--out",required=True,type=pathlib.Path)
    ap.add_argument("--method",required=True,choices=["static-html","scrapling","agent-browser","crawl4ai","poster-ocr","public-index","manual"])
    ap.add_argument("--input",type=pathlib.Path);ap.add_argument("--convert-html",action="store_true",help="Use local Crawl4AI markdown generator on saved HTML");ap.add_argument("--fetch-fixed",action="store_true");ap.add_argument("--permitted",action="store_true",help="Operator confirmed source permits this access")
    ap.add_argument("--observed-at",help="Actual original observation ISO timestamp, required for imported files")
    a=ap.parse_args()
    import re
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,80}",a.id): ap.error("invalid id")
    url=fixed_url(a.fixed_id) if a.fixed_id else a.url
    if not url: ap.error("URL or fixed ID required")
    safe_url(url)
    if a.url and a.url!=url: ap.error("URL and fixed ID mismatch")
    out=a.out.resolve()
    if out==ROOT.parent or ROOT.parent in out.parents: ap.error("capture outside repository required")
    if not a.permitted: ap.error("confirm source permission first")
    if a.convert_html and (a.method!="crawl4ai" or a.fetch_fixed): ap.error("convert-html requires local Crawl4AI method")
    if a.fetch_fixed:
        if not a.fixed_id or a.input or a.method not in ("static-html","scrapling") or a.observed_at: ap.error("fetch only configured fixed HTML source")
    elif not a.input or not a.observed_at: ap.error("local file and real observation timestamp required")
    entry={"id":a.id,"fixedId":a.fixed_id,"url":url,"method":a.method,"state":"failed","observedAt":a.observed_at or now()}
    out.mkdir(mode=0o700,parents=True,exist_ok=True)
    if os.name=="posix" and out.stat().st_mode & 0o077: ap.error("capture directory must be owner-only (0700)")
    if any((out/(a.id+suffix)).exists() for suffix in (".entry.json",".txt",".original")): ap.error("observation ID already exists")
    try:
        if a.fetch_fixed:
            original,charset=capture_static(url)
            text,links=parse(original.decode(charset,errors="strict"),url,a.method)
            entry["observedAt"]=now()
        elif a.method in ("static-html","scrapling"):
            original=read_bounded(a.input)
            text,links=parse(original.decode("utf-8"),url,a.method)
        elif a.method=="poster-ocr":
            with a.input.open("rb") as f: original=f.read(10*1024*1024+1)
            if len(original)>10*1024*1024: raise ValueError("image too large")
            result=subprocess.run(["tesseract","stdin","stdout","-l","chi_tra+eng"],input=original,capture_output=True,timeout=30,check=True)
            text=result.stdout.decode("utf-8");links=[]
        else:
            original=read_bounded(a.input)
            text=original.decode("utf-8");links=[]
            if a.convert_html:
                from crawl4ai.markdown_generation_strategy import DefaultMarkdownGenerator
                result=DefaultMarkdownGenerator(options={"ignore_images":True}).generate_markdown(text,base_url=url,citations=False)
                text=result.raw_markdown
                if text.startswith("Error "): raise ValueError("Crawl4AI conversion failed")
                _,links=parse(original.decode("utf-8"),url,"static-html")
        data=text.encode("utf-8")
        if not text.strip() or len(data)>LIMIT: raise ValueError("empty/oversized extraction")
        name=a.id+".txt"
        with (out/name).open("xb") as f: f.write(data)
        original_name=a.id+".original"
        with (out/original_name).open("xb") as f: f.write(original)
        entry.update(state="captured",artifact=name,sha256=hashlib.sha256(data).hexdigest(),originalArtifact=original_name,originalSha256=hashlib.sha256(original).hexdigest(),links=links)
    except Exception as e:
        entry["state"]="restricted" if isinstance(e,RestrictedError) else "failed"
        entry["reason"]=type(e).__name__+": "+str(e)[:200]
    with (out/(a.id+".entry.json")).open("x",encoding="utf-8") as f: json.dump(entry,f,ensure_ascii=False,indent=2)
    print(entry["state"])
    if entry["state"]!="captured": raise SystemExit(2)
if __name__=="__main__": main()
