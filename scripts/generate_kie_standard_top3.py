import os
import json
import time
import urllib.request
from PIL import Image

API_KEY = os.environ.get("KIE_API_KEY")
if not API_KEY:
    raise ValueError("KIE_API_KEY not found in environment!")

PROMPTS = {
    "verliefd": (
        "A romantic, cinematic film still of an attractive, deeply smitten person with eyes closed "
        "and hands gently placed over their heart in a dreamy expression of pure infatuation. "
        "Around them, soft glowing neon red and coral heart shapes softly illuminate the scene "
        "with cinematic bokeh, warm atmospheric evening lighting, subtle film grain, "
        "35mm movie cinematography, rich warm color tones."
    ),
    "schoonzoon": (
        "A hilarious cinematic comedy film still of two stylish, funny young festival guys posing "
        "cheek-to-cheek for a selfie. Both wear cool vintage sunglasses, colorful retro headbands tied "
        "in their hair, and make exaggerated dramatic duck-face pouts with their lips pushed forward "
        "into the camera. Bright sunny outdoor music festival lighting, vibrant colors, "
        "sharp photorealistic human facial expressions, high-budget comedy movie still."
    ),
    "andes": (
        "An epic, breathtaking cinematic survival film still inspired by Society of the Snow. "
        "A massive crashed passenger airplane fuselage torn in half and embedded in deep snow "
        "amidst the towering, snow-covered mountain peaks of the high Andes range. Dramatic freezing "
        "alpine sunlight, wisps of blowing powdered snow, cold blue shadows, cinematic wide landscape "
        "composition, 35mm film still."
    ),
    "kinderen": (
        "A dark comedy cinematic film still with rich warm color grading. An eccentric, disheveled, "
        "glamorous babysitter woman in her early 30s lounging nonchalantly on a vintage sofa holding "
        "a glass of dark red wine and exhaling a thin wisp of smoke from a cigarette. Right beside her "
        "on the couch sits a precocious 7-year-old girl with bangs, deadpan expression, holding a toy "
        "candy cigarette to her lips and a matching glass of sparkling juice, both staring blankly "
        "forward at a glowing television. Cinematic 35mm movie photography, humorous deadpan atmosphere."
    ),
    "crypto": (
        "A slick, cinematic modern film still of an intense young tech investor and crypto trader "
        "working late in a luxury penthouse at night. Before him, multiple glowing holographic digital "
        "screens display rising cryptocurrency market charts, with glistening, physical embossed gold "
        "and neon-cyan Bitcoin and Ethereum coins reflecting dramatically in the glass desk and his "
        "rimless spectacles. Moody cyberpunk-tinged ambient lighting, sharp cinematic depth of field."
    ),
    "cry": (
        "A hilarious, high-budget cinematic comedy film still of a chubby-cheeked toddler having "
        "an epic, dramatic crying meltdown tantrum. The toddler is wearing a colorful dinosaur paper "
        "party hat tilted on blonde curls, mouth wide open screaming theatrically with real tears, "
        "funny sand smudges on the cheeks, outdoors on a sunny beach with blurred party balloons in "
        "the background. Bright summer sunlight, crystal-clear comedic facial expression, 35mm movie still."
    ),
    "only": (
        "A gorgeous, tasteful, and radiant cinematic film still. A stunning, smiling brunette woman in "
        "delicate black lace lingerie reclining playfully back on luxurious, rumpled white cotton "
        "bedsheets in a sunlit loft bedroom. She is laughing genuine, joyful, candid laughter with her "
        "head tilted back, natural hair tumbling freely. Soft warm morning golden-hour sunlight "
        "filtering through sheer linen curtains, beautiful shallow depth of field, 35mm film still."
    ),
    "geheim": (
        "A funny cinematic comedy film still of an expressive young woman caught in a moment of pure "
        "shock and disbelief. Her brown eyes are opened wide in panic, and both hands are clamped tightly "
        "over her mouth in an exaggerated 'I just blabbed a huge secret!' gasp. Warm, vibrant cinematic "
        "room lighting with soft pastel tones, sharp focus on her comedic expressive eyes, shallow "
        "depth of field, 35mm movie photography."
    ),
    "parenclub": (
        "An atmospheric, moody, and cinematic film still inside an exclusive, sultry underground velvet "
        "lounge / adult club. Bathed in dramatic red and deep cobalt-blue neon ambient light, featuring "
        "an exposed brick wall, an ornate vintage steel cage booth in the corner, plush crimson velvet "
        "seating, and a sleek polished chrome pole in the foreground catching neon lens reflections. "
        "Mysterious, stylish, cinematic haze, high-budget movie set aesthetic."
    )
}

DST_PICS = "/Users/mac/GitHubLocal/RankingNW/public/pics/Top3"
DST_MEDIA = "/Users/mac/GitHubLocal/RankingNW/public/shows/standard/media"
TMP_DIR = "/tmp/kie_standard_top3"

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

print("Submitting all 9 standard Top 3 tasks in parallel to KIE.ai (GPT-Image-2)...")
tasks = {}
for name, prompt in PROMPTS.items():
    try:
        tid = create_task(name, prompt)
        tasks[name] = tid
        time.sleep(1) # slight spacing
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

print("\nALL 9 STANDARD TOP 3 PICTURES UPGRADED AND INSTALLED!")
