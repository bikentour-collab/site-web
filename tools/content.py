"""Contenu du site, lu dans content/*.json (modifiable dans l'admin /admin).
Expose les mêmes structures qu'avant pour les générateurs (build.py, pages.py, blog.py)."""
import json, os
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
C = os.path.join(ROOT, 'content')
SITE = 'https://www.bikentour.com'
LANG = os.environ.get('SITE_LANG', 'fr')

_UP = os.path.join(ROOT, 'assets', 'img', 'uploads')
_RAW = ('.jpg', '.jpeg', '.png')


def _optimize_uploads():
    """Photos envoyées depuis l'admin : une copie .webp redimensionnée (2000 px max) est créée à côté de l'original."""
    from PIL import ImageOps
    for f in os.listdir(_UP) if os.path.isdir(_UP) else []:
        src = os.path.join(_UP, f)
        dst = os.path.splitext(src)[0] + '.webp'
        if not f.lower().endswith(_RAW) or (os.path.exists(dst) and os.path.getmtime(dst) >= os.path.getmtime(src)):
            continue
        try:
            im = ImageOps.exif_transpose(Image.open(src))
            im = im.convert('RGBA' if im.mode in ('RGBA', 'LA', 'P') and f.lower().endswith('.png') else 'RGB')
            im.thumbnail((2000, 2000))
            im.save(dst, 'WEBP', quality=80, method=6)
        except Exception as e:
            print('photo ignorée :', f, e)


def webp(name):
    """'uploads/photo.jpg' -> 'uploads/photo.webp' quand la version optimisée existe."""
    if name.lower().endswith(_RAW) and os.path.isfile(os.path.join(ROOT, 'assets', 'img', os.path.splitext(name)[0] + '.webp')):
        return os.path.splitext(name)[0] + '.webp'
    return name


if LANG == 'fr':
    _optimize_uploads()


# champs jamais repris d'une traduction (identifiants, liens, photos, prix, niveaux)
KEEP = {'id', 'url', 'img', 'hero_image', 'color', 'dur', 'iso', 'good', 'level', 'grid', 'oneway', 'day', 'weekend', 'week',
        'extra', 'protect', 'deposit', 'prix', 'google_note', 'google_avis', 'tripadvisor_avis', 'reservation', 'telephone',
        'telephone_affiche', 'email', 'analytics_ga4', 'matomo_url', 'matomo_id', 'lat', 'lon', 'article', 'image', 'itineraire', 'vedette'}


def merge(fr, tr, key=None):
    """Superpose une traduction (content/<langue>/x.json) au contenu français.
    Seuls les textes sont repris : prix, photos, identifiants et liens restent ceux du français."""
    if key in KEEP:
        return fr
    if isinstance(fr, dict) and isinstance(tr, dict):
        return {k: merge(v, tr[k], k) if k in tr else v for k, v in fr.items()}
    if isinstance(fr, list) and isinstance(tr, list):
        if fr and isinstance(fr[0], str):  # liste de textes : la traduction remplace la liste
            return tr if tr and all(isinstance(x, str) for x in tr) else fr
        return [merge(a, b) for a, b in zip(fr, tr)] + fr[len(tr):]
    if isinstance(fr, str) and isinstance(tr, str) and tr.strip():
        return tr
    return fr


def load(name, lang=None):
    lang = lang or LANG
    data = json.load(open(os.path.join(C, 'fr', name), encoding='utf-8'))
    path = os.path.join(C, lang, name)
    if lang != 'fr' and os.path.exists(path):
        data = merge(data, json.load(open(path, encoding='utf-8')))
    return data


def image(d, key='img'):
    """Chemin d'image de l'admin ('/assets/img/x.webp') -> 'x.webp' + dimensions réelles (iw, ih)."""
    name = webp(str(d.get(key) or 'v2-bord-de-loire.webp').split('/assets/img/', 1)[-1].lstrip('/'))
    d[key] = name
    try:
        d['iw'], d['ih'] = Image.open(os.path.join(ROOT, 'assets', 'img', name)).size
    except Exception:
        d['iw'], d['ih'] = 1200, 800
    return d


def pairs(items, a, b):
    return [(x.get(a, ''), x.get(b, '')) for x in (items or [])]


_s = load('site.json')
SITE_CFG = _s
BOOK, PHONE, PHONE_TXT, EMAIL = _s['reservation'], _s['telephone'], _s['telephone_affiche'], _s['email']

_v = load('velos.json')
BIKES = []
for _b in _v['velos']:
    _b = image(dict(_b))
    _b['specs'] = pairs(_b.get('specs'), 'label', 'valeur')
    _b.setdefault('grid', [])
    _b['grid'] = [int(x) for x in (_b['grid'] or [])]
    _b.setdefault('protect', None)
    _b.setdefault('good', [])
    BIKES.append(_b)
ACCESSORIES = pairs(_v['accessoires'], 'nom', 'prix')
ACC_DESC = {x.get('nom', ''): x.get('description') or '' for x in _v['accessoires']}
ACC_BOOK = {x.get('nom', ''): x.get('reservation') or '' for x in _v['accessoires']}
# image de chaque accessoire : photo envoyée dans l'admin, sinon illustration par défaut (assets/img/acc/)
_ACC_ILLU = [('sacoches arri', 'sacoches'), ('guidon', 'guidon'), ('selle', 'housse'), ('smartphone', 'smartphone'), ('siège', 'siege'), ('siege', 'siege'), ('remorque', 'remorque'), ('casque', 'casque')]
def _acc_img(x):
    if x.get('image'):
        return x['image']
    n = (x.get('nom') or '').lower()
    for k, f in _ACC_ILLU:
        if k in n:
            return f'/assets/img/acc/{f}.svg'
    return ''
ACC_IMG = {x.get('nom', ''): _acc_img(x) for x in _v['accessoires']}
ACC_STAR = next((x.get('nom', '') for x in _v['accessoires'] if x.get('vedette')), _v['accessoires'][0].get('nom', '') if _v['accessoires'] else '')
INCLUDED = _v['inclus']

TOURS = []
for _t in load('visites.json')['visites']:
    _t = image(dict(_t))
    _t['stops'] = pairs(_t.get('stops'), 'lieu', 'texte')
    TOURS.append(_t)

GROUP_OFFERS = load('groupes.json')['offres']
BALADES = load('balades.json')['balades']

ROUTE_EXTRA = {}
for _r in load('itineraires.json')['itineraires']:
    _p = dict(_r['page'])
    _p['stages'] = pairs(_p.get('stages'), 'etape', 'texte')
    _p['faq'] = pairs(_p.get('faq'), 'question', 'reponse')
    ROUTE_EXTRA[_r['id']] = _p

FAQ_FULL = [(r['titre'], pairs(r['questions'], 'question', 'reponse')) for r in load('faq.json')['rubriques']]

HOME = image(load('accueil.json'), 'hero_image')
FAQ_HOME = pairs(HOME['faq'], 'question', 'reponse')

PRESS = [(a['media'], a['titre'], a['url']) for a in load('presse.json')['articles']]
REFS = [(a['media'], a['titre'], a['url']) for a in load('presse.json').get('references', [])]
