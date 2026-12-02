import os
import json
import time
import urllib.request
from PIL import Image

API_KEY = os.environ.get("KIE_API_KEY")
if not API_KEY:
    raise ValueError("KIE_API_KEY not found in environment!")

PROMPTS = {
    "bad-santa": (
        "A realistic cinematic film still from a dark holiday comedy movie. "
        "A rugged, roguish middle-aged Caucasian man with scruffy silver-white beard stubble, "
        "disheveled salt-and-pepper hair, and an open, unbuttoned deep red velvet Santa jacket "
        "worn over a slightly rumpled, untucked white henley shirt. He wears a sly, unapologetic "
        "smirk, casually shrugging with one hand/palm up toward the camera, leaning lazily against "
        "a rustic stone fireplace mantle with a crackling, roaring fire inside the hearth. "
        "In the foreground and surrounding floor, there is festive chaos: half-wrapped presents, "
        "ripped red and green wrapping paper, scattered candy canes, and Christmas ribbons. "
        "Atmospheric cinematic lighting, warm firelight rim lighting casting a golden glow on his "
        "profile, rich shadows, 35mm film grain, authentic live-action movie cinematography, "
        "sharp focus on facial expression, photorealistic skin texture."
    ),
    "scrooge-luxury": (
        "A realistic cinematic film still of an arrogant, ultra-wealthy older aristocrat / modern "
        "Ebenezer Scrooge with slicked silver hair and a trimmed goatee. He wears a luxurious "
        "emerald-green velvet smoking jacket with a thick genuine shearling collar and heavy gold "
        "signet rings sparkling on his hands. He holds a delicate crystal flute of vintage bubbling "
        "champagne. He sits in a high-rise gilded penthouse ballroom surrounded by towering piles "
        "of glossy black and gold designer shopping bags, lavish silk-wrapped presents, crystal "
        "ice sculptures, and a towering 15-foot illuminated Christmas tree. Cinematic anamorphic "
        "lens flare, photorealistic human features, rich 35mm film colors."
    ),
    "panicked-elf": (
        "A realistic cinematic film still from a Christmas comedy movie. A real young retail store "
        "clerk in his early 20s wearing a green felt holiday elf costume, looking utterly frantic, "
        "wide-eyed, and covered in a light sheen of sweat. He is entangled in swirling red and "
        "green satin ribbons with pieces of clear scotch tape comically stuck to his cheek, hair, "
        "and collar. He is desperately sprinting down the aisle of a crowded department store "
        "balancing a precarious, wobbling tower of five hastily wrapped Christmas gift boxes. "
        "On the brick wall behind him, a prominent vintage brass station clock clearly shows "
        "5 minutes to closing time. Dynamic motion blur, realistic human panic expression, "
        "authentic live-action film cinematography."
    ),
    "glam-santa": (
        "A realistic cinematic film still from a high-end holiday celebration. A stunning, "
        "charismatic real woman in her late 20s in a glamorous, high-fashion tailored scarlet-red "
        "velvet Santa pantsuit with plush white faux-fur lapels and cuffs. She is laughing joyfully "
        "and singing with passion into a glossy striped candy-cane microphone on the bustling "
        "dance floor of an upscale Christmas gala. Shimmering golden confetti drifts down around "
        "her, catching the warm amber bokeh and festive disco light beams. Realistic skin textures, "
        "flying hair strands, authentic live-action movie photography with shallow depth of field."
    ),
    "regifter-grinch": (
        "A realistic cinematic comedy film still. A mischievous, relatable Caucasian man in his "
        "late 30s with expressive eyebrows and a guilty, sheepish smirk, crouching sneakily behind "
        "the dense branches of a decorated pine Christmas tree in a cozy living room. He is caught "
        "in the middle of carefully sticking a brand-new handwritten festive gift tag directly over "
        "an old, partially peeled-off name label on a wrinkled, clearly re-gifted Christmas package "
        "box. Warm ambient Christmas tree fairy lights, soft shadows, sharp realistic film still, "
        "rich holiday color grading."
    ),
    "club-reindeer": (
        "A realistic cinematic film still of a vibrant underground Christmas party / rave. "
        "A cool, charismatic real young man in his mid-20s wearing a hyper-realistic plush reindeer "
        "antler headband wrapped in pulsing neon green and pink fairy lights, trendy dark sunglasses, "
        "and an open distressed leather jacket over a festive retro sweater. He is excitedly "
        "popping a bottle of sparkling champagne, with golden effervescent spray catching the neon "
        "laser beams, strobe lights, and light atmospheric haze over a packed dancing crowd. "
        "Authentic 35mm film aesthetic, energetic live-action cinematography."
    )
}

DST_PICS = "/Users/mac/GitHubLocal/RankingNW/public/pics/Top3 Christmas"
DST_MEDIA = "/Users/mac/GitHubLocal/RankingNW/public/shows/christmas/media"
TMP_DIR = "/tmp/kie_christmas"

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

print("Submitting 6 tasks in parallel to KIE.ai (GPT-Image-2)...")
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
                # Find result URL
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

print("\nALL 6 REALISTIC GPT-IMAGE-2 PICTURES INSTALLED!")

