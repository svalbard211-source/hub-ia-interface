#!/bin/sh
# AI Hub Extras - removes the pack and puts the original Ferdium files back. Usage: ./uninstall.sh [ferdium_folder]
exec python3 -I "$(dirname "$0")/install/patch.py" uninstall "$@"
