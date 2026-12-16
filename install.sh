#!/bin/sh
# AI Hub Extras - installer for Linux (needs python3). Usage: ./install.sh [ferdium_folder]
# Close Ferdium first. If Ferdium is in a system folder (/opt...), run with sudo.
exec python3 -I "$(dirname "$0")/install/patch.py" install "$@"
