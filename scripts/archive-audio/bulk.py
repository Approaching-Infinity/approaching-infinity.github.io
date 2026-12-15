"""Regenerate independent speech evidence from the site's public episode audio."""
import hashlib
import json
import re
import subprocess
import sys
import tempfile
import zlib
from pathlib import Path
from urllib.parse import unquote

from nacl.public import PublicKey, SealedBox
from recognize import recognize, recognizer

# The decryption key stays on the owner's Mac. No raw text or audio in logs or artifacts.
box = SealedBox(PublicKey(bytes.fromhex('0fe35d08cdce50fec343bd028e5d7b737b724a44a59c6128b2bbf1937889c96a')))
engine = recognizer(sys.argv[1], threads=3)
wanted = set(sys.argv[2].split(','))
out = Path('sealed')
out.mkdir(exist_ok=True)
for path in sorted(Path('src/content/episode-transcripts').glob('*.json')):
    item = json.loads(path.read_text())
    match = re.fullmatch(r'https://anchor\.fm/s/aaecdd08/podcast/play/([0-9]+)/([^/?#]+)', item['audioUrl'])
    if not match or match[1] not in wanted:
        continue
    ident = match[1]
    src = unquote(match[2])
    if not re.fullmatch(r'https://d3ctxlq1ktw2nl\.cloudfront\.net/[A-Za-z0-9_./-]+\.(?:mp3|m4a)', src) or '..' in src:
        raise ValueError('Unknown media host')
    with tempfile.TemporaryDirectory() as temp:
        media = Path(temp) / 'source'
        audio = Path(temp) / 'pcm.wav'
        header = Path(temp) / 'response.txt'
        subprocess.run(['curl','-fsS','--proto','=https','--max-filesize','350000000','--max-time','260','--retry','2',
                        '-D',str(header),'-o',str(media),'--',src],check=True)
        subprocess.run(['ffmpeg','-nostdin','-loglevel','error','-xerror','-protocol_whitelist','file','-i',str(media),
                        '-map','0:a:0','-ar','16000','-ac','1','-acodec','pcm_s16le',str(audio)],check=True,timeout=300)
        rec = recognize(engine,audio,src)
        rec['etag'] = re.findall('^etag: (.+?)\\s*$', header.read_text(), re.I|re.M)[-1].strip()
        rec['bytes'] = media.stat().st_size
        with media.open('rb') as f:
            rec['file_sha256'] = hashlib.file_digest(f,'sha256').hexdigest()
        if rec['audio_frames'] != rec['processed_frames'] or not rec['words'] or rec['seconds'] < item['passages'][-1]['start']:
            raise ValueError('Recording incomplete')
        payload = zlib.compress(json.dumps(rec,ensure_ascii=False).encode())
        (out / (ident+'.sealed')).write_bytes(box.encrypt(payload))
        print(ident,rec['processed_frames'],'frames complete',flush=True)
        wanted.remove(ident)
if wanted:
    raise ValueError('Some requested IDs were missing')
