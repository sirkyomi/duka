#!/bin/sh
set -eu
version=v0.5.3
case $(uname -s) in Linux) os=linux;; Darwin) os=darwin;; *) echo "Unsupported OS" >&2; exit 1;; esac
case $(uname -m) in x86_64) arch=x64;; arm64|aarch64) arch=arm64;; *) echo "Unsupported CPU" >&2; exit 1;; esac
case "$os-$arch" in
  darwin-arm64|darwin-x64) ;;
  linux-x64) getconf GNU_LIBC_VERSION >/dev/null 2>&1 || { echo "Linux requires glibc" >&2; exit 1; } ;;
  *) echo "No package for $os-$arch" >&2; exit 1 ;;
esac
asset=duka-$os-$arch.tar.gz
root="$HOME/.local/share/duka"
target="$root/$version"
if [ ! -x "$target/duka" ]; then
  mkdir -p "$root"
  tmp=$(mktemp -d "$root/install.XXXXXXXX")
  trap 'rm -rf "$tmp"' EXIT
  if [ -n "${DUKA_PACKAGES:-}" ]; then
    cp "$DUKA_PACKAGES/$asset" "$DUKA_PACKAGES/$asset.sha256" "$tmp/"
  else
    url="https://github.com/Sirkyomi/duka/releases/download/$version"
    for file in "$asset.sha256" "$asset"; do
      curl --fail --silent --show-error --location --proto '=https' --retry 2 \
        --output "$tmp/$file" "$url/$file"
    done
  fi
  expected=$(awk 'NR==1 {print $1}' "$tmp/$asset.sha256")
  if command -v sha256sum >/dev/null; then actual=$(sha256sum "$tmp/$asset"); else actual=$(shasum -a 256 "$tmp/$asset"); fi
  [ "$expected" = "${actual%% *}" ] || { echo "Checksum mismatch" >&2; exit 1; }
  mkdir "$tmp/engine"
  tar -xzf "$tmp/$asset" -C "$tmp/engine"
  (cd "$tmp" && ./engine/duka init >/dev/null)
  [ ! -e "$target" ] || { echo "Check incomplete installation at $target" >&2; exit 1; }
  mv "$tmp/engine" "$target"
fi
"$target/duka" init
