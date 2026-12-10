"""Package the current working tree, including uncommitted source, without local data."""
import argparse
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
ROOT_FILES = (
    'AGENTS.md', 'README.md', 'CHANGELOG.md', '.env.example', '.gitignore',
    'package.json', 'package-lock.json', 'next.config.ts', 'tsconfig.json',
    'playwright.config.ts', 'vitest.config.ts', 'postcss.config.mjs',
    'tailwind.config.ts', 'vercel.json', 'CPER-preview.html',
)
SOURCE_DIRS = (
    '.github', 'src', 'scripts', 'docs', 'tests', 'supabase', 'backend', 'web',
    'data/catalog', 'data/content', 'data/sources', 'public/data', 'public/workers',
)
EXTENSIONS = {'.ts', '.tsx', '.js', '.mjs', '.cjs', '.py', '.json', '.md', '.css', '.html', '.sql', '.yml', '.yaml', '.png'}


def source_files():
    for name in ROOT_FILES:
        path = ROOT / name
        if path.is_file() and not path.is_symlink():
            yield path
    for directory in SOURCE_DIRS:
        for path in sorted((ROOT / directory).rglob('*')):
            rel = path.relative_to(ROOT)
            if (not path.is_file() or path.suffix not in EXTENSIONS
                    or any(part.startswith('.') or part == '__pycache__' for part in rel.parts)
                    or any(parent.is_symlink() for parent in (path, *path.parents) if parent != ROOT)):
                continue
            if rel.parts[0] == 'tests' and (path.name.endswith('-results.json') or path.name == 'results.json'):
                continue
            yield path


def main():
    version = json.loads((ROOT / 'package.json').read_text())['version']
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=ROOT / 'releases' / f'CPER-v{version}-source.zip')
    args = parser.parse_args()
    args.output.parent.mkdir(parents=True, exist_ok=True)
    files = sorted(set(source_files()))
    with ZipFile(args.output, 'w', ZIP_DEFLATED, compresslevel=9) as archive:
        for path in files:
            archive.write(path, f'CPER-v{version}/{path.relative_to(ROOT).as_posix()}')
    print(f'{args.output}: {len(files)} files, {args.output.stat().st_size / 1024 / 1024:.2f} MiB')


if __name__ == '__main__':
    main()
