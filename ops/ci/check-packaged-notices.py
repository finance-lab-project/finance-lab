"""Verify that Spring Boot packaged the original Maven runtime dependency JARs."""
import hashlib
import os
from pathlib import Path
import re
import sys
import zipfile


def digest(stream):
    return hashlib.file_digest(stream, "sha256").hexdigest()


def check(application, classpath):
    dependencies = [Path(entry) for entry in classpath.read_text().strip().split(os.pathsep)]
    notices = 0
    with zipfile.ZipFile(application) as package:
        for source in sorted(dependencies):
            with source.open("rb") as original, package.open("BOOT-INF/lib/" + source.name) as packaged:
                if digest(packaged) != digest(original):
                    raise ValueError(f"Packaged dependency differs from Maven artifact: {source.name}")
            with zipfile.ZipFile(source) as dependency:
                entries = [entry.filename for entry in dependency.infolist() if not entry.is_dir()
                           and re.search(r"(?:^|/)(?:licen[cs]e|notice|copyright|copying)(?:$|[._-])",
                                         entry.filename, re.IGNORECASE)]
                for entry in entries:
                    print(f"{source.name}\t{entry}")
                notices += len(entries)
    if not notices:
        raise ValueError("No license or attribution notices found in the resolved dependencies")
    print(f"Verified {len(dependencies)} complete runtime JARs against Maven, including {notices} notice files.")


if __name__ == "__main__":
    check(Path(sys.argv[1]), Path(sys.argv[2]))
