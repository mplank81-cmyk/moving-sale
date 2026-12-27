"""Macht aus einem Handyfoto die Dateien für einen Artikel und trägt das Seitenverhältnis ein.

  python tools/photo.py 07 inbox/IMG_1234.HEIC                 freigestellt
  python tools/photo.py 07 inbox/IMG_1234.HEIC --card          rechteckiges Foto (Bilder, Glas, schwieriger Hintergrund)
  python tools/photo.py 07 inbox/raum.jpg --crop .1,.2,.6,.9   nur ein Ausschnitt (links,oben,rechts,unten)
  python tools/photo.py 07 inbox/IMG_1234.HEIC --plain         ohne Aufhellen (z. B. wenn die Farbe genau stimmen muss)
  python tools/photo.py 07b inbox/IMG_1235.HEIC --extra        weiteres Foto, danach "more": ["07b"] eintragen

Braucht: pip install pillow pillow-heif numpy onnxruntime
Modell IS-Net (178 MB), Pfad in ISNET oder tools/isnet.onnx:
  https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx
Es wird nur das Foto selbst neu geschrieben: keine Metadaten, also auch kein Standort und keine Uhrzeit.
"""
import argparse, json, os, sys
from pathlib import Path
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent

def clean(img):
    out = Image.new(img.mode, img.size); out.paste(img); return out

def enhance(img):
    """Behutsam: heller, neutraler, etwas klarer. Verändert nur Licht und Farbe des ganzen Bilds, nie den Gegenstand.
    Kratzer, Flecken und Schäden bleiben sichtbar. Alle Eingriffe sind nach oben begrenzt, damit Farben echt bleiben."""
    import numpy as np
    from PIL import ImageFilter
    x = np.asarray(img).astype('f4') / 255; h, w = x.shape[:2]
    mid = x[int(h * .15):int(h * .85), int(w * .15):int(w * .85)]
    # Farbstich: höchstens 4 % je Kanal, nur aus den grauen, nicht zu dunklen Flächen geschätzt
    lum = x.mean(2); sat = x.max(2) - x.min(2); g = (sat < .16) & (lum > .3) & (lum < .95)
    if g.mean() > .05:
        m = x[g].mean(0); x = x * np.clip(1 + (m.mean() / m - 1) * .5, .96, 1.04)
    # Helligkeit: dunkle Fotos anheben, helle in Ruhe lassen
    med = float(np.median(mid.mean(2))); gamma = float(np.clip(np.log(.42) / np.log(max(med, .02)), .72, 1)) if med < .42 else 1
    x = np.clip(x, 0, 1) ** gamma
    lo, hi = np.percentile(x.mean(2), (.5, 99.5)); lo = min(lo, .03); hi = max(hi, .95); x = np.clip((x - lo) / (hi - lo), 0, 1)
    l = x.mean(2, keepdims=True); x = np.clip(l + (x - l) * 1.03, 0, 1)
    out = Image.fromarray((x * 255 + .5).astype('u1'))
    return out.filter(ImageFilter.UnsharpMask(radius=max(w, h) / 1400, percent=45, threshold=3))

def main():
    a = argparse.ArgumentParser(); a.add_argument('id'); a.add_argument('src'); a.add_argument('--crop'); a.add_argument('--card', action='store_true'); a.add_argument('--extra', action='store_true'); a.add_argument('--plain', action='store_true')
    o = a.parse_args()
    if not o.id.isalnum(): sys.exit('id: nur Buchstaben und Ziffern')
    try:
        import pillow_heif; pillow_heif.register_heif_opener()
    except ImportError: pass
    img = ImageOps.exif_transpose(Image.open(o.src)).convert('RGB')
    if o.crop:
        c = [float(x) for x in o.crop.split(',')]; w, h = img.size
        if len(c) != 4 or not (0 <= c[0] < c[2] <= 1 and 0 <= c[1] < c[3] <= 1): sys.exit('--crop: links,oben,rechts,unten zwischen 0 und 1')
        img = img.crop((int(c[0] * w), int(c[1] * h), int(c[2] * w), int(c[3] * h)))
    if not o.plain: img = enhance(img)
    big = clean(img.copy()); big.thumbnail((2400, 2400), Image.LANCZOS); (ROOT / 'public/full').mkdir(exist_ok=True); big.save(ROOT / f'public/full/{o.id}.webp', quality=80)
    img.thumbnail((1200, 1200), Image.LANCZOS); img = clean(img)
    img.save(ROOT / f'public/photos/{o.id}.webp', quality=80)
    if o.extra: print('Foto', o.id, 'fertig'); return
    ar = img.width / img.height
    cut = ROOT / f'public/cut/{o.id}.webp'
    if o.card: cut.unlink(missing_ok=True)
    else:
        import numpy as np, onnxruntime as ort
        model = os.environ.get('ISNET', str(ROOT / 'tools/isnet.onnx'))
        s = ort.InferenceSession(model, providers=['CPUExecutionProvider'])
        x = np.asarray(img.resize((1024, 1024), Image.BILINEAR)).astype('f4') / 255 - .5
        m = s.run(None, {s.get_inputs()[0].name: x.transpose(2, 0, 1)[None]})[0][0, 0]
        m = np.clip(((m - m.min()) / max(1e-6, m.max() - m.min()) - .25) / .5, 0, 1)
        M = Image.fromarray((m * 255).astype('u1')).resize(img.size, Image.BILINEAR)
        box = M.point(lambda v: 255 * (v > 40)).getbbox()
        if not box: sys.exit('Kein Gegenstand erkannt. Bitte --card oder --crop benutzen.')
        b = img.convert('RGBA'); b.putalpha(M); b = b.crop(box); b.thumbnail((1100, 1100), Image.LANCZOS); b.save(cut, quality=84); ar = b.width / b.height
    p = ROOT / 'public/data/items.json'; items = json.loads(p.read_text())
    hit = [i for i in items if i['id'] == o.id]
    for i in hit: i['ar'] = round(ar, 3); i['mode'] = 'card' if o.card else 'cutout'; i['full'] = True
    if hit: p.write_text('[\n' + ',\n'.join(json.dumps(i, ensure_ascii=False) for i in items) + '\n]\n')
    print(o.id, 'fertig,', 'Karte' if o.card else 'freigestellt,', f'ar={ar:.3f}', '' if hit else '(noch kein Eintrag in items.json)')
if __name__ == '__main__': main()
