"""What UnityPy reads of a remake build's catalog, for builds_check.mjs.
Run with the venv in zoombini-reference/remake/.venv (UnityPy).
  python remake_builds_oracle.py <Data folder>
Prints JSON: the scenes in build order (BuildSettings), every entry of
ResourceManager's container as [path, file, path id, class id, size in
bytes], and each level file's object count and summed size."""
import json, os, re, sys
import UnityPy

folder = sys.argv[1]
env = UnityPy.load(folder)
files = {os.path.basename(name): f for name, f in env.files.items() if hasattr(f, 'objects')}
gg = files['globalgamemanagers']
out = {'scenes': [], 'container': [], 'levels': {}}
for o in gg.objects.values():
    if o.class_id == 141:
        out['scenes'] = list(o.read().scenes)
    elif o.class_id == 147:
        for p, ptr in o.read().m_Container:
            name = 'globalgamemanagers' if ptr.m_FileID == 0 else os.path.basename(gg.externals[ptr.m_FileID - 1].path)
            target = files.get(name)
            obj = target.objects.get(ptr.m_PathID) if target else None
            out['container'].append([p, name, ptr.m_PathID, obj.class_id if obj else -1, obj.byte_size if obj else None])
for name, f in files.items():
    if re.fullmatch(r'level\d+', name):
        out['levels'][name] = [len(f.objects), sum(o.byte_size for o in f.objects.values())]
json.dump(out, sys.stdout)
