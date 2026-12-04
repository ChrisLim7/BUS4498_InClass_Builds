#!/bin/zsh
# Usage: scripts/prep-photos.sh <bottle-christian> <bottle-theo> <meal-no-word> <snack-mango> <trick>
# Converts each photo (HEIC/JPEG/PNG) to JPEG, max 1568 px, upright, with ALL metadata (incl. GPS) removed.
set -e
names=(bottle-christian bottle-theo meal-no-word snack-mango trick)
out="$(dirname $0)/../test-data"; tmp=$(mktemp -d)
for i in {1..5}; do
  src="${@[$i]}"; [ -f "$src" ] || { echo "missing: $src"; exit 1; }
  sips -s format jpeg -Z 1568 "$src" --out "$tmp/${names[$i]}.jpg" >/dev/null
  python3 -I -c 'import sys; from PIL import Image, ImageOps; im=ImageOps.exif_transpose(Image.open(sys.argv[1])).convert("RGB"); im.save(sys.argv[2], "JPEG", quality=85)' "$tmp/${names[$i]}.jpg" "$out/${names[$i]}.jpg"
  echo "${names[$i]}.jpg  $(python3 -I -c 'import sys; from PIL import Image; im=Image.open(sys.argv[1]); print(im.size, "exif:", len(im.getexif()))' "$out/${names[$i]}.jpg")"
done
rm -rf "$tmp"
