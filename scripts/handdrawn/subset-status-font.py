"""Rebuild the offline status font with fonttools[woff] and LXGWWenKai-Regular.ttf
from https://github.com/lxgw/LxgwWenKai/tree/f4cc16fa07f7d115135d203065e711d43c3076d3.
Usage: python scripts/handdrawn/subset-status-font.py path/to/LXGWWenKai-Regular.ttf
"""
import json
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

renderer = Path(__file__).resolve().parents[2] / "apps/desktop/src/renderer"
output = renderer / "features/cc-agent/status-font"
characters = set(map(chr, range(0x20, 0x7f)))
for translation in (renderer / "i18n/locales").glob("*/common.json"):
    locale = json.loads(translation.read_text(encoding="utf-8"))
    agent = locale["ccAgent"]
    chat = locale["chat"]
    labels = [
        *agent["agentStatus"].values(),
        *chat["systemCard"]["autoResumePending"].values(),
        *chat["backgroundActivity"].values(),
        agent["sidebar"]["card"]["awaitingPermission"],
        agent["sidebar"]["card"]["awaitingQuestion"],
    ]
    for label in labels:
        if isinstance(label, str):
            characters.update(label)

font = TTFont(sys.argv[1], recalcTimestamp=False)
missing = characters - set(map(chr, font.getBestCmap()))
if missing:
    raise ValueError(f"Missing status characters: {sorted(missing)}")

options = subset.Options()
options.name_IDs = ["*"]
subsetter = subset.Subsetter(options=options)
subsetter.populate(text="".join(sorted(characters)))
subsetter.subset(font)
# Ship the attribution and license with the font in the packaged renderer.
font["name"].setName((output / "OFL.txt").read_text(encoding="utf-8"), 13, 3, 1, 0x409)
font.flavor = "woff2"
font.save(output / "status-ink.woff2")
