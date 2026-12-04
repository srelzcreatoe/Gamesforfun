"""Zip the built packs into the importable add-on:  python3 package.py  -> dist/Vorthanax_v<version>.mcaddon"""
import os, sys, json, zipfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import paths as P


def main():
    ver = '.'.join(map(str, json.load(open(os.path.join(P.OUT, 'Vorthanax_BP', 'manifest.json')))['header']['version']))
    dist = os.path.join(P.ROOT, 'dist')
    os.makedirs(dist, exist_ok=True)
    out = os.path.join(dist, f'Vorthanax_v{ver}.mcaddon')
    n = 0
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for pack in ('Vorthanax_BP', 'Vorthanax_RP'):
            root = os.path.join(P.OUT, pack)
            for d, _, files in os.walk(root):
                for f in sorted(files):
                    full = os.path.join(d, f)
                    z.write(full, os.path.relpath(full, P.OUT))
                    n += 1
    print(out, n, 'files', f'{os.path.getsize(out) / 1e6:.1f} MB')
    return out


if __name__ == '__main__':
    main()
