"""Project paths (portable: everything is relative to this repo folder)."""
import os
BUILD = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(BUILD)
# external reference data (schemas, vanilla samples); override with VTX_EXT
EXT = os.environ.get('VTX_EXT', os.path.join(ROOT, '.ext'))
SCHEMAS = os.path.join(EXT, 'schemas')
VANILLA = os.path.join(EXT, 'vanilla')
OUT = os.path.join(ROOT, 'out')
PREVIEW = os.path.join(ROOT, 'preview')
PACK_SRC = os.path.join(ROOT, 'pack_src')
FONTS = os.path.join(EXT, 'gfonts', 'ofl')
FONT_TITLE = os.path.join(FONTS, 'anton', 'Anton-Regular.ttf')
FONT_SUB = os.path.join(FONTS, 'montserrat', 'Montserrat[wght].ttf')
FONT_PIXEL = os.path.join(FONTS, 'pixelifysans', 'PixelifySans[wght].ttf')
