import os
import json
import time
import urllib.request
from PIL import Image

API_KEY = os.environ.get("KIE_API_KEY")
if not API_KEY:
    raise ValueError("KIE_API_KEY not found in environment!")

PROMPTS = {
    "pukkel": (
        "A hilarious, high-budget cinematic comedy movie still. A comically over-prepared, "
        "dead-serious friend wearing yellow rubber cleaning gloves and an optometrist magnifying "
        "visor with an attached bright LED headlight. The friend holds sterile cotton swabs with extreme "
        "surgical focus, while in the foreground, a nervous friend peeks anxiously over a living room sofa "
        "cushion with clenched teeth and wide terrified eyes. Warm domestic lighting, sharp 35mm comedy film "
        "still, expressive comedic acting."
    ),
    "right": (
        "A funny, high-budget cinematic comedy film still of an insufferably smug, self-satisfied young man "
        "standing at a lively dinner table. He raises one index finger authoritatively, head tilted back, "
        "with an arrogant, condescending 'I told you so' smirk that says he knows better than everyone. "
        "Spread before him on the rustic wooden table are open reference books and notebooks. Warm cinematic "
        "golden lighting, 35mm film photography, rich depth of field."
    ),
    "plaatje": (
        "A glamorous, hilarious high-fashion artistic comedy movie still. A confident, eccentric person "
        "posing theatrically in an upscale photo studio, artfully draped in flying vibrant liquid paints "
        "and sweeping colorful silk fabrics. They strike a wildly exaggerated haute-couture model pose "
        "with an ecstatic expression, while an intense fashion photographer with a massive camera shoots from "
        "a low angle under giant studio softboxes. Dynamic motion, vivid colors, 35mm cinematic film still."
    ),
    "40dagen": (
        "A hilarious, high-budget cinematic comedy film still inspired by The 40-Year-Old Virgin. "
        "An awkward, wide-eyed, completely overwhelmed nerdy middle-aged Caucasian man in a beige zipper jacket "
        "clutching a tall glass of dark cola with both hands and sipping nervously through a straw. He stares "
        "frozen in sheer panic directly into the camera lens in the middle of a crowded, pulsating red-neon "
        "party club where attractive couples are flirting and dancing around him. 35mm film grain, "
        "rich cinematic lighting, priceless deadpan comedic expression."
    ),
    "verlies": (
        "A hilarious political satire comedy movie still. A pompous, self-obsessed older politician with an "
        "exaggerated orange spray tan, swoop of blonde hair, and tailored navy suit with a red silk tie. "
        "He is scowling with an outraged, petulant, sour-faced pout, waving a tiny finger indignantly at a "
        "forest of press microphones in a grand press conference room. Dramatic newsroom cinematic lighting, "
        "35mm film still, razor-sharp comedic satire."
    ),
    "echt": (
        "A hilarious comedy film still inside a crowded, polished modern elevator. In the center, a guilty, "
        "shifty-eyed man in a business suit is whistling innocently and staring up at the elevator ceiling lights, "
        "trying to play it completely cool. Surrounding him, four stylish people are pinching their noses tightly "
        "in utter horror, disgust, and disbelief, pressing themselves desperately against the walls to escape. "
        "35mm comedy movie still, vibrant natural lighting, priceless comedic facial expressions."
    ),
    "selfie": (
        "A hilarious cinematic comedy film still shot from the low-angle perspective of a smartphone camera. "
        "A funny, totally uninhibited person looking straight down into the camera lens, deliberately making the "
        "most absurdly unflattering, distorted double-chin face with flared nostrils, crossed eyes, and pushed-out "
        "lips, against a blurred backdrop of an otherwise glamorous, elegant party. Sharp focus, rich vibrant colors, "
        "hilarious 35mm comedy movie still."
    ),
    "socials": (
        "A striking cinematic comedy film still of an obsessed social-media addict at an elegant candlelit restaurant "
        "dinner. A young woman is completely mesmerized by her glowing smartphone held right before her face, with "
        "the cool blue screen glow illuminating her wide, unblinking eyes as she furiously scrolls, while colorful "
        "holographic notifications and red heart icons visually float around her head. Across the table, her date sits "
        "staring blankly with a defeated expression. Warm romantic ambient restaurant lighting vs blue screen glow, "
        "35mm cinematic film aesthetic."
    ),
    "grote-mond": (
        "A high-energy, boisterous cinematic comedy film still. An animated, loudmouthed person at a crowded pub "
        "with their mouth wide open in an enormous, booming laugh while telling an outrageous tall tale. They gesture "
        "wildly with both hands, spilling a splash of beer from their glass, as friends and pub patrons lean back in "
        "a mixture of amusement, shock, and laughter. Dynamic 35mm film still, warm pub lighting, lively atmosphere."
    ),
    "drama-queen": (
        "An over-the-top, hilarious cinematic melodrama comedy still. An extravagant, glamorous drama queen in an "
        "opulent evening gown having a soap-opera fainting spell. She collapses backward onto a plush crimson velvet "
        "chaise lounge, resting the back of her manicured hand across her forehead in theatrical despair, mouth open "
        "in tragic agony, with a single mascara tear on her cheek, while a tipped-over martini glass rests on a marble "
        "table beside her. Dramatic cinematic telenovela lighting, rich saturated colors, 35mm film still."
    )
}

DST_PICS = "/Users/mac/GitHubLocal/RankingNW/public/pics/Top10"
DST_MEDIA = "/Users/mac/GitHubLocal/RankingNW/public/shows/standard/media"
TMP_DIR = "/tmp/kie_standard_top10"

os.makedirs(DST_PICS, exist_ok=True)
os.makedirs(DST_MEDIA, exist_ok=True)
os.makedirs(TMP_DIR, exist_ok=True)

def create_task(name, prompt):
    url = "https://api.kie.ai/api/v1/jobs/createTask"
    payload = {
        "model": "gpt-image-2-text-to-image",
        "input": {
            "prompt": prompt,
            "aspect_ratio": "16:9"
        }
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode('utf-8'),
        headers={
            "Authorization": f"Bearer {API_KEY}",
            "Content-Type": "application/json"
        }
    )
    with urllib.request.urlopen(req) as resp:
        res = json.loads(resp.read().decode('utf-8'))
        task_id = res.get("data", {}).get("taskId")
        print(f"[{name}] Task created: {task_id}")
        return task_id

def poll_task(task_id):
    url = f"https://api.kie.ai/api/v1/jobs/recordInfo?taskId={task_id}"
    req = urllib.request.Request(url, headers={"Authorization": f"Bearer {API_KEY}"})
    with urllib.request.urlopen(req) as resp:
        res = json.loads(resp.read().decode('utf-8'))
        data = res.get("data", {})
        return data.get("state"), data

print("Submitting all 10 standard Top 10 tasks in parallel to KIE.ai (GPT-Image-2)...")
tasks = {}
for name, prompt in PROMPTS.items():
    try:
        tid = create_task(name, prompt)
        tasks[name] = tid
        time.sleep(1)
    except Exception as e:
        print(f"Error creating task for {name}: {e}")

print(f"\nAll {len(tasks)} tasks submitted. Polling for results...")

pending = set(tasks.keys())
results = {}

while pending:
    time.sleep(8)
    for name in list(pending):
        tid = tasks[name]
        try:
            state, data = poll_task(tid)
            if state == "success":
                result_urls = []
                if "response" in data and "resultUrls" in data["response"]:
                    result_urls = data["response"]["resultUrls"]
                elif data.get("resultJson"):
                    rj = json.loads(data["resultJson"])
                    result_urls = rj.get("resultUrls", [])
                
                if result_urls:
                    img_url = result_urls[0]
                    results[name] = img_url
                    print(f"[{name}] Completed successfully: {img_url}")
                    pending.remove(name)
                else:
                    print(f"[{name}] Success state but no URL found: {data}")
                    pending.remove(name)
            elif state == "fail":
                print(f"[{name}] Failed: {data.get('failMsg')}")
                pending.remove(name)
            else:
                print(f"[{name}] state: {state}...")
        except Exception as e:
            print(f"[{name}] Poll error: {e}")

print(f"\nDownloaded all {len(results)} images. Converting to WebP and saving...")
for name, img_url in results.items():
    tmp_path = os.path.join(TMP_DIR, f"{name}.png")
    urllib.request.urlretrieve(img_url, tmp_path)
    
    img = Image.open(tmp_path)
    webp_name = f"{name}.webp"
    
    pics_path = os.path.join(DST_PICS, webp_name)
    media_path = os.path.join(DST_MEDIA, webp_name)
    
    img.save(pics_path, "WEBP", quality=92)
    img.save(media_path, "WEBP", quality=92)
    print(f"Saved {webp_name} to pics and media ({img.size})")

print("\nALL 10 STANDARD TOP 10 PICTURES UPGRADED AND INSTALLED!")
