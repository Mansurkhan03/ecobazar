"""Encrypted Compose snapshots. Never use the application stack as a restore target."""
import argparse
import datetime as dt
import fcntl
import hashlib
import os
import re
import secrets
import shutil
import signal
import subprocess
import sys
import tarfile
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
API = ROOT / 'api'
STAGE = Path(os.environ.get('BACKUP_DIR', '/var/lib/ecobazar/backups')).resolve()
REMOTE = os.environ.get('BACKUP_REMOTE_URI', '').rstrip('/')
PATTERN = re.compile(r'ecobazar-\d{8}T\d{12}Z\.tar\.gpg')
FILES = {'database.sql', 'media.tar', 'SHA256SUMS', 'counts'}
KEEP = int(os.environ.get('BACKUP_KEEP', '14'))
KEY = os.environ.pop('BACKUP_ENCRYPTION_KEY', '')


def run(*command, **kwargs):
    return subprocess.run(command, check=True, **kwargs)


def output(*command, **kwargs):
    return run(*command, stdout=subprocess.PIPE, text=True, **kwargs).stdout.strip()


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def crypt(source, target, decrypt=False):
    mode = ['--decrypt'] if decrypt else ['--cipher-algo', 'AES256', '--symmetric']
    with tempfile.TemporaryDirectory() as home:
        try:
            run('gpg', '--homedir', home, '--batch', '--no-symkey-cache', '--pinentry-mode',
                'loopback', '--passphrase-fd', '0', '--output', target, *mode, source,
                input=(KEY + '\n').encode())
        finally:
            run('gpgconf', '--homedir', home, '--kill', 'gpg-agent')


def rclone(*args):
    return output('rclone', '--retries', '3', '--low-level-retries', '5', *args)


def available(remote):
    names = (rclone('lsf', '--files-only', '--max-depth', '1', REMOTE).splitlines()
             if remote else os.listdir(STAGE))
    return sorted(n for n in names if PATTERN.fullmatch(n) and n + '.sha256' in names)


def rotate(remote):
    for name in available(remote)[:-KEEP]:
        for suffix in ('.sha256', ''):
            if remote:
                rclone('deletefile', REMOTE + '/' + name + suffix)
            else:
                (STAGE / (name + suffix)).unlink()


def counts(directory, env=None):
    sql = ('SELECT (SELECT COUNT(id) FROM user), (SELECT COUNT(id) FROM shop_product), '
           '(SELECT COUNT(id) FROM shop_purchase), (SELECT id FROM shop_write_lock WHERE id=1)')
    result = output('bin/compose', 'exec', '-T', 'db', 'sh', '-ec',
                    'MYSQL_PWD="$MARIADB_PASSWORD" exec mariadb -u "$MARIADB_USER" -N "$MARIADB_DATABASE" -e "$1"',
                    'sh', sql, cwd=directory, env=env)
    if not re.fullmatch(r'\d+\s+\d+\s+\d+\s+1', result):
        raise ValueError('Invalid schema or missing sentinel')
    return result


def backup(work):
    source = work / 'snapshot'
    run(API / 'bin/backup', source)
    (source / 'counts').write_text(counts(API))
    name = dt.datetime.now(dt.timezone.utc).strftime('ecobazar-%Y%m%dT%H%M%S%fZ.tar.gpg')
    plain = work / 'snapshot.tar'
    with tarfile.open(plain, 'w') as archive:
        for member in sorted(FILES):
            archive.add(source / member, arcname=member)
    cipher = work / name
    crypt(plain, cipher)
    checksum = digest(cipher)
    sidecar = work / (name + '.sha256')
    sidecar.write_text(f'{checksum}  {name}\n')
    for file in (cipher, sidecar):
        file.replace(STAGE / file.name)
    print('Encrypted locally:', name, flush=True)
    if REMOTE:
        uri = REMOTE + '/' + name
        rclone('copyto', STAGE / name, uri)
        # Read back bytes even when the provider lacks a native SHA-256 hash.
        check = work / 'readback'
        rclone('copyto', uri, check)
        if digest(check) != checksum:
            raise ValueError('Remote checksum mismatch')
        rclone('copyto', STAGE / sidecar.name, uri + '.sha256')
        if rclone('cat', uri + '.sha256') != (STAGE / sidecar.name).read_text().strip():
            raise ValueError('Remote checksum file mismatch')
        print('Verified remote copy')
        rotate(True)
    rotate(False)


def unpack(work, max_age):
    candidates = available(bool(REMOTE))
    if not candidates:
        raise ValueError('No completed backups')
    name = candidates[-1]
    created = dt.datetime.strptime(name, 'ecobazar-%Y%m%dT%H%M%S%fZ.tar.gpg')
    age = dt.datetime.now(dt.timezone.utc).replace(tzinfo=None) - created
    if max_age and not 0 <= age.total_seconds() <= max_age * 3600:
        raise ValueError('Backup outside freshness window')
    directory = STAGE
    if REMOTE:
        directory = work
        for suffix in ('', '.sha256'):
            rclone('copyto', REMOTE + '/' + name + suffix, work / (name + suffix))
    cipher = directory / name
    if (directory / (name + '.sha256')).read_text() != f'{digest(cipher)}  {name}\n':
        raise ValueError('Encrypted checksum mismatch')
    plain = work / 'verified.tar'
    crypt(cipher, plain, decrypt=True)
    source = work / 'restore'
    source.mkdir()
    with tarfile.open(plain) as archive:
        if sorted(archive.getnames()) != sorted(FILES) or not all(m.isfile() for m in archive):
            raise ValueError('Invalid snapshot layout')
        for member in archive:
            with archive.extractfile(member) as src, (source / member.name).open('xb') as dst:
                shutil.copyfileobj(src, dst)
    with tarfile.open(source / 'media.tar') as media:
        for item in media:
            path = Path(item.name)
            if path.is_absolute() or '..' in path.parts or not (item.isfile() or item.isdir()):
                raise ValueError('Unsafe media entry')
    print('Verified and decrypted', name, flush=True)
    return source


def drill(work, args):
    source = unpack(work, args.max_age_hours)
    # Copy only the two trusted helpers into a clean Compose directory.
    project = work / 'stack'
    (project / 'bin').mkdir(parents=True)
    for name in ['compose', 'restore']:
        shutil.copy2(API / 'bin' / name, project / 'bin' / name)
    shutil.copyfile(ROOT / 'ops/drill.yml', project / 'compose.yml')
    (project / '.env').touch()
    (project / '.env.compose').write_text('DATABASE_PASSWORD=' + secrets.token_hex(32) + '\n')
    env = {k: v for k, v in os.environ.items() if not k.startswith(('COMPOSE_', 'DATABASE_'))}
    env.update(COMPOSE_PROJECT_NAME='ecobazar-drill-' + secrets.token_hex(8), COMPOSE_FILE='compose.yml')

    def compose(*command, **kwargs):
        run('bin/compose', *command, cwd=project, env=env, **kwargs)

    try:
        compose('up', '-d', '--wait', '--wait-timeout', '120')
        run('bin/restore', source, cwd=project, env=env)
        actual = counts(project, env)
        if actual != (source / 'counts').read_text():
            raise ValueError('Restored row counts differ')
        with (source / 'media.tar').open('rb') as stream:
            compose('exec', '-T', 'php', 'tar', '--compare', '--file=-', '--directory=public/uploads',
                    '--no-same-owner', stdin=stream)
        print('Verified media and user/product/order counts plus sentinel:', actual)
    finally:
        compose('down', '--volumes', '--remove-orphans', '--timeout', '5')
    if args.extract:
        shutil.copytree(source, args.extract)


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser()
    parser.add_argument('operation', choices=['backup', 'drill'])
    parser.add_argument('--max-age-hours', type=int, default=0)
    parser.add_argument('--extract', type=Path)
    args = parser.parse_args()
    if len(KEY) < 24 or '\n' in KEY or '\r' in KEY or KEEP < 1 or args.max_age_hours < 0:
        sys.exit('Require a one-line key of at least 24 characters and positive retention')
    if REMOTE and not re.fullmatch(r'[\w.-]+:[^\s:]+', REMOTE):
        sys.exit('Use a dedicated rclone remote:path')
    if not REMOTE and os.getenv('BACKUP_LOCAL_ONLY') != '1':
        sys.exit('Set BACKUP_REMOTE_URI or explicitly enable BACKUP_LOCAL_ONLY=1 for testing')
    STAGE.mkdir(mode=0o700, parents=True, exist_ok=True)
    if STAGE.stat().st_mode & 0o077:
        sys.exit('Use a private BACKUP_DIR (0700)')
    with (STAGE / '.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        with tempfile.TemporaryDirectory(dir=STAGE) as tmp:
            if args.operation == 'backup':
                backup(Path(tmp))
            else:
                drill(Path(tmp), args)


def stop(*_):
    raise SystemExit(143)


if __name__ == '__main__':
    signal.signal(signal.SIGTERM, stop)
    try:
        main()
    except ValueError as error:
        sys.exit(str(error))
    except subprocess.CalledProcessError as error:
        sys.exit(f'{Path(error.cmd[0]).name} failed ({error.returncode})')
