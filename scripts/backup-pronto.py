#!/usr/bin/env python3
"""Encrypted external Pronto POS backup. Run ONLY on an authorised backup host."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tarfile
import tempfile
from datetime import datetime, timezone
import uuid

def required(name):
    value = os.environ.get(name)
    if not value:
        raise RuntimeError("Missing configuration: " + name)
    return value

def run(args, capture=False):
    # Do not print command lines, raw server responses or credentials.
    result = subprocess.run(args, check=False, stdout=subprocess.PIPE if capture else subprocess.DEVNULL,
                            stderr=subprocess.DEVNULL, timeout=7200)
    if result.returncode:
        raise RuntimeError(args[0] + " failed (exit " + str(result.returncode) + ")")
    return result.stdout if capture else None

def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()

def inventory(root):
    return {str(p.relative_to(root)): {"bytes": p.stat().st_size, "sha256": digest(p)}
            for p in sorted(root.rglob("*")) if p.is_file() and p.name != "manifest.json"}

def assert_inventory(root, expected):
    if inventory(root) != expected:
        raise RuntimeError("Backup file inventory or checksum mismatch")

def utc():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

def aws(args):
    return json.loads(run(["aws", "--profile", required("PRONTO_S3_PROFILE"),
        "--endpoint-url", required("PRONTO_S3_ENDPOINT"), "--region", required("PRONTO_S3_REGION"),
        "--no-cli-pager", "--output", "json", "s3api", *args], True))

def storage_inventory():
    buckets = sorted(b["Name"] for b in aws(["list-buckets"]).get("Buckets", []))
    objects = []
    for bucket in buckets:
        data = aws(["list-objects-v2", "--bucket", bucket])
        if data.get("IsTruncated") or data.get("NextToken"):
            raise RuntimeError("Incomplete S3 inventory")
        for obj in data.get("Contents", []):
            objects.append({"bucket": bucket, "key": obj["Key"], "bytes": obj["Size"],
                "etag": obj.get("ETag"), "last_modified": obj.get("LastModified")})
    return {"buckets": buckets, "objects": sorted(objects, key=lambda x: (x["bucket"], x["key"]))}

def backup():
    for executable in ("pg_dump", "pg_dumpall", "pg_restore", "psql", "aws", "age"):
        if not shutil.which(executable):
            raise RuntimeError("Required program unavailable: " + executable)
    # PGSERVICE and PGPASSFILE are configured outside Git; no connection URL in argv.
    required("PGSERVICE")
    required("PGPASSFILE")
    if os.environ.get("PGSSLMODE") != "verify-full":
        raise RuntimeError("Set PGSSLMODE=verify-full and configure the trusted CA")
    ref = required("PRONTO_PROJECT_REF")
    if ref != "xgtpvszwzvkwysrswkek":
        raise RuntimeError("Unexpected project reference")
    endpoint = required("PRONTO_S3_ENDPOINT")
    if endpoint != "https://" + ref + ".storage.supabase.co/storage/v1/s3":
        raise RuntimeError("Unexpected storage endpoint")
    if required("PRONTO_MAINTENANCE_CONFIRMED") != "yes":
        raise RuntimeError("Confirm coordinated maintenance window before backup")
    recipient = required("PRONTO_AGE_RECIPIENT")
    destination = Path(required("PRONTO_BACKUP_DEST")).resolve(strict=True)
    # Require an independently mounted destination; do not silently fall back to local disk.
    if not destination.is_mount():
        raise RuntimeError("Backup destination must be a mounted independent filesystem")
    stage = Path(required("PRONTO_ENCRYPTED_STAGE")).resolve(strict=True)
    if stage == destination or destination in stage.parents:
        raise RuntimeError("Plaintext staging must not be in the external destination")
    os.umask(0o077)
    name = "pronto-" + datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ") + "-" + uuid.uuid4().hex
    partial = destination / (name + ".tar.age.partial")
    final = destination / (name + ".tar.age")
    try:
        with tempfile.TemporaryDirectory(prefix="pronto-", dir=stage) as temp:
            root = Path(temp)
            started = utc()
            before = storage_inventory()
            # Full single-database logical snapshot; custom role definitions separately, no passwords.
            run(["pg_dump", "--format=custom", "--lock-wait-timeout=30s", "--file", str(root / "database.dump")])
            run(["pg_restore", "--list", str(root / "database.dump")])
            run(["pg_dumpall", "--roles-only", "--no-role-passwords", "--file", str(root / "roles.sql")])
            if not (root / "database.dump").stat().st_size or not (root / "roles.sql").stat().st_size:
                raise RuntimeError("Empty database or role archive")
            objects_dir = root / "objects"
            objects_dir.mkdir()
            for i, obj in enumerate(before["objects"]):
                # Opaque local names avoid path traversal, collisions and filesystem restrictions.
                local = objects_dir / ("%09d.bin" % i)
                args = ["get-object", "--bucket", obj["bucket"], "--key", obj["key"]]
                if obj["etag"]:
                    args += ["--if-match", obj["etag"]]
                aws([*args, str(local)])
                if local.stat().st_size != obj["bytes"]:
                    raise RuntimeError("Storage object size mismatch")
                obj["archive_path"] = str(local.relative_to(root))
            after = storage_inventory()
            comparable = {"buckets": before["buckets"], "objects": [
                {k: v for k, v in o.items() if k != "archive_path"} for o in before["objects"]]}
            if comparable != after:
                raise RuntimeError("Storage changed during backup")
            (root / "storage-index.json").write_text(json.dumps(before, ensure_ascii=False), encoding="utf-8")
            manifest = {"format": "pronto-backup-v1", "project_ref": ref, "started_at": started,
                        "completed_at": utc(), "files": inventory(root),
                        "scope": "database logical snapshot, role definitions without passwords, storage objects",
                        "restore_tested": False}
            (root / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False), encoding="utf-8")
            assert_inventory(root, manifest["files"])
            # Stream tar directly through age: no unencrypted tar on external storage.
            with partial.open("xb") as out:
                encrypt = subprocess.Popen(["age", "-r", recipient], stdin=subprocess.PIPE, stdout=out,
                                           stderr=subprocess.DEVNULL)
                try:
                    with tarfile.open(fileobj=encrypt.stdin, mode="w|gz") as tar:
                        for file in sorted(root.iterdir()):
                            tar.add(file, arcname=file.name, recursive=True)
                    encrypt.stdin.close()
                    if encrypt.wait(timeout=7200):
                        raise RuntimeError("Encryption failed")
                    out.flush()
                    os.fsync(out.fileno())
                finally:
                    if encrypt.poll() is None:
                        encrypt.kill()
                        encrypt.wait()
            if not partial.stat().st_size:
                raise RuntimeError("Empty encrypted archive")
            partial.rename(final)
            # Only an encrypted file digest is stored outside the encrypted archive.
            sidecar = destination / (final.name + ".sha256")
            sidecar.write_text(digest(final) + "  " + final.name + "\n", encoding="ascii")
            print("BACKUP CREATED (restore not tested):", final.name)
    finally:
        partial.unlink(missing_ok=True)

def verify(archive):
    identity = required("PRONTO_AGE_IDENTITY")
    stage = Path(required("PRONTO_ENCRYPTED_STAGE")).resolve(strict=True)
    sidecar = archive.with_name(archive.name + ".sha256")
    if digest(archive) != sidecar.read_text(encoding="ascii").split()[0]:
        raise RuntimeError("Encrypted archive digest mismatch")
    os.umask(0o077)
    with tempfile.TemporaryDirectory(prefix="pronto-verify-", dir=stage) as temp:
        root = Path(temp)
        decrypted = subprocess.Popen(["age", "-d", "-i", identity, str(archive)],
                                      stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        try:
            with tarfile.open(fileobj=decrypted.stdout, mode="r|gz") as tar:
                tar.extractall(root, filter="data")
            decrypted.stdout.close()
            if decrypted.wait(timeout=7200):
                raise RuntimeError("Decryption failed")
        finally:
            if decrypted.poll() is None:
                decrypted.kill()
                decrypted.wait()
        manifest = json.loads((root / "manifest.json").read_text(encoding="utf-8"))
        if manifest.get("format") != "pronto-backup-v1" or manifest.get("project_ref") != "xgtpvszwzvkwysrswkek":
            raise RuntimeError("Backup format or project mismatch")
        assert_inventory(root, manifest["files"])
        run(["pg_restore", "--list", str(root / "database.dump")])
        print("ARCHIVE INTEGRITY VERIFIED (database restoration not performed)")

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=["backup", "verify"])
    parser.add_argument("--archive", type=Path)
    args = parser.parse_args()
    if args.mode == "backup":
        backup()
    else:
        if args.archive is None:
            parser.error("--archive is required")
        verify(args.archive.resolve(strict=True))
