#!/bin/sh
# Play a script through the real UI in the native runtime: sh tests/playtest/run.sh NAME
# plays tests/playtest/NAME.play and saves its screenshots to out/playtest/NAME/.
set -e
# The job keeps going after a failed step, so the screenshots so far still come back.
mkdir -p "out/playtest/$1"
cd "out/playtest/$1"
STARHERMIT_RENDER_CHECK_PNG="$PWD" timeout 900 "${STARHERMIT:-starhermit}" ../../.. --render-check --quality low --script "../../../tests/playtest/$1.play" 2>&1 || echo "PLAY-FAILED"
