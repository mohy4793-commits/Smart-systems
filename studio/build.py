"""Build the portable Smart Systems Studio ZIP from the current checkout."""

import argparse
import hashlib
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


ROOT = Path(__file__).resolve().parents[1]
RUNTIME_EXTENSIONS = {".mjs", ".css", ".html", ".cmd", ".sh", ".md", ".py"}


def sources():
    yield ROOT / "README.md"
    if (ROOT / "package.json").is_file():
        yield ROOT / "package.json"
    for folder in ("systems", "skills", "project-instructions", "references"):
        yield from (path for path in (ROOT / folder).rglob("*") if path.is_file())
    yield from (path for path in (ROOT / "studio").iterdir()
                if path.is_file() and path.suffix in RUNTIME_EXTENSIONS)


def build(output):
    output.parent.mkdir(parents=True, exist_ok=True)
    temporary = output.with_name(output.name + ".tmp")
    checksums = {}
    with ZipFile(temporary, "w", compression=ZIP_DEFLATED) as archive:
        for path in sorted(sources()):
            name = path.relative_to(ROOT).as_posix()
            content = path.read_bytes()
            checksums[name] = hashlib.sha256(content).hexdigest()
            archive.writestr(ZipInfo(name), content, compress_type=ZIP_DEFLATED)
        manifest = json.dumps({"sha256": checksums}, indent=2) + "\n"
        archive.writestr(ZipInfo("studio-manifest.json"), manifest, compress_type=ZIP_DEFLATED)
    temporary.replace(output)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT / "dist" / "smart-systems-studio.zip")
    args = parser.parse_args()
    build(args.output)
    print(args.output)
