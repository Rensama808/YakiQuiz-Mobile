"""Verify, or explicitly refresh, the iOS copy of the shared WebView assets."""
import argparse
import os
from pathlib import Path
import shutil
import stat
import sys
import tempfile


SOURCE = Path('android/app/assets')
MIRROR = Path('ios/Resources/assets')
# The packaging workflow imports atlas/ separately. Never walk the whole assets root.
SHARED = ('js', 'css', 'data', 'fonts', 'audio/kana')
PRIVATE = {'android', 'ios', 'native', 'private', 'tts', 'atlas'}


def regular(path):
    """Refuse links and Windows reparse points, including parent junctions."""
    info = path.lstat()
    if stat.S_ISLNK(info.st_mode) or getattr(info, 'st_file_attributes', 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT:
        raise ValueError(f'not following link: {path}')
    if not (stat.S_ISDIR(info.st_mode) or stat.S_ISREG(info.st_mode)):
        raise ValueError(f'not a file or directory: {path}')
    return stat.S_ISREG(info.st_mode)


def inventory(root, base, required):
    files = {}

    def visit(path):
        if regular(path):
            files[path.relative_to(root / base).as_posix()] = path
            return
        for child in sorted(path.iterdir()):
            name = child.name.lower()
            if (name in PRIVATE or name in ('.ds_store', 'thumbs.db') or
                    '.ios.' in name or '.android.' in name):
                continue
            visit(child)

    for rel in ('index.html', *SHARED):
        path = root
        for component in (base / rel).parts:
            path = path / component
            try:
                is_file = regular(path)
            except FileNotFoundError:
                if required:
                    raise ValueError(f'missing source: {path}') from None
                break
            if is_file != (path == root / base / 'index.html'):
                raise ValueError(f'unexpected path type: {path}')
        else:
            before = len(files)
            visit(path)
            if required and before == len(files):
                raise ValueError(f'empty source: {path}')
    if len(files) != len({key.casefold() for key in files}):
        raise ValueError(f'case-insensitive filename collision: {base}')
    return files


def replace(src, dst):
    dst.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=dst.parent, delete=False) as temp:
        tmp = Path(temp.name)
    try:
        shutil.copy(src, tmp)
        os.replace(tmp, dst)
    finally:
        tmp.unlink(missing_ok=True)


def sync(root, write=False):
    source = inventory(root, SOURCE, True)
    mirror = inventory(root, MIRROR, False)
    extras = sorted(mirror.keys() - source.keys())
    changes = []
    for key in sorted(source):
        if key not in mirror:
            print('MISSING', key)
        elif source[key].read_bytes() != mirror[key].read_bytes():
            print('CHANGED', key)
        else:
            continue
        changes.append(key)
    for key in extras:
        print('IOS-ONLY (not removed)', key)
    if extras or (changes and not write):
        print(f'Mirror drift: {len(changes)} missing/changed, {len(extras)} extra. No writes.')
        return 1
    if changes:
        for key in changes:
            replace(source[key], root / MIRROR / key)
        print(f'Updated {len(changes)} files. Verifying...')
        return sync(root)
    print(f'Byte-identical: {len(source)} shared assets.')
    return 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument('--check', action='store_true', help='only check for drift (default)')
    modes.add_argument('--sync', action='store_true', help='copy missing/changed files from Android')
    try:
        return sync(Path.cwd(), parser.parse_args().sync)
    except (OSError, ValueError) as exc:
        print(f'Asset sync error: {exc}', file=sys.stderr)
        return 2


if __name__ == '__main__':
    sys.exit(main())
