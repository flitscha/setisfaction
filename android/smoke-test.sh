#!/usr/bin/env bash
# Runs on an emulator in CI: does the app start, and does a pairing link go all
# the way to the server? The made-up token must come back as "no longer valid".
set -euo pipefail
PKG=app.setisfaction.steps
# uiautomator switches to single quotes when the text itself contains double ones.
ATTRIBUTE="(text|bounds)=(\"[^\"]*\"|'[^']*')"

screen() {
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1 || true
  adb shell cat /sdcard/ui.xml 2>/dev/null | tr '\n' ' ' | grep -oE "$ATTRIBUTE" | paste -sd' ' || true
}

wait_for() {
  for _ in $(seq 1 30); do
    last=$(screen)
    if [[ "$last" == *"$1"* ]]; then echo "::notice::found '$1'"; return 0; fi
    sleep 2
  done
  echo "::error::'$1' never appeared. Screen: ${last:0:1500}"
  echo "::error::$(adb logcat -d -t 400 | grep -E "AndroidRuntime|$PKG" | tail -15 | tr '\n' '|')"
  return 1
}

tap() {
  local b
  b=$(screen | grep -oiE "text=\"$1\" bounds=\"\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]\"" | grep -oE '[0-9]+' | tail -4 | paste -sd' ')
  read -r x1 y1 x2 y2 <<<"$b"
  adb shell input tap $(((x1 + x2) / 2)) $(((y1 + y2) / 2))
}

adb install android/app/build/outputs/apk/release/app-release.apk
adb shell pm grant $PKG android.permission.ACTIVITY_RECOGNITION
adb shell am start -W -n $PKG/.MainActivity
wait_for "Not connected yet"

adb shell am start -W -a android.intent.action.VIEW -d "setisfaction-steps://pair?token=$(printf 'A%.0s' $(seq 43))" $PKG
wait_for "Send your step count"
tap "Connect"
wait_for "no longer valid"

# The web app's sync button. The connection is invalid here, so instead of
# going back to the browser it has to stay open and say so.
adb shell am start -W -a android.intent.action.VIEW -d "setisfaction-steps://pair?sync=1" $PKG
sleep 3
wait_for "no longer valid"
