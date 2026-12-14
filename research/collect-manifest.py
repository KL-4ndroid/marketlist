import argparse,json,pathlib
p=argparse.ArgumentParser()
p.add_argument("directory",type=pathlib.Path)
a=p.parse_args()
root=a.directory.resolve()
repo=pathlib.Path(__file__).resolve().parent.parent
if root==repo or repo in root.parents: p.error("private capture directory must be outside repo")
entries=[json.loads(f.read_text(encoding="utf-8")) for f in sorted(root.glob("*.entry.json"))]
with (root/"manifest.json").open("x",encoding="utf-8") as f: json.dump(entries,f,ensure_ascii=False,indent=2)
print(len(entries),"observations, not verified")
