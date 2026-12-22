set -eu
d=assets/arena
cp node_modules/animejs/lib/anime.min.js "$d/anime.js"
cp node_modules/canvas-confetti/dist/confetti.browser.js "$d/confetti.js"
cp node_modules/lucide/dist/umd/lucide.min.js "$d/lucide.js"
cp node_modules/@fontsource/space-grotesk/files/space-grotesk-latin-400-normal.woff2 "$d/body.woff2"
cp node_modules/@fontsource/barlow-condensed/files/barlow-condensed-latin-700-normal.woff2 "$d/display.woff2"
echo 'Arena / Microsoft Fluent Emoji (MIT) • Anime.js • canvas-confetti • Lucide • Barlow Condensed • Space Grotesk' > "$d/credits.txt"
for pkg in animejs lucide canvas-confetti @fontsource/space-grotesk @fontsource/barlow-condensed; do
 echo >> "$d/credits.txt"
 echo "$pkg" >> "$d/credits.txt"
 find "node_modules/$pkg" -maxdepth 1 -iname 'license*' -exec cat {} \; >> "$d/credits.txt"
done
base=https://raw.githubusercontent.com/microsoft/fluentui-emoji/main
curl -fsSL --retry 3 "$base/LICENSE" >> "$d/credits.txt"
for name in 'Studio microphone' Fire Trophy; do
 file=$(echo "$name"|tr '[:upper:] ' '[:lower:]_')
 curl -fsSL --retry 3 "$base/assets/${name// /%20}/3D/${file}_3d.png" -o "$d/${name%% *}.png"
done
sha256sum -c <<'CHECK'
7a0c685baf47e2d2d7107ff5c01433a19553bea1115d19332e5b865e2f323a61  assets/arena/Studio.png
d56355132d73df1741edcf37cb4e21ad54f1c46eeb76fa17224607abf4128c3f  assets/arena/Fire.png
7c4a9805f354eb2aec35063a95a4043306efc726324c0d128883f24497857bbc  assets/arena/Trophy.png
CHECK
