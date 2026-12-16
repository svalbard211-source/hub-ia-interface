#!/usr/bin/env python3
"""Install or remove AI Hub Extras in a Ferdium installation (Linux; also used for tests).

Usage: python3 patch.py install|uninstall|status [FERDIUM_FOLDER]

What "install" does:
  1. Keeps a copy of the original app.asar (app.asar.hx-backup).
  2. Adds one <script> line to index.html inside app.asar, which loads resources/hub-extras/index.js.
     The file keeps the exact same size (indentation is removed to make room), so nothing else moves.
  3. Updates the integrity hashes in the asar header (and in Ferdium.exe, on Windows builds:
     that file is then kept as Ferdium.exe.hx-backup too).
  4. Copies the extras/ folder to resources/hub-extras/.
"uninstall" puts the original files back and deletes resources/hub-extras/.
Every file is written to a temporary file first, then moved into place. If a step fails,
the steps already done are undone.
"""
import errno, hashlib, os, re, shutil, stat, struct, sys

MARK = b'hub-extras'
LOADER = (b'<script>try{require(process.resourcesPath+"/hub-extras/index.js")}'
          b'catch(e){console.warn("hub-extras",e)}</script>')
HERE = os.path.dirname(os.path.abspath(__file__))
EXTRAS = os.path.join(os.path.dirname(HERE), 'extras')
GUESSES = ['/opt/Ferdium', '/opt/ferdium', '/usr/lib/ferdium', '/usr/lib/Ferdium',
           os.path.expanduser('~/Ferdium'), os.path.expanduser('~/.local/share/Ferdium')]


def fail(text):
    raise SystemExit(text)


def find_folder(arg):
    for d in ([arg] if arg else GUESSES):
        if d and os.path.isfile(os.path.join(d, 'resources', 'app.asar')):
            return os.path.abspath(d)
    fail('Ferdium folder not found. Give it as an argument, for example: ./install.sh /opt/Ferdium'
         if not arg else f'No resources/app.asar in {arg}')


ENTRY = re.compile(rb'"index\.html":\{"size":(\d+),"offset":"(\d+)","integrity":\{"algorithm":"SHA256","hash":"([0-9a-f]{64})","blockSize":(\d+),"blocks":\[([^\]]*)\]\}\}')


def header(data):
    """The asar header text, as hashed by Electron's integrity check."""
    json_len = struct.unpack_from('<I', data, 12)[0]
    return data[16:16 + json_len]


def header_hash(data):
    return hashlib.sha256(header(data)).hexdigest().encode()


def main_html(data):
    """Find the main window's index.html in app.asar: (header text, match, offset, size)."""
    pickle_size = struct.unpack_from('<I', data, 4)[0]
    text, base = header(data), 8 + pickle_size
    for m in ENTRY.finditer(text):
        off, size = base + int(m.group(2)), int(m.group(1))
        html = data[off:off + size]
        if b'require("./app.js")' in html and b'id="root"' in html:
            return text, m, off, size
    fail('Main index.html not found in app.asar: this Ferdium version is not supported.')


def patch_asar(data):
    text, m, off, size = main_html(data)
    html = data[off:off + size]
    if MARK in html:
        fail('The backup app.asar is already patched. Reinstall Ferdium, then run this again.')
    compact = re.sub(rb'\n[ \t]+', b'\n', html)
    pad = size - len(compact) - len(LOADER)
    if pad < 0 or b'</body>' not in compact:
        fail('No room in index.html: this Ferdium version is not supported.')
    new = compact.replace(b'</body>', LOADER + b' ' * pad + b'</body>', 1)
    assert len(new) == size
    bs = int(m.group(4))
    blocks = b','.join(b'"' + hashlib.sha256(new[i:i + bs]).hexdigest().encode() + b'"' for i in range(0, size, bs))
    entry = m.group(0).replace(m.group(3), hashlib.sha256(new).hexdigest().encode(), 1).replace(m.group(5), blocks, 1)
    new_text = text[:m.start()] + entry + text[m.end():]
    assert len(new_text) == len(text)
    out = bytearray(data)
    out[off:off + size] = new
    out[16:16 + len(new_text)] = new_text
    return bytes(out)


def is_patched(data):
    _, _, off, size = main_html(data)
    return MARK in data[off:off + size]


def has_integrity(exe_data):
    """True if a Windows Ferdium.exe carries an asar integrity hash (it then must be updated)."""
    i = exe_data.find(b'resources\\\\app.asar')
    while i >= 0:
        if b'"alg":"SHA256"' in exe_data[max(0, i - 200):i + 200]:
            return True
        i = exe_data.find(b'resources\\\\app.asar', i + 1)
    return False


def read(p):
    with open(p, 'rb') as f:
        return f.read()


def write(p, data, like=None):
    """Write to a temporary file next to p, then move it into place.
    The file keeps the mode of p (or of `like` for a new file), and its owner when run as root:
    under sudo the default mode can be 600, which Ferdium could not read."""
    tmp = p + '.hx-tmp'
    try:
        with open(tmp, 'wb') as f:
            f.write(data)
        ref = p if os.path.exists(p) else like
        st = os.stat(ref) if ref and os.path.exists(ref) else None
        os.chmod(tmp, stat.S_IMODE(st.st_mode) if st else 0o644)
        if st and hasattr(os, 'geteuid') and os.geteuid() == 0:
            os.chown(tmp, st.st_uid, st.st_gid)
        os.replace(tmp, p)
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)


def paths(folder):
    res = os.path.join(folder, 'resources')
    asar = os.path.join(res, 'app.asar')
    exe = os.path.join(folder, 'Ferdium.exe')  # Windows builds only; the Linux binary is never touched
    return res, asar, asar + '.hx-backup', exe if os.path.isfile(exe) else None, exe + '.hx-backup', os.path.join(res, 'hub-extras')


def readable_tree(top):
    """The pack's files are readable by everyone: folders 755, files 644 (whatever the umask)."""
    os.chmod(top, 0o755)
    for d, dirs, files in os.walk(top):
        for n in dirs:
            os.chmod(os.path.join(d, n), 0o755)
        for n in files:
            os.chmod(os.path.join(d, n), 0o644)


def drop_legacy(folder):
    """Older versions also kept an untouched copy of the Linux program: it is not needed."""
    p = os.path.join(folder, 'ferdium.hx-backup')
    if os.path.isfile(p):
        os.remove(p)


def run(steps):
    """Run (do, undo) steps in order. If one fails, undo the steps already done, newest first."""
    done = []
    try:
        for do, undo in steps:
            do()
            done.append(undo)
    except BaseException:
        for undo in reversed(done):
            try:
                undo()
            except Exception as e:
                print('Could not undo a step:', e, file=sys.stderr)
        raise


def install(folder):
    if not os.path.isfile(os.path.join(EXTRAS, 'index.js')):
        fail('The extras folder was not found next to install/. Unzip the whole pack, then run this again.')
    res, asar, backup, exe, exe_backup, dest = paths(folder)
    current = read(asar)
    if not is_patched(current):
        # First install, or Ferdium was updated since: this is the new original.
        original, exe_original = current, None
        if exe:
            e = read(exe)
            if e.count(header_hash(current)) == 1:
                exe_original = e
            elif has_integrity(e):
                fail('Ferdium.exe does not match app.asar: this Ferdium version is not supported. Nothing was changed.')
        new_backups = True
    else:
        if not os.path.isfile(backup):
            fail('app.asar is patched but its backup is missing. Reinstall Ferdium, then run this again.')
        original = read(backup)
        exe_original = read(exe_backup) if exe and os.path.isfile(exe_backup) else None
        if exe and exe_original is None and has_integrity(read(exe)):
            fail('Ferdium.exe is patched but its backup is missing. Reinstall Ferdium, then run this again.')
        new_backups = False
    new = patch_asar(original)
    new_exe = None
    if exe_original is not None:
        old_hash, new_hash = header_hash(original), header_hash(new)
        if exe_original.count(old_hash) != 1:
            fail('Ferdium.exe does not match app.asar: this Ferdium version is not supported. Nothing was changed.')
        new_exe = exe_original.replace(old_hash, new_hash)

    old_exe = read(exe) if new_exe is not None else None
    staged = dest + '.hx-tmp'
    shutil.rmtree(staged, ignore_errors=True)
    old_dest = dest + '.hx-old'
    steps = []
    if new_backups:
        had = {p: read(p) if os.path.isfile(p) else None for p in (backup, exe_backup)}
        restore = lambda p: (lambda: write(p, had[p]) if had[p] is not None else os.path.exists(p) and os.remove(p))
        steps.append((lambda: write(backup, original, asar), restore(backup)))
        if exe_original is not None:
            steps.append((lambda: write(exe_backup, exe_original, exe), restore(exe_backup)))
        elif os.path.isfile(exe_backup):  # stale copy from an older Ferdium
            steps.append((lambda: os.remove(exe_backup), restore(exe_backup)))
    steps.append((lambda: (shutil.copytree(EXTRAS, staged, ignore=shutil.ignore_patterns('__pycache__')), readable_tree(staged)),
                  lambda: shutil.rmtree(staged, ignore_errors=True)))
    steps.append((lambda: write(asar, new), lambda: write(asar, current)))
    if new_exe is not None:
        steps.append((lambda: write(exe, new_exe), lambda: write(exe, old_exe)))

    def swap():
        shutil.rmtree(old_dest, ignore_errors=True)
        if os.path.isdir(dest):
            os.rename(dest, old_dest)
        os.rename(staged, dest)
        shutil.rmtree(old_dest, ignore_errors=True)
    steps.append((swap, lambda: None))
    try:
        run(steps)
    finally:
        shutil.rmtree(staged, ignore_errors=True)
        if os.path.isdir(old_dest) and not os.path.isdir(dest):
            os.rename(old_dest, dest)
    drop_legacy(folder)
    print('AI Hub Extras installed in', folder)


def uninstall(folder):
    res, asar, backup, exe, exe_backup, dest = paths(folder)
    current = read(asar)
    had_extras = os.path.isdir(dest)
    if not is_patched(current):
        # Ferdium was updated (or never patched): its files are newer than the backups. Keep them.
        stale = [p for p in (backup, exe_backup) if os.path.isfile(p)]
        for p in stale:
            os.remove(p)
        shutil.rmtree(dest, ignore_errors=True)
        drop_legacy(folder)
        if stale:
            print('Ferdium was updated since the install: its files are kept as they are. Old backups deleted.')
        print('AI Hub Extras removed from' if had_extras else 'AI Hub Extras was not installed in', folder)
        return
    if not os.path.isfile(backup):
        fail('app.asar is patched but its backup is missing. Reinstall Ferdium to get its original files back.')
    original = read(backup)
    exe_original = read(exe_backup) if exe and os.path.isfile(exe_backup) else None
    if exe and exe_original is None and has_integrity(read(exe)):
        fail('Ferdium.exe is patched but its backup is missing. Reinstall Ferdium to get its original files back.')
    if exe_original is not None and exe_original.count(header_hash(original)) != 1:
        fail('The backups do not match each other. Reinstall Ferdium to get its original files back.')
    old_exe = read(exe) if exe_original is not None else None
    steps = [(lambda: write(asar, original), lambda: write(asar, current))]
    if exe_original is not None:
        steps.append((lambda: write(exe, exe_original), lambda: write(exe, old_exe)))
    run(steps)
    for p in (backup, exe_backup):
        if os.path.isfile(p):
            os.remove(p)
    shutil.rmtree(dest, ignore_errors=True)
    drop_legacy(folder)
    print('AI Hub Extras removed from', folder)


def status(folder):
    data = read(os.path.join(folder, 'resources', 'app.asar'))
    print('installed' if is_patched(data) and os.path.isdir(os.path.join(folder, 'resources', 'hub-extras')) else 'not installed')


if __name__ == '__main__':
    if len(sys.argv) < 2 or sys.argv[1] not in ('install', 'uninstall', 'status'):
        sys.exit(__doc__)
    f = find_folder(sys.argv[2] if len(sys.argv) > 2 else None)
    try:
        {'install': install, 'uninstall': uninstall, 'status': status}[sys.argv[1]](f)
    except OSError as e:
        if isinstance(e, PermissionError) or e.errno in (errno.EACCES, errno.EPERM, errno.EROFS):
            script = 'uninstall.sh' if sys.argv[1] == 'uninstall' else 'install.sh'
            sys.exit(f'Cannot write in {f}: permission denied. Run it again with sudo: sudo ./{script} "{f}"')
        sys.exit(f'Something went wrong: {e}. Ferdium was left as it was.')
