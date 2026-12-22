set -eu
d=assets/arena
cp node_modules/canvas-confetti/dist/confetti.browser.js "$d/confetti.js"
cp node_modules/motion/dist/motion.js "$d/motion.js"
cp node_modules/animate.css/animate.min.css "$d/animate.min.css"
cp node_modules/vanilla-tilt/dist/vanilla-tilt.min.js "$d/tilt.js"
mkdir -p "$d/icons"
cp -R node_modules/@phosphor-icons/web/src/bold/. "$d/icons/"
cp node_modules/@fontsource/space-grotesk/files/space-grotesk-latin-400-normal.woff2 "$d/body.woff2"
cp node_modules/@fontsource/barlow-condensed/files/barlow-condensed-latin-700-normal.woff2 "$d/display.woff2"
cp node_modules/@fontsource/anton/files/anton-latin-400-normal.woff2 "$d/anton.woff2"
echo 'ReimFlow Arena • Howler.js, Motion, Animate.css, VanillaTilt, canvas-confetti, Phosphor, Anton, Space Grotesk, Barlow Condensed' > "$d/credits.txt"
for pkg in howler motion animate.css vanilla-tilt canvas-confetti @phosphor-icons/web @fontsource/anton @fontsource/space-grotesk @fontsource/barlow-condensed; do
 echo >> "$d/credits.txt"
 echo "$pkg" >> "$d/credits.txt"
 find "node_modules/$pkg" -maxdepth 1 -iname 'license*' -exec cat {} \; >> "$d/credits.txt"
done
test -s "$d/icons/style.css"
cp node_modules/howler/dist/howler.min.js "$d/howler.js"
python3 scripts/arena-sound.py

node --input-type=module <<'JS'
import sharp from 'sharp'
import {createAvatar} from '@dicebear/core'
import * as bottts from '@dicebear/bottts'
import {writeFileSync} from 'node:fs'
const root='assets/arena/'
for(let i=0;i<6;i++)writeFileSync(root+'player'+i+'.svg',createAvatar(bottts,{seed:'arena'+i,size:180}).toString())
const {width,height}=await sharp(root+'modes.webp').metadata()
for(const n of [192,512])await sharp(root+'modes.webp').extract({left:0,top:0,width:Math.floor(width/2),height:Math.floor(height/2)}).resize(n,n).png().toFile(root+'app'+n+'.png')
JS
echo 'Bottts by Pablo Stanley via DiceBear · https://www.dicebear.com/styles/bottts/ · https://creativecommons.org/licenses/by/4.0/' >> "$d/credits.txt"
