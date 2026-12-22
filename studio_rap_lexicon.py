"""Add editorial rap vocabulary to the Studio-only offline bundle.

Original keyword inventory; no song lyrics. Generated/anchor forms are always
approximate, never promote them to the independently vetted German API index.
"""
from rhyme_lexicon import RAP_READINGS, vowel_chain
import json
import re
import unicodedata
from pathlib import Path

# German readings for otherwise ungrouped terms. Keep these estimates
# distinct from dictionary transcriptions and stress the last spoken letter.
RAP_IPA = {"m5":"ɛm ˈfʏnf", "ysl":"ʏpsilɔn ɛs ˈɛl", "fürth":"fʏʁt"}

# Explicit German rap-style end-sound hypotheses, not native pronunciation.
ANCHORS = {
    "karim":"Team", "kareem":"Team", "hakim":"Team", "selim":"Team",
    "rahim":"Team", "sadiq":"Musik", "sadik":"Musik",
    "ronaldo":"Saldo", "cristiano ronaldo":"Saldo",
    "benzema":"Thema", "karim benzema":"Thema",
    "brudi":"Rudi", "flexen":"Hexen", "wallah":"Allah",
    "haaland":"Land", "erling haaland":"Land",
    "bellingham":"Amsterdam", "jude bellingham":"Amsterdam",
    "dior":"Tor", "shindy":"Indie", "kollegah":"Kollege",
}
REQUIRED = (
    "Sadiq","Karim","Ronaldo","Jude Bellingham","Haaland","Digga","Brudi",
    "Wallah","Inshallah","flexen","Disstrack","Straßenrap","Dior","BMW",
    "SSIO","Bushido","Kollegah","MoTrip","Shindy","Eko Fresh","Haftbefehl",
    "Miami Yacine","Punchline","Doubletime","Gucci","Lamborghini","iPhone",
    "Habibi","Kylian Mbappé","Lamine Yamal","TikTok","Deutschrap",
)

def normalize(word):
    return unicodedata.normalize("NFC", word).strip().lower()

def read_inventory(path):
    terms = {}
    for line in Path(path).read_text(encoding="utf-8").splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        category, voice, words = line.split("\t", 2)
        for word in words.split("|"):
            word = unicodedata.normalize("NFC", word.strip())
            if not word or len(word)>60 or not any(c.isalpha() for c in word):
                continue
            terms.setdefault(normalize(word), (word, category, voice))
    return terms

def extend(path, groups, inventory, phonemize, tail, syllables):
    path = Path(path)
    rows = json.loads(path.read_text(encoding="utf-8"))
    by_word = {normalize(row[0]):i for i,row in enumerate(rows)}
    terms = read_inventory(inventory)
    added = updated = preserved = 0
    skipped = []
    for key, (word,category,voice) in terms.items():
        i = by_word.get(key)
        prev = rows[i] if i is not None else None
        if prev is not None and key == "sadiq": prev[0] = "SadiQ"
        # Dictionary evidence wins over editorial inference.
        if prev is not None and not (len(prev)>3 and prev[3]):
            preserved += 1
            continue
        phonetic = RAP_READINGS.get(key) or RAP_IPA.get(key) or phonemize(word, voice)
        if not phonetic:
            phonetic = phonemize(word, "de")
        rhyme_key = tail(phonetic) if phonetic else ""
        anchor = ANCHORS.get(key)
        anchor_i = by_word.get(normalize(anchor)) if anchor else None
        if anchor_i is not None:
            group = rows[anchor_i][1]
        elif rhyme_key:
            group = groups.setdefault(rhyme_key,len(groups))
        elif prev is not None:
            group = prev[1]
        else:
            skipped.append(word)
            continue
        # The 4th field marks estimated pronunciation. 5th is editorial category.
        count = max(1, syllables(phonetic)) if phonetic else (prev[2] if prev else 1)
        row = [prev[0] if prev else word,group,count,1,category]
        chain=vowel_chain(phonetic) if phonetic else ""
        if not chain and prev and len(prev)>5:chain=prev[5]
        row.append(chain)
        if i is None:
            by_word[key] = len(rows)
            rows.append(row)
            added += 1
        else:
            # Keep the original estimate unless a specific pronunciation/voice
            # was intentionally supplied. Preserve other existing group IDs.
            if not anchor and key not in RAP_IPA and voice == "de":
                row[1:3] = prev[1:3]
                if len(prev)>5:row[5]=prev[5]
            rows[i] = row
            updated += 1
    missing = [w for w in REQUIRED if normalize(w) not in by_word]
    if missing:
        raise ValueError(f"Studio rap coverage missing required terms: {missing}")
    assert len(by_word)==len(rows)
    path.write_text(json.dumps(rows,ensure_ascii=False,separators=(",",":")),encoding="utf-8")
    print(f"Studio editorial rap coverage: {len(terms)} unique terms; added={added}, updated={updated}, dictionary-preserved={preserved}, skipped={len(skipped)}; total={len(rows)}")
    if skipped:
        print("Studio rap terms without pronunciation:", ", ".join(skipped))
    return len(rows)
