"""Validate archive metadata and report a non-destructive Drive retention plan."""

import configparser
import hashlib
import json
import re
import sys
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

ARCHIVE = re.compile(r"market-days-prod-app-(\d{8}T\d{6}Z)-\d+-\d+\.zip")
PINNED = {
    "market-days-prod-app-v1-2026-12-09.zip",
    "1UguJEWqQ0RvtAcQYZmyHPiLz_nI4vE5r",
    "1EJZT4Zu_08kT-M_NBVzt9-VSs9lo_-lW",
}
SENSITIVE = re.compile(
    r"sb_secret_[a-z0-9_-]{12,}|\bPASSWORD\s+'[^']+'|postgres(?:ql)?://[^\s/]+:[^\s/]+@",
    re.IGNORECASE,
)


def validate_config(path):
    config = configparser.ConfigParser(interpolation=None)
    try:
        config.read(path, encoding="utf-8-sig")
        remote = config["market-backup"]
        token = json.loads(remote.get("token", "{}"))
        valid = (
            config.sections() == ["market-backup"]
            and remote.get("type") == "drive"
            and remote.get("scope") == "drive"
            and remote.get("client_id")
            and remote.get("client_secret")
            and token.get("refresh_token")
            and not remote.get("service_account_file")
            and not remote.get("service_account_credentials")
        )
    except (configparser.Error, KeyError, ValueError, AttributeError):
        valid = False
    if not valid:
        raise SystemExit("Provide a dedicated Google Drive user OAuth remote named market-backup")


def file_record(path):
    with path.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    return {"name": path.name, "bytes": path.stat().st_size, "sha256": digest}


def prepare_roles(stage):
    roles = stage / "roles-no-passwords.sql"
    for path in (roles, stage / "rendered.sql", stage / "cron-reference.json"):
        with path.open(encoding="utf-8") as stream:
            if any(SENSITIVE.search(line) for line in stream):
                raise SystemExit("Possible credential in the backup payload")
    original = roles.read_text(encoding="utf-8")
    portable, replacements = re.subn(
        r"^(GRANT [^\n]+) GRANTED BY supabase_admin;$", r"\1;", original, flags=re.MULTILINE
    )
    if replacements != len(re.findall(r"^GRANT .* GRANTED BY ", original, re.MULTILINE)):
        raise SystemExit("Review additional hosted role grantors before isolated replay")
    (stage / "roles-isolated-replay.sql").write_text(portable, encoding="utf-8")


def validate_restore(stage, client_version):
    before, after, restored = [
        json.loads((stage / name).read_text(encoding="utf-8"))
        for name in ("before.json", "after.json", "restored.json")
    ]
    if before != after or restored != after:
        raise SystemExit("Production export and isolated restore represent different application states")
    if not after["version"] or not after["migrations"] or not re.fullmatch(
        r"[0-9a-f]{64}", after["currentSha256"] or ""
    ):
        raise SystemExit("Incomplete application version, migration history or snapshot digest")
    if (stage / "role-version.txt").read_text().strip() != after["version"]:
        raise SystemExit("Restored service role returned a different application version")
    names = (
        "market-days-prod-app.dump", "roles-no-passwords.sql",
        "roles-isolated-replay.sql", "cron-reference.json", "RESTORE.md",
    )
    manifest = {
        "sourceProjectRef": "fvdufmvoaiypgaxnuixz",
        "tls": "verify-full",
        "pgClient": client_version,
        "capturedAt": datetime.now(ZoneInfo("UTC")).isoformat(),
        "captured": after,
        "files": [file_record(stage / name) for name in names],
    }
    (stage / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")


def verify_size(stat, local):
    if json.loads(stat.read_text(encoding="utf-8"))["Size"] != local.stat().st_size:
        raise SystemExit("Google Drive reported a different archive size")


def retention_plan(entries):
    # An archive is eligible for assessment after the verified-upload marker exists.
    counts = {}
    for entry in entries:
        name = entry["Name"]
        counts[name] = counts.get(name, 0) + 1
    pinned = {entry["Name"] for entry in entries if {entry["Name"], entry.get("ID")} & PINNED}
    eligible = []
    for name in counts:
        match = ARCHIVE.fullmatch(name)
        if match and counts[name] == counts.get(name + ".sha256") == 1:
            captured = datetime.strptime(match[1], "%Y%m%dT%H%M%SZ").replace(tzinfo=ZoneInfo("UTC"))
            eligible.append((captured.astimezone(ZoneInfo("Asia/Taipei")), name))

    def representatives(period, limit):
        by_period = {}
        for captured, name in sorted(eligible, reverse=True):
            by_period.setdefault(period(captured), name)
        return set(list(by_period.values())[:limit])

    daily = representatives(lambda date: date.date(), 30)
    weekly = representatives(lambda date: date.isocalendar()[:2], 12)
    monthly = representatives(lambda date: (date.year, date.month), 12)
    keep = daily | weekly | monthly | pinned
    return {
        "daily": len(daily), "weekly": len(weekly), "monthly": len(monthly),
        "pinned": len(pinned), "keep": sorted(keep),
        "candidates": sorted({name for _, name in eligible} - keep),
    }


def main():
    command, path, *args = sys.argv[1:]
    path = Path(path)
    if command == "config":
        validate_config(path)
    elif command == "roles":
        prepare_roles(path)
    elif command == "restore":
        validate_restore(path, args[0])
    elif command == "size":
        verify_size(path, Path(args[0]))
    elif command == "retention":
        plan = retention_plan(json.loads(path.read_text(encoding="utf-8")))
        print(
            f"Retention dry run. Daily {plan['daily']}/30, weekly {plan['weekly']}/12, "
            f"monthly {plan['monthly']}/12, pinned {plan['pinned']}, "
            f"review candidates {len(plan['candidates'])}."
        )
    else:
        raise SystemExit(f"Unknown backup verification command {command}")


if __name__ == "__main__":
    main()
