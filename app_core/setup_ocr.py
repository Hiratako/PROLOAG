"""Explicit OCR installation with dependencies isolated from Streamlit and ASR."""

import argparse
from pathlib import Path
import subprocess
import sys


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--gpu", action="store_true", help="Install the optional NVIDIA GPU runtime.")
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    suffix = f"{sys.version_info.major}{sys.version_info.minor}"
    if args.gpu:
        target = root / f".deps-ocr-gpu{suffix}"
        packages = ["onnxruntime-gpu[cuda,cudnn]==1.31.1"]
    else:
        target = root / f".deps-ocr{suffix}"
        packages = ["-r", str(root / "requirements-ocr.txt")]
    subprocess.run(
        [
            sys.executable,
            "-B",
            "-m",
            "pip",
            "install",
            "--disable-pip-version-check",
            "--no-warn-script-location",
            "--target",
            str(target),
            "--upgrade",
            *packages,
        ],
        check=True,
    )
    print("Installed OCR engine:", target)
    print("Recognition models download only when OCR is started.")


if __name__ == "__main__":
    main()
