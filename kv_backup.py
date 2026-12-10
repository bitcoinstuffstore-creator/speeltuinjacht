#!/usr/bin/env python3
"""Kopie van de Cloudflare-database (KV SJDATA) naar Mijn Drive/BACK-UP/Speeltuinjacht.

Daarin staat alles wat ouders invullen: afvinken, oordelen, foto's, opmerkingen, voorstellen,
gezinscodes, pushaanmeldingen en de statistieken. Die gegevens bestaan verder nergens.

Gebruik:  python3 kv_backup.py          (backup.sh roept dit aan)
Uitvoer:  BACK-UP/Speeltuinjacht/kv-JJJJ-MM-DD.json.gz  {"gemaakt", "namespace", "aantal", "sleutels": {naam: {"waarde", "expiration"?, "metadata"?}}}
          Een per dag (een tweede run die dag overschrijft). Oude kopieen worden niet automatisch gewist.
Terugzetten (een sleutel): npx wrangler kv key put --namespace-id <id> --remote <naam> "<waarde>"
Terugzetten (alles): de sleutels omzetten naar [{"key","value"}] en `npx wrangler kv bulk put <bestand> --namespace-id <id> --remote`.
"""
import datetime, gzip, json, os, subprocess, sys, tempfile

NS = '95175eb189fe475cae460bc3ba3069c2'   # SJDATA, zie wrangler.toml
HIER = os.path.dirname(os.path.abspath(__file__))
DRIVE = os.path.abspath(os.path.join(HIER, '..', '..', '..', '..', '..'))
DOEL = os.path.join(DRIVE, 'BACK-UP', 'Speeltuinjacht')
PER_KEER = 100


def wrangler(*args):
    r = subprocess.run(['npx', 'wrangler', 'kv', *args, '--namespace-id', NS, '--remote'],
                       cwd=HIER, capture_output=True, text=True)
    if r.returncode != 0:
        sys.exit(f"wrangler kv {args[0]} faalde (exit {r.returncode}): {(r.stderr or r.stdout)[-500:]}")
    uit = r.stdout
    return json.loads(uit[min(i for i in (uit.find('['), uit.find('{')) if i >= 0):])   # waarschuwing van de open beta ervoor overslaan


def main():
    if not os.path.isdir(os.path.join(DRIVE, 'BACK-UP')):
        sys.exit(f"BACK-UP niet gevonden op {DRIVE}")
    lijst = wrangler('key', 'list')
    sleutels = {x['name']: {k: x[k] for k in ('expiration', 'metadata') if k in x} for x in lijst}
    namen = list(sleutels)
    for i in range(0, len(namen), PER_KEER):
        with tempfile.NamedTemporaryFile('w', suffix='.json', delete=False) as f:
            json.dump(namen[i:i + PER_KEER], f)
        try:
            waarden = wrangler('bulk', 'get', f.name)
        finally:
            os.unlink(f.name)
        for naam, waarde in waarden.items():
            sleutels[naam]['waarde'] = waarde
    # Een sleutel die tussen list en get verloopt (digest:) mag ontbreken; iets anders niet.
    mist = [n for n, v in sleutels.items() if v.get('waarde') is None and 'expiration' not in v]
    if mist:
        sys.exit(f"{len(mist)} sleutel(s) zonder waarde, backup niet geschreven: {mist[:5]}")

    os.makedirs(DOEL, exist_ok=True)
    nu = datetime.datetime.now()
    pad = os.path.join(DOEL, f"kv-{nu:%Y-%m-%d}.json.gz")
    tmp = pad + '.tmp'
    with gzip.open(tmp, 'wt', encoding='utf-8') as f:
        json.dump({'gemaakt': nu.isoformat(timespec='seconds'), 'namespace': NS,
                   'aantal': len(sleutels), 'sleutels': sleutels}, f, ensure_ascii=False)
    with gzip.open(tmp, 'rt', encoding='utf-8') as f:   # controle: terug te lezen en compleet
        if json.load(f)['aantal'] != len(lijst):
            sys.exit('controle mislukt: aantal sleutels klopt niet')
    os.replace(tmp, pad)

    print(f"OK, {len(sleutels)} sleutels, {os.path.getsize(pad) // 1024} KB: {pad}")


if __name__ == '__main__':
    main()
