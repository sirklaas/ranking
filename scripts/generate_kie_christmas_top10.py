import os
import json
import time
import urllib.request
from PIL import Image

API_KEY = os.environ.get("KIE_API_KEY")
if not API_KEY:
    raise ValueError("KIE_API_KEY environment variable is missing")

PICS_DIR = "/Users/mac/GitHubLocal/RankingNW/public/pics/Top10 Christmas"
MEDIA_DIR = "/Users/mac/GitHubLocal/RankingNW/public/shows/christmas/media"
TMP_DIR = "/tmp/kie_christmas_top10"

os.makedirs(PICS_DIR, exist_ok=True)
os.makedirs(MEDIA_DIR, exist_ok=True)
os.makedirs(TMP_DIR, exist_ok=True)

ITEMS = [
    {
        "id": "17/05",
        "file": "frozen-tongue.webp",
        "prompt": (
            "A sharp comedic 35mm film still of a snowy Christmas street at dusk. An adult wearing a cozy winter wool coat and pom-pom beanie "
            "is in absurd comedic panic with their tongue comically stuck frozen to a frosted metal lamppost in the middle of a picturesque snow-covered town square. "
            "Beside them, their best friend is laughing hysterically while frantically trying to figure out how to pour warm tea from a thermos. "
            "Twinkling Christmas lights, falling snowflakes, expressive comedic acting, realistic cinematic film still."
        )
    },
    {
        "id": "17/06",
        "file": "gordon-ramsay.webp",
        "prompt": (
            "A sharp comedic 35mm film still inside a warm festive kitchen on Christmas Day. A famous, furious British celebrity chef with spiked blond hair "
            "(in the style of Gordon Ramsay) wearing a crisp white chef coat, leaning in inches from the face of a flustered woman in a party apron holding a disastrously smoking burnt turkey. "
            "The chef is shouting exasperatedly with veins bulging and dramatic angry gestures. Pots steaming, colorful holiday kitchen, warm cinematic lighting, authentic hilarious comedy performance."
        )
    },
    {
        "id": "17/07",
        "file": "snow-dash.webp",
        "prompt": (
            "A hilarious comedy movie still in a quiet snowy residential neighborhood on Christmas Eve. Seen tastefully from a dynamic side angle, "
            "an eccentric fun friend wearing only a red Santa hat and festive red-and-green boxer shorts, sprinting excitedly through deep powder snow across a front lawn on a high-stakes dare. "
            "On the illuminated front porch, a group of friends in festive knit sweaters are cheering wildly, doubling over laughing, and filming on smartphones. "
            "Soft falling snow, warm house glow, sharp 35mm cinematography."
        )
    },
    {
        "id": "17/08",
        "file": "tipsy-champagne.webp",
        "prompt": (
            "A bright, hilarious cinematic comedy film still of a lively family Christmas gathering at 2:00 PM. A glamorous, pleasantly tipsy family member "
            "wearing a paper party crown and a festive sequin cardigan is joyfully laughing in an armchair, triumphantly waving an overflowing champagne coupe with reckless enthusiasm "
            "as a popped champagne cork ricochets across the room. Surrounding family members watch in amused bewilderment near a sparkling Christmas tree. "
            "High-end comedy film still, natural light and festive glitter, sharp 35mm photography."
        )
    },
    {
        "id": "17/09",
        "file": "boardgame-meltdown.webp",
        "prompt": (
            "A hilarious, dramatic comedy film still on Christmas night. A notoriously competitive family member throwing an epic, theatrical tantrum over losing a board game, "
            "accidentally flipping fake play money and colorful wooden tokens mid-air into the room in dramatic slow-motion despair. "
            "Family members sitting around the festive table react with shock and burst into laughter. Glowing Christmas tree and crackling fireplace in background, "
            "sharp 35mm film still, priceless facial expression."
        )
    },
    {
        "id": "17/10",
        "file": "gourmet-blame.webp",
        "prompt": (
            "A hilarious comedy film still around a warm, hazy table during a cozy family Christmas raclette / gourmet dinner. A sheepish, guilty-looking person in an ugly holiday sweater "
            "sits at the table, casually pointing an accusatory finger under the table at an innocent golden retriever who looks up with big, soulful, angelic eyes. "
            "Across the table, relatives crinkle their noses and wave paper napkins in mock disgust. Table packed with mini raclette pans and melted cheese, warm cozy lighting, 35mm cinematography."
        )
    },
    {
        "id": "17/11",
        "file": "christmas-photobomb.webp",
        "prompt": (
            "A crisp cinematic comedy film still of a large multi-generational family attempting a formal posed Christmas portrait in front of a grand fireplace and Christmas tree. "
            "While all family members smile politely in coordinated festive attire, one goofy, mischievous adult front and center pulls the most absurd, distorted, cross-eyed funny face "
            "with puffed cheeks right as the flash goes off. Authentic comedy movie aesthetic, 35mm film still, sharp humorous contrast."
        )
    },
    {
        "id": "17/12",
        "file": "foodie-influencer.webp",
        "prompt": (
            "A hilarious cinematic comedy film still at an elegant Christmas dinner table. A passionate foodie influencer stands precariously on their dining chair, "
            "holding an iPhone with a portable ring-light directly above a beautifully plated roast dinner, hyper-focused on snapping the perfect shot for social media. "
            "Around the table, starving family members with forks and knives raised stare up with deep exasperation and annoyance, waiting to eat. "
            "Candlelit holiday banquet, rich festive tones, 35mm comedy film still."
        )
    },
    {
        "id": "17/13",
        "file": "dinner-debate.webp",
        "prompt": (
            "A high-drama comedy film still at a crowded Christmas dinner table. An animated, passionate relative holding a glass of red wine stands up dramatically, "
            "emphatically lecturing the entire table with wild expressive gestures as they dive headfirst into an absurdly heated holiday debate. "
            "Other guests around the table react with relatable dread: an uncle burying his face in his hands, someone discretely sipping wine directly, and children looking amused. "
            "Warm ambient candlelight, crisp 35mm film cinematography."
        )
    },
    {
        "id": "17/14",
        "file": "secret-office-flirt.webp",
        "prompt": (
            "A hilarious comedy film still inside a dimly lit corporate copy room during an office Christmas party. Two coworkers adorned with tinsel boas and reindeer antlers "
            "are caught in an awkward, passionate romantic kiss leaning over the Xerox photocopy machine, which is currently emitting an electric cyan scan flash. "
            "In the open doorway, their stunned boss holding a cocktail skewer freezes in utter bewilderment. Streamers, office party chaos, cinematic lighting, sharp 35mm comedy film still."
        )
    }
]

def create_task(item):
    url = "https://api.kie.ai/api/v1/jobs/createTask"
    payload = {
        "model": "gpt-image-2-text-to-image",
        "input": {
            "prompt": item["prompt"],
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
        print(f"[{item['id']}] Created task: {task_id} for {item['file']}")
        return task_id

def poll_task(task_id):
    poll_url = f"https://api.kie.ai/api/v1/jobs/recordInfo?taskId={task_id}"
    preq = urllib.request.Request(poll_url, headers={"Authorization": f"Bearer {API_KEY}"})
    with urllib.request.urlopen(preq) as presp:
        data = json.loads(presp.read().decode('utf-8')).get("data", {})
        state = data.get("state")
        if state == "success":
            result_urls = []
            if "response" in data and "resultUrls" in data["response"]:
                result_urls = data["response"]["resultUrls"]
            elif data.get("resultJson"):
                result_urls = json.loads(data["resultJson"]).get("resultUrls", [])
            return state, result_urls[0] if result_urls else None
        elif state == "fail":
            return state, data.get("failMsg")
        return state, None

def main():
    print(f"Starting submission of {len(ITEMS)} Christmas Top 10 tasks to Kie.ai...")
    running = {}
    for item in ITEMS:
        try:
            tid = create_task(item)
            running[tid] = item
            time.sleep(1.2)
        except Exception as e:
            print(f"Failed to submit task for {item['id']}: {e}")

    print(f"\nAll {len(running)} tasks submitted. Polling for results...")
    completed = 0
    failed = 0
    total = len(running)

    while running:
        time.sleep(10)
        for tid in list(running.keys()):
            item = running[tid]
            try:
                state, result = poll_task(tid)
                if state == "success" and result:
                    print(f"[{item['id']}] Succeeded: {item['file']} -> {result}")
                    # Download and convert
                    tmp_file = os.path.join(TMP_DIR, item['file'].replace('.webp', '.png'))
                    urllib.request.urlretrieve(result, tmp_file)
                    img = Image.open(tmp_file)
                    
                    dst_pics = os.path.join(PICS_DIR, item['file'])
                    dst_media = os.path.join(MEDIA_DIR, item['file'])
                    
                    img.save(dst_pics, "WEBP", quality=92)
                    img.save(dst_media, "WEBP", quality=92)
                    print(f"Saved {item['file']} ({img.size}) to pics and media!")
                    
                    completed += 1
                    del running[tid]
                elif state == "fail":
                    print(f"[{item['id']}] FAILED: {result}")
                    failed += 1
                    del running[tid]
                else:
                    print(f"[{item['id']}] Still {state}...")
            except Exception as e:
                print(f"Error checking {item['id']} ({tid}): {e}")

    print(f"\nFinished: {completed} succeeded, {failed} failed out of {total}.")

if __name__ == "__main__":
    main()
